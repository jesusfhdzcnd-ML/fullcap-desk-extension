/**
 * Utilidades puras (sin dependencias de DOM ni APIs chrome.*) para clasificar
 * errores de canales de mensajería y cierre de pestañas/ventanas durante una captura.
 */

const MESSAGE_CHANNEL_CLOSED_RE =
  /message channel closed before a response was received|message port closed before a response was received|receiving end does not exist|back\/forward cache|extension context invalidated/i;

const TAB_OR_WINDOW_GONE_RE =
  /no tab with id|no window with id|tab was closed|window was closed|frame was removed|cannot access contents of url/i;

/**
 * Determina si un error corresponde al cierre o invalidación del canal de mensajería
 * (por recarga, navegación o cierre de la pestaña mientras había un mensaje pendiente).
 * @param {unknown} err
 * @returns {boolean}
 */
export function isMessageChannelClosedError(err) {
  const msg = typeof err === 'string' ? err : err?.message || String(err || '');
  return MESSAGE_CHANNEL_CLOSED_RE.test(msg);
}

/**
 * Determina si un error indica que la pestaña, marco o ventana dejó de existir.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isTabOrWindowGoneError(err) {
  const msg = typeof err === 'string' ? err : err?.message || String(err || '');
  return TAB_OR_WINDOW_GONE_RE.test(msg);
}

/**
 * Crea un Error marcado explícitamente como cancelación iniciada o provocada por cierre de vista.
 * @param {string} [message]
 * @returns {Error & { cancelled: boolean }}
 */
export function createCancelledError(message = 'Captura cancelada.') {
  const err = new Error(message);
  err.cancelled = true;
  return err;
}

/**
 * Indica si un error de captura representa una interrupción esperada del entorno
 * (cancelación, cierre o navegación/recarga de pestaña) y no un bug interno de la extensión.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isExpectedCaptureInterruption(err) {
  return Boolean(
    err?.cancelled ||
      err?.expectedInterruption ||
      isMessageChannelClosedError(err) ||
      isTabOrWindowGoneError(err),
  );
}

/**
 * Traduce errores crudos de mensajería de Chrome/Edge en mensajes claros en español para el usuario.
 * @param {unknown} err
 * @returns {string}
 */
export function formatCaptureError(err) {
  if (isMessageChannelClosedError(err)) {
    return 'La pestaña se recargó, navegó o cerró durante la captura. Inténtalo de nuevo sin recargar la página.';
  }
  if (isTabOrWindowGoneError(err)) {
    return 'La pestaña o ventana se cerró antes de terminar la captura.';
  }
  return err?.message || String(err || 'Error desconocido durante la captura');
}
