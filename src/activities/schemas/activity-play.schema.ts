import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ActivityPlayDocument = HydratedDocument<ActivityPlay>;

/** Una partida jugada por link público. Sin cuenta: solo un apodo. */
@Schema()
export class ActivityPlay {
  @Prop({ type: Types.ObjectId, ref: 'Activity', required: true })
  activityId: Types.ObjectId;

  /** Huella del contenido y la plantilla: no se comparan puntajes de versiones distintas. */
  @Prop({ required: true })
  contentKey: string;

  @Prop({ required: true })
  nickname: string;

  @Prop({ required: true })
  nicknameKey: string;

  @Prop({ required: true, default: false })
  finished: boolean;

  /** Hash del token de un solo uso; se borra al terminar. */
  @Prop()
  tokenHash?: string;

  @Prop({ required: true, default: 0 })
  score: number;

  @Prop({ required: true, default: 0 })
  maxScore: number;

  @Prop({ required: true, default: 0 })
  durationMs: number;

  @Prop({ required: true, default: Date.now })
  startedAt: Date;

  @Prop()
  finishedAt?: Date;

  /** Mongo borra el documento al llegar esta fecha. */
  @Prop({ required: true })
  expiresAt: Date;
}

export const ActivityPlaySchema = SchemaFactory.createForClass(ActivityPlay);

ActivityPlaySchema.index({ activityId: 1, finished: 1, contentKey: 1, score: -1, durationMs: 1 });
ActivityPlaySchema.index({ activityId: 1, finished: 1, finishedAt: -1 });
ActivityPlaySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
