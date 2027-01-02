import { ArrayMaxSize, IsArray, IsIn, IsInt, IsMongoId, IsString, Matches, MaxLength, Min } from 'class-validator';
import { LIVE_MODES, LiveMode } from './live-rounds';

export const ROUND_SECONDS = [10, 20, 30, 60, 90];

export class CreateSessionDto {
  @IsIn(LIVE_MODES)
  mode: LiveMode;

  @IsIn(ROUND_SECONDS)
  roundSeconds: number;
}

export class SessionIdDto {
  @IsMongoId()
  sessionId: string;
}

export class JoinByPinDto {
  @Matches(/^\d{6}$/, { message: 'El PIN debe tener 6 dígitos' })
  pin: string;
}

export class SubmitAnswerDto extends SessionIdDto {
  @IsInt()
  @Min(0)
  roundIndex: number;

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  values: string[];
}
