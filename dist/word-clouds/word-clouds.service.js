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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WordCloudsService = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const cloudinary_service_1 = require("../cloudinary/cloudinary.service");
const text_normalize_util_1 = require("../common/utils/text-normalize.util");
const word_cloud_schema_1 = require("./schemas/word-cloud.schema");
const word_cloud_aggregation_util_1 = require("./word-cloud-aggregation.util");
const PIN_RETRY_ATTEMPTS = 5;
const DUPLICATE_KEY_ERROR = 11000;
let WordCloudsService = class WordCloudsService {
    constructor(sessionModel, cloudinaryService) {
        this.sessionModel = sessionModel;
        this.cloudinaryService = cloudinaryService;
    }
    async create(dto, teacherId) {
        for (let attempt = 0; attempt < PIN_RETRY_ATTEMPTS; attempt++) {
            try {
                const session = new this.sessionModel({
                    title: dto.title,
                    prompt: dto.prompt,
                    description: dto.description,
                    teacherId: new mongoose_2.Types.ObjectId(teacherId),
                    groupIds: dto.groupIds?.map((id) => new mongoose_2.Types.ObjectId(id)) ?? [],
                    status: word_cloud_schema_1.WordCloudStatus.DRAFT,
                    pin: this.randomPin(),
                    pinActive: false,
                    appearance: dto.appearance ?? {},
                    entries: [],
                    layoutSeed: Math.floor(Math.random() * 0xffffffff),
                    version: 0,
                    maxWords: dto.maxWords,
                    explanationRequired: dto.explanationRequired ?? false,
                });
                return await session.save();
            }
            catch (err) {
                if (err?.code !== DUPLICATE_KEY_ERROR)
                    throw err;
            }
        }
        throw new common_1.BadRequestException('No se pudo generar un PIN disponible, intentá de nuevo');
    }
    async findAllByTeacher(teacherId) {
        return this.sessionModel
            .find({ teacherId: new mongoose_2.Types.ObjectId(teacherId) })
            .sort({ createdAt: -1 })
            .exec();
    }
    async findOne(id) {
        const session = await this.sessionModel.findById(id).populate('groupIds').exec();
        if (!session) {
            throw new common_1.NotFoundException(`Nube de palabras con ID ${id} no encontrada`);
        }
        return session;
    }
    async findRaw(id) {
        return this.sessionModel.findById(id).exec();
    }
    async findOneByTeacher(id, teacherId) {
        const session = await this.findOne(id);
        if (session.teacherId.toString() !== teacherId) {
            throw new common_1.ForbiddenException('No tenés permiso para acceder a esta nube de palabras');
        }
        return session;
    }
    async update(id, dto, teacherId) {
        const session = await this.findOneByTeacher(id, teacherId);
        if (session.status === word_cloud_schema_1.WordCloudStatus.FINISHED) {
            throw new common_1.BadRequestException('No se puede editar una sesión finalizada');
        }
        const { appearance, groupIds, ...rest } = dto;
        Object.assign(session, rest);
        if (groupIds) {
            session.groupIds = groupIds.map((gid) => new mongoose_2.Types.ObjectId(gid));
        }
        if (appearance) {
            this.mergeAppearance(session, appearance);
        }
        session.version += 1;
        return session.save();
    }
    async delete(id, teacherId) {
        const session = await this.findOneByTeacher(id, teacherId);
        if (session.appearance?.backgroundImagePublicId) {
            await this.safeDeleteImage(session.appearance.backgroundImagePublicId);
        }
        await this.sessionModel.deleteOne({ _id: id }).exec();
    }
    mergeAppearance(session, dto) {
        const current = session.appearance ?? {};
        if (dto.backgroundType !== undefined)
            current.backgroundType = dto.backgroundType;
        if (dto.backgroundColor !== undefined)
            current.backgroundColor = dto.backgroundColor;
        if (dto.backgroundPresetKey !== undefined)
            current.backgroundPresetKey = dto.backgroundPresetKey;
        if (dto.backgroundDim !== undefined)
            current.backgroundDim = dto.backgroundDim;
        if (dto.fontFamily !== undefined)
            current.fontFamily = dto.fontFamily;
        if (dto.baseFontSize !== undefined)
            current.baseFontSize = dto.baseFontSize;
        if (dto.paletteKey !== undefined)
            current.paletteKey = dto.paletteKey;
        if (dto.customPalette !== undefined) {
            current.customPalette = dto.customPalette.length ? dto.customPalette : undefined;
        }
        session.appearance = current;
        session.markModified('appearance');
    }
    async updateAppearance(id, dto, teacherId) {
        const session = await this.findOneByTeacher(id, teacherId);
        this.mergeAppearance(session, dto);
        session.version += 1;
        return session.save();
    }
    async setBackgroundImage(id, file, teacherId) {
        const session = await this.findOneByTeacher(id, teacherId);
        const previousPublicId = session.appearance?.backgroundImagePublicId;
        const uploaded = await this.cloudinaryService.uploadImage(file, 'smarteval/word-clouds');
        session.appearance.backgroundType = word_cloud_schema_1.BackgroundType.IMAGE;
        session.appearance.backgroundImageUrl = uploaded.secure_url;
        session.appearance.backgroundImagePublicId = uploaded.public_id;
        session.appearance.backgroundPresetKey = undefined;
        session.markModified('appearance');
        session.version += 1;
        const saved = await session.save();
        if (previousPublicId && previousPublicId !== uploaded.public_id) {
            await this.safeDeleteImage(previousPublicId);
        }
        return saved;
    }
    async safeDeleteImage(publicId) {
        try {
            await this.cloudinaryService.deleteImage(publicId);
        }
        catch (err) {
            console.error('[WordCloudsService] No se pudo borrar la imagen previa:', err?.message);
        }
    }
    async openSession(id) {
        const session = await this.sessionModel.findById(id);
        if (!session)
            throw new common_1.NotFoundException('Sesión no encontrada');
        if (session.status === word_cloud_schema_1.WordCloudStatus.FINISHED) {
            throw new common_1.BadRequestException('La sesión ya finalizó');
        }
        for (let attempt = 0; attempt < PIN_RETRY_ATTEMPTS; attempt++) {
            try {
                session.status = word_cloud_schema_1.WordCloudStatus.OPEN;
                session.pinActive = true;
                session.openedAt = session.openedAt ?? new Date();
                session.version += 1;
                return await session.save();
            }
            catch (err) {
                if (err?.code !== DUPLICATE_KEY_ERROR)
                    throw err;
                session.pin = this.randomPin();
            }
        }
        throw new common_1.BadRequestException('No se pudo reservar un PIN, intentá de nuevo');
    }
    async setEntriesOpen(id, open) {
        const session = await this.sessionModel.findById(id);
        if (!session)
            throw new common_1.NotFoundException('Sesión no encontrada');
        if (session.status === word_cloud_schema_1.WordCloudStatus.FINISHED) {
            throw new common_1.BadRequestException('La sesión ya finalizó');
        }
        session.status = open ? word_cloud_schema_1.WordCloudStatus.OPEN : word_cloud_schema_1.WordCloudStatus.CLOSED;
        if (!open)
            session.closedAt = new Date();
        session.version += 1;
        return session.save();
    }
    async finishSession(id) {
        const session = await this.sessionModel.findById(id);
        if (!session)
            throw new common_1.NotFoundException('Sesión no encontrada');
        session.status = word_cloud_schema_1.WordCloudStatus.FINISHED;
        session.pinActive = false;
        session.finishedAt = session.finishedAt ?? new Date();
        session.closedAt = session.closedAt ?? session.finishedAt;
        session.version += 1;
        return session.save();
    }
    async findJoinableByPin(pin) {
        return this.sessionModel
            .findOne({
            pin,
            pinActive: true,
            status: { $in: [word_cloud_schema_1.WordCloudStatus.OPEN, word_cloud_schema_1.WordCloudStatus.CLOSED] },
        })
            .exec();
    }
    async submitEntry(sessionId, user, word, explanation) {
        const displayText = word.trim();
        const normalized = (0, text_normalize_util_1.normalizeText)(displayText);
        const now = new Date();
        const userObjectId = new mongoose_2.Types.ObjectId(user.userId);
        const updateExisting = () => this.sessionModel.findOneAndUpdate({
            _id: sessionId,
            status: word_cloud_schema_1.WordCloudStatus.OPEN,
            'entries.userId': userObjectId,
        }, {
            $set: {
                'entries.$.displayText': displayText,
                'entries.$.normalizedText': normalized,
                'entries.$.explanation': explanation,
                'entries.$.updatedAt': now,
            },
            $inc: { 'entries.$.editCount': 1, version: 1 },
        }, { new: true });
        let updated = await updateExisting();
        if (!updated) {
            const session = await this.sessionModel.findById(sessionId);
            if (!session)
                throw new common_1.NotFoundException('Sesión no encontrada');
            if (session.status !== word_cloud_schema_1.WordCloudStatus.OPEN)
                return { status: 'error', code: 'SESSION_CLOSED' };
            if (session.entries.length >= session.maxWords) {
                return { status: 'error', code: 'MAX_WORDS_REACHED' };
            }
            updated = await this.sessionModel.findOneAndUpdate({
                _id: sessionId,
                status: word_cloud_schema_1.WordCloudStatus.OPEN,
                'entries.userId': { $ne: userObjectId },
            }, {
                $push: {
                    entries: {
                        userId: userObjectId,
                        name: user.name?.trim() || 'Estudiante',
                        username: user.username?.trim() || 'sin-usuario',
                        displayText,
                        normalizedText: normalized,
                        explanation,
                        submittedAt: now,
                        updatedAt: now,
                        editCount: 0,
                    },
                },
                $inc: { version: 1 },
            }, { new: true });
        }
        if (!updated) {
            updated = await updateExisting();
        }
        if (!updated)
            return { status: 'error', code: 'CONFLICT' };
        return { status: 'ok', session: updated };
    }
    async registerParticipant(sessionId, user) {
        await this.sessionModel.updateOne({ _id: sessionId, 'participants.userId': { $ne: new mongoose_2.Types.ObjectId(user.userId) } }, {
            $push: {
                participants: {
                    userId: new mongoose_2.Types.ObjectId(user.userId),
                    name: user.name?.trim() || 'Estudiante',
                    username: user.username?.trim() || 'sin-usuario',
                    joinedAt: new Date(),
                },
            },
        });
    }
    async removeEntry(sessionId, userId) {
        return this.sessionModel.findOneAndUpdate({ _id: sessionId }, {
            $pull: { entries: { userId: new mongoose_2.Types.ObjectId(userId) } },
            $inc: { version: 1 },
        }, { new: true });
    }
    findEntryOf(session, userId) {
        return session.entries.find((e) => e.userId.toString() === userId) ?? null;
    }
    finishedAtLabel(session) {
        return session.finishedAt ? (0, word_cloud_aggregation_util_1.formatFinishedAtLabel)(session.finishedAt) : null;
    }
    randomPin() {
        return Math.floor(100000 + Math.random() * 900000).toString();
    }
};
exports.WordCloudsService = WordCloudsService;
exports.WordCloudsService = WordCloudsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, mongoose_1.InjectModel)(word_cloud_schema_1.WordCloudSession.name)),
    __metadata("design:paramtypes", [mongoose_2.Model,
        cloudinary_service_1.CloudinaryService])
], WordCloudsService);
//# sourceMappingURL=word-clouds.service.js.map