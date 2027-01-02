import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { LiveRound } from './live-rounds';

export const SESSION_STATUSES = ['lobby', 'question', 'reveal', 'finished'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

@Schema({ _id: false })
export class SessionParticipant {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  name: string;
}

export const SessionParticipantSchema = SchemaFactory.createForClass(SessionParticipant);

/** Una partida en vivo. Las rondas son una copia: editar la actividad no la altera. */
@Schema({ timestamps: true })
export class ActivitySession {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Activity', required: true })
  activityId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  pin: string;

  /** Clave del índice único parcial: un PIN se puede reciclar cuando la sesión termina. */
  @Prop({ required: true, default: true })
  pinActive: boolean;

  @Prop({ type: String, required: true, enum: SESSION_STATUSES, default: 'lobby' })
  status: SessionStatus;

  /** Incluye las soluciones: solo sale al cliente a través de toPublicRound(). */
  @Prop({ type: [MongooseSchema.Types.Mixed], required: true })
  rounds: LiveRound[];

  @Prop({ required: true })
  roundSeconds: number;

  /** -1 en la sala de espera. */
  @Prop({ required: true, default: -1 })
  currentRound: number;

  /** Rondas que ya cuentan para el ranking; una interrumpida no suma. */
  @Prop({ required: true, default: 0 })
  closedRounds: number;

  @Prop()
  roundStartedAt?: Date;

  @Prop({ type: [SessionParticipantSchema], default: [] })
  participants: SessionParticipant[];

  /** Mongo borra el documento al llegar esta fecha. */
  @Prop({ required: true })
  expiresAt: Date;
}

export const ActivitySessionSchema = SchemaFactory.createForClass(ActivitySession);

ActivitySessionSchema.index({ pin: 1 }, { unique: true, partialFilterExpression: { pinActive: true } });
ActivitySessionSchema.index({ activityId: 1, pinActive: 1 });
ActivitySessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

@Schema()
export class ActivitySessionAnswer {
  @Prop({ type: Types.ObjectId, ref: 'ActivitySession', required: true })
  sessionId: Types.ObjectId;

  @Prop({ required: true })
  roundIndex: number;

  @Prop({ required: true })
  userId: string;

  @Prop({ type: [String], required: true })
  values: string[];

  @Prop({ required: true })
  correct: boolean;

  @Prop({ required: true })
  points: number;

  @Prop({ required: true })
  responseMs: number;

  @Prop({ required: true })
  expiresAt: Date;
}

export const ActivitySessionAnswerSchema = SchemaFactory.createForClass(ActivitySessionAnswer);

// Impide la respuesta doble aunque lleguen dos eventos simultáneos.
ActivitySessionAnswerSchema.index({ sessionId: 1, roundIndex: 1, userId: 1 }, { unique: true });
ActivitySessionAnswerSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
