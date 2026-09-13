/**
 * Normaliza texto libre del alumno para compararlo o agruparlo.
 *
 * NFD + quitar diacríticos + minúsculas + trim + colapsar espacios.
 * Intencionalmente SIN stemming: "innovación" e "innovaciones" NO se fusionan.
 * En español el stemming se equivoca feo ("mes"/"mesa", "vino"/"vinos") y este
 * valor se persiste, así que fusionar de más no es reversible.
 *
 * Lo consumen live-quizzes (corrección de fill-blank) y word-clouds (agrupación).
 */
export function normalizeText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
