import { Type } from 'class-transformer';
import {
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AppearanceDto } from './appearance.dto';
import { MAX_EXPLANATION_LENGTH, MAX_WORD_LENGTH } from '../word-cloud.constants';

/**
 * DTOs de los handlers @SubscribeMessage.
 *
 * El ValidationPipe GLOBAL de main.ts NO cubre los handlers de WebSocket — solo
 * las rutas HTTP. Live Quiz confía ciegamente en la forma del payload; acá no se
 * puede, porque el texto entra a la DB y se re-emite a todos. Cada handler lleva
 * su @UsePipes explícito, y el gateway envuelve en try/catch porque en WS el pipe
 * tira WsException y eso mata el socket.
 */

export class JoinByPinDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'El PIN debe tener 6 dígitos' })
  pin: string;
}

export class SessionIdDto {
  @IsMongoId()
  sessionId: string;
}

export class SubmitEntryDto {
  @IsMongoId()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  @Length(1, MAX_WORD_LENGTH)
  // Sin caracteres de control (\p{C}): evita que alguien rompa el render con
  // zero-width, RTL-override o saltos de línea dentro de la palabra.
  @Matches(/^[^\p{C}]+$/u, { message: 'La palabra contiene caracteres no permitidos' })
  word: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_EXPLANATION_LENGTH)
  explanation?: string;
}

export class WordDetailsDto {
  @IsMongoId()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_WORD_LENGTH)
  wordKey: string;
}

export class RemoveEntryDto {
  @IsMongoId()
  sessionId: string;

  @IsMongoId()
  userId: string;
}

export class UpdateAppearanceWsDto {
  @IsMongoId()
  sessionId: string;

  @ValidateNested()
  @Type(() => AppearanceDto)
  appearance: AppearanceDto;
}
