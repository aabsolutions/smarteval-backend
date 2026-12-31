import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AddressInfo } from 'net';
import { Types } from 'mongoose';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ActivitiesModule } from './activities.module';
import { FINISHED_TTL_MS } from './activity-sharing.service';
import { ActivityPlay } from './schemas/activity-play.schema';
import { Activity } from './schemas/activity.schema';

/**
 * Contra un MongoDB real: índices, TTL y agregaciones no se pueden probar con
 * mocks. Se saltea si no se indica uno. Usa una base nueva y la borra al final.
 *
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test
 */
const uri = process.env.MONGODB_TEST_URI;
(uri ? describe : describe.skip)('Actividades compartidas (MongoDB real)', () => {
  const TEACHER = 'a'.repeat(24);
  const OTHER = 'b'.repeat(24);
  let app: INestApplication;
  let url: string;
  let plays: any;
  let activities: any;

  const call = async (method: string, path: string, body?: unknown, user?: string) => {
    const res = await fetch(url + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(user && { 'x-user': user }) },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const payload = {
    title: 'Capitales',
    contentType: 'pairs',
    content: [
      { left: 'Perú', right: 'Lima', sourceQuestionId: 'c'.repeat(24) },
      { left: 'Chile', right: 'Santiago' },
    ],
    templateKey: 'match',
    settings: { timerSeconds: 0, shuffle: true },
  };
  const createShared = async (over = {}, share = {}) => {
    const id = (await call('POST', '/activities', { ...payload, ...over }, TEACHER)).body._id;
    const res = await call('PUT', `/activities/${id}/share`, { enabled: true, showLeaderboard: true, ...share }, TEACHER);
    return { id, slug: res.body.share.slug as string };
  };
  const right = [{ ref: '0', values: ['Lima'] }, { ref: '1', values: ['Santiago'] }];
  const wrong = [{ ref: '0', values: ['Santiago'] }];
  const start = async (slug: string, nickname: string, secondsAgo = 5) => {
    const { body } = await call('POST', `/public/activities/${slug}/plays`, { nickname });
    await plays.updateOne({ _id: body.playId }, { startedAt: new Date(Date.now() - secondsAgo * 1000) });
    return body as { playId: string; token: string };
  };
  const play = async (slug: string, nickname: string, answers: unknown[], secondsAgo = 5) => {
    const { playId, token } = await start(slug, nickname, secondsAgo);
    return call('POST', `/public/plays/${playId}/finish`, { token, answers });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri, { dbName: `activities_test_${new Types.ObjectId()}` }),
        // Mismo límite global que app.module.ts
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        ActivitiesModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context) => {
          const req = context.switchToHttp().getRequest();
          req.user = { userId: req.headers['x-user'], roles: ['TEACHER'] };
          return !!req.headers['x-user'];
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    plays = app.get(getModelToken(ActivityPlay.name));
    activities = app.get(getModelToken(Activity.name));
    await Promise.all([plays.init(), activities.init()]);
  }, 30000);

  afterAll(async () => {
    await plays?.db.dropDatabase();
    await app?.close();
  });

  it('el link público no expone al docente ni el origen de las preguntas', async () => {
    const { slug } = await createShared();
    const { status, body } = await call('GET', `/public/activities/${slug}`);
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(['content', 'contentType', 'settings', 'showLeaderboard', 'templateKey', 'title']);
    expect(JSON.stringify(body)).not.toMatch(/teacherId|sourceQuestionId|_id/);
  });

  it('corrige en el servidor y arma el ranking con el mejor puntaje de cada apodo', async () => {
    const { id, slug } = await createShared();
    expect((await play(slug, 'Ana', wrong)).body).toMatchObject({ score: 0, maxScore: 2 });
    expect((await play(slug, 'ana', right, 20)).body.score).toBe(2);
    await play(slug, 'Beto', right, 8);
    await start(slug, 'SinTerminar');

    const { body } = await call('GET', `/public/activities/${slug}/leaderboard`);
    expect(body.map((row) => [row.nickname, row.score])).toEqual([['Beto', 2], ['ana', 2]]);
    expect(Object.keys(body[0]).sort()).toEqual(['durationMs', 'maxScore', 'nickname', 'score']);

    // Moderación: desaparecen todas las partidas de ese apodo.
    const results = (await call('GET', `/activities/${id}/plays`, undefined, TEACHER)).body;
    expect(results).toHaveLength(3);
    expect(results[0].tokenHash).toBeUndefined();
    const ana = results.find((r) => r.nickname === 'ana');
    expect((await call('DELETE', `/activities/${id}/plays/${ana._id}`, undefined, OTHER)).status).toBe(404);
    expect((await call('DELETE', `/activities/${id}/plays/${ana._id}`, undefined, TEACHER)).status).toBe(200);
    expect((await call('GET', `/public/activities/${slug}/leaderboard`)).body.map((r) => r.nickname)).toEqual(['Beto']);
  });

  it('el token sirve una sola vez, incluso con envíos simultáneos', async () => {
    const { slug } = await createShared();
    const { playId, token } = await start(slug, 'Ana');
    const finish = (t: string) => call('POST', `/public/plays/${playId}/finish`, { token: t, answers: right });
    expect((await finish('0'.repeat(64))).status).toBe(404);
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => finish(token)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 404)).toHaveLength(7);
  });

  it('revocar mata el link para siempre y volver a compartir genera otro', async () => {
    const { id, slug } = await createShared();
    const inProgress = await start(slug, 'Ana');
    await call('PUT', `/activities/${id}/share`, { enabled: false, showLeaderboard: true }, TEACHER);
    expect((await call('GET', `/public/activities/${slug}`)).status).toBe(404);
    expect((await call('GET', `/public/activities/${slug}/leaderboard`)).status).toBe(404);
    expect((await call('POST', `/public/activities/${slug}/plays`, { nickname: 'Ana' })).status).toBe(404);
    expect((await call('POST', `/public/plays/${inProgress.playId}/finish`, { token: inProgress.token, answers: right })).status).toBe(404);

    const again = await call('PUT', `/activities/${id}/share`, { enabled: true, showLeaderboard: true }, TEACHER);
    expect(again.body.share.slug).not.toBe(slug);
    expect((await call('PUT', `/activities/${id}/share`, { enabled: true, showLeaderboard: true }, OTHER)).status).toBe(404);
  });

  it('respeta el vencimiento y conserva el link al editar', async () => {
    const { id, slug } = await createShared({}, { expiresAt: new Date(Date.now() + 60000).toISOString() });
    expect((await call('PUT', `/activities/${id}`, { ...payload, title: 'Otro' }, TEACHER)).status).toBe(200);
    expect((await call('GET', `/public/activities/${slug}`)).body.title).toBe('Otro');
    await activities.updateOne({ _id: id }, { 'share.expiresAt': new Date(Date.now() - 1000) });
    expect((await call('GET', `/public/activities/${slug}`)).status).toBe(404);
    const past = { enabled: true, showLeaderboard: true, expiresAt: '2020-01-01T00:00:00Z' };
    expect((await call('PUT', `/activities/${id}/share`, past, TEACHER)).status).toBe(400);
  });

  it('no mezcla puntajes de versiones distintas del contenido', async () => {
    const { id, slug } = await createShared();
    await play(slug, 'Ana', right);
    const inProgress = await start(slug, 'Beto');
    await call('PUT', `/activities/${id}`, { ...payload, content: [...payload.content, { left: 'Ecuador', right: 'Quito' }] }, TEACHER);
    expect((await call('POST', `/public/plays/${inProgress.playId}/finish`, { token: inProgress.token, answers: right })).status).toBe(409);
    expect((await call('GET', `/public/activities/${slug}/leaderboard`)).body).toEqual([]);
  });

  it('rechaza datos inválidos, ranking oculto y juegos sin puntaje', async () => {
    const { slug } = await createShared({}, { showLeaderboard: false });
    expect((await call('GET', `/public/activities/${slug}/leaderboard`)).status).toBe(404);
    expect((await call('POST', `/public/activities/${slug}/plays`, { nickname: { $gt: '' } })).status).toBe(400);
    expect((await call('POST', `/public/activities/${slug}/plays`, { nickname: '<script>' })).status).toBe(400);
    const { playId, token } = await start(slug, 'Ana');
    const cheat = { token, answers: right, score: 999 };
    expect((await call('POST', `/public/plays/${playId}/finish`, cheat)).status).toBe(400);
    const wheel = await createShared({ templateKey: 'wheel' });
    expect((await call('POST', `/public/activities/${wheel.slug}/plays`, { nickname: 'Ana' })).status).toBe(400);
  });

  it('dos aulas detrás de la misma IP juegan sin chocar con el límite', async () => {
    const { slug } = await createShared();
    const results = await Promise.all(
      Array.from({ length: 80 }, async (_, i) => {
        const page = await call('GET', `/public/activities/${slug}`);
        const finished = await play(slug, `Alumno ${i}`, right);
        const again = await play(slug, `Alumno ${i}`, right);
        const board = await call('GET', `/public/activities/${slug}/leaderboard`);
        return [page.status, finished.status, again.status, board.status];
      }),
    );
    expect(new Set(results.flat())).toEqual(new Set([200]));
  }, 30000);

  it('configura borrado automático y limpia las partidas al borrar la actividad', async () => {
    const { id, slug } = await createShared();
    await play(slug, 'Ana', right);
    // ObjectId explícito: con un string no matchea y el conteo final daría 0 siempre.
    const activityId = new Types.ObjectId(id as string);
    const stored = await plays.findOne({ activityId });
    expect(Math.abs(stored.expiresAt - Date.now() - FINISHED_TTL_MS)).toBeLessThan(10000);
    expect(stored.tokenHash).toBeUndefined();
    expect((await plays.collection.indexes()).some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0)).toBe(true);

    expect((await call('DELETE', `/activities/${id}`, undefined, TEACHER)).status).toBe(200);
    expect(await plays.countDocuments({ activityId })).toBe(0);
  });
});
