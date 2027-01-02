import { Logger, OnModuleDestroy, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { UsersService } from '../../users/users.service';
import { ActivitySession } from './activity-session.schema';
import { ActivitySessionsService } from './activity-sessions.service';
import { isValidAnswer } from './live-rounds';
import { GRACE_MS, privateState, publicState, roundEndsAt } from './session-view';
import { JoinByPinDto, SessionIdDto, SubmitAnswerDto } from './session.dto';

type ErrorCode = 'AUTH_REQUIRED' | 'PIN_INVALID' | 'NOT_ALLOWED' | 'ROUND_CLOSED' | 'VALIDATION' | 'INTERNAL';

interface SocketData {
  userId: string;
  name: string;
  sessionId?: string;
  role?: 'teacher' | 'student';
}

/** El ValidationPipe global no cubre los handlers de WebSocket. */
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

/**
 * Partidas en vivo por rondas.
 *
 *   act:{id}              todos     → session:state (publicState: sin soluciones hasta el cierre)
 *   act:{id}:teacher      el dueño  → session:roster
 *   act:{id}:user:{user}  un alumno → session:me
 *
 * Los timers viven en memoria: supone una sola instancia de backend. Si se
 * reinicia, el primero que vuelve a la sala repone el timer de la ronda.
 */
@WebSocketGateway({
  namespace: '/activity',
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') ?? ['http://localhost:4200'],
    credentials: true,
  },
})
export class ActivitySessionsGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  @WebSocketServer()
  private server: Server;

  private readonly logger = new Logger(ActivitySessionsGateway.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private jwtService: JwtService,
    private usersService: UsersService,
    private sessions: ActivitySessionsService,
  ) {}

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }

  handleConnection(client: Socket) {
    try {
      const payload = this.jwtService.verify(client.handshake.auth?.token);
      client.data = { userId: payload.sub, name: payload.name || payload.username } as SocketData;
    } catch {
      this.fail(client, 'AUTH_REQUIRED', 'Sesión no válida o expirada');
      setTimeout(() => client.disconnect(), 100);
    }
  }

  async handleDisconnect(client: Socket) {
    const { sessionId, role } = client.data as SocketData;
    if (!sessionId || role !== 'student') return;
    try {
      await this.sendRoster(sessionId);
      // Si solo faltaba responder el que se fue, no hay a quién esperar.
      await this.closeIfAllAnswered(sessionId);
    } catch (err: any) {
      this.logger.error(`disconnect: ${err?.message}`, err?.stack);
    }
  }

  // ═══ DOCENTE ═══

  /** Sirve para abrir y para reconectar: siempre responde el estado completo. */
  @SubscribeMessage('teacher:open')
  onOpen(client: Socket, payload: unknown) {
    return this.handle(client, SessionIdDto, payload, async ({ sessionId }) => {
      const session = await this.ownSession(client, sessionId);
      if (!session) return;
      await this.enter(client, sessionId, 'teacher');
      await this.sendStateTo(client, session);
      await this.sendRoster(sessionId);
      this.ensureTimer(session);
    });
  }

  /** Comienza, pasa a la ronda siguiente o, después de la última, termina. */
  @SubscribeMessage('teacher:advance')
  onAdvance(client: Socket, payload: unknown) {
    return this.handle(client, SessionIdDto, payload, async ({ sessionId }) => {
      const session = await this.ownSession(client, sessionId);
      if (!session || (session.status !== 'lobby' && session.status !== 'reveal')) return;
      const next = session.currentRound + 1;
      if (next >= session.rounds.length) return this.finish(sessionId);
      const opened = await this.sessions.openRound(sessionId, next);
      if (!opened) return;
      this.ensureTimer(opened);
      await this.broadcast(opened);
    });
  }

  @SubscribeMessage('teacher:close-round')
  onCloseRound(client: Socket, payload: unknown) {
    return this.handle(client, SessionIdDto, payload, async ({ sessionId }) => {
      const session = await this.ownSession(client, sessionId);
      if (session?.status === 'question') await this.closeRound(sessionId, session.currentRound);
    });
  }

  @SubscribeMessage('teacher:finish')
  onFinish(client: Socket, payload: unknown) {
    return this.handle(client, SessionIdDto, payload, async ({ sessionId }) => {
      if (await this.ownSession(client, sessionId)) await this.finish(sessionId);
    });
  }

  // ═══ ALUMNO ═══

  @SubscribeMessage('student:join')
  onJoin(client: Socket, payload: unknown) {
    return this.handle(client, JoinByPinDto, payload, async ({ pin }) => {
      const session = await this.sessions.findByPin(pin);
      if (!session) return this.fail(client, 'PIN_INVALID', 'El PIN no corresponde a ninguna partida abierta');

      const data = client.data as SocketData;
      const user = await this.usersService.findById(data.userId);
      const name = user?.name?.trim() || data.name;
      const sessionId = session._id.toString();
      if (!(await this.sessions.addParticipant(sessionId, data.userId, name))) {
        return this.fail(client, 'NOT_ALLOWED', 'La sala está llena');
      }
      await this.enterAsStudent(client, sessionId);
    });
  }

  /** Solo vuelve quien ya había entrado con el PIN: conocer el id no alcanza. */
  @SubscribeMessage('student:rejoin')
  onRejoin(client: Socket, payload: unknown) {
    return this.handle(client, SessionIdDto, payload, async ({ sessionId }) => {
      const session = await this.sessions.findById(sessionId);
      const { userId } = client.data as SocketData;
      if (!session?.participants.some((participant) => participant.userId === userId)) {
        return this.fail(client, 'NOT_ALLOWED', 'No estás en esta partida');
      }
      await this.enterAsStudent(client, sessionId);
    });
  }

  @SubscribeMessage('student:answer')
  onAnswer(client: Socket, payload: unknown) {
    return this.handle(client, SubmitAnswerDto, payload, async ({ sessionId, roundIndex, values }) => {
      const data = client.data as SocketData;
      if (data.sessionId !== sessionId || data.role !== 'student') {
        return this.fail(client, 'NOT_ALLOWED', 'No estás en esta partida');
      }
      const session = await this.sessions.findById(sessionId);
      if (
        session?.status !== 'question' ||
        session.currentRound !== roundIndex ||
        Date.now() > roundEndsAt(session) + GRACE_MS
      ) {
        return this.fail(client, 'ROUND_CLOSED', 'La ronda ya cerró');
      }
      if (!isValidAnswer(session.rounds[roundIndex], values)) {
        return this.fail(client, 'VALIDATION', 'La respuesta no corresponde a esta ronda');
      }

      const isFirst = await this.sessions.saveAnswer(session, data.userId, values);
      // Si ya había respondido (otra pestaña, un reenvío), se le muestra la que quedó.
      const answers = isFirst ? [] : await this.sessions.findAnswers(session);
      const saved = answers.find((answer) => answer.userId === data.userId)?.values ?? values;
      this.server.to(this.userRoom(sessionId, data.userId)).emit('session:me', { roundIndex, values: saved });
      if (!isFirst) return;
      await this.sendRoster(sessionId);
      await this.closeIfAllAnswered(sessionId);
    });
  }

  // ═══ RONDAS ═══

  private ensureTimer(session: ActivitySession) {
    const sessionId = session._id.toString();
    if (session.status !== 'question' || this.timers.has(sessionId)) return;
    const { currentRound } = session;
    const delay = Math.max(0, roundEndsAt(session) + GRACE_MS - Date.now());
    this.timers.set(
      sessionId,
      setTimeout(() => {
        // Antes de cerrar: si la base falla, el próximo que entre puede reponerlo.
        this.timers.delete(sessionId);
        this.closeRound(sessionId, currentRound).catch((err) =>
          this.logger.error(`timer: ${err?.message}`, err?.stack),
        );
      }, delay),
    );
  }

  private clearTimer(sessionId: string) {
    clearTimeout(this.timers.get(sessionId));
    this.timers.delete(sessionId);
  }

  private async closeRound(sessionId: string, roundIndex: number) {
    const closed = await this.sessions.closeRound(sessionId, roundIndex);
    if (!closed) return;
    this.clearTimer(sessionId);
    await this.broadcast(closed);
  }

  private async finish(sessionId: string) {
    const finished = await this.sessions.finish(sessionId);
    if (!finished) return;
    this.clearTimer(sessionId);
    await this.broadcast(finished);
  }

  private async closeIfAllAnswered(sessionId: string) {
    const session = await this.sessions.findById(sessionId);
    if (session?.status !== 'question') return;
    const [online, answers] = await Promise.all([this.onlineStudents(sessionId), this.sessions.findAnswers(session)]);
    const answered = new Set(answers.map((answer) => answer.userId));
    if (online.size > 0 && [...online].every((userId) => answered.has(userId))) {
      await this.closeRound(sessionId, session.currentRound);
    }
  }

  // ═══ ENVÍOS ═══

  private async broadcast(session: ActivitySession) {
    const sessionId = session._id.toString();
    const { state, meOf } = await this.view(session);
    this.server.to(this.room(sessionId)).emit('session:state', state);
    for (const userId of await this.onlineStudents(sessionId)) {
      this.server.to(this.userRoom(sessionId, userId)).emit('session:me', meOf(userId));
    }
    await this.sendRoster(sessionId);
  }

  private async sendStateTo(client: Socket, session: ActivitySession) {
    const { state, meOf } = await this.view(session);
    client.emit('session:state', state);
    const { role, userId } = client.data as SocketData;
    if (role === 'student') client.emit('session:me', meOf(userId));
  }

  private async view(session: ActivitySession) {
    const hasRanking = session.status === 'reveal' || session.status === 'finished';
    const [answers, ranking] = await Promise.all([
      session.currentRound >= 0 ? this.sessions.findAnswers(session) : [],
      hasRanking ? this.sessions.getRanking(session) : [],
    ]);
    return {
      state: publicState(session, answers, ranking),
      meOf: (userId: string) => privateState(session, userId, answers, ranking),
    };
  }

  private async sendRoster(sessionId: string) {
    const session = await this.sessions.findById(sessionId);
    if (!session) return;
    const [online, answers] = await Promise.all([
      this.onlineStudents(sessionId),
      session.currentRound >= 0 ? this.sessions.findAnswers(session) : [],
    ]);
    const answered = new Set(answers.map((answer) => answer.userId));
    this.server.to(this.teacherRoom(sessionId)).emit('session:roster', {
      pin: session.pin,
      participants: session.participants.map(({ userId, name }) => ({
        userId,
        name,
        online: online.has(userId),
        answered: answered.has(userId),
      })),
    });
  }

  // ═══ SALAS Y ACCESO ═══

  private room = (sessionId: string) => `act:${sessionId}`;
  private teacherRoom = (sessionId: string) => `act:${sessionId}:teacher`;
  private userRoom = (sessionId: string, userId: string) => `act:${sessionId}:user:${userId}`;

  private async onlineStudents(sessionId: string): Promise<Set<string>> {
    const sockets = await this.server.in(this.room(sessionId)).fetchSockets();
    return new Set(
      sockets
        .map((socket) => socket.data as SocketData)
        .filter((data) => data.role === 'student')
        .map((data) => data.userId),
    );
  }

  private async enter(client: Socket, sessionId: string, role: SocketData['role']) {
    const data = client.data as SocketData;
    if (data.sessionId) {
      await client.leave(this.room(data.sessionId));
      await client.leave(this.teacherRoom(data.sessionId));
      await client.leave(this.userRoom(data.sessionId, data.userId));
    }
    data.sessionId = sessionId;
    data.role = role;
    await client.join([
      this.room(sessionId),
      role === 'teacher' ? this.teacherRoom(sessionId) : this.userRoom(sessionId, data.userId),
    ]);
  }

  private async enterAsStudent(client: Socket, sessionId: string) {
    await this.enter(client, sessionId, 'student');
    // Se lee después de entrar: si la ronda cambió en el medio, no queda con el estado viejo.
    const session = await this.sessions.findById(sessionId);
    if (!session) return;
    await this.sendStateTo(client, session);
    await this.sendRoster(sessionId);
    this.ensureTimer(session);
  }

  private async ownSession(client: Socket, sessionId: string): Promise<ActivitySession | null> {
    const session = await this.sessions.findById(sessionId);
    if (session && session.teacherId.toString() === (client.data as SocketData).userId) return session;
    this.fail(client, 'NOT_ALLOWED', 'Partida no encontrada');
    return null;
  }

  private async handle<T extends object>(
    client: Socket,
    dto: new () => T,
    payload: unknown,
    action: (data: T) => Promise<unknown>,
  ): Promise<void> {
    if (!(client.data as SocketData)?.userId) {
      return this.fail(client, 'AUTH_REQUIRED', 'Sesión no válida o expirada');
    }
    let data: T;
    try {
      data = await pipe.transform(payload ?? {}, { type: 'body', metatype: dto });
    } catch (err: any) {
      const detail = err?.response?.message;
      return this.fail(client, 'VALIDATION', (Array.isArray(detail) ? detail[0] : detail) ?? 'Datos inválidos');
    }
    try {
      await action(data);
    } catch (err: any) {
      this.logger.error(err?.message, err?.stack);
      this.fail(client, 'INTERNAL', 'Error interno, intentá de nuevo');
    }
  }

  private fail(client: Socket, code: ErrorCode, message: string): void {
    client.emit('session:error', { code, message });
  }
}
