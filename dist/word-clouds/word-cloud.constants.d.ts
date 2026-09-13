export declare const WORD_CLOUD_PALETTES: Record<string, string[]>;
export declare const PALETTE_KEYS: string[];
export declare const DEFAULT_PALETTE_KEY = "aula";
export declare const ALLOWED_FONTS: readonly ["Outfit", "Poppins", "Montserrat", "Roboto", "Lora", "Bebas Neue", "Caveat"];
export declare const DEFAULT_FONT = "Poppins";
export declare const FONT_STACKS: Record<string, string>;
export interface BackgroundPreset {
    key: string;
    label: string;
    url: string;
    fallbackColor: string;
    suggestedDim: number;
}
export declare const BACKGROUND_PRESETS: BackgroundPreset[];
export declare const PRESET_KEYS: string[];
export declare const MAX_WORD_LENGTH = 40;
export declare const MAX_EXPLANATION_LENGTH = 500;
export declare const DEFAULT_MAX_WORDS = 150;
export declare const MIN_BASE_FONT_SIZE = 16;
export declare const MAX_BASE_FONT_SIZE = 96;
export declare const DEFAULT_BASE_FONT_SIZE = 44;
export declare const MAX_BACKGROUND_DIM = 0.7;
export declare const MAX_CUSTOM_PALETTE_COLORS = 8;
export declare const SUBMIT_MIN_INTERVAL_MS = 1500;
export declare const MAX_EDITS_PER_SESSION = 15;
export declare const APPEARANCE_MIN_INTERVAL_MS = 1000;
export declare const EXPORT_WIDTH = 1920;
export declare const EXPORT_HEIGHT = 1080;
export declare const HEX_COLOR_REGEX: RegExp;
