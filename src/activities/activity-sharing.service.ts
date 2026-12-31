import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { isValidObjectId, Model, Types } from 'mongoose';
import { ActivitiesService } from './activities.service';
import { AnswerError, buildAnswerKey, scoreAnswers } from './domain/answer-key';
import { cleanNickname, nicknameKey } from './domain/nickname';
import { isScored } from './domain/template-registry';
import { FinishPlayDto } from './dto/public-play.dto';
import { ShareActivityDto } from './dto/share-activity.dto';
import { ActivityPlay, ActivityPlayDocument } from './schemas/activity-play.schema';
import { Activity, ActivityDocument } from './schemas/activity.schema';

const HOUR_MS = 60 * 60 * 1000;
const UNFINISHED_TTL_MS = 6 * HOUR_MS;
export const FINISHED_TTL_MS = 90 * 24 * HOUR_MS;
/** Tope de documentos por actividad: un link filtrado no puede llenar la base. */
export const MAX_PLAYS_PER_ACTIVITY = 5000;
const LEADERBOARD_SIZE = 10;
const TEACHER_RESULTS_SIZE = 200;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class ActivitySharingService {
  constructor(
    @InjectModel(Activity.name) private activityModel: Model<ActivityDocument>,
    @InjectModel(ActivityPlay.name) private playModel: Model<ActivityPlayDocument>,
    private activitiesService: ActivitiesService,
  ) {}

  // ═══ DOCENTE ═══

  async share(id: string, dto: ShareActivityDto, teacherId: string) {
    const activity = await this.activitiesService.findOne(id, teacherId);
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : undefined;
    if (dto.enabled && expiresAt && expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('La fecha de vencimiento ya pasó');
    }

    activity.share = dto.enabled
      ? {
          // 96 bits aleatorios: no se puede adivinar ni recorrer.
          slug: activity.share?.slug ?? randomBytes(12).toString('base64url'),
          showLeaderboard: dto.showLeaderboard,
          expiresAt,
        }
      : undefined;
    await activity.save();
    return { share: activity.share ?? null };
  }

  async getResults(id: string, teacherId: string) {
    const activity = await this.activitiesService.findOne(id, teacherId);
    return this.playModel
      .find({ activityId: activity._id, finished: true })
      .sort({ finishedAt: -1 })
      .limit(TEACHER_RESULTS_SIZE)
      .select('nickname score maxScore durationMs finishedAt')
      .lean()
      .exec();
  }

  /** Borra todas las partidas de ese apodo: si no, aparecería su siguiente mejor puntaje. */
  async removePlayer(id: string, playId: string, teacherId: string): Promise<void> {
    const activity = await this.activitiesService.findOne(id, teacherId);
    const play = isValidObjectId(playId)
      ? await this.playModel.findOne({ _id: new Types.ObjectId(playId), activityId: activity._id }).exec()
      : null;
    if (!play) throw new NotFoundException('Partida no encontrada');
    await this.playModel.deleteMany({ activityId: activity._id, nicknameKey: play.nicknameKey }).exec();
  }

  // ═══ PÚBLICO ═══

  async getPublic(slug: string) {
    const { title, contentType, content, templateKey, settings, share } = await this.findShared(slug);
    return {
      title,
      contentType,
      // Lista cerrada de campos: nada del docente ni del banco sale por acá.
      content: content.map((item) => {
        const { sourceQuestionId: _omitted, ...visible } = item as { sourceQuestionId?: string };
        return visible;
      }),
      templateKey,
      settings: { timerSeconds: settings.timerSeconds, shuffle: settings.shuffle },
      showLeaderboard: share.showLeaderboard,
    };
  }

  async startPlay(slug: string, rawNickname: string) {
    const activity = await this.findShared(slug);
    if (!isScored(activity.templateKey)) throw new BadRequestException('Este juego no lleva puntaje');

    const nickname = cleanNickname(rawNickname);
    if (!nickname) throw new BadRequestException('Elegí otro apodo: de 2 a 20 letras o números');

    const stored = await this.playModel
      .countDocuments({ activityId: activity._id })
      .limit(MAX_PLAYS_PER_ACTIVITY)
      .exec();
    if (stored >= MAX_PLAYS_PER_ACTIVITY) {
      throw new HttpException('Esta actividad alcanzó el máximo de partidas', HttpStatus.TOO_MANY_REQUESTS);
    }

    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    const play = await this.playModel.create({
      activityId: activity._id,
      contentKey: this.contentKey(activity),
      nickname,
      nicknameKey: nicknameKey(nickname),
      tokenHash: sha256(token),
      startedAt: new Date(now),
      expiresAt: new Date(now + UNFINISHED_TTL_MS),
    });
    return { playId: play._id.toString(), token };
  }

  async finishPlay(playId: string, dto: FinishPlayDto) {
    const filter = isValidObjectId(playId)
      ? { _id: new Types.ObjectId(playId), tokenHash: sha256(dto.token), finished: false }
      : null;
    const play = filter && (await this.playModel.findOne(filter).exec());
    if (!play) throw new NotFoundException('Partida no encontrada o ya registrada');

    // Si el docente revocó el link mientras jugaban, tampoco se registra.
    const activity = await this.activityModel.findById(play.activityId).exec();
    if (!activity || !this.isOpen(activity)) throw this.notFound();
    if (this.contentKey(activity) !== play.contentKey) {
      throw new ConflictException('El docente cambió la actividad mientras jugabas');
    }

    const now = Date.now();
    const elapsed = now - play.startedAt.getTime();
    const limit = activity.settings.timerSeconds * 1000;
    const key = buildAnswerKey(activity.contentType, activity.content);
    let score: number;
    try {
      score = scoreAnswers(key, dto.answers, elapsed, activity.templateKey);
    } catch (err) {
      if (err instanceof AnswerError) throw new BadRequestException(err.message);
      throw err;
    }

    const result = {
      score,
      maxScore: key.size,
      // Con timer, lo que excede es red o un celular en reposo, no tiempo de juego.
      durationMs: limit > 0 ? Math.min(elapsed, limit) : elapsed,
    };
    // Se repite el filtro: con dos envíos simultáneos solo uno registra.
    const saved = await this.playModel
      .updateOne(filter, {
        $set: { ...result, finished: true, finishedAt: new Date(now), expiresAt: new Date(now + FINISHED_TTL_MS) },
        $unset: { tokenHash: 1 },
      })
      .exec();
    if (!saved.modifiedCount) throw new NotFoundException('Partida no encontrada o ya registrada');
    return result;
  }

  /** Mejor partida de cada apodo, solo con el contenido y la plantilla actuales. */
  async getLeaderboard(slug: string) {
    const activity = await this.findShared(slug);
    if (!activity.share.showLeaderboard) throw this.notFound();
    return this.playModel
      .aggregate([
        { $match: { activityId: activity._id, finished: true, contentKey: this.contentKey(activity) } },
        { $sort: { score: -1, durationMs: 1 } },
        {
          $group: {
            _id: '$nicknameKey',
            nickname: { $first: '$nickname' },
            score: { $first: '$score' },
            maxScore: { $first: '$maxScore' },
            durationMs: { $first: '$durationMs' },
          },
        },
        { $sort: { score: -1, durationMs: 1, _id: 1 } },
        { $limit: LEADERBOARD_SIZE },
        { $project: { _id: 0 } },
      ])
      .exec();
  }

  /** Mismo 404 si no existe, venció o se revocó: no se da información de más. */
  private async findShared(slug: string): Promise<ActivityDocument> {
    const activity = await this.activityModel.findOne({ 'share.slug': String(slug) }).exec();
    if (!activity || !this.isOpen(activity)) throw this.notFound();
    return activity;
  }

  private isOpen({ share }: ActivityDocument): boolean {
    return !!share?.slug && (!share.expiresAt || share.expiresAt.getTime() > Date.now());
  }

  private contentKey({ templateKey, contentType, content }: ActivityDocument): string {
    return sha256(JSON.stringify([templateKey, contentType, content]));
  }

  private notFound() {
    return new NotFoundException('Esta actividad no existe o ya no está disponible');
  }
}
