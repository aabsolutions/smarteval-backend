import { ContentItem, ContentType, GroupItem, PairItem, QuestionItem, WordItem } from './activity-content';

/** Primera respuesta del jugador a un elemento. `ref` identifica al elemento en el contenido. */
export interface PlayAnswer {
  ref: string;
  values: string[];
}

export class AnswerError extends Error {}

/** Por debajo de esto no responde una persona. */
const MIN_MS_PER_ANSWER = 150;

/**
 * ref → respuestas correctas. Las refs son el índice del elemento ("3"), o
 * "categoría:elemento" en grupos ("1:4"). engine/game-models.ts del frontend
 * genera las mismas: si cambia una, cambia la otra.
 */
export function buildAnswerKey(contentType: ContentType, content: ContentItem[]): Map<string, string[]> {
  switch (contentType) {
    case 'questions':
      return new Map((content as QuestionItem[]).map((q, i) => [`${i}`, q.correctAnswers]));
    case 'pairs':
      return new Map((content as PairItem[]).map((pair, i) => [`${i}`, [pair.right]]));
    case 'words':
      return new Map((content as WordItem[]).map((entry, i) => [`${i}`, [entry.word]]));
    case 'groups': {
      const groups = content as GroupItem[];
      return new Map(
        groups.flatMap((group, g) =>
          group.items.flatMap((item, i): [string, string[]][] =>
            // Si está en todas las categorías no hay pregunta posible: el juego la omite.
            groups.every((other) => other.items.includes(item)) ? [] : [[`${g}:${i}`, [group.category]]],
          ),
        ),
      );
    }
    default:
      return new Map();
  }
}

type Judge = (correct: string[], values: string[]) => boolean;

const exactMatch: Judge = (correct, values) => {
  const given = new Set(values);
  return given.size === correct.length && correct.every((value) => given.has(value));
};

/**
 * Verdadero/falso manda [respuesta propuesta, 'V' | 'F']. Decir "falso" de una
 * respuesta equivocada es acertar, y eso no se ve comparando textos.
 */
const verdictMatch: Judge = (correct, [candidate, verdict, ...rest]) =>
  rest.length === 0 && (verdict === 'V' || verdict === 'F') && correct.includes(candidate) === (verdict === 'V');

/** El cliente nunca informa un puntaje: manda respuestas y acá se corrigen. */
export function scoreAnswers(
  key: Map<string, string[]>,
  answers: PlayAnswer[],
  durationMs: number,
  templateKey?: string,
): number {
  const isCorrect = templateKey === 'truefalse' ? verdictMatch : exactMatch;
  if (durationMs < answers.length * MIN_MS_PER_ANSWER) {
    throw new AnswerError('La partida terminó demasiado rápido');
  }
  const seen = new Set<string>();
  let score = 0;
  for (const { ref, values } of answers) {
    const correct = key.get(ref);
    if (!correct || seen.has(ref)) throw new AnswerError('Las respuestas no corresponden a esta actividad');
    seen.add(ref);
    if (isCorrect(correct, values)) score++;
  }
  return score;
}
