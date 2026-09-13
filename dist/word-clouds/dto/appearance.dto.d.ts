import { BackgroundType } from '../schemas/word-cloud.schema';
export declare class AppearanceDto {
    backgroundType?: BackgroundType;
    backgroundColor?: string;
    backgroundPresetKey?: string;
    backgroundDim?: number;
    fontFamily?: string;
    baseFontSize?: number;
    paletteKey?: string;
    customPalette?: string[];
}
