import { MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection, Types } from 'mongoose';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { ActivitiesModule } from '../activities.module';
import { Activity } from '../schemas/activity.schema';
import {
  ActivitySession,
  ActivitySessionAnswer,
  ActivitySessionAnswerSchema,
  ActivitySessionSchema,
} from './activity-session.schema';
import { ActivitySessionsService } from './activity-sessions.service';

/** MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test. Usa una base nueva y la borra al final. */
const uri = process.env.MONGODB_TEST_URI;
(uri ? describe : describe.skip)('ActivitySessionsService (MongoDB real)', () => {
  const TEACHER = 'a'.repeat(24);
  let moduleRef: TestingModule;
  let service: ActivitySessionsService;
  let activityId: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri, { dbName: `live_test_${new Types.ObjectId()}` }),
        MongooseModule.forFeature([
          { name: ActivitySession.name, schema: ActivitySessionSchema },
          { name: ActivitySessionAnswer.name, schema: ActivitySessionAnswerSchema },
        ]),
        ActivitiesModule,
      ],
      providers: [ActivitySessionsService],
    }).compile();
    await moduleRef.init();
    service = moduleRef.get(ActivitySessionsService);
    await moduleRef.get(getModelToken(ActivitySession.name)).init();
    await moduleRef.get(getModelToken(ActivitySessionAnswer.name)).init();
  });
  afterAll(async () => {
    await moduleRef.get<Connection>(getConnectionToken()).dropDatabase();
    await moduleRef.close();
  });
  beforeEach(async () => {
    const activity = await moduleRef.get(getModelToken(Activity.name)).create({
      title: 'Capitales',
      teacherId: new Types.ObjectId(TEACHER),
      contentType: 'pairs',
      content: [{ left: 'Perú', right: 'Lima' }, { left: 'Chile', right: 'Santiago' }],
      templateKey: 'match',
      settings: { timerSeconds: 0, shuffle: false },
    });
    activityId = activity._id.toString();
  });
  const create = async () => (await service.create(activityId, { mode: 'quiz', roundSeconds: 30 }, TEACHER)).sessionId;

  it('reutiliza la sesión en curso y crea otra cuando termina', async () => {
    const first = await create();
    expect(await create()).toBe(first);
    const { pin } = await service.findById(first);
    expect((await service.findByPin(pin))._id.toString()).toBe(first);
    await service.finish(first);
    expect(await service.findByPin(pin)).toBeNull();
    expect(await service.findActive(activityId, TEACHER)).toEqual({ sessionId: null });
    expect(await create()).not.toBe(first);
  });

  it('no deja abrir en vivo la actividad de otro docente', async () => {
    await expect(service.create(activityId, { mode: 'quiz', roundSeconds: 30 }, 'b'.repeat(24))).rejects.toThrow();
  });

  it('con transiciones simultáneas gana una sola', async () => {
    const id = await create();
    const opened = await Promise.all([1, 2, 3].map(() => service.openRound(id, 0)));
    expect(opened.filter(Boolean)).toHaveLength(1);
    expect(await service.openRound(id, 1)).toBeNull();
    const closed = await Promise.all([1, 2, 3].map(() => service.closeRound(id, 0)));
    expect(closed.filter(Boolean)).toHaveLength(1);
  });

  it('no duplica participantes ni respuestas, y una ronda interrumpida no suma', async () => {
    const id = await create();
    expect(await Promise.all([1, 2, 3].map(() => service.addParticipant(id, 'ana', 'Ana')))).toEqual([true, true, true]);
    await service.addParticipant(id, 'beto', 'Beto');
    const session = await service.openRound(id, 0);
    expect(session.participants).toHaveLength(2);

    const saved = await Promise.all(['Lima', 'Lima', 'Lima'].map((v) => service.saveAnswer(session, 'ana', [v])));
    expect(saved.filter(Boolean)).toHaveLength(1);
    await service.saveAnswer(session, 'beto', ['Santiago']);
    expect(await service.findAnswers(session)).toHaveLength(2);

    const ranking = await service.getRanking(await service.closeRound(id, 0));
    expect(ranking.map(({ userId, rank, correctAnswers }) => [userId, rank, correctAnswers])).toEqual([
      ['ana', 1, 1],
      ['beto', 2, 0],
    ]);
    expect(ranking[0].totalScore).toBeGreaterThan(1000);

    await service.saveAnswer(await service.openRound(id, 1), 'beto', ['Santiago']);
    const final = await service.getRanking(await service.finish(id));
    expect(final.find((row) => row.userId === 'beto').totalScore).toBe(0);
  });

  it('limita el cupo de la sala', async () => {
    const id = await create();
    for (let i = 0; i < 200; i++) await service.addParticipant(id, `u${i}`, 'x');
    expect(await service.addParticipant(id, 'u200', 'x')).toBe(false);
    expect(await service.addParticipant(id, 'u5', 'x')).toBe(true);
  });
});
