import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { UsersService } from '../users/users.service';
import { WordCloudsService } from './word-clouds.service';
import { WordCloudSession, WordCloudStatus } from './schemas/word-cloud.schema';
import {
  buildPublicCloud,
  buildTeacherCloud,
  buildWordDetails,
  resolveAppearance,
} from './word-cloud-aggregation.util';
import {
  JoinByPinDto,
  RemoveEntryDto,
  SessionIdDto,
  SubmitEntryDto,
  UpdateAppearanceWsDto,
  WordDetailsDto,
} from './dto/ws-events.dto';
import {
  APPEARANCE_MIN_INTERVAL_MS,
  MAX_EDITS_PER_SESSION,
  SUBMIT_MIN_INTERVAL_MS,
} from './word-cloud.constants';

interface UserSocketData {
  userId: string;
  username: string;
  roles: any[];
  name: string;
}

interface SocketSession {
  sessionId: string;
  role: 'teacher' | 'student';
}

type ErrorCode =
  | 'AUTH_REQUIRED'
  | 'PIN_INVALID'
  | 'SESSION_CLOSED'
  | 'NOT_PARTICIPANT'
  | 'NOT_AUTHORIZED'
  | 'RATE_LIMITED'
  | 'MAX_WORDS_REACHED'
  | 'VALIDATION'
  | 'INTERNAL';

/**
 * El ValidationPipe global de main.ts NO alcanza a los handlers de WebSocket.
 * Este se aplica a mano por handler; en WS un fallo tira WsException, que mata
 * el socket, así que todo handler lo envuelve en try/catch y responde wc:error.
 */
const wsValidationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

@WebSocketGateway({
  namespace: '/word-cloud',
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') ?? ['http://localhost:4200'],
    credentials: true,
  },
})
export class WordCloudGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private connectedUsers = new Map<string, UserSocketData>();
  /** socketId → sesión/rol. Live Quiz no lo tiene y por eso no puede limpiar presencia. */
  private socketSessions = new Map<string, SocketSession>();
  private submitThrottle = new Map<string, { last: number; count: number }>();
  private appearanceThrottle = new Map<string, number>();

  constructor(
    private jwtService: JwtService,
    private wordCloudsService: WordCloudsService,
    private usersService: UsersService,
  ) {}

  // ═══════════════════════ ROOMS ═══════════════════════
  //
  // wc:${id}          → todos (alumnos + docente) — payloads PÚBLICOS
  // wc:${id}:teacher  → solo el dueño            — payloads con explicaciones
  //
  // El ÚNICO lugar que ejecuta join a la room de docente es joinTeacherRooms(),
  // y solo se llama después de validar ownership. Ningún handler iniciado por un
  // alumno puede llegar ahí.

  /**
   * Sockets presentes en una room.
   *
   * OJO con `this.server`: en un gateway con `namespace`, Nest inyecta el
   * NAMESPACE, no el Server. Y en un Namespace, `.sockets` es un `Map` de
   * sockets — no un servidor. `this.server.sockets.adapter` era entonces
   * `undefined` y la presencia daba 0 para siempre. El adapter cuelga
   * directamente del namespace; el fallback cubre la forma de Server por si
   * alguien saca el namespace del decorador.
   */
  private roomSockets(room: string): Set<string> | undefined {
    const server = this.server as any;
    const adapter = server?.adapter ?? server?.sockets?.adapter;
    return adapter?.rooms?.get(room);
  }

  private publicRoom(sessionId: string): string {
    return `wc:${sessionId}`;
  }

  private teacherRoom(sessionId: string): string {
    return `wc:${sessionId}:teacher`;
  }

  // ═══════════════════════ CONEXIÓN ═══════════════════════

  private getUser(client: Socket): UserSocketData | undefined {
    let user = this.connectedUsers.get(client.id);
    if (!user) {
      try {
        const token = client.handshake.auth?.token;
        if (!token) return undefined;
        const payload = this.jwtService.verify(token);
        user = {
          userId: payload.sub,
          username: payload.username,
          roles: payload.roles,
          name: payload.name || payload.username,
        };
        this.connectedUsers.set(client.id, user);
      } catch {
        return undefined;
      }
    }
    return user;
  }

  async handleConnection(client: Socket) {
    const user = this.getUser(client);
    if (!user) {
      this.emitError(client, 'Token requerido o inválido', 'AUTH_REQUIRED');
      setTimeout(() => client.disconnect(), 100);
    }
  }

  handleDisconnect(client: Socket) {
    const socketSession = this.socketSessions.get(client.id);
    this.socketSessions.delete(client.id);
    this.connectedUsers.delete(client.id);

    if (socketSession) {
      // Presencia efímera: no toca la DB, solo recuenta sockets vivos en la room
      void this.emitPresence(socketSession.sessionId);
    }
  }

  private emitError(client: Socket, message: string, code: ErrorCode) {
    client.emit('wc:error', { message, code });
  }

  /**
   * Valida el payload contra su DTO. Devuelve null y ya emitió wc:error si falla:
   * sin esto, la WsException del pipe cierra el socket del alumno de cuajo.
   */
  private async validate<T>(client: Socket, dto: new () => T, payload: any): Promise<T | null> {
    try {
      return (await wsValidationPipe.transform(payload ?? {}, {
        type: 'body',
        metatype: dto as any,
      })) as T;
    } catch (err: any) {
      const detail = err?.response?.message ?? err?.message ?? 'Datos inválidos';
      this.emitError(client, Array.isArray(detail) ? detail[0] : detail, 'VALIDATION');
      return null;
    }
  }

  /** Carga la sesión y verifica que el socket sea el docente dueño. */
  private async getAuthorizedSession(
    client: Socket,
    sessionId: string,
  ): Promise<WordCloudSession | null> {
    const user = this.getUser(client);
    if (!user) {
      this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
      return null;
    }

    const session = await this.wordCloudsService.findRaw(sessionId).catch(() => null);
    if (!session || session.teacherId.toString() !== user.userId) {
      this.emitError(client, 'Nube no encontrada o no autorizada', 'NOT_AUTHORIZED');
      return null;
    }
    return session;
  }

  private joinTeacherRooms(client: Socket, sessionId: string) {
    client.join(this.publicRoom(sessionId));
    client.join(this.teacherRoom(sessionId));
    this.socketSessions.set(client.id, { sessionId, role: 'teacher' });
  }

  // ═══════════════════════ BROADCAST ═══════════════════════

  /**
   * Un emit público y otro de docente, cada uno con su OBJETO PROPIO.
   * Nunca derivar uno del otro ni pasar el mismo objeto a los dos emits: una
   * property compartida por mutación es exactamente cómo se filtra una explicación.
   */
  private broadcastCloud(session: WordCloudSession) {
    const sessionId = session._id.toString();
    this.server.to(this.publicRoom(sessionId)).emit('cloud:update', buildPublicCloud(session));
    this.server
      .to(this.teacherRoom(sessionId))
      .emit('cloud:update-teacher', buildTeacherCloud(session));
  }

  private async emitPresence(sessionId: string) {
    try {
      // Solo alumnos: el docente también está en la room pública y contarlo
      // haría decir "1 en línea" con el aula vacía.
      const sockets = this.roomSockets(this.publicRoom(sessionId));
      let onlineCount = 0;
      sockets?.forEach((socketId) => {
        if (this.socketSessions.get(socketId)?.role === 'student') onlineCount++;
      });
      const session = await this.wordCloudsService.findRaw(sessionId).catch(() => null);
      this.server.to(this.publicRoom(sessionId)).emit('session:presence', {
        onlineCount,
        submittedCount: session?.entries.length ?? 0,
      });
    } catch {
      // la presencia es cosmética: nunca debe tumbar un handler
    }
  }

  private studentSnapshot(session: WordCloudSession, userId: string) {
    const sessionId = session._id.toString();
    const myEntry = this.wordCloudsService.findEntryOf(session, userId);
    const canSubmit = session.status === WordCloudStatus.OPEN;

    return {
      sessionId,
      title: session.title,
      prompt: session.prompt,
      status: session.status,
      appearance: resolveAppearance(session.appearance),
      explanationRequired: session.explanationRequired,
      canSubmit,
      canEdit: canSubmit,
      cloudVisible: true,
      finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
      myEntry: myEntry
        ? {
            displayText: myEntry.displayText,
            explanation: myEntry.explanation ?? '',
            editCount: myEntry.editCount,
            updatedAt: myEntry.updatedAt,
          }
        : null,
      cloud: buildPublicCloud(session),
    };
  }

  private teacherSnapshot(session: WordCloudSession) {
    return {
      sessionId: session._id.toString(),
      pin: session.pin,
      title: session.title,
      prompt: session.prompt,
      status: session.status,
      appearance: resolveAppearance(session.appearance),
      explanationRequired: session.explanationRequired,
      finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
      cloud: buildTeacherCloud(session),
    };
  }

  // ═══════════════════════ DOCENTE ═══════════════════════

  @SubscribeMessage('teacher:open-session')
  async handleOpenSession(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      const authorized = await this.getAuthorizedSession(client, dto.sessionId);
      if (!authorized) return;

      const session = await this.wordCloudsService.openSession(dto.sessionId);
      this.joinTeacherRooms(client, dto.sessionId);

      client.emit('session:opened', this.teacherSnapshot(session));
      this.server.to(this.publicRoom(dto.sessionId)).emit('session:state', {
        status: session.status,
      });
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'open-session', err);
    }
  }

  @SubscribeMessage('teacher:resync')
  async handleTeacherResync(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      const session = await this.getAuthorizedSession(client, dto.sessionId);
      if (!session) return;

      this.joinTeacherRooms(client, dto.sessionId);
      client.emit('wc:resync', { role: 'teacher', ...this.teacherSnapshot(session) });
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'teacher-resync', err);
    }
  }

  @SubscribeMessage('teacher:update-appearance')
  async handleUpdateAppearance(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, UpdateAppearanceWsDto, payload);
      if (!dto) return;

      const authorized = await this.getAuthorizedSession(client, dto.sessionId);
      if (!authorized) return;

      // El panel ya debounce del lado del cliente; esto es el guard server-side
      const last = this.appearanceThrottle.get(dto.sessionId) ?? 0;
      if (Date.now() - last < APPEARANCE_MIN_INTERVAL_MS) return;
      this.appearanceThrottle.set(dto.sessionId, Date.now());

      const user = this.getUser(client)!;
      const session = await this.wordCloudsService.updateAppearance(
        dto.sessionId,
        dto.appearance,
        user.userId,
      );

      this.server.to(this.publicRoom(dto.sessionId)).emit('session:appearance', {
        version: session.version,
        appearance: resolveAppearance(session.appearance),
      });
    } catch (err: any) {
      this.handleUnexpected(client, 'update-appearance', err);
    }
  }

  @SubscribeMessage('teacher:close-entries')
  async handleCloseEntries(client: Socket, payload: any) {
    return this.toggleEntries(client, payload, false);
  }

  @SubscribeMessage('teacher:reopen-entries')
  async handleReopenEntries(client: Socket, payload: any) {
    return this.toggleEntries(client, payload, true);
  }

  private async toggleEntries(client: Socket, payload: any, open: boolean) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      const authorized = await this.getAuthorizedSession(client, dto.sessionId);
      if (!authorized) return;

      const session = await this.wordCloudsService.setEntriesOpen(dto.sessionId, open);
      this.server
        .to(this.publicRoom(dto.sessionId))
        .emit('session:state', { status: session.status });
    } catch (err: any) {
      this.handleUnexpected(client, 'toggle-entries', err);
    }
  }

  @SubscribeMessage('teacher:finish-session')
  async handleFinishSession(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      const authorized = await this.getAuthorizedSession(client, dto.sessionId);
      if (!authorized) return;

      const session = await this.wordCloudsService.finishSession(dto.sessionId);

      // La etiqueta la arma el servidor: el JPG del alumno y el del docente
      // tienen que decir exactamente lo mismo, sin depender del reloj local.
      this.server.to(this.publicRoom(dto.sessionId)).emit('session:finished', {
        status: session.status,
        finishedAt: session.finishedAt,
        finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
      });

      this.submitThrottle.forEach((_, key) => {
        if (key.startsWith(`${dto.sessionId}:`)) this.submitThrottle.delete(key);
      });
      this.appearanceThrottle.delete(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'finish-session', err);
    }
  }

  @SubscribeMessage('teacher:get-word-details')
  async handleGetWordDetails(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, WordDetailsDto, payload);
      if (!dto) return;

      // Revalidar ownership acá y no confiar en "está en la room de docente":
      // este emit lleva explicaciones con nombre y apellido.
      const session = await this.getAuthorizedSession(client, dto.sessionId);
      if (!session) return;

      client.emit('cloud:word-details', buildWordDetails(session, dto.wordKey));
    } catch (err: any) {
      this.handleUnexpected(client, 'get-word-details', err);
    }
  }

  @SubscribeMessage('teacher:remove-entry')
  async handleRemoveEntry(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, RemoveEntryDto, payload);
      if (!dto) return;

      const authorized = await this.getAuthorizedSession(client, dto.sessionId);
      if (!authorized) return;

      const session = await this.wordCloudsService.removeEntry(dto.sessionId, dto.userId);
      if (!session) return;

      this.broadcastCloud(session);
      this.notifyUser(dto.sessionId, dto.userId, 'wc:removed', {
        message: 'El docente eliminó tu participación',
      });
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'remove-entry', err);
    }
  }

  /** Emite a los sockets de un usuario puntual dentro de una sesión. */
  private notifyUser(sessionId: string, userId: string, event: string, payload: any) {
    const room = this.roomSockets(this.publicRoom(sessionId));
    if (!room) return;

    room.forEach((socketId) => {
      if (this.connectedUsers.get(socketId)?.userId === userId) {
        this.server.to(socketId).emit(event, payload);
      }
    });
  }

  // ═══════════════════════ ESTUDIANTE ═══════════════════════

  @SubscribeMessage('student:join')
  async handleStudentJoin(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, JoinByPinDto, payload);
      if (!dto) return;

      const user = this.getUser(client);
      if (!user) {
        return this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
      }

      // El JWT no trae `name`: lo resolvemos acá, justo antes de dejarlo entrar
      try {
        const dbUser: any = await this.usersService.findById(user.userId);
        if (dbUser?.name) user.name = dbUser.name.trim();
        if (dbUser?.username) user.username = dbUser.username;
        this.connectedUsers.set(client.id, user);
      } catch {
        // seguimos con lo que trae el token
      }

      const session = await this.wordCloudsService.findJoinableByPin(dto.pin);
      if (!session) {
        return this.emitError(client, 'El PIN es inválido o la sala no está abierta', 'PIN_INVALID');
      }

      const sessionId = session._id.toString();
      // SOLO la room pública. Nunca la de docente.
      client.join(this.publicRoom(sessionId));
      this.socketSessions.set(client.id, { sessionId, role: 'student' });

      // Queda en el roster aunque nunca escriba: el docente lo quiere en el Excel
      await this.wordCloudsService.registerParticipant(sessionId, {
        userId: user.userId,
        name: user.name,
        username: user.username,
      });

      client.emit('student:joined', this.studentSnapshot(session, user.userId));
      await this.emitPresence(sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'student-join', err);
    }
  }

  @SubscribeMessage('student:submit')
  async handleStudentSubmit(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SubmitEntryDto, payload);
      if (!dto) return;

      const user = this.getUser(client);
      if (!user) {
        return this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
      }

      const socketSession = this.socketSessions.get(client.id);
      if (socketSession?.sessionId !== dto.sessionId) {
        return this.emitError(client, 'No estás en esta sala', 'NOT_PARTICIPANT');
      }

      if (!this.checkSubmitRate(client, dto.sessionId, user.userId)) return;

      const session = await this.wordCloudsService.findRaw(dto.sessionId).catch(() => null);
      if (!session) {
        return this.emitError(client, 'La sala ya no existe', 'SESSION_CLOSED');
      }
      if (session.explanationRequired && !dto.explanation?.trim()) {
        return this.emitError(client, 'La explicación es obligatoria en esta actividad', 'VALIDATION');
      }

      const result = await this.wordCloudsService.submitEntry(
        dto.sessionId,
        { userId: user.userId, name: user.name, username: user.username },
        dto.word,
        dto.explanation?.trim() ?? '',
      );

      if (result.status === 'error') {
        const messages: Record<string, string> = {
          SESSION_CLOSED: 'El docente cerró los envíos',
          MAX_WORDS_REACHED: 'La nube alcanzó el máximo de participaciones',
          CONFLICT: 'No se pudo guardar, probá de nuevo',
        };
        return this.emitError(client, messages[result.code], result.code as ErrorCode);
      }

      const saved = this.wordCloudsService.findEntryOf(result.session, user.userId);
      client.emit('student:entry-saved', {
        displayText: saved?.displayText,
        explanation: saved?.explanation ?? '',
        editCount: saved?.editCount ?? 0,
        updatedAt: saved?.updatedAt,
      });

      this.broadcastCloud(result.session);
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'student-submit', err);
    }
  }

  @SubscribeMessage('student:rejoin')
  async handleStudentRejoin(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      const user = this.getUser(client);
      if (!user) {
        return this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
      }

      const session = await this.wordCloudsService.findRaw(dto.sessionId).catch(() => null);
      if (!session) {
        return this.emitError(client, 'La sala ya no existe', 'SESSION_CLOSED');
      }

      client.join(this.publicRoom(dto.sessionId));
      this.socketSessions.set(client.id, { sessionId: dto.sessionId, role: 'student' });

      client.emit('wc:resync', { role: 'student', ...this.studentSnapshot(session, user.userId) });
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'student-rejoin', err);
    }
  }

  @SubscribeMessage('student:leave')
  async handleStudentLeave(client: Socket, payload: any) {
    try {
      const dto = await this.validate(client, SessionIdDto, payload);
      if (!dto) return;

      client.leave(this.publicRoom(dto.sessionId));
      this.socketSessions.delete(client.id);
      await this.emitPresence(dto.sessionId);
    } catch (err: any) {
      this.handleUnexpected(client, 'student-leave', err);
    }
  }

  // ═══════════════════════ RATE LIMIT ═══════════════════════

  /**
   * Barato y en memoria: un alumno no puede hacer parpadear la nube proyectada
   * mandando envíos en loop, ni editar indefinidamente.
   */
  private checkSubmitRate(client: Socket, sessionId: string, userId: string): boolean {
    const key = `${sessionId}:${userId}`;
    const now = Date.now();
    const entry = this.submitThrottle.get(key);

    if (!entry) {
      this.submitThrottle.set(key, { last: now, count: 1 });
      return true;
    }

    if (now - entry.last < SUBMIT_MIN_INTERVAL_MS) {
      this.emitError(client, 'Esperá un momento antes de volver a enviar', 'RATE_LIMITED');
      return false;
    }

    if (entry.count >= MAX_EDITS_PER_SESSION) {
      this.emitError(client, 'Alcanzaste el máximo de ediciones', 'RATE_LIMITED');
      return false;
    }

    entry.last = now;
    entry.count += 1;
    return true;
  }

  /**
   * Un "Error interno" genérico dejaba al docente sin saber qué pasó y a
   * nosotros sin poder diagnosticar. Las excepciones de Nest (BadRequest,
   * NotFound, Forbidden) llevan un mensaje escrito para el usuario: se manda.
   * Lo genérico queda solo para lo que de verdad no esperábamos.
   */
  private handleUnexpected(client: Socket, where: string, err: any) {
    console.error(`[WordCloudGateway] Error en ${where}:`, err?.message, err?.stack);

    const status = err?.status ?? err?.response?.statusCode;
    const isClientError = typeof status === 'number' && status >= 400 && status < 500;
    const message = isClientError
      ? (err?.response?.message ?? err?.message)
      : 'Error interno, intentá de nuevo';

    this.emitError(
      client,
      Array.isArray(message) ? message[0] : message,
      isClientError ? 'VALIDATION' : 'INTERNAL',
    );
  }
}
