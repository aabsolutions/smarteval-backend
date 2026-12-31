import { normalizeText } from '../../common/utils/text-normalize.util';

export const MIN_NICKNAME = 2;
export const MAX_NICKNAME = 20;
const PATTERN = /^[\p{L}\p{M}\p{N} ._-]+$/u;

/** Filtro básico: el resto lo modera el docente borrando la partida. */
const BLOCKED = new Set([
  'puta', 'puto', 'putas', 'putos', 'mierda', 'verga', 'pija', 'concha', 'pene', 'culo', 'pendejo', 'pendeja',
  'cabron', 'zorra', 'marica', 'maricon', 'mongolico', 'hdp', 'hijueputa', 'chucha', 'nazi', 'hitler',
  'fuck', 'shit', 'bitch', 'porn', 'porno', 'sexo',
]);

/** Dos apodos con la misma clave son el mismo jugador en el ranking. */
export function nicknameKey(nickname: string): string {
  return normalizeText(nickname);
}

/** Devuelve el apodo limpio, o null si no se puede usar. */
export function cleanNickname(raw: string): string | null {
  const nickname = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (nickname.length < MIN_NICKNAME || nickname.length > MAX_NICKNAME || !PATTERN.test(nickname)) return null;
  // Por palabra completa: buscar dentro del texto bloquearía "Computo" o "Penélope".
  const words = nicknameKey(nickname).split(/[ ._-]+/);
  return words.some((word) => BLOCKED.has(word)) || !words.some(Boolean) ? null : nickname;
}
