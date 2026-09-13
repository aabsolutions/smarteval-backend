"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WordCloudGateway = void 0;
const websockets_1 = require("@nestjs/websockets");
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const socket_io_1 = require("socket.io");
const users_service_1 = require("../users/users.service");
const word_clouds_service_1 = require("./word-clouds.service");
const word_cloud_schema_1 = require("./schemas/word-cloud.schema");
const word_cloud_aggregation_util_1 = require("./word-cloud-aggregation.util");
const ws_events_dto_1 = require("./dto/ws-events.dto");
const word_cloud_constants_1 = require("./word-cloud.constants");
const wsValidationPipe = new common_1.ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
});
let WordCloudGateway = class WordCloudGateway {
    constructor(jwtService, wordCloudsService, usersService) {
        this.jwtService = jwtService;
        this.wordCloudsService = wordCloudsService;
        this.usersService = usersService;
        this.connectedUsers = new Map();
        this.socketSessions = new Map();
        this.submitThrottle = new Map();
        this.appearanceThrottle = new Map();
    }
    roomSockets(room) {
        const server = this.server;
        const adapter = server?.adapter ?? server?.sockets?.adapter;
        return adapter?.rooms?.get(room);
    }
    publicRoom(sessionId) {
        return `wc:${sessionId}`;
    }
    teacherRoom(sessionId) {
        return `wc:${sessionId}:teacher`;
    }
    getUser(client) {
        let user = this.connectedUsers.get(client.id);
        if (!user) {
            try {
                const token = client.handshake.auth?.token;
                if (!token)
                    return undefined;
                const payload = this.jwtService.verify(token);
                user = {
                    userId: payload.sub,
                    username: payload.username,
                    roles: payload.roles,
                    name: payload.name || payload.username,
                };
                this.connectedUsers.set(client.id, user);
            }
            catch {
                return undefined;
            }
        }
        return user;
    }
    async handleConnection(client) {
        const user = this.getUser(client);
        if (!user) {
            this.emitError(client, 'Token requerido o inválido', 'AUTH_REQUIRED');
            setTimeout(() => client.disconnect(), 100);
        }
    }
    handleDisconnect(client) {
        const socketSession = this.socketSessions.get(client.id);
        this.socketSessions.delete(client.id);
        this.connectedUsers.delete(client.id);
        if (socketSession) {
            void this.emitPresence(socketSession.sessionId);
        }
    }
    emitError(client, message, code) {
        client.emit('wc:error', { message, code });
    }
    async validate(client, dto, payload) {
        try {
            return (await wsValidationPipe.transform(payload ?? {}, {
                type: 'body',
                metatype: dto,
            }));
        }
        catch (err) {
            const detail = err?.response?.message ?? err?.message ?? 'Datos inválidos';
            this.emitError(client, Array.isArray(detail) ? detail[0] : detail, 'VALIDATION');
            return null;
        }
    }
    async getAuthorizedSession(client, sessionId) {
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
    joinTeacherRooms(client, sessionId) {
        client.join(this.publicRoom(sessionId));
        client.join(this.teacherRoom(sessionId));
        this.socketSessions.set(client.id, { sessionId, role: 'teacher' });
    }
    broadcastCloud(session) {
        const sessionId = session._id.toString();
        this.server.to(this.publicRoom(sessionId)).emit('cloud:update', (0, word_cloud_aggregation_util_1.buildPublicCloud)(session));
        this.server
            .to(this.teacherRoom(sessionId))
            .emit('cloud:update-teacher', (0, word_cloud_aggregation_util_1.buildTeacherCloud)(session));
    }
    async emitPresence(sessionId) {
        try {
            const sockets = this.roomSockets(this.publicRoom(sessionId));
            let onlineCount = 0;
            sockets?.forEach((socketId) => {
                if (this.socketSessions.get(socketId)?.role === 'student')
                    onlineCount++;
            });
            const session = await this.wordCloudsService.findRaw(sessionId).catch(() => null);
            this.server.to(this.publicRoom(sessionId)).emit('session:presence', {
                onlineCount,
                submittedCount: session?.entries.length ?? 0,
            });
        }
        catch {
        }
    }
    studentSnapshot(session, userId) {
        const sessionId = session._id.toString();
        const myEntry = this.wordCloudsService.findEntryOf(session, userId);
        const canSubmit = session.status === word_cloud_schema_1.WordCloudStatus.OPEN;
        return {
            sessionId,
            title: session.title,
            prompt: session.prompt,
            status: session.status,
            appearance: (0, word_cloud_aggregation_util_1.resolveAppearance)(session.appearance),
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
            cloud: (0, word_cloud_aggregation_util_1.buildPublicCloud)(session),
        };
    }
    teacherSnapshot(session) {
        return {
            sessionId: session._id.toString(),
            pin: session.pin,
            title: session.title,
            prompt: session.prompt,
            status: session.status,
            appearance: (0, word_cloud_aggregation_util_1.resolveAppearance)(session.appearance),
            explanationRequired: session.explanationRequired,
            finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
            cloud: (0, word_cloud_aggregation_util_1.buildTeacherCloud)(session),
        };
    }
    async handleOpenSession(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
            const authorized = await this.getAuthorizedSession(client, dto.sessionId);
            if (!authorized)
                return;
            const session = await this.wordCloudsService.openSession(dto.sessionId);
            this.joinTeacherRooms(client, dto.sessionId);
            client.emit('session:opened', this.teacherSnapshot(session));
            this.server.to(this.publicRoom(dto.sessionId)).emit('session:state', {
                status: session.status,
            });
            await this.emitPresence(dto.sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'open-session', err);
        }
    }
    async handleTeacherResync(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
            const session = await this.getAuthorizedSession(client, dto.sessionId);
            if (!session)
                return;
            this.joinTeacherRooms(client, dto.sessionId);
            client.emit('wc:resync', { role: 'teacher', ...this.teacherSnapshot(session) });
            await this.emitPresence(dto.sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'teacher-resync', err);
        }
    }
    async handleUpdateAppearance(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.UpdateAppearanceWsDto, payload);
            if (!dto)
                return;
            const authorized = await this.getAuthorizedSession(client, dto.sessionId);
            if (!authorized)
                return;
            const last = this.appearanceThrottle.get(dto.sessionId) ?? 0;
            if (Date.now() - last < word_cloud_constants_1.APPEARANCE_MIN_INTERVAL_MS)
                return;
            this.appearanceThrottle.set(dto.sessionId, Date.now());
            const user = this.getUser(client);
            const session = await this.wordCloudsService.updateAppearance(dto.sessionId, dto.appearance, user.userId);
            this.server.to(this.publicRoom(dto.sessionId)).emit('session:appearance', {
                version: session.version,
                appearance: (0, word_cloud_aggregation_util_1.resolveAppearance)(session.appearance),
            });
        }
        catch (err) {
            this.handleUnexpected(client, 'update-appearance', err);
        }
    }
    async handleCloseEntries(client, payload) {
        return this.toggleEntries(client, payload, false);
    }
    async handleReopenEntries(client, payload) {
        return this.toggleEntries(client, payload, true);
    }
    async toggleEntries(client, payload, open) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
            const authorized = await this.getAuthorizedSession(client, dto.sessionId);
            if (!authorized)
                return;
            const session = await this.wordCloudsService.setEntriesOpen(dto.sessionId, open);
            this.server
                .to(this.publicRoom(dto.sessionId))
                .emit('session:state', { status: session.status });
        }
        catch (err) {
            this.handleUnexpected(client, 'toggle-entries', err);
        }
    }
    async handleFinishSession(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
            const authorized = await this.getAuthorizedSession(client, dto.sessionId);
            if (!authorized)
                return;
            const session = await this.wordCloudsService.finishSession(dto.sessionId);
            this.server.to(this.publicRoom(dto.sessionId)).emit('session:finished', {
                status: session.status,
                finishedAt: session.finishedAt,
                finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
            });
            this.submitThrottle.forEach((_, key) => {
                if (key.startsWith(`${dto.sessionId}:`))
                    this.submitThrottle.delete(key);
            });
            this.appearanceThrottle.delete(dto.sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'finish-session', err);
        }
    }
    async handleGetWordDetails(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.WordDetailsDto, payload);
            if (!dto)
                return;
            const session = await this.getAuthorizedSession(client, dto.sessionId);
            if (!session)
                return;
            client.emit('cloud:word-details', (0, word_cloud_aggregation_util_1.buildWordDetails)(session, dto.wordKey));
        }
        catch (err) {
            this.handleUnexpected(client, 'get-word-details', err);
        }
    }
    async handleRemoveEntry(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.RemoveEntryDto, payload);
            if (!dto)
                return;
            const authorized = await this.getAuthorizedSession(client, dto.sessionId);
            if (!authorized)
                return;
            const session = await this.wordCloudsService.removeEntry(dto.sessionId, dto.userId);
            if (!session)
                return;
            this.broadcastCloud(session);
            this.notifyUser(dto.sessionId, dto.userId, 'wc:removed', {
                message: 'El docente eliminó tu participación',
            });
            await this.emitPresence(dto.sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'remove-entry', err);
        }
    }
    notifyUser(sessionId, userId, event, payload) {
        const room = this.roomSockets(this.publicRoom(sessionId));
        if (!room)
            return;
        room.forEach((socketId) => {
            if (this.connectedUsers.get(socketId)?.userId === userId) {
                this.server.to(socketId).emit(event, payload);
            }
        });
    }
    async handleStudentJoin(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.JoinByPinDto, payload);
            if (!dto)
                return;
            const user = this.getUser(client);
            if (!user) {
                return this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
            }
            try {
                const dbUser = await this.usersService.findById(user.userId);
                if (dbUser?.name)
                    user.name = dbUser.name.trim();
                if (dbUser?.username)
                    user.username = dbUser.username;
                this.connectedUsers.set(client.id, user);
            }
            catch {
            }
            const session = await this.wordCloudsService.findJoinableByPin(dto.pin);
            if (!session) {
                return this.emitError(client, 'El PIN es inválido o la sala no está abierta', 'PIN_INVALID');
            }
            const sessionId = session._id.toString();
            client.join(this.publicRoom(sessionId));
            this.socketSessions.set(client.id, { sessionId, role: 'student' });
            await this.wordCloudsService.registerParticipant(sessionId, {
                userId: user.userId,
                name: user.name,
                username: user.username,
            });
            client.emit('student:joined', this.studentSnapshot(session, user.userId));
            await this.emitPresence(sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'student-join', err);
        }
    }
    async handleStudentSubmit(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SubmitEntryDto, payload);
            if (!dto)
                return;
            const user = this.getUser(client);
            if (!user) {
                return this.emitError(client, 'Sesión no válida o expirada', 'AUTH_REQUIRED');
            }
            const socketSession = this.socketSessions.get(client.id);
            if (socketSession?.sessionId !== dto.sessionId) {
                return this.emitError(client, 'No estás en esta sala', 'NOT_PARTICIPANT');
            }
            if (!this.checkSubmitRate(client, dto.sessionId, user.userId))
                return;
            const session = await this.wordCloudsService.findRaw(dto.sessionId).catch(() => null);
            if (!session) {
                return this.emitError(client, 'La sala ya no existe', 'SESSION_CLOSED');
            }
            if (session.explanationRequired && !dto.explanation?.trim()) {
                return this.emitError(client, 'La explicación es obligatoria en esta actividad', 'VALIDATION');
            }
            const result = await this.wordCloudsService.submitEntry(dto.sessionId, { userId: user.userId, name: user.name, username: user.username }, dto.word, dto.explanation?.trim() ?? '');
            if (result.status === 'error') {
                const messages = {
                    SESSION_CLOSED: 'El docente cerró los envíos',
                    MAX_WORDS_REACHED: 'La nube alcanzó el máximo de participaciones',
                    CONFLICT: 'No se pudo guardar, probá de nuevo',
                };
                return this.emitError(client, messages[result.code], result.code);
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
        }
        catch (err) {
            this.handleUnexpected(client, 'student-submit', err);
        }
    }
    async handleStudentRejoin(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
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
        }
        catch (err) {
            this.handleUnexpected(client, 'student-rejoin', err);
        }
    }
    async handleStudentLeave(client, payload) {
        try {
            const dto = await this.validate(client, ws_events_dto_1.SessionIdDto, payload);
            if (!dto)
                return;
            client.leave(this.publicRoom(dto.sessionId));
            this.socketSessions.delete(client.id);
            await this.emitPresence(dto.sessionId);
        }
        catch (err) {
            this.handleUnexpected(client, 'student-leave', err);
        }
    }
    checkSubmitRate(client, sessionId, userId) {
        const key = `${sessionId}:${userId}`;
        const now = Date.now();
        const entry = this.submitThrottle.get(key);
        if (!entry) {
            this.submitThrottle.set(key, { last: now, count: 1 });
            return true;
        }
        if (now - entry.last < word_cloud_constants_1.SUBMIT_MIN_INTERVAL_MS) {
            this.emitError(client, 'Esperá un momento antes de volver a enviar', 'RATE_LIMITED');
            return false;
        }
        if (entry.count >= word_cloud_constants_1.MAX_EDITS_PER_SESSION) {
            this.emitError(client, 'Alcanzaste el máximo de ediciones', 'RATE_LIMITED');
            return false;
        }
        entry.last = now;
        entry.count += 1;
        return true;
    }
    handleUnexpected(client, where, err) {
        console.error(`[WordCloudGateway] Error en ${where}:`, err?.message, err?.stack);
        const status = err?.status ?? err?.response?.statusCode;
        const isClientError = typeof status === 'number' && status >= 400 && status < 500;
        const message = isClientError
            ? (err?.response?.message ?? err?.message)
            : 'Error interno, intentá de nuevo';
        this.emitError(client, Array.isArray(message) ? message[0] : message, isClientError ? 'VALIDATION' : 'INTERNAL');
    }
};
exports.WordCloudGateway = WordCloudGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], WordCloudGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:open-session'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleOpenSession", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:resync'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleTeacherResync", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:update-appearance'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleUpdateAppearance", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:close-entries'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleCloseEntries", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:reopen-entries'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleReopenEntries", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:finish-session'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleFinishSession", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:get-word-details'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleGetWordDetails", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('teacher:remove-entry'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleRemoveEntry", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('student:join'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleStudentJoin", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('student:submit'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleStudentSubmit", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('student:rejoin'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleStudentRejoin", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('student:leave'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], WordCloudGateway.prototype, "handleStudentLeave", null);
exports.WordCloudGateway = WordCloudGateway = __decorate([
    (0, websockets_1.WebSocketGateway)({
        namespace: '/word-cloud',
        cors: {
            origin: process.env.ALLOWED_ORIGINS?.split(',') ?? ['http://localhost:4200'],
            credentials: true,
        },
    }),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        word_clouds_service_1.WordCloudsService,
        users_service_1.UsersService])
], WordCloudGateway);
//# sourceMappingURL=word-cloud.gateway.js.map