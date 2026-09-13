"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HEX_COLOR_REGEX = exports.EXPORT_HEIGHT = exports.EXPORT_WIDTH = exports.APPEARANCE_MIN_INTERVAL_MS = exports.MAX_EDITS_PER_SESSION = exports.SUBMIT_MIN_INTERVAL_MS = exports.MAX_CUSTOM_PALETTE_COLORS = exports.MAX_BACKGROUND_DIM = exports.DEFAULT_BASE_FONT_SIZE = exports.MAX_BASE_FONT_SIZE = exports.MIN_BASE_FONT_SIZE = exports.DEFAULT_MAX_WORDS = exports.MAX_EXPLANATION_LENGTH = exports.MAX_WORD_LENGTH = exports.PRESET_KEYS = exports.BACKGROUND_PRESETS = exports.FONT_STACKS = exports.DEFAULT_FONT = exports.ALLOWED_FONTS = exports.DEFAULT_PALETTE_KEY = exports.PALETTE_KEYS = exports.WORD_CLOUD_PALETTES = void 0;
exports.WORD_CLOUD_PALETTES = {
    aula: ['#2563EB', '#0EA5E9', '#14B8A6', '#F59E0B', '#EF4444', '#8B5CF6'],
    atardecer: ['#F97316', '#FB7185', '#F43F5E', '#EAB308', '#A855F7', '#DC2626'],
    bosque: ['#166534', '#15803D', '#65A30D', '#0D9488', '#854D0E', '#4D7C0F'],
    oceano: ['#0C4A6E', '#0369A1', '#0891B2', '#06B6D4', '#22D3EE', '#3B82F6'],
    pastel: ['#F9A8D4', '#A5B4FC', '#6EE7B7', '#FCD34D', '#C4B5FD', '#FDBA74'],
    monocromo: ['#111827', '#374151', '#4B5563', '#6B7280', '#9CA3AF', '#1F2937'],
    neon: ['#22D3EE', '#A3E635', '#F472B6', '#FACC15', '#818CF8', '#34D399'],
};
exports.PALETTE_KEYS = Object.keys(exports.WORD_CLOUD_PALETTES);
exports.DEFAULT_PALETTE_KEY = 'aula';
exports.ALLOWED_FONTS = [
    'Outfit',
    'Poppins',
    'Montserrat',
    'Roboto',
    'Lora',
    'Bebas Neue',
    'Caveat',
];
exports.DEFAULT_FONT = 'Poppins';
exports.FONT_STACKS = {
    Outfit: "'Outfit', 'Segoe UI', sans-serif",
    Poppins: "'Poppins', 'Segoe UI', sans-serif",
    Montserrat: "'Montserrat', 'Segoe UI', sans-serif",
    Roboto: "'Roboto', 'Segoe UI', sans-serif",
    Lora: "'Lora', Georgia, serif",
    'Bebas Neue': "'Bebas Neue', Impact, sans-serif",
    Caveat: "'Caveat', 'Comic Sans MS', cursive",
};
exports.BACKGROUND_PRESETS = [
    { key: 'blanco', label: 'Blanco limpio', url: '', fallbackColor: '#FFFFFF', suggestedDim: 0 },
    { key: 'pizarron', label: 'Pizarrón', url: '', fallbackColor: '#123524', suggestedDim: 0.15 },
    { key: 'papel', label: 'Papel', url: '', fallbackColor: '#F5F0E6', suggestedDim: 0.05 },
    { key: 'degrade-azul', label: 'Degradé azul', url: '', fallbackColor: '#0B2545', suggestedDim: 0.2 },
    { key: 'aula', label: 'Aula', url: '', fallbackColor: '#1E293B', suggestedDim: 0.35 },
];
exports.PRESET_KEYS = exports.BACKGROUND_PRESETS.map((p) => p.key);
exports.MAX_WORD_LENGTH = 40;
exports.MAX_EXPLANATION_LENGTH = 500;
exports.DEFAULT_MAX_WORDS = 150;
exports.MIN_BASE_FONT_SIZE = 16;
exports.MAX_BASE_FONT_SIZE = 96;
exports.DEFAULT_BASE_FONT_SIZE = 44;
exports.MAX_BACKGROUND_DIM = 0.7;
exports.MAX_CUSTOM_PALETTE_COLORS = 8;
exports.SUBMIT_MIN_INTERVAL_MS = 1500;
exports.MAX_EDITS_PER_SESSION = 15;
exports.APPEARANCE_MIN_INTERVAL_MS = 1000;
exports.EXPORT_WIDTH = 1920;
exports.EXPORT_HEIGHT = 1080;
exports.HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
//# sourceMappingURL=word-cloud.constants.js.map