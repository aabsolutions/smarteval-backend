import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'crypto';
import { isValidObjectId, Model, Types } from 'mongoose';
import { calculatePoints, generateRanking } from '../../live-quizzes/live-quiz-scoring.util';
import { ActivitiesService } from '../activities.service';
import { ContentError } from '../domain/activity-content';
import { ActivitySession, ActivitySessionAnswer } from './activity-session.schema';
import { buildLiveRounds, isCorrectAnswer, LiveRound } from './live-rounds';
import { CreateSessionDto } from './session.dto';
import { RankingRow } from './session-view';

const HOUR_MS = 60 * 60 * 1000;
/** Una sesión abandonada libera su PIN sola. */
const ACTIVE_TTL_MS = 12 * HOUR_MS;
const FINISHED_TTL_MS = 90 * 24 * HOUR_MS;
const MAX_PARTICIPANTS = 200;
const PIN_ATTEMPTS = 5;
const DUPLICATE_KEY = 11000;

@Injectable()
export class ActivitySessionsService {
  constructor(
    @InjectModel(ActivitySession.name) private sessionModel: Model<ActivitySession>,
    @InjectModel(ActivitySessionAnswer.name) private answerModel: Model<ActivitySessionAnswer>,
    private activitiesService: ActivitiesService,
  ) {}

  /** Si ya hay una en curso la devuelve: un doble clic no puede dividir al curso en dos salas. */
  async create(activityId: string, dto: CreateSessionDto, teacherId: string): Promise<{ sessionId: string }> {
    const activity = await this.activitiesService.findOne(activityId, teacherId);
    const active = await this.findActive(activityId, teacherId);
    if (active.sessionId) return { sessionId: active.sessionId };

    let rounds: LiveRound[];
    try {
      rounds = buildLiveRounds(dto.mode, activity.contentType, activity.content, activity.settings.shuffle);
    } catch (err) {
      if (err instanceof ContentError) throw new BadRequestException(err.message);
      throw err;
    }

    for (let attempt = 0; attempt < PIN_ATTEMPTS; attempt++) {
      try {
        const session = await this.sessionModel.create({
          activityId: activity._id,
          teacherId: activity.teacherId,
          title: activity.title,
          pin: String(randomInt(100000, 1000000)),
          rounds,
          roundSeconds: dto.roundSeconds,
          expiresAt: new Date(Date.now() + ACTIVE_TTL_MS),
        });
        return { sessionId: session._id.toString() };
      } catch (err: any) {
        if (err?.code !== DUPLICATE_KEY) throw err;
      }
    }
    throw new ServiceUnavailableException('No se pudo generar un PIN, intentá de nuevo');
  }

  async findActive(activityId: string, teacherId: string): Promise<{ sessionId: string | null }> {
    if (!isValidObjectId(activityId)) return { sessionId: null };
    const session = await this.sessionModel
      .findOne({
        activityId: new Types.ObjectId(activityId),
        teacherId: new Types.ObjectId(teacherId),
        pinActive: true,
      })
      .select('_id')
      .lean()
      .exec();
    return { sessionId: session?._id.toString() ?? null };
  }

  findById(sessionId: string): Promise<ActivitySession | null> {
    return this.sessionModel.findById(sessionId).lean<ActivitySession>().exec();
  }

  findByPin(pin: string): Promise<ActivitySession | null> {
    return this.sessionModel.findOne({ pin, pinActive: true }).lean<ActivitySession>().exec();
  }

  /** false si la sala está llena. Volver a entrar no duplica al alumno. */
  async addParticipant(sessionId: string, userId: string, name: string): Promise<boolean> {
    await this.sessionModel
      .updateOne(
        {
          _id: sessionId,
          'participants.userId': { $ne: userId },
          [`participants.${MAX_PARTICIPANTS - 1}`]: { $exists: false },
        },
        { $push: { participants: { userId, name } } },
      )
      .exec();
    return !!(await this.sessionModel.exists({ _id: sessionId, 'participants.userId': userId }).exec());
  }

  // Cada transición filtra por el estado del que parte: si dos llegan juntas
  // (timer y docente, o un doble clic), una sola la aplica y la otra recibe null.

  openRound(sessionId: string, roundIndex: number): Promise<ActivitySession | null> {
    return this.transition(
      { _id: sessionId, status: { $in: ['lobby', 'reveal'] }, currentRound: roundIndex - 1 },
      { status: 'question', currentRound: roundIndex, roundStartedAt: new Date() },
    );
  }

  closeRound(sessionId: string, roundIndex: number): Promise<ActivitySession | null> {
    return this.transition(
      { _id: sessionId, status: 'question', currentRound: roundIndex },
      { status: 'reveal', closedRounds: roundIndex + 1 },
    );
  }

  finish(sessionId: string): Promise<ActivitySession | null> {
    return this.transition(
      { _id: sessionId, status: { $ne: 'finished' } },
      { status: 'finished', pinActive: false, expiresAt: new Date(Date.now() + FINISHED_TTL_MS) },
    );
  }

  private transition(filter: object, changes: object): Promise<ActivitySession | null> {
    return this.sessionModel
      .findOneAndUpdate(filter, { $set: changes }, { new: true })
      .lean<ActivitySession>()
      .exec();
  }

  /** false si ese alumno ya había respondido la ronda: vale la primera. */
  async saveAnswer(session: ActivitySession, userId: string, values: string[]): Promise<boolean> {
    const limitMs = session.roundSeconds * 1000;
    const responseMs = Math.min(limitMs, Date.now() - session.roundStartedAt.getTime());
    const correct = isCorrectAnswer(session.rounds[session.currentRound], values);
    try {
      await this.answerModel.create({
        sessionId: session._id,
        roundIndex: session.currentRound,
        userId,
        values,
        correct,
        points: calculatePoints(correct ? 1 : 0, responseMs, limitMs),
        responseMs,
        expiresAt: new Date(Date.now() + FINISHED_TTL_MS),
      });
      return true;
    } catch (err: any) {
      if (err?.code === DUPLICATE_KEY) return false;
      throw err;
    }
  }

  findAnswers(session: ActivitySession): Promise<ActivitySessionAnswer[]> {
    return this.answerModel
      .find({ sessionId: session._id, roundIndex: session.currentRound })
      .lean<ActivitySessionAnswer[]>()
      .exec();
  }

  /** Se calcula desde las respuestas: no hay un total guardado que pueda quedar desfasado. */
  async getRanking(session: ActivitySession): Promise<RankingRow[]> {
    const totals = await this.answerModel
      .aggregate([
        { $match: { sessionId: session._id, roundIndex: { $lt: session.closedRounds } } },
        {
          $group: {
            _id: '$userId',
            totalScore: { $sum: '$points' },
            correctAnswers: { $sum: { $cond: ['$correct', 1, 0] } },
            totalResponseTimeMs: { $sum: '$responseMs' },
          },
        },
      ])
      .exec();
    const byUser = new Map(totals.map((total) => [total._id, total]));
    return generateRanking(
      session.participants.map(({ userId, name }) => {
        const total = byUser.get(userId);
        return {
          userId,
          name,
          totalScore: total?.totalScore ?? 0,
          correctAnswers: total?.correctAnswers ?? 0,
          totalResponseTimeMs: total?.totalResponseTimeMs ?? 0,
        };
      }),
    );
  }
}
