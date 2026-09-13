import { normalizeText } from '../common/utils/text-normalize.util';
import {
  BACKGROUND_PRESETS,
  DEFAULT_PALETTE_KEY,
  FONT_STACKS,
  WORD_CLOUD_PALETTES,
} from './word-cloud.constants';
import { BackgroundType, WordCloudAppearance, WordCloudEntry } from './schemas/word-cloud.schema';

/**
 * Capa SEMÁNTICA de la nube — dueña del servidor, determinista e igual para todos:
 * qué palabras existen, con qué texto de display, su count, weight, colorIndex,
 * rotation y el orden. La capa GEOMÉTRICA (dónde cae cada palabra) es del cliente,
 * porque solo el cliente puede medir texto con la fuente real.
 *
 * Todo acá es puro y testeable sin DB.
 */

export interface PublicWord {
  key: string;
  text: string;
  count: number;
  weight: number;
  colorIndex: number;
  rotation: 0 | 90;
}

export interface TeacherEntryView {
  userId: string;
  name: string;
  username: string;
  displayText: string;
  explanation: string;
  updatedAt: Date;
}

export interface TeacherWord extends PublicWord {
  variants: string[];
  entries: TeacherEntryView[];
}

export interface ResolvedAppearance {
  backgroundType: BackgroundType;
  backgroundColor: string;
  backgroundImageUrl?: string;
  backgroundPresetKey?: string;
  backgroundDim: number;
  fontFamily: string;
  fontStack: string;
  baseFontSize: number;
  paletteKey: string;
  /** Paleta YA RESUELTA: el cliente nunca necesita el mapa key→colores. */
  palette: string[];
}

/**
 * Proporción de palabras horizontales; el resto va a 90°.
 *
 * 0.70 = ~30% verticales. Es lo que le da textura de nube en vez de lista.
 * Ojo: con 3 o 4 palabras podés no ver ninguna vertical — es probabilidad, no
 * cuota. La rotación de cada palabra es determinista (misma palabra + mismo
 * layoutSeed = misma rotación en todos los dispositivos).
 */
const HORIZONTAL_SHARE = 0.7;

/** Hash determinista de 32 bits (FNV-1a). Mismo resultado en TS y en Dart. */
export function hash32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** PRNG sembrado mulberry32: 6 líneas, idéntico bit a bit en TS y Dart. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface WordGroup {
  key: string;
  /** displayText → cuántas veces se escribió así (para elegir la forma de display). */
  variantCounts: Map<string, number>;
  /** Primera aparición de cada variante, para desempatar. */
  variantFirstSeen: Map<string, number>;
  entries: WordCloudEntry[];
}

/**
 * Agrupa en memoria, no con `$group`: los entries están embebidos y el volumen
 * es de curso (≤200). Mongo no aporta nada acá y sí cuesta un round-trip.
 */
function groupEntries(entries: WordCloudEntry[]): WordGroup[] {
  const groups = new Map<string, WordGroup>();

  entries.forEach((entry, index) => {
    const key = entry.normalizedText || normalizeText(entry.displayText);
    let group = groups.get(key);
    if (!group) {
      group = { key, variantCounts: new Map(), variantFirstSeen: new Map(), entries: [] };
      groups.set(key, group);
    }
    const display = entry.displayText;
    group.variantCounts.set(display, (group.variantCounts.get(display) ?? 0) + 1);
    if (!group.variantFirstSeen.has(display)) {
      group.variantFirstSeen.set(display, index);
    }
    group.entries.push(entry);
  });

  return [...groups.values()];
}

/** La variante más frecuente; empate → la que apareció primero. */
function pickDisplayText(group: WordGroup): string {
  let best = '';
  let bestCount = -1;
  let bestSeen = Number.MAX_SAFE_INTEGER;

  group.variantCounts.forEach((count, variant) => {
    const seen = group.variantFirstSeen.get(variant) ?? Number.MAX_SAFE_INTEGER;
    if (count > bestCount || (count === bestCount && seen < bestSeen)) {
      best = variant;
      bestCount = count;
      bestSeen = seen;
    }
  });

  return best;
}

function buildWords(entries: WordCloudEntry[], layoutSeed: number, paletteLength: number) {
  const groups = groupEntries(entries);
  const maxCount = groups.reduce((max, g) => Math.max(max, g.entries.length), 0);

  const words = groups.map((group) => {
    const count = group.entries.length;
    // rotation determinista: misma palabra = misma rotación en todos los dispositivos
    const rand = mulberry32((layoutSeed ^ hash32(group.key)) >>> 0);
    return {
      group,
      word: {
        key: group.key,
        text: pickDisplayText(group),
        count,
        weight: maxCount > 0 ? count / maxCount : 0,
        colorIndex: paletteLength > 0 ? hash32(group.key) % paletteLength : 0,
        rotation: (rand() < HORIZONTAL_SHARE ? 0 : 90) as 0 | 90,
      } as PublicWord,
    };
  });

  // Orden estable: count desc, luego key asc. El cliente coloca en este orden,
  // así que un orden inestable movería la nube entera entre updates.
  words.sort((a, b) => b.word.count - a.word.count || a.word.key.localeCompare(b.word.key));

  return { words, maxCount };
}

/** Resuelve la apariencia a valores absolutos que el cliente puede usar tal cual. */
export function resolveAppearance(appearance: WordCloudAppearance): ResolvedAppearance {
  const palette =
    appearance.customPalette?.length
      ? appearance.customPalette
      : WORD_CLOUD_PALETTES[appearance.paletteKey] ?? WORD_CLOUD_PALETTES[DEFAULT_PALETTE_KEY];

  let backgroundImageUrl = appearance.backgroundImageUrl;
  let backgroundColor = appearance.backgroundColor;

  if (appearance.backgroundType === BackgroundType.PRESET) {
    const preset = BACKGROUND_PRESETS.find((p) => p.key === appearance.backgroundPresetKey);
    if (preset) {
      // Preset sin URL cargada todavía → el cliente pinta el color y no queda en blanco
      backgroundImageUrl = preset.url || undefined;
      backgroundColor = preset.fallbackColor;
    }
  }

  return {
    backgroundType: appearance.backgroundType,
    backgroundColor,
    backgroundImageUrl,
    backgroundPresetKey: appearance.backgroundPresetKey,
    backgroundDim: appearance.backgroundDim,
    fontFamily: appearance.fontFamily,
    fontStack: FONT_STACKS[appearance.fontFamily] ?? FONT_STACKS['Poppins'],
    baseFontSize: appearance.baseFontSize,
    paletteKey: appearance.paletteKey,
    palette,
  };
}

interface SessionLike {
  _id: any;
  entries: WordCloudEntry[];
  appearance: WordCloudAppearance;
  layoutSeed: number;
  version: number;
}

/**
 * Payload PÚBLICO: sin explanation, sin userId, sin name.
 * Un alumno no puede saber ni siquiera quién escribió qué.
 *
 * CRÍTICO: esta función y `buildTeacherCloud` construyen objetos SEPARADOS.
 * Nunca derivar una de la otra con `delete`: una property compartida por
 * mutación es exactamente cómo se filtra una explicación.
 */
export function buildPublicCloud(session: SessionLike) {
  const appearance = resolveAppearance(session.appearance);
  const { words, maxCount } = buildWords(session.entries, session.layoutSeed, appearance.palette.length);

  return {
    sessionId: session._id.toString(),
    version: session.version,
    totalEntries: session.entries.length,
    uniqueWords: words.length,
    maxCount,
    layoutSeed: session.layoutSeed,
    words: words.map(({ word }) => ({
      key: word.key,
      text: word.text,
      count: word.count,
      weight: word.weight,
      colorIndex: word.colorIndex,
      rotation: word.rotation,
    })),
  };
}

/** Payload del DOCENTE: mismo núcleo + variantes + entries con explicaciones. */
export function buildTeacherCloud(session: SessionLike) {
  const appearance = resolveAppearance(session.appearance);
  const { words, maxCount } = buildWords(session.entries, session.layoutSeed, appearance.palette.length);

  return {
    sessionId: session._id.toString(),
    version: session.version,
    totalEntries: session.entries.length,
    uniqueWords: words.length,
    maxCount,
    layoutSeed: session.layoutSeed,
    words: words.map(({ group, word }) => ({
      key: word.key,
      text: word.text,
      count: word.count,
      weight: word.weight,
      colorIndex: word.colorIndex,
      rotation: word.rotation,
      variants: [...group.variantCounts.keys()],
      entries: group.entries.map<TeacherEntryView>((e) => ({
        userId: e.userId.toString(),
        name: e.name,
        username: e.username,
        displayText: e.displayText,
        explanation: e.explanation ?? '',
        updatedAt: e.updatedAt,
      })),
    })) as TeacherWord[],
  };
}

/** Explicaciones de una sola palabra, para el panel del docente. */
export function buildWordDetails(session: SessionLike, wordKey: string) {
  const teacherCloud = buildTeacherCloud(session);
  const word = teacherCloud.words.find((w) => w.key === wordKey);
  return {
    wordKey,
    text: word?.text ?? '',
    count: word?.count ?? 0,
    entries: word?.entries ?? [],
  };
}

/** Frecuencias ordenadas, base del reporte y del Excel. */
export function buildFrequencies(session: SessionLike) {
  const teacherCloud = buildTeacherCloud(session);
  const total = session.entries.length;

  return teacherCloud.words.map((w) => ({
    text: w.text,
    key: w.key,
    count: w.count,
    percentage: total > 0 ? (w.count / total) * 100 : 0,
    variants: w.variants,
  }));
}

/**
 * Etiqueta de fecha/hora para la marca de agua. La arma el SERVIDOR para que el
 * string sea idéntico en el JPG del alumno y en el del docente, sin depender del
 * reloj ni de la zona horaria del dispositivo.
 */
export function formatFinishedAtLabel(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return (
    `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}
