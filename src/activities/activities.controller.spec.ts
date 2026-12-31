import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Question } from '../questions/question.schema';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';
import { ActivitySharingService } from './activity-sharing.service';
import { ActivityPlay } from './schemas/activity-play.schema';
import { Activity } from './schemas/activity.schema';

const TEACHER_ID = 'a'.repeat(24);
const ACTIVITY_ID = 'b'.repeat(24);

/** HTTP real con los pipes y roles de producción; solo se simulan JWT y Mongo. */
describe('ActivitiesController', () => {
  let app: INestApplication;
  let url: string;
  let role: string;
  const exec = (value: unknown) => ({ exec: async () => value });
  const activityModel = {
    create: jest.fn(async (data) => data),
    findOne: jest.fn((_filter: any) => exec(null)),
    findOneAndUpdate: jest.fn((_filter: any) => exec(null)),
    deleteOne: jest.fn((_filter: any) => exec({ deletedCount: 0 })),
  };
  const questionModel = { find: jest.fn((_filter: any) => exec([])) };

  const valid = {
    title: ' Capitales ',
    contentType: 'pairs',
    content: [{ left: 'Perú', right: 'Lima', extra: 1 }],
    templateKey: 'match',
    settings: { timerSeconds: 60, shuffle: true },
  };
  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${url}/activities${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ActivitiesController],
      providers: [
        ActivitiesService,
        { provide: getModelToken(Activity.name), useValue: activityModel },
        ActivitySharingService,
        { provide: getModelToken(ActivityPlay.name), useValue: {} },
        { provide: getModelToken(Question.name), useValue: questionModel },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context) => {
          context.switchToHttp().getRequest().user = { userId: TEACHER_ID, roles: [role] };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0);
    url = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    role = 'TEACHER';
    jest.clearAllMocks();
  });
  afterAll(() => app.close());

  it('crea con el dueño del token y el contenido saneado', async () => {
    expect((await send('POST', '', valid)).status).toBe(201);
    const saved = activityModel.create.mock.calls[0][0];
    expect(saved.teacherId.toString()).toBe(TEACHER_ID);
    expect(saved.title).toBe('Capitales');
    expect(saved.content).toEqual([{ left: 'Perú', right: 'Lima' }]);
  });

  it.each([
    ['plantilla incompatible', { contentType: 'items', content: [{ text: 'a' }] }],
    ['contenido inválido', { content: [{ left: 'Perú' }] }],
    ['dueño inyectado', { teacherId: 'c'.repeat(24) }],
    ['configuración ausente', { settings: undefined }],
  ])('responde 400 ante %s', async (_name, over) => {
    expect((await send('POST', '', { ...valid, ...over })).status).toBe(400);
    expect(activityModel.create).not.toHaveBeenCalled();
  });

  it('un alumno no puede crear', async () => {
    role = 'STUDENT';
    expect((await send('POST', '', valid)).status).toBe(403);
  });

  it('leer, editar y borrar filtran por dueño y responden 404', async () => {
    expect((await send('GET', `/${ACTIVITY_ID}`)).status).toBe(404);
    expect((await send('PUT', `/${ACTIVITY_ID}`, valid)).status).toBe(404);
    expect((await send('DELETE', `/${ACTIVITY_ID}`)).status).toBe(404);
    for (const fn of [activityModel.findOne, activityModel.findOneAndUpdate, activityModel.deleteOne]) {
      expect(fn.mock.calls[0][0].teacherId.toString()).toBe(TEACHER_ID);
    }
    expect((await send('GET', '/no-es-un-id')).status).toBe(404);
  });

  it('importa solo preguntas propias', async () => {
    const res = await send('POST', '/import-questions', { questionIds: [ACTIVITY_ID], contentType: 'questions' });
    expect(await res.json()).toEqual({ content: [], skipped: [] });
    expect(questionModel.find.mock.calls[0][0].teacherId.toString()).toBe(TEACHER_ID);
  });
});
