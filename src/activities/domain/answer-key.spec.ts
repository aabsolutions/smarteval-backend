import { AnswerError, buildAnswerKey, scoreAnswers } from './answer-key';
import { cleanNickname, nicknameKey } from './nickname';

describe('scoreAnswers', () => {
  const key = buildAnswerKey('questions', [
    { statement: 'a', options: ['1', '2'], correctAnswers: ['1'] },
    { statement: 'b', options: ['1', '2', '3'], correctAnswers: ['1', '2'] },
  ]);

  it('exige todas las correctas y ninguna de más', () => {
    expect(scoreAnswers(key, [{ ref: '0', values: ['1'] }, { ref: '1', values: ['2', '1'] }], 9999)).toBe(2);
    expect(scoreAnswers(key, [{ ref: '1', values: ['1'] }], 9999)).toBe(0);
    expect(scoreAnswers(key, [{ ref: '1', values: ['1', '1'] }], 9999)).toBe(0);
    expect(scoreAnswers(key, [{ ref: '1', values: ['1', '2', '3'] }], 9999)).toBe(0);
    expect(scoreAnswers(key, [], 0)).toBe(0);
  });

  it.each([
    ['repetir un elemento', [{ ref: '0', values: ['1'] }, { ref: '0', values: ['1'] }], 9999],
    ['un elemento inexistente', [{ ref: '7', values: ['1'] }], 9999],
    ['un tiempo imposible', [{ ref: '0', values: ['1'] }], 20],
  ])('rechaza %s', (_name, answers, duration) => {
    expect(() => scoreAnswers(key, answers, duration)).toThrow(AnswerError);
  });

  it('en verdadero/falso acierta quien rechaza una respuesta equivocada', () => {
    const score = (...values: string[]) => scoreAnswers(key, [{ ref: '1', values }], 9999, 'truefalse');
    expect(score('1', 'V')).toBe(1);
    expect(score('2', 'V')).toBe(1);
    expect(score('3', 'F')).toBe(1);
    expect(score('3', 'V')).toBe(0);
    expect(score('1', 'F')).toBe(0);
    expect(score('1')).toBe(0);
    expect(score()).toBe(0);
    expect(score('3', 'F', 'F')).toBe(0);
  });

  it('una palabra no adivinada llega sin valores y no suma', () => {
    const words = buildAnswerKey('words', [{ word: 'ñandú' }, { word: 'sol' }]);
    expect(scoreAnswers(words, [{ ref: '0', values: [] }, { ref: '1', values: ['sol'] }], 9999)).toBe(1);
  });

  it('en grupos omite lo que pertenece a todas las categorías', () => {
    const groups = buildAnswerKey('groups', [
      { category: 'A', items: ['x', 'comun'] },
      { category: 'B', items: ['comun', 'y'] },
    ]);
    expect([...groups]).toEqual([['0:0', ['A']], ['1:1', ['B']]]);
  });
});

describe('cleanNickname', () => {
  it('acepta nombres reales, incluso los que contienen una palabra bloqueada', () => {
    expect(cleanNickname('  Ñusta   99 ')).toBe('Ñusta 99');
    expect(cleanNickname('Penélope')).toBe('Penélope');
    expect(cleanNickname('Computo')).toBe('Computo');
  });

  it.each(['a', 'x'.repeat(21), '<b>hola</b>', 'el PUTO amo', 'mi_e@mail', '---'])('rechaza %s', (nickname) => {
    expect(cleanNickname(nickname)).toBeNull();
  });

  it('une variantes del mismo apodo', () => {
    expect(nicknameKey('José')).toBe(nicknameKey('jose'));
  });
});
