import { ContentType } from './activity-content';

/**
 * Qué contenidos acepta cada plantilla. Los mínimos dependen de la conversión y
 * los informa el frontend; acá solo se rechazan combinaciones imposibles.
 *
 * Agregar un juego = una entrada acá + una en template-registry.ts del frontend.
 */
export const TEMPLATES: Record<string, readonly ContentType[]> = {
  quiz: ['questions', 'pairs', 'groups', 'words'],
  truefalse: ['questions', 'pairs', 'groups', 'words'],
  box: ['questions', 'pairs', 'groups', 'words'],
  match: ['questions', 'pairs', 'words'],
  memory: ['questions', 'pairs', 'words'],
  sort: ['groups'],
  hangman: ['words'],
  anagram: ['words'],
  wordsearch: ['words'],
  crossword: ['words'],
  wheel: ['questions', 'pairs', 'groups', 'words', 'items'],
  cards: ['questions', 'pairs', 'groups', 'words', 'items'],
};

export const TEMPLATE_KEYS = Object.keys(TEMPLATES);

/** Sin puntaje no hay partidas que registrar ni ranking. */
const UNSCORED = ['wheel', 'cards'];

export function isScored(templateKey: string): boolean {
  return !UNSCORED.includes(templateKey);
}

export function acceptsContent(templateKey: string, contentType: ContentType): boolean {
  return TEMPLATE_KEYS.includes(templateKey) && TEMPLATES[templateKey].includes(contentType);
}
