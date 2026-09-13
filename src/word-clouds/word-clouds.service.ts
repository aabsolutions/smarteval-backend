import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { normalizeText } from '../common/utils/text-normalize.util';
import { CreateWordCloudDto } from './dto/create-word-cloud.dto';
import { UpdateWordCloudDto } from './dto/update-word-cloud.dto';
import { AppearanceDto } from './dto/appearance.dto';
import {
  BackgroundType,
  WordCloudSession,
  WordCloudStatus,
} from './schemas/word-cloud.schema';
import { formatFinishedAtLabel } from './word-cloud-aggregation.util';

const PIN_RETRY_ATTEMPTS = 5;
const DUPLICATE_KEY_ERROR = 11000;

/**
 * Discriminante STRING, no booleano, a propósito: este repo tiene
 * `strictNullChecks: false`, y con esa bandera apagada TypeScript no narrowea
 * una unión discriminada por un literal booleano — un `if (!result.ok)` no
 * descarta la variante de éxito y el acceso a `code` no compila.
 */
export type SubmitResult =
  | { status: 'ok'; session: WordCloudSession }
  | { status: 'error'; code: 'SESSION_CLOSED' | 'MAX_WORDS_REACHED' | 'CONFLICT' };

@Injectable()
export class WordCloudsService {
  constructor(
    @InjectModel(WordCloudSession.name)
    private sessionModel: Model<WordCloudSession>,
    private cloudinaryService: CloudinaryService,
  ) {}

  // ═══ CRUD del docente ═══

  async create(dto: CreateWordCloudDto, teacherId: string): Promise<WordCloudSession> {
    // Retry ante E11000: chequear existencia antes de insertar es TOCTOU puro.
    // Con el índice único parcial, la única garantía real es el insert mismo.
    for (let attempt = 0; attempt < PIN_RETRY_ATTEMPTS; attempt++) {
      try {
        const session = new this.sessionModel({
          title: dto.title,
          prompt: dto.prompt,
          description: dto.description,
          teacherId: new Types.ObjectId(teacherId),
          groupIds: dto.groupIds?.map((id) => new Types.ObjectId(id)) ?? [],
          status: WordCloudStatus.DRAFT,
          pin: this.randomPin(),
          // DRAFT no reserva el PIN: recién al abrir la sesión pasa a true
          pinActive: false,
          appearance: dto.appearance ?? {},
          entries: [],
          layoutSeed: Math.floor(Math.random() * 0xffffffff),
          version: 0,
          maxWords: dto.maxWords,
          explanationRequired: dto.explanationRequired ?? false,
        });
        return await session.save();
      } catch (err: any) {
        if (err?.code !== DUPLICATE_KEY_ERROR) throw err;
      }
    }
    throw new BadRequestException('No se pudo generar un PIN disponible, intentá de nuevo');
  }

  async findAllByTeacher(teacherId: string): Promise<WordCloudSession[]> {
    return this.sessionModel
      .find({ teacherId: new Types.ObjectId(teacherId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findOne(id: string): Promise<WordCloudSession> {
    const session = await this.sessionModel.findById(id).populate('groupIds').exec();
    if (!session) {
      throw new NotFoundException(`Nube de palabras con ID ${id} no encontrada`);
    }
    return session;
  }

  /**
   * Sin populate. Lo usa el gateway, que lee la sesión en CADA submit y no
   * necesita los grupos: poblarlos sería un round-trip extra por palabra enviada.
   */
  async findRaw(id: string): Promise<WordCloudSession | null> {
    return this.sessionModel.findById(id).exec();
  }

  async findOneByTeacher(id: string, teacherId: string): Promise<WordCloudSession> {
    const session = await this.findOne(id);
    if (session.teacherId.toString() !== teacherId) {
      throw new ForbiddenException('No tenés permiso para acceder a esta nube de palabras');
    }
    return session;
  }

  async update(
    id: string,
    dto: UpdateWordCloudDto,
    teacherId: string,
  ): Promise<WordCloudSession> {
    const session = await this.findOneByTeacher(id, teacherId);

    if (session.status === WordCloudStatus.FINISHED) {
      throw new BadRequestException('No se puede editar una sesión finalizada');
    }

    const { appearance, groupIds, ...rest } = dto;
    Object.assign(session, rest);
    if (groupIds) {
      session.groupIds = groupIds.map((gid) => new Types.ObjectId(gid));
    }
    if (appearance) {
      this.mergeAppearance(session, appearance);
    }
    session.version += 1;

    return session.save();
  }

  async delete(id: string, teacherId: string): Promise<void> {
    const session = await this.findOneByTeacher(id, teacherId);

    if (session.appearance?.backgroundImagePublicId) {
      await this.safeDeleteImage(session.appearance.backgroundImagePublicId);
    }

    await this.sessionModel.deleteOne({ _id: id }).exec();
  }

  // ═══ Apariencia ═══

  /**
   * Merge parcial: el panel del docente manda solo lo que tocó.
   * `backgroundImageUrl` / `backgroundImagePublicId` no llegan nunca del cliente
   * — los escribe `setBackgroundImage` con lo que devuelve Cloudinary.
   */
  mergeAppearance(session: WordCloudSession, dto: AppearanceDto): void {
    const current = session.appearance ?? ({} as any);

    if (dto.backgroundType !== undefined) current.backgroundType = dto.backgroundType;
    if (dto.backgroundColor !== undefined) current.backgroundColor = dto.backgroundColor;
    if (dto.backgroundPresetKey !== undefined) current.backgroundPresetKey = dto.backgroundPresetKey;
    if (dto.backgroundDim !== undefined) current.backgroundDim = dto.backgroundDim;
    if (dto.fontFamily !== undefined) current.fontFamily = dto.fontFamily;
    if (dto.baseFontSize !== undefined) current.baseFontSize = dto.baseFontSize;
    if (dto.paletteKey !== undefined) current.paletteKey = dto.paletteKey;
    if (dto.customPalette !== undefined) {
      current.customPalette = dto.customPalette.length ? dto.customPalette : undefined;
    }

    session.appearance = current;
    session.markModified('appearance');
  }

  async updateAppearance(
    id: string,
    dto: AppearanceDto,
    teacherId: string,
  ): Promise<WordCloudSession> {
    const session = await this.findOneByTeacher(id, teacherId);
    this.mergeAppearance(session, dto);
    session.version += 1;
    return session.save();
  }

  async setBackgroundImage(
    id: string,
    file: Express.Multer.File,
    teacherId: string,
  ): Promise<WordCloudSession> {
    const session = await this.findOneByTeacher(id, teacherId);
    const previousPublicId = session.appearance?.backgroundImagePublicId;

    const uploaded: any = await this.cloudinaryService.uploadImage(
      file,
      'smarteval/word-clouds',
    );

    session.appearance.backgroundType = BackgroundType.IMAGE;
    session.appearance.backgroundImageUrl = uploaded.secure_url;
    session.appearance.backgroundImagePublicId = uploaded.public_id;
    session.appearance.backgroundPresetKey = undefined;
    session.markModified('appearance');
    session.version += 1;

    const saved = await session.save();

    // Recién después de persistir el nuevo: si el borrado falla, no dejamos
    // la sesión apuntando a una imagen que ya no existe.
    if (previousPublicId && previousPublicId !== uploaded.public_id) {
      await this.safeDeleteImage(previousPublicId);
    }

    return saved;
  }

  private async safeDeleteImage(publicId: string): Promise<void> {
    try {
      await this.cloudinaryService.deleteImage(publicId);
    } catch (err: any) {
      console.error('[WordCloudsService] No se pudo borrar la imagen previa:', err?.message);
    }
  }

  // ═══ Transiciones de estado ═══

  /** DRAFT|CLOSED → OPEN. Reserva el PIN (pinActive). */
  async openSession(id: string): Promise<WordCloudSession> {
    const session = await this.sessionModel.findById(id);
    if (!session) throw new NotFoundException('Sesión no encontrada');

    if (session.status === WordCloudStatus.FINISHED) {
      throw new BadRequestException('La sesión ya finalizó');
    }

    // Un PIN liberado pudo ser tomado por otra sesión mientras esta estaba en
    // DRAFT: reservarlo puede chocar, y ahí regeneramos.
    for (let attempt = 0; attempt < PIN_RETRY_ATTEMPTS; attempt++) {
      try {
        session.status = WordCloudStatus.OPEN;
        session.pinActive = true;
        session.openedAt = session.openedAt ?? new Date();
        session.version += 1;
        return await session.save();
      } catch (err: any) {
        if (err?.code !== DUPLICATE_KEY_ERROR) throw err;
        session.pin = this.randomPin();
      }
    }
    throw new BadRequestException('No se pudo reservar un PIN, intentá de nuevo');
  }

  async setEntriesOpen(id: string, open: boolean): Promise<WordCloudSession> {
    const session = await this.sessionModel.findById(id);
    if (!session) throw new NotFoundException('Sesión no encontrada');

    if (session.status === WordCloudStatus.FINISHED) {
      throw new BadRequestException('La sesión ya finalizó');
    }

    session.status = open ? WordCloudStatus.OPEN : WordCloudStatus.CLOSED;
    if (!open) session.closedAt = new Date();
    session.version += 1;
    return session.save();
  }

  /** → FINISHED: habilita descargas y LIBERA el PIN (pinActive = false). */
  async finishSession(id: string): Promise<WordCloudSession> {
    const session = await this.sessionModel.findById(id);
    if (!session) throw new NotFoundException('Sesión no encontrada');

    session.status = WordCloudStatus.FINISHED;
    session.pinActive = false;
    session.finishedAt = session.finishedAt ?? new Date();
    session.closedAt = session.closedAt ?? session.finishedAt;
    session.version += 1;
    return session.save();
  }

  /**
   * Sesión a la que un alumno puede entrar por PIN.
   *
   * Incluye CLOSED a propósito: cerrada la participación, el alumno igual puede
   * volver a ver la nube. FINISHED ya liberó el PIN, así que ahí se entra por id.
   */
  async findJoinableByPin(pin: string): Promise<WordCloudSession | null> {
    return this.sessionModel
      .findOne({
        pin,
        pinActive: true,
        status: { $in: [WordCloudStatus.OPEN, WordCloudStatus.CLOSED] },
      })
      .exec();
  }

  // ═══ Participaciones ═══

  /**
   * Upsert idempotente en dos pasos atómicos, sin transacciones ni lock.
   *
   * Paso 1: UPDATE del entry existente con el positional operator `entries.$`.
   * Paso 2: si no matcheó, INSERT con guarda `entries.userId: { $ne }`.
   * Si los dos fallan, perdimos una carrera con otro socket del mismo alumno:
   * reintentamos el paso 1 una vez y listo.
   */
  async submitEntry(
    sessionId: string,
    user: { userId: string; name: string; username: string },
    word: string,
    explanation: string,
  ): Promise<SubmitResult> {
    const displayText = word.trim();
    const normalized = normalizeText(displayText);
    const now = new Date();
    const userObjectId = new Types.ObjectId(user.userId);

    const updateExisting = () =>
      this.sessionModel.findOneAndUpdate(
        {
          _id: sessionId,
          status: WordCloudStatus.OPEN,
          'entries.userId': userObjectId,
        },
        {
          $set: {
            'entries.$.displayText': displayText,
            'entries.$.normalizedText': normalized,
            'entries.$.explanation': explanation,
            'entries.$.updatedAt': now,
          },
          $inc: { 'entries.$.editCount': 1, version: 1 },
        },
        { new: true },
      );

    let updated = await updateExisting();

    if (!updated) {
      const session = await this.sessionModel.findById(sessionId);
      if (!session) throw new NotFoundException('Sesión no encontrada');
      if (session.status !== WordCloudStatus.OPEN) return { status: 'error', code: 'SESSION_CLOSED' };
      if (session.entries.length >= session.maxWords) {
        return { status: 'error', code: 'MAX_WORDS_REACHED' };
      }

      updated = await this.sessionModel.findOneAndUpdate(
        {
          _id: sessionId,
          status: WordCloudStatus.OPEN,
          'entries.userId': { $ne: userObjectId },
        },
        {
          $push: {
            entries: {
              userId: userObjectId,
              // `name` y `username` son required en el schema y vienen del JWT,
              // que no siempre los trae: un string vacío haría fallar el push.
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
        },
        { new: true },
      );
    }

    if (!updated) {
      // Carrera perdida: el entry se creó entre nuestros dos pasos → es un update
      updated = await updateExisting();
    }

    if (!updated) return { status: 'error', code: 'CONFLICT' };
    return { status: 'ok', session: updated };
  }

  /**
   * Registra al alumno en el roster al entrar con el PIN. Idempotente:
   * `$ne` como guarda evita duplicados si hay dos clics o dos pestañas.
   * No toca `version`: entrar no cambia la nube, solo el roster.
   */
  async registerParticipant(
    sessionId: string,
    user: { userId: string; name: string; username: string },
  ): Promise<void> {
    await this.sessionModel.updateOne(
      { _id: sessionId, 'participants.userId': { $ne: new Types.ObjectId(user.userId) } },
      {
        $push: {
          participants: {
            userId: new Types.ObjectId(user.userId),
            name: user.name?.trim() || 'Estudiante',
            username: user.username?.trim() || 'sin-usuario',
            joinedAt: new Date(),
          },
        },
      },
    );
  }

  /** Moderación del docente: saca la participación de un alumno. */
  async removeEntry(sessionId: string, userId: string): Promise<WordCloudSession | null> {
    return this.sessionModel.findOneAndUpdate(
      { _id: sessionId },
      {
        $pull: { entries: { userId: new Types.ObjectId(userId) } },
        $inc: { version: 1 },
      },
      { new: true },
    );
  }

  findEntryOf(session: WordCloudSession, userId: string) {
    return session.entries.find((e) => e.userId.toString() === userId) ?? null;
  }

  /** Etiqueta de cierre para la marca de agua, armada server-side. */
  finishedAtLabel(session: WordCloudSession): string | null {
    return session.finishedAt ? formatFinishedAtLabel(session.finishedAt) : null;
  }

  private randomPin(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }
}
