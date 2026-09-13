import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AppearanceDto } from './appearance.dto';
import { DEFAULT_MAX_WORDS } from '../word-cloud.constants';

export class CreateWordCloudDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  /** La consigna que ve el alumno. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  prompt: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  groupIds?: string[];

  @IsOptional()
  @IsBoolean()
  explanationRequired?: boolean;

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(500)
  maxWords?: number = DEFAULT_MAX_WORDS;

  @IsOptional()
  @ValidateNested()
  @Type(() => AppearanceDto)
  appearance?: AppearanceDto;
}
