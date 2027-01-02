import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import { generateRanking } from '../../live-quizzes/live-quiz-scoring.util';
import { UsersService } from '../../users/users.service';
import { ActivitySessionsGateway } from './activity-sessions.gateway';
import { ActivitySessionsService } from './activity-sessions.service';
import { buildLiveRounds, isCorrectAnswer } from './live-rounds';

const ID = 'a'.repeat(24);
const PIN = '123456';

/** Las mismas transiciones que el servicio, en memoria. Las reales se prueban en el spec de integración. */
class MemorySessions {
  session: any;
  answers: any[] = [];

  constructor(roundSeconds: number) {
    this.session = {
      _id: ID,
      teacherId: 'profe',
      title: 'Capitales',
      pin: PIN,
      status: 'lobby',
      roundSeconds,
      currentRound: -1,
      closedRounds: 0,
      participants: [],
      rounds: buildLiveRounds(
        'quiz',
        'pairs',
        [{ left: 'Perú', right: 'Lima' }, { left: 'Chile', right: 'Santiago' }],
        false,
      ),
    };
  }
  private copy = () => structuredClone(this.session);
  private change(allowed: boolean, changes: object) {
    if (!allowed) return null;
    Object.assign(this.session, changes);
    return this.copy();
  }
  async findById(id: string) { return id === ID ? this.copy() : null; }
  async findByPin(pin: string) { return pin === PIN && this.session.status !== 'finished' ? this.copy() : null; }
  async addParticipant(_id: string, userId: string, name: string) {
    if (!this.session.participants.some((p) => p.userId === userId)) this.session.participants.push({ userId, name });
    return true;
  }
  async openRound(_id: string, i: number) {
    const { status, currentRound } = this.session;
    return this.change(['lobby', 'reveal'].includes(status) && currentRound === i - 1, {
      status: 'question', currentRound: i, roundStartedAt: new Date(),
    });
  }
  async closeRound(_id: string, i: number) {
    const { status, currentRound } = this.session;
    return this.change(status === 'question' && currentRound === i, { status: 'reveal', closedRounds: i + 1 });
  }
  async finish() { return this.change(this.session.status !== 'finished', { status: 'finished' }); }
  async saveAnswer(session: any, userId: string, values: string[]) {
    const roundIndex = session.currentRound;
    if (this.answers.some((a) => a.userId === userId && a.roundIndex === roundIndex)) return false;
    const correct = isCorrectAnswer(session.rounds[roundIndex], values);
    this.answers.push({ roundIndex, userId, values, correct, points: correct ? 1000 : 0, responseMs: 1 });
    return true;
  }
  async findAnswers(session: any) { return this.answers.filter((a) => a.roundIndex === session.currentRound); }
  async getRanking(session: any) {
    return generateRanking(session.participants.map(({ userId, name }) => {
      const own = this.answers.filter((a) => a.userId === userId && a.roundIndex < session.closedRounds);
      const totalScore = own.reduce((sum, a) => sum + a.points, 0);
      return { userId, name, totalScore, correctAnswers: totalScore / 1000, totalResponseTimeMs: own.length };
    }));
  }
}

/** Sockets reales: las salas son justamente lo que hay que probar. */
describe('ActivitySessionsGateway', () => {
  let app: INestApplication;
  let store: MemorySessions;
  let clients: Client[];

  interface Client {
    socket: Socket;
    log: { event: string; data: any }[];
    /** Resuelve con el primer evento que cumpla, aunque ya haya llegado. */
    until: (event: string, matches?: (data: any) => boolean) => Promise<any>;
  }

  const start = async (roundSeconds = 30) => {
    store = new MemorySessions(roundSeconds);
    const moduleRef = await Test.createTestingModule({
      providers: [
        ActivitySessionsGateway,
        { provide: ActivitySessionsService, useValue: store },
        {
          provide: JwtService,
          useValue: {
            verify: (token: string) => {
              if (!token) throw new Error('sin token');
              return { sub: token, username: token };
            },
          },
        },
        { provide: UsersService, useValue: { findById: async (id: string) => ({ name: `Nombre ${id}` }) } },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.useWebSocketAdapter(new IoAdapter(app));
    await app.listen(0);
  };

  const connect = (userId: string): Client => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://localhost:${port}/activity`, {
      auth: { token: userId },
      transports: ['websocket'],
      forceNew: true,
    });
    const log: Client['log'] = [];
    socket.onAny((event, data) => log.push({ event, data }));
    const until: Client['until'] = async (event, matches = () => true) => {
      for (const limit = Date.now() + 3000; Date.now() < limit; ) {
        const found = log.find((entry) => entry.event === event && matches(entry.data));
        if (found) return found.data;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw new Error(`No llegó ${event}. Recibido: ${JSON.stringify(log)}`);
    };
    const client = { socket, log, until };
    clients.push(client);
    return client;
  };

  const openAsTeacher = async () => {
    const teacher = connect('profe');
    teacher.socket.emit('teacher:open', { sessionId: ID });
    await teacher.until('session:state');
    return teacher;
  };
  const join = async (userId: string) => {
    const student = connect(userId);
    student.socket.emit('student:join', { pin: PIN });
    await student.until('session:state');
    return student;
  };
  const inRound = (i: number) => (s: any) => s.status === 'question' && s.roundIndex === i;
  const reveal = (i: number) => (s: any) => s.status === 'reveal' && s.roundIndex === i;
  const answer = (client: Client, roundIndex: number, value: string) =>
    client.socket.emit('student:answer', { sessionId: ID, roundIndex, values: [value] });

  beforeEach(() => (clients = []));
  afterEach(async () => {
    clients.forEach(({ socket }) => socket.disconnect());
    await app.close();
  });

  it('nadie recibe la solución antes del cierre, ni siquiera quien ya respondió', async () => {
    await start();
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    const beto = await join('beto');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await beto.until('session:state', inRound(0));
    answer(ana, 0, 'Lima');
    await ana.until('session:me', (me) => me.values?.[0] === 'Lima');
    await teacher.until('session:roster', (r) => r.participants.some((p) => p.answered));

    for (const { log } of [teacher, ana, beto]) {
      const sent = JSON.stringify(log);
      ['"correct"', 'answerText', 'correctCount', '"points"'].forEach((key) => expect(sent).not.toContain(key));
      expect(log.every(({ event, data }) => event !== 'session:state' || data.reveal === null)).toBe(true);
    }
    // Lo que respondió otro tampoco circula, ni el PIN o la lista de alumnos.
    expect(beto.log.some(({ data }) => data.values)).toBe(false);
    expect(beto.log.some(({ event }) => event === 'session:roster')).toBe(false);

    teacher.socket.emit('teacher:close-round', { sessionId: ID });
    expect((await beto.until('session:state', reveal(0))).reveal).toMatchObject({ correct: ['Lima'], answeredCount: 1 });
  });

  it('cierra sola cuando responden todos y termina con el podio', async () => {
    await start();
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    const beto = await join('beto');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', inRound(0));
    await beto.until('session:state', inRound(0));
    answer(ana, 0, 'Lima');
    answer(beto, 0, 'Santiago');
    await teacher.until('session:state', reveal(0));
    expect(await ana.until('session:me', (me) => me.rank)).toMatchObject({ correct: true, points: 1000, rank: 1 });
    expect(await beto.until('session:me', (me) => me.rank)).toMatchObject({ correct: false, points: 0, rank: 2 });

    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', inRound(1));
    teacher.socket.emit('teacher:close-round', { sessionId: ID });
    await teacher.until('session:state', reveal(1));
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    const final = await beto.until('session:state', (s) => s.status === 'finished');
    expect(final.ranking).toEqual([
      { rank: 1, name: 'Nombre ana', score: 1000 },
      { rank: 2, name: 'Nombre beto', score: 0 },
    ]);
  });

  it('cierra por tiempo y rechaza la respuesta tardía', async () => {
    await start(1);
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', reveal(0));
    answer(ana, 0, 'Lima');
    expect((await ana.until('session:error')).code).toBe('ROUND_CLOSED');
  });

  it('un doble clic en avanzar no saltea una ronda', async () => {
    await start();
    const teacher = await openAsTeacher();
    await join('ana');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await teacher.until('session:state', inRound(0));
    teacher.socket.emit('teacher:close-round', { sessionId: ID });
    await teacher.until('session:state', reveal(0));
    expect(store.session.currentRound).toBe(0);
  });

  it('vale la primera respuesta', async () => {
    await start();
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    await join('beto');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', inRound(0));
    answer(ana, 0, 'Santiago');
    await ana.until('session:me', (me) => me.values);
    ana.log.length = 0;
    answer(ana, 0, 'Lima');
    expect((await ana.until('session:me')).values).toEqual(['Santiago']);
  });

  it('al reconectar en medio de una ronda recupera la consigna y su respuesta', async () => {
    await start();
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    await join('beto');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', inRound(0));
    answer(ana, 0, 'Lima');
    await ana.until('session:me', (me) => me.values);
    ana.socket.disconnect();
    await teacher.until('session:roster', (r) => r.participants.some((p) => p.userId === 'ana' && !p.online));

    const back = connect('ana');
    back.socket.emit('student:rejoin', { sessionId: ID });
    const state = await back.until('session:state');
    expect(state).toMatchObject({ status: 'question', roundIndex: 0, reveal: null });
    expect(state.remainingMs).toBeGreaterThan(0);
    expect(await back.until('session:me')).toEqual({ roundIndex: 0, values: ['Lima'] });
  });

  it('si se va el único que faltaba responder, la ronda cierra', async () => {
    await start();
    const teacher = await openAsTeacher();
    const ana = await join('ana');
    const beto = await join('beto');
    teacher.socket.emit('teacher:advance', { sessionId: ID });
    await ana.until('session:state', inRound(0));
    answer(ana, 0, 'Lima');
    await ana.until('session:me', (me) => me.values);
    beto.socket.disconnect();
    await ana.until('session:state', reveal(0));
  });

  it('rechaza a quien no es el dueño, no entró con PIN o no tiene sesión', async () => {
    await start();
    await openAsTeacher();
    const ana = await join('ana');
    ana.socket.emit('teacher:advance', { sessionId: ID });
    expect((await ana.until('session:error')).code).toBe('NOT_ALLOWED');
    expect(store.session.status).toBe('lobby');

    const intruder = connect('otro');
    intruder.socket.emit('student:rejoin', { sessionId: ID });
    expect((await intruder.until('session:error')).code).toBe('NOT_ALLOWED');
    intruder.log.length = 0;
    intruder.socket.emit('student:join', { pin: '000000' });
    expect((await intruder.until('session:error')).code).toBe('PIN_INVALID');
    intruder.log.length = 0;
    intruder.socket.emit('student:join', { pin: { $ne: null } });
    expect((await intruder.until('session:error')).code).toBe('VALIDATION');

    expect((await connect('').until('session:error')).code).toBe('AUTH_REQUIRED');
  });
});
