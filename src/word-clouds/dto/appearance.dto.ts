import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsHexColor,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { BackgroundType } from '../schemas/word-cloud.schema';
import {
  ALLOWED_FONTS,
  HEX_COLOR_REGEX,
  MAX_BACKGROUND_DIM,
  MAX_BASE_FONT_SIZE,
  MAX_CUSTOM_PALETTE_COLORS,
  MIN_BASE_FONT_SIZE,
  PALETTE_KEYS,
  PRESET_KEYS,
} from '../word-cloud.constants';

export class AppearanceDto {
  @IsOptional()
  @IsEnum(BackgroundType)
  backgroundType?: BackgroundType;

  @IsOptional()
  @Matches(HEX_COLOR_REGEX, { message: 'backgroundColor debe ser un hex de 6 dígitos (#RRGGBB)' })
  backgroundColor?: string;

  @IsOptional()
  @IsIn(PRESET_KEYS)
  backgroundPresetKey?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(MAX_BACKGROUND_DIM)
  backgroundDim?: number;

  @IsOptional()
  @IsIn(ALLOWED_FONTS as unknown as string[])
  fontFamily?: string;

  @IsOptional()
  @IsInt()
  @Min(MIN_BASE_FONT_SIZE)
  @Max(MAX_BASE_FONT_SIZE)
  baseFontSize?: number;

  @IsOptional()
  @IsIn(PALETTE_KEYS)
  paletteKey?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CUSTOM_PALETTE_COLORS)
  @IsHexColor({ each: true })
  customPalette?: string[];

  // backgroundImageUrl / backgroundImagePublicId NO se aceptan del cliente:
  // los escribe el endpoint de upload con la respuesta de Cloudinary.
}
