export const CONTENT_TYPES = ['questions', 'pairs', 'groups', 'words', 'items'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const MAX_ITEMS = 100;
export const MAX_TEXT_LENGTH = 300;
export const MAX_WORD_LENGTH = 30;
const MAX_OPTIONS = 10;
const MAX_GROUP_ITEMS = 30;

/** Letras de cualquier idioma, números, espacios, apóstrofo y guion. */
const WORD_PATTERN = /^[\p{L}\p{M}\p{N}' -]+$/u;

export interface QuestionItem {
  statement: string;
  options: string[];
  correctAnswers: string[];
  imageUrl?: string;
  sourceQuestionId?: string;
}
export interface PairItem {
  left: string;
  right: string;
  sourceQuestionId?: string;
}
export interface GroupItem {
  category: string;
  items: string[];
}
export interface WordItem {
  word: string;
  hint?: string;
  sourceQuestionId?: string;
}
export interface TextItem {
  text: string;
}
export type ContentItem = QuestionItem | PairItem | GroupItem | WordItem | TextItem;

/** El mensaje está escrito para el docente: se muestra tal cual en el editor. */
export class ContentError extends Error {}

export function isPlayableWord(word: string): boolean {
  return word.length <= MAX_WORD_LENGTH && WORD_PATTERN.test(word) && /\p{L}/u.test(word);
}

function text(value: unknown, label: string, max = MAX_TEXT_LENGTH): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result) throw new ContentError(`${label}: no puede estar vacío`);
  if (result.length > max) throw new ContentError(`${label}: máximo ${max} caracteres`);
  return result;
}

function list(value: unknown, label: string, min: number, max: number): string[] {
  if (!Array.isArray(value) || value.length < min) {
    throw new ContentError(`${label}: se necesitan al menos ${min}`);
  }
  if (value.length > max) throw new ContentError(`${label}: máximo ${max}`);
  const result = value.map((entry) => text(entry, label));
  if (new Set(result).size !== result.length) throw new ContentError(`${label}: hay repetidos`);
  return result;
}

function source(raw: Record<string, unknown>): { sourceQuestionId?: string } {
  const id = raw.sourceQuestionId;
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? { sourceQuestionId: id } : {};
}

function image(raw: Record<string, unknown>, label: string): { imageUrl?: string } {
  if (raw.imageUrl === undefined || raw.imageUrl === null || raw.imageUrl === '') return {};
  const url = text(raw.imageUrl, `${label}, imagen`, 500);
  if (!/^https?:\/\//i.test(url)) throw new ContentError(`${label}: la imagen no es una URL válida`);
  return { imageUrl: url };
}

/** Cada parser arma un objeto nuevo: las claves desconocidas nunca llegan a Mongo. */
const PARSERS: Record<ContentType, (raw: Record<string, unknown>, label: string) => ContentItem> = {
  questions: (raw, label) => {
    const options = list(raw.options, `${label}, opciones`, 2, MAX_OPTIONS);
    const correctAnswers = list(raw.correctAnswers, `${label}, respuestas correctas`, 1, MAX_OPTIONS);
    if (correctAnswers.some((answer) => !options.includes(answer))) {
      throw new ContentError(`${label}: la respuesta correcta no está entre las opciones`);
    }
    return {
      statement: text(raw.statement, `${label}, enunciado`, 1000),
      options,
      correctAnswers,
      ...image(raw, label),
      ...source(raw),
    };
  },
  pairs: (raw, label) => ({
    left: text(raw.left, `${label}, lado A`),
    right: text(raw.right, `${label}, lado B`),
    ...source(raw),
  }),
  groups: (raw, label) => ({
    category: text(raw.category, `${label}, categoría`),
    items: list(raw.items, `${label}, elementos`, 1, MAX_GROUP_ITEMS),
  }),
  words: (raw, label) => {
    const word = text(raw.word, `${label}, palabra`, MAX_WORD_LENGTH);
    if (!isPlayableWord(word)) {
      throw new ContentError(`${label}: la palabra solo admite letras, números, espacios y guiones`);
    }
    const hint = typeof raw.hint === 'string' && raw.hint.trim() ? text(raw.hint, `${label}, pista`) : undefined;
    return { word, ...(hint && { hint }), ...source(raw) };
  },
  items: (raw, label) => ({ text: text(raw.text, label) }),
};

/**
 * Claves que no pueden repetirse. Con dos "lado A" iguales, unir parejas puede
 * quedar sin solución según cuál elija el alumno.
 */
const UNIQUE_KEY: Partial<Record<ContentType, { label: string; of: (item: any) => string }>> = {
  pairs: { label: 'el lado A', of: (item) => item.left },
  groups: { label: 'la categoría', of: (item) => item.category },
  words: { label: 'la palabra', of: (item) => item.word },
};

export function parseContent(type: ContentType, raw: unknown): ContentItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ContentError('La actividad necesita al menos un elemento');
  }
  if (raw.length > MAX_ITEMS) throw new ContentError(`Máximo ${MAX_ITEMS} elementos por actividad`);

  const content = raw.map((entry, index) => {
    const label = `Elemento ${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ContentError(`${label}: formato inválido`);
    }
    return PARSERS[type](entry as Record<string, unknown>, label);
  });

  const unique = UNIQUE_KEY[type];
  if (unique) {
    const seen = new Set<string>();
    content.forEach((item, index) => {
      // Sin normalizar tildes: "papa" y "papá" son dos palabras distintas.
      const key = unique.of(item).toLowerCase();
      if (seen.has(key)) throw new ContentError(`Elemento ${index + 1}: ${unique.label} está repetido`);
      seen.add(key);
    });
  }
  return content;
}
