import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CONTENT_TYPES, ContentType, MAX_ITEMS } from '../domain/activity-content';
import { TEMPLATE_KEYS } from '../domain/template-registry';

export class ActivitySettingsDto {
  @IsInt()
  @Min(0)
  @Max(3600)
  timerSeconds: number;

  @IsBoolean()
  shuffle: boolean;
}

/**
 * Sirve para crear y para reemplazar: contentType, content y templateKey solo
 * tienen sentido validados juntos, así que no hay actualización parcial.
 */
export class SaveActivityDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @IsIn(CONTENT_TYPES)
  contentType: ContentType;

  /** La forma de cada elemento la valida parseContent() en el servicio. */
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  content: unknown[];

  @IsIn(TEMPLATE_KEYS)
  templateKey: string;

  @IsObject()
  @ValidateNested()
  @Type(() => ActivitySettingsDto)
  settings: ActivitySettingsDto;
}
