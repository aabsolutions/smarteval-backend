/**
 * Vida del access_token, en segundos.
 *
 * Fuente ÚNICA de verdad: la usan tanto el `signOptions` del JwtModule (que
 * define el claim `exp` real del JWT) como el `expires_in` que viaja en la
 * respuesta de login/refresh.
 *
 * Estaban duplicados —'1h' en el módulo y 3600 hardcodeado dos veces en el
 * service—, así que tocar uno solo dejaba al cliente creyendo un vencimiento
 * distinto al real. El frontend web calcula su vencimiento con `expires_in`
 * (TokenService.save: `exp = currentTimestamp() + expires_in`), no leyendo el
 * JWT, así que esa desincronización lo hacía refrescar antes o después de lo
 * debido.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 2 * 60 * 60; // 2 horas
