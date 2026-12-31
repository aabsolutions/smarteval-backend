import { ContentError, parseContent } from './activity-content';
import { BankQuestion, importQuestions } from './import-questions';
import { acceptsContent, isScored } from './template-registry';

describe('parseContent', () => {
  it('descarta claves desconocidas y recorta espacios', () => {
    expect(parseContent('pairs', [{ left: ' Perú ', right: 'Lima', $where: 'x' }])).toEqual([
      { left: 'Perú', right: 'Lima' },
    ]);
  });

  it.each([
    ['contenido vacío', 'items', []],
    ['más de 100 elementos', 'items', Array.from({ length: 101 }, (_, i) => ({ text: `${i}` }))],
    ['elemento que no es objeto', 'items', ['hola']],
    ['texto en blanco', 'items', [{ text: '   ' }]],
    ['objeto donde va texto', 'items', [{ text: { $gt: '' } }]],
    ['correcta fuera de las opciones', 'questions', [{ statement: 'a', options: ['1', '2'], correctAnswers: ['3'] }]],
    ['pregunta sin correcta', 'questions', [{ statement: 'a', options: ['1', '2'], correctAnswers: [] }]],
    ['opciones repetidas', 'questions', [{ statement: 'a', options: ['1', '1'], correctAnswers: ['1'] }]],
    ['imagen que no es URL', 'questions', [{ statement: 'a', options: ['1', '2'], correctAnswers: ['1'], imageUrl: 'javascript:alert(1)' }]],
    ['lado A repetido', 'pairs', [{ left: 'a', right: '1' }, { left: 'A', right: '2' }]],
    ['palabra con símbolos', 'words', [{ word: 'a+b' }]],
  ] as const)('rechaza %s', (_name, type, content) => {
    expect(() => parseContent(type, content)).toThrow(ContentError);
  });

  it('acepta el lado B repetido, tildes y ñ', () => {
    expect(parseContent('pairs', [{ left: 'París', right: 'Francia' }, { left: 'Lyon', right: 'Francia' }])).toHaveLength(2);
    expect(parseContent('words', [{ word: 'ñandú' }, { word: 'papa' }, { word: 'papá' }])).toHaveLength(3);
  });
});

describe('importQuestions', () => {
  const question = (over: Partial<BankQuestion>): BankQuestion => ({
    id: 'a'.repeat(24),
    type: 'single-choice',
    statement: '¿Capital de Perú?',
    options: ['Lima', 'Quito'],
    correctAnswers: ['Lima'],
    ...over,
  });

  it('copia preguntas de opciones con su origen', () => {
    expect(importQuestions([question({})], 'questions').content).toEqual([
      { statement: '¿Capital de Perú?', options: ['Lima', 'Quito'], correctAnswers: ['Lima'], sourceQuestionId: 'a'.repeat(24) },
    ]);
  });

  it('convierte emparejamiento en pares y completar en palabra con pista', () => {
    const matching = question({ type: 'matching', options: ['Perú', 'Chile'], correctAnswers: ['Lima', 'Santiago'] });
    expect(importQuestions([matching], 'pairs').content).toHaveLength(2);

    const blank = question({ type: 'fill-blank', options: [], correctAnswers: ['Kotlin', 'Java'] });
    expect(importQuestions([blank], 'words').content[0]).toMatchObject({ word: 'Kotlin', hint: '¿Capital de Perú?' });
  });

  it('informa lo que no pudo convertir sin frenar el resto', () => {
    const blank = question({ type: 'fill-blank', correctAnswers: ['x = 2 + 2'] });
    const result = importQuestions([blank, question({})], 'words');
    expect(result.content).toEqual([]);
    expect(result.skipped).toHaveLength(2);
    expect(result.skipped[0].reason).toContain('solo admite letras');
  });
});

describe('acceptsContent', () => {
  it('rechaza plantillas desconocidas y combinaciones sin sentido', () => {
    expect(acceptsContent('quiz', 'pairs')).toBe(true);
    expect(acceptsContent('match', 'items')).toBe(false);
    expect(acceptsContent('memory', 'pairs')).toBe(true);
    expect(acceptsContent('sort', 'groups')).toBe(true);
    expect(acceptsContent('sort', 'pairs')).toBe(false);
    expect(acceptsContent('hangman', 'words')).toBe(true);
    expect(acceptsContent('anagram', 'pairs')).toBe(false);
    expect(acceptsContent('wordsearch', 'words')).toBe(true);
    expect(acceptsContent('crossword', 'words')).toBe(true);
    expect(acceptsContent('truefalse', 'items')).toBe(false);
    expect(acceptsContent('cards', 'items')).toBe(true);
    expect(isScored('cards')).toBe(false);
    expect(isScored('box')).toBe(true);
    expect(acceptsContent('constructor', 'items')).toBe(false);
  });
});
