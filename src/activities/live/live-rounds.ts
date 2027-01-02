import {
  ContentError,
  ContentItem,
  ContentType,
  GroupItem,
  PairItem,
  QuestionItem,
  WordItem,
} from '../domain/activity-content';

export const LIVE_MODES = ['quiz', 'truefalse', 'anagram'] as const;
export type LiveMode = (typeof LIVE_MODES)[number];

/** Lo único de una ronda que puede viajar antes de que cierre. */
export interface PublicRound {
  kind: 'choice' | 'anagram';
  statement: string;
  imageUrl?: string;
  /** Verdadero/falso: la respuesta propuesta que hay que juzgar. */
  candidate?: string;
  options: string[];
  multiple: boolean;
  /** Anagrama: un espacio o guion queda fijo; null es un hueco para una letra. */
  cells?: (string | null)[];
  tiles?: string[];
}

export interface LiveRound extends PublicRound {
  correct: string[];
  /** La solución escrita para mostrarla al cerrar la ronda. */
  answerText: string;
}

export type Rng = () => number;

export const MAX_ROUNDS = 50;
const MAX_DISTRACTORS = 3;
const TRUE = 'Verdadero';
const FALSE = 'Falso';

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const unique = (items: string[]) => [...new Set(items)];

function choice(statement: string, options: string[], correct: string[], imageUrl?: string): LiveRound {
  return {
    kind: 'choice',
    statement,
    options,
    correct,
    multiple: correct.length > 1,
    answerText: correct.join(', '),
    ...(imageUrl && { imageUrl }),
  };
}

function withDistractors(correct: string, pool: string[], rng: Rng): string[] {
  const others = shuffled(unique(pool).filter((option) => option !== correct), rng);
  return shuffled([correct, ...others.slice(0, MAX_DISTRACTORS)], rng);
}

/** Mismas reglas que buildQuiz() del frontend: el contenido se juega igual en vivo que proyectado. */
function buildQuiz(type: ContentType, content: ContentItem[], shuffle: boolean, rng: Rng): LiveRound[] {
  switch (type) {
    case 'questions':
      return (content as QuestionItem[]).map((q) =>
        choice(
          q.statement,
          shuffle && q.options.length > 2 ? shuffled(q.options, rng) : q.options,
          q.correctAnswers,
          q.imageUrl,
        ),
      );
    case 'pairs': {
      const pairs = content as PairItem[];
      const pool = pairs.map((pair) => pair.right);
      if (unique(pool).length < 2) throw new ContentError('Necesita al menos 2 respuestas distintas');
      return pairs.map(({ left, right }) => choice(left, withDistractors(right, pool, rng), [right]));
    }
    case 'words': {
      const words = content as WordItem[];
      if (words.some((entry) => !entry.hint)) throw new ContentError('Todas las palabras necesitan pista');
      if (words.length < 2) throw new ContentError('Necesita al menos 2 palabras');
      const pool = words.map((entry) => entry.word);
      return words.map(({ word, hint }) => choice(hint, withDistractors(word, pool, rng), [word]));
    }
    case 'groups': {
      const groups = content as GroupItem[];
      const rounds = groups.flatMap((group) =>
        group.items.flatMap((item) => {
          // Un elemento puede estar en dos categorías: la otra no sirve de distractor.
          const pool = groups.filter((other) => !other.items.includes(item)).map((other) => other.category);
          return pool.length === 0
            ? []
            : [choice(`¿A qué categoría pertenece «${item}»?`, withDistractors(group.category, pool, rng), [group.category])];
        }),
      );
      if (rounds.length === 0) throw new ContentError('Necesita al menos 2 categorías distintas');
      return rounds;
    }
    default:
      throw new ContentError('Una lista simple no tiene respuestas correctas: no se puede jugar en vivo');
  }
}

function toTrueFalse(rounds: LiveRound[], rng: Rng): LiveRound[] {
  // Mitad y mitad: con una moneda por ronda puede salir casi todo verdadero.
  const wantTrue = shuffled(rounds.map((_, i) => i % 2 === 0), rng);
  return rounds.map(({ statement, options, correct, imageUrl }, i) => {
    const plain = options.find((option) => option.toLowerCase() === 'verdadero');
    if (plain && options.length === 2 && options.some((option) => option.toLowerCase() === 'falso')) {
      return choice(statement, [TRUE, FALSE], [correct.includes(plain) ? TRUE : FALSE], imageUrl);
    }
    const wrong = options.filter((option) => !correct.includes(option));
    const isTrue = wantTrue[i] || wrong.length === 0;
    const round = choice(statement, [TRUE, FALSE], [isTrue ? TRUE : FALSE], imageUrl);
    return {
      ...round,
      candidate: shuffled(isTrue ? correct : wrong, rng)[0],
      answerText: isTrue ? TRUE : `${FALSE}. La respuesta es: ${correct.join(', ')}`,
    };
  });
}

function buildAnagram(type: ContentType, content: ContentItem[], rng: Rng): LiveRound[] {
  if (type !== 'words') throw new ContentError('El anagrama necesita contenido de tipo Palabras');
  return (content as WordItem[]).map(({ word, hint }) => {
    const chars = [...word.normalize('NFC').toUpperCase()];
    const isFixed = (char: string) => /[' -]/.test(char);
    const solution = chars.filter((char) => !isFixed(char));
    if (unique(solution).length < 2) {
      throw new ContentError(`«${word}» no se puede desordenar: necesita 2 letras distintas`);
    }
    const mixed = shuffled(solution, rng);
    return {
      kind: 'anagram',
      statement: hint ?? '',
      options: [],
      multiple: false,
      cells: chars.map((char) => (isFixed(char) ? char : null)),
      // Al azar puede salir ya resuelta: con dos letras distintas, correr un lugar la desarma.
      tiles: mixed.join('') === solution.join('') ? [...mixed.slice(1), mixed[0]] : mixed,
      correct: [solution.join('')],
      answerText: word,
    };
  });
}

/** Lanza ContentError, con el motivo escrito para el docente, si no se puede jugar. */
export function buildLiveRounds(
  mode: LiveMode,
  type: ContentType,
  content: ContentItem[],
  shuffle: boolean,
  rng: Rng = Math.random,
): LiveRound[] {
  let rounds = mode === 'anagram' ? buildAnagram(type, content, rng) : buildQuiz(type, content, shuffle, rng);
  if (rounds.length > MAX_ROUNDS) {
    throw new ContentError(`En vivo se admiten hasta ${MAX_ROUNDS} rondas y esta actividad tiene ${rounds.length}`);
  }
  if (mode === 'truefalse') rounds = toTrueFalse(rounds, rng);
  return shuffle ? shuffled(rounds, rng) : rounds;
}

/** Lista cerrada de campos: agregar uno a LiveRound no lo publica solo. */
export function toPublicRound(round: LiveRound): PublicRound {
  const { kind, statement, imageUrl, candidate, options, multiple, cells, tiles } = round;
  return { kind, statement, imageUrl, candidate, options, multiple, cells, tiles };
}

/** Si la respuesta tiene una forma posible para esa ronda. No dice nada de si es correcta. */
export function isValidAnswer(round: PublicRound, values: string[]): boolean {
  if (round.kind === 'anagram') {
    return values.length === 1 && [...values[0]].sort().join('') === [...round.tiles].sort().join('');
  }
  return (
    values.length > 0 &&
    (round.multiple || values.length === 1) &&
    new Set(values).size === values.length &&
    values.every((value) => round.options.includes(value))
  );
}

export function isCorrectAnswer(round: LiveRound, values: string[]): boolean {
  return values.length === round.correct.length && round.correct.every((value) => values.includes(value));
}
