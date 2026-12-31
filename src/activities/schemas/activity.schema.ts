import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { CONTENT_TYPES, ContentItem, ContentType } from '../domain/activity-content';

export type ActivityDocument = HydratedDocument<Activity>;

@Schema({ _id: false })
export class ActivitySettings {
  /** Límite total de la partida. 0 = sin límite. */
  @Prop({ required: true, default: 0 })
  timerSeconds: number;

  @Prop({ required: true, default: true })
  shuffle: boolean;
}

export const ActivitySettingsSchema = SchemaFactory.createForClass(ActivitySettings);

/** Existe solo mientras el link está activo: revocar borra el subdocumento. */
@Schema({ _id: false })
export class ActivityShare {
  @Prop({ required: true })
  slug: string;

  @Prop({ required: true, default: true })
  showLeaderboard: boolean;

  @Prop()
  expiresAt?: Date;
}

export const ActivityShareSchema = SchemaFactory.createForClass(ActivityShare);

@Schema({ timestamps: true })
export class Activity {
  @Prop({ required: true })
  title: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: CONTENT_TYPES })
  contentType: ContentType;

  /** La forma depende de contentType. Siempre pasa antes por parseContent(). */
  @Prop({ type: [MongooseSchema.Types.Mixed], required: true })
  content: ContentItem[];

  @Prop({ required: true })
  templateKey: string;

  @Prop({ type: ActivitySettingsSchema, default: () => ({}) })
  settings: ActivitySettings;

  @Prop({ type: ActivityShareSchema })
  share?: ActivityShare;

  @Prop({ required: true, default: 1 })
  schemaVersion: number;
}

export const ActivitySchema = SchemaFactory.createForClass(Activity);

ActivitySchema.index({ teacherId: 1, updatedAt: -1 });
// Parcial: las actividades sin compartir no tienen slug y no deben chocar entre sí.
ActivitySchema.index(
  { 'share.slug': 1 },
  { unique: true, partialFilterExpression: { 'share.slug': { $exists: true } } },
);
