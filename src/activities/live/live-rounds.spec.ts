import { ContentItem } from '../domain/activity-content';
import { buildLiveRounds, isCorrectAnswer, isValidAnswer, toPublicRound } from './live-rounds';

describe('buildLiveRounds', () => {
  const rng = () => 0.4;
  const pairs: ContentItem[] = [
    { left: 'Perú', right: 'Lima' },
    { left: 'Chile', right: 'Santiago' },
    { left: 'Ecuador', right: 'Quito' },
  ];
  const words: ContentItem[] = [{ word: 'Ñandú', hint: 'Ave' }, { word: 'sin fin', hint: 'Eterno' }];

  it('convierte pares en preguntas con la correcta entre las opciones', () => {
    const rounds = buildLiveRounds('quiz', 'pairs', pairs, false, rng);
    expect(rounds.map((r) => [r.statement, r.correct])).toEqual([
      ['Perú', ['Lima']],
      ['Chile', ['Santiago']],
      ['Ecuador', ['Quito']],
    ]);
    rounds.forEach((r) => expect(r.options).toContain(r.correct[0]));
  });

  it('omite elementos que están en todas las categorías', () => {
    const groups = [{ category: 'A', items: ['x', 'y'] }, { category: 'B', items: ['y'] }];
    expect(buildLiveRounds('quiz', 'groups', groups, false, rng)).toHaveLength(1);
  });

  it('en verdadero/falso el veredicto correcto coincide con la respuesta propuesta', () => {
    const rounds = buildLiveRounds('truefalse', 'pairs', pairs, false, rng);
    const solution = { Perú: 'Lima', Chile: 'Santiago', Ecuador: 'Quito' };
    rounds.forEach((r) => {
      expect(r.correct).toEqual([solution[r.statement] === r.candidate ? 'Verdadero' : 'Falso']);
    });
    expect(new Set(rounds.map((r) => r.correct[0])).size).toBe(2);
  });

  it('una pregunta que ya era de verdadero/falso se muestra sin respuesta propuesta', () => {
    const content = [{ statement: 'El sol es una estrella', options: ['Verdadero', 'Falso'], correctAnswers: ['Verdadero'] }];
    const [round] = buildLiveRounds('truefalse', 'questions', content, false, rng);
    expect(round.candidate).toBeUndefined();
    expect(round.correct).toEqual(['Verdadero']);
  });

  it('el anagrama conserva la Ñ y los espacios, y nunca sale resuelto', () => {
    const [bird, endless] = buildLiveRounds('anagram', 'words', words, false, () => 0.999);
    expect(bird.correct).toEqual(['ÑANDÚ']);
    expect(bird.tiles.join('')).not.toBe('ÑANDÚ');
    expect(endless.cells[3]).toBe(' ');
    expect(endless.correct).toEqual(['SINFIN']);
  });

  it.each([
    ['lista simple', 'quiz', 'items', [{ text: 'a' }]],
    ['anagrama sin palabras', 'anagram', 'pairs', pairs],
    ['palabras sin pista', 'quiz', 'words', [{ word: 'sol' }, { word: 'mar' }]],
    ['más de 50 rondas', 'quiz', 'pairs', Array.from({ length: 51 }, (_, i) => ({ left: `${i}`, right: `r${i}` }))],
  ])('rechaza %s', (_name, mode: any, type: any, content: any) => {
    expect(() => buildLiveRounds(mode, type, content, false, rng)).toThrow();
  });

  it('la versión pública no lleva la solución', () => {
    buildLiveRounds('truefalse', 'pairs', pairs, false, rng).forEach((round) => {
      const visible = toPublicRound(round);
      expect(visible).not.toHaveProperty('correct');
      expect(visible).not.toHaveProperty('answerText');
    });
  });

  it('valida la forma de la respuesta y corrige sin importar el orden', () => {
    const content = [{ statement: '¿Pares?', options: ['1', '2', '4'], correctAnswers: ['2', '4'] }];
    const [multiple] = buildLiveRounds('quiz', 'questions', content, false, rng);
    expect(isCorrectAnswer(multiple, ['4', '2'])).toBe(true);
    expect(isCorrectAnswer(multiple, ['2'])).toBe(false);
    expect(isValidAnswer(multiple, ['2', '2'])).toBe(false);
    expect(isValidAnswer(multiple, ['9'])).toBe(false);

    const [single] = buildLiveRounds('quiz', 'pairs', pairs, false, rng);
    expect(isValidAnswer(single, single.options.slice(0, 2))).toBe(false);

    const [anagram] = buildLiveRounds('anagram', 'words', words, false, rng);
    expect(isValidAnswer(anagram, ['OTRA'])).toBe(false);
    expect(isValidAnswer(anagram, [anagram.tiles.join('')])).toBe(true);
  });
});
