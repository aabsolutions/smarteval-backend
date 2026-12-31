import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, Length, Matches, MaxLength, ValidateNested } from 'class-validator';

/** 100 categorías con 30 elementos: el máximo que permite el contenido. */
const MAX_ANSWERS = 3000;

export class StartPlayDto {
  @IsString()
  @MaxLength(60)
  nickname: string;
}

export class PlayAnswerDto {
  @Matches(/^\d{1,3}(:\d{1,2})?$/)
  ref: string;

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  values: string[];
}

export class FinishPlayDto {
  @IsString()
  @Length(64, 64)
  token: string;

  @IsArray()
  @ArrayMaxSize(MAX_ANSWERS)
  @ValidateNested({ each: true })
  @Type(() => PlayAnswerDto)
  answers: PlayAnswerDto[];
}
