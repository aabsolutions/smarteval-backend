import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types, Schema as MongooseSchema } from 'mongoose';
import {
  DEFAULT_BASE_FONT_SIZE,
  DEFAULT_FONT,
  DEFAULT_MAX_WORDS,
  DEFAULT_PALETTE_KEY,
  MAX_EXPLANATION_LENGTH,
  MAX_WORD_LENGTH,
} from '../word-cloud.constants';

export enum WordCloudStatus {
  /** Creada, todavía sin PIN activo ni alumnos. */
  DRAFT = 'draft',
  /** Acepta envíos y ediciones. */
  OPEN = 'open',
  /** Deja de aceptar envíos, la nube sigue visible (momento de discusión). */
  CLOSED = 'closed',
  /** Habilita descargas y libera el PIN. */
  FINISHED = 'finished',
}

export enum BackgroundType {
  COLOR = 'color',
  IMAGE = 'image',
  PRESET = 'preset',
}

@Schema({ _id: false })
export class WordCloudEntry {
  /** Clave de idempotencia: una participación por alumno. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** Denormalizados: el JWT no trae `name`. */
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  username: string;

  /** Tal cual lo escribió, con mayúsculas y tildes. */
  @Prop({ required: true, maxlength: MAX_WORD_LENGTH })
  displayText: string;

  /** Clave de agrupación (ver common/utils/text-normalize.util.ts). */
  @Prop({ required: true })
  normalizedText: string;

  /** NUNCA sale hacia un cliente de estudiante. */
  @Prop({ maxlength: MAX_EXPLANATION_LENGTH, default: '' })
  explanation: string;

  @Prop({ required: true, default: Date.now })
  submittedAt: Date;

  @Prop({ required: true, default: Date.now })
  updatedAt: Date;

  @Prop({ default: 0 })
  editCount: number;
}

/**
 * Quién ENTRÓ a la sesión, haya participado o no.
 *
 * Es distinto de `entries`: el docente necesita ver en el sumario a los alumnos
 * que se conectaron y no escribieron nada — eso también es información de clase.
 */
@Schema({ _id: false })
export class WordCloudParticipant {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  username: string;

  @Prop({ required: true, default: Date.now })
  joinedAt: Date;
}

@Schema({ _id: false })
export class WordCloudAppearance {
  @Prop({ required: true, enum: BackgroundType, default: BackgroundType.COLOR })
  backgroundType: BackgroundType;

  @Prop({ required: true, default: '#F3F2FF' })
  backgroundColor: string;

  @Prop()
  backgroundImageUrl?: string;

  /** Para borrar el anterior en Cloudinary al reemplazarlo. */
  @Prop()
  backgroundImagePublicId?: string;

  @Prop()
  backgroundPresetKey?: string;

  /** Oscurecido sobre la imagen: legibilidad del texto sobre fotos. */
  @Prop({ required: true, default: 0, min: 0, max: 0.7 })
  backgroundDim: number;

  @Prop({ required: true, default: DEFAULT_FONT })
  fontFamily: string;

  @Prop({ required: true, default: DEFAULT_BASE_FONT_SIZE })
  baseFontSize: number;

  @Prop({ required: true, default: DEFAULT_PALETTE_KEY })
  paletteKey: string;

  @Prop({ type: [String], default: undefined })
  customPalette?: string[];
}

export const WordCloudAppearanceSchema = SchemaFactory.createForClass(WordCloudAppearance);

@Schema({ timestamps: true })
export class WordCloudSession extends Document {
  @Prop({ required: true })
  title: string;

  /** La consigna que ve el alumno. */
  @Prop({ required: true })
  prompt: string;

  @Prop()
  description?: string;

  @Prop({ required: true })
  pin: string;

  /**
   * Clave del índice único parcial del PIN.
   *
   * Mongo NO admite `$ne` ni `$in` en `partialFilterExpression` (solo `$eq`,
   * `$exists`, `$gt/$gte/$lt/$lte`, `$type` y `$and`), así que no se puede
   * indexar por "status distinto de finished". Este booleano sí: true al
   * abrir, false al finalizar o borrar. Permite reciclar PINs viejos sin E11000.
   */
  @Prop({ required: true, default: false })
  pinActive: boolean;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Group' }], default: [] })
  groupIds: Types.ObjectId[];

  @Prop({ required: true, enum: WordCloudStatus, default: WordCloudStatus.DRAFT })
  status: WordCloudStatus;

  @Prop({ type: WordCloudAppearanceSchema, default: () => ({}) })
  appearance: WordCloudAppearance;

  @Prop({ type: [WordCloudEntry], default: [] })
  entries: WordCloudEntry[];

  /** Roster: todos los que entraron con el PIN, participen o no. */
  @Prop({ type: [WordCloudParticipant], default: [] })
  participants: WordCloudParticipant[];

  /** Fijo al crear: hace determinista la rotación de cada palabra. */
  @Prop({ required: true })
  layoutSeed: number;

  /** ++ en cada mutación; el cliente descarta payloads viejos. */
  @Prop({ required: true, default: 0 })
  version: number;

  @Prop({ required: true, default: DEFAULT_MAX_WORDS })
  maxWords: number;

  @Prop({ required: true, default: false })
  explanationRequired: boolean;

  @Prop()
  openedAt?: Date;

  @Prop()
  closedAt?: Date;

  @Prop()
  finishedAt?: Date;
}

export const WordCloudSessionSchema = SchemaFactory.createForClass(WordCloudSession);

// Unicidad del PIN solo entre sesiones activas: permite reciclar PINs finalizados.
WordCloudSessionSchema.index(
  { pin: 1 },
  { unique: true, partialFilterExpression: { pinActive: true } },
);
WordCloudSessionSchema.index({ teacherId: 1, createdAt: -1 });
WordCloudSessionSchema.index({ status: 1, pin: 1 });
WordCloudSessionSchema.index({ 'entries.userId': 1 });
WordCloudSessionSchema.index({ 'participants.userId': 1 });
