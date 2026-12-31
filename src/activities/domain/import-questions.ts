import { ContentError, ContentItem, ContentType, parseContent } from './activity-content';

export interface BankQuestion {
  id: string;
  type: string;
  statement: string;
  options: string[];
  correctAnswers: string[];
  imageUrl?: string;
}

export interface ImportResult {
  content: ContentItem[];
  /** Nunca se descarta en silencio: el docente ve qué quedó afuera y por qué. */
  skipped: { questionId: string; statement: string; reason: string }[];
}

const IMPORTABLE: Partial<Record<ContentType, string[]>> = {
  questions: ['single-choice', 'multiple-choice', 'true-false'],
  pairs: ['matching'],
  words: ['fill-blank'],
};

function toRawItems(question: BankQuestion, target: ContentType): Record<string, unknown>[] {
  const sourceQuestionId = question.id;
  if (target === 'pairs') {
    return question.options.map((left, i) => ({ left, right: question.correctAnswers[i], sourceQuestionId }));
  }
  if (target === 'words') {
    // fill-blank guarda variantes aceptadas; la primera es la principal.
    return [{ word: question.correctAnswers[0], hint: question.statement, sourceQuestionId }];
  }
  const { statement, options, correctAnswers, imageUrl } = question;
  return [{ statement, options, correctAnswers, imageUrl, sourceQuestionId }];
}

/** Copia preguntas del banco. Editar el banco después no altera la actividad. */
export function importQuestions(questions: BankQuestion[], target: ContentType): ImportResult {
  const result: ImportResult = { content: [], skipped: [] };

  for (const question of questions) {
    const skip = (reason: string) =>
      result.skipped.push({ questionId: question.id, statement: question.statement, reason });

    if (!IMPORTABLE[target]?.includes(question.type)) {
      skip('Este tipo de pregunta no se puede usar con este contenido');
      continue;
    }
    try {
      result.content.push(...parseContent(target, toRawItems(question, target)));
    } catch (err) {
      if (!(err instanceof ContentError)) throw err;
      skip(err.message.replace(/^Elemento \d+(, |: )/, ''));
    }
  }
  return result;
}
