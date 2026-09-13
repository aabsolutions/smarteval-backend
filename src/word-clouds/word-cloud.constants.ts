/**
 * Constantes compartidas de la Nube de Palabras.
 *
 * Regla de oro: el servidor manda la paleta YA RESUELTA (`palette: string[]`),
 * no solo la key. Así agregar una paleta nueva no obliga a publicar una versión
 * de la app móvil. Lo mismo con las URLs de los presets de fondo: viven en
 * Cloudinary (URL absoluta que sirve igual en web y en Flutter) y no en
 * frontend/src/assets/, que el móvil no puede leer.
 */

export const WORD_CLOUD_PALETTES: Record<string, string[]> = {
  aula: ['#2563EB', '#0EA5E9', '#14B8A6', '#F59E0B', '#EF4444', '#8B5CF6'],
  atardecer: ['#F97316', '#FB7185', '#F43F5E', '#EAB308', '#A855F7', '#DC2626'],
  bosque: ['#166534', '#15803D', '#65A30D', '#0D9488', '#854D0E', '#4D7C0F'],
  oceano: ['#0C4A6E', '#0369A1', '#0891B2', '#06B6D4', '#22D3EE', '#3B82F6'],
  pastel: ['#F9A8D4', '#A5B4FC', '#6EE7B7', '#FCD34D', '#C4B5FD', '#FDBA74'],
  monocromo: ['#111827', '#374151', '#4B5563', '#6B7280', '#9CA3AF', '#1F2937'],
  neon: ['#22D3EE', '#A3E635', '#F472B6', '#FACC15', '#818CF8', '#34D399'],
};

export const PALETTE_KEYS = Object.keys(WORD_CLOUD_PALETTES);
export const DEFAULT_PALETTE_KEY = 'aula';

/**
 * Lista CURADA de fuentes, no libre: `measureText` necesita la fuente cargada
 * y Flutter la resuelve por nombre exacto vía google_fonts. Una fuente
 * arbitraria rompe la paridad web/mobile del packer.
 */
export const ALLOWED_FONTS = [
  'Outfit',
  'Poppins',
  'Montserrat',
  'Roboto',
  'Lora',
  'Bebas Neue',
  'Caveat',
] as const;

export const DEFAULT_FONT = 'Poppins';

/** Stack de fallback que se manda resuelto al cliente junto con la fuente. */
export const FONT_STACKS: Record<string, string> = {
  Outfit: "'Outfit', 'Segoe UI', sans-serif",
  Poppins: "'Poppins', 'Segoe UI', sans-serif",
  Montserrat: "'Montserrat', 'Segoe UI', sans-serif",
  Roboto: "'Roboto', 'Segoe UI', sans-serif",
  Lora: "'Lora', Georgia, serif",
  'Bebas Neue': "'Bebas Neue', Impact, sans-serif",
  Caveat: "'Caveat', 'Comic Sans MS', cursive",
};

/**
 * Presets de fondo. `url` vacía = todavía no se subió a Cloudinary;
 * el cliente cae al color mientras tanto (ver resolveAppearance).
 */
export interface BackgroundPreset {
  key: string;
  label: string;
  url: string;
  fallbackColor: string;
  suggestedDim: number;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { key: 'blanco', label: 'Blanco limpio', url: '', fallbackColor: '#FFFFFF', suggestedDim: 0 },
  { key: 'pizarron', label: 'Pizarrón', url: '', fallbackColor: '#123524', suggestedDim: 0.15 },
  { key: 'papel', label: 'Papel', url: '', fallbackColor: '#F5F0E6', suggestedDim: 0.05 },
  { key: 'degrade-azul', label: 'Degradé azul', url: '', fallbackColor: '#0B2545', suggestedDim: 0.2 },
  { key: 'aula', label: 'Aula', url: '', fallbackColor: '#1E293B', suggestedDim: 0.35 },
];

export const PRESET_KEYS = BACKGROUND_PRESETS.map((p) => p.key);

// ═══ Límites ═══
export const MAX_WORD_LENGTH = 40;
export const MAX_EXPLANATION_LENGTH = 500;
export const DEFAULT_MAX_WORDS = 150;
export const MIN_BASE_FONT_SIZE = 16;
export const MAX_BASE_FONT_SIZE = 96;
export const DEFAULT_BASE_FONT_SIZE = 44;
export const MAX_BACKGROUND_DIM = 0.7;
export const MAX_CUSTOM_PALETTE_COLORS = 8;

// ═══ Rate limiting del gateway ═══
export const SUBMIT_MIN_INTERVAL_MS = 1500;
export const MAX_EDITS_PER_SESSION = 15;
export const APPEARANCE_MIN_INTERVAL_MS = 1000;

// ═══ Export ═══
export const EXPORT_WIDTH = 1920;
export const EXPORT_HEIGHT = 1080;

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
