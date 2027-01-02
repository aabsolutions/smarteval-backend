import { ActivitySession, ActivitySessionAnswer } from './activity-session.schema';
import { toPublicRound } from './live-rounds';

export interface RankingRow {
  rank: number;
  userId: string;
  name: string;
  totalScore: number;
  correctAnswers: number;
}

const TOP_BETWEEN_ROUNDS = 5;
const TOP_FINAL = 10;

/** Hasta acá se aceptan respuestas: lo que tarda en llegar una enviada sobre la hora. */
export const GRACE_MS = 700;

export function roundEndsAt(session: ActivitySession): number {
  return session.roundStartedAt.getTime() + session.roundSeconds * 1000;
}

/**
 * Lo que ven todos, docente incluido: su pantalla está proyectada, así que
 * tampoco puede recibir la solución antes de que cierre la ronda.
 */
export function publicState(session: ActivitySession, answers: ActivitySessionAnswer[], ranking: RankingRow[]) {
  const { status, currentRound, rounds } = session;
  const round = status === 'question' || status === 'reveal' ? rounds[currentRound] : null;
  const showRanking = status === 'reveal' || status === 'finished';
  return {
    sessionId: session._id.toString(),
    title: session.title,
    status,
    roundIndex: currentRound,
    totalRounds: rounds.length,
    roundSeconds: session.roundSeconds,
    // Un plazo y no una hora: el reloj del celular puede estar corrido.
    remainingMs: status === 'question' ? Math.max(0, roundEndsAt(session) - Date.now()) : 0,
    round: round && toPublicRound(round),
    reveal:
      status === 'reveal'
        ? {
            correct: round.correct,
            answerText: round.answerText,
            counts: round.options.map((option) => answers.filter((a) => a.values.includes(option)).length),
            correctCount: answers.filter((a) => a.correct).length,
            answeredCount: answers.length,
          }
        : null,
    ranking: showRanking
      ? ranking
          .slice(0, status === 'finished' ? TOP_FINAL : TOP_BETWEEN_ROUNDS)
          .map(({ rank, name, totalScore }) => ({ rank, name, score: totalScore }))
      : null,
  };
}

/** Lo que solo ve cada alumno. Mientras la ronda está abierta no dice si acertó. */
export function privateState(
  session: ActivitySession,
  userId: string,
  answers: ActivitySessionAnswer[],
  ranking: RankingRow[],
) {
  const answer = answers.find((a) => a.userId === userId);
  const base = { roundIndex: session.currentRound, values: answer?.values ?? null };
  if (session.status !== 'reveal' && session.status !== 'finished') return base;
  const row = ranking.find((r) => r.userId === userId);
  return {
    ...base,
    ...(session.status === 'reveal' && { correct: answer?.correct ?? false, points: answer?.points ?? 0 }),
    score: row?.totalScore ?? 0,
    rank: row?.rank ?? null,
    correctAnswers: row?.correctAnswers ?? 0,
  };
}
