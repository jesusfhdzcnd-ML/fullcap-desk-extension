/**
 * Reglas puras de clasificación y visibilidad para elementos `position: fixed` y `position: sticky`,
 * incluyendo barras dinámicas que aparecen después del scroll (p. ej. barras flotantes de compra).
 */

/**
 * Clasifica un elemento según su estilo computado y rectángulo en pantalla.
 * @param {object} params
 * @param {string} params.position
 * @param {string} params.display
 * @param {{ top: number, bottom: number, width: number, height: number } | null} params.rect
 * @param {number} params.viewportW
 * @param {number} params.viewportH
 * @returns {{ kind: 'none' } | { kind: 'sticky', stuckNearTop: boolean } | { kind: 'fixed', isBottom: boolean, distFromBottom: number }}
 */
export function classifyPinnedElement({ position, display, rect, viewportW, viewportH }) {
  if (display === 'none') {
    return { kind: 'none' };
  }

  if (position === 'sticky') {
    const maxBarH = viewportH > 0 ? Math.min(200, viewportH * 0.3) : 200;
    const minBarW = viewportW > 0 ? viewportW * 0.4 : 0;
    return {
      kind: 'sticky',
      stuckNearTop: Boolean(
        rect &&
          rect.height > 0 &&
          rect.height <= maxBarH &&
          rect.width >= minBarW &&
          rect.top <= 60 &&
          rect.bottom > 0,
      ),
    };
  }

  if (position === 'fixed') {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { kind: 'none' };
    }
    if (rect.width >= viewportW * 0.75 && rect.height >= viewportH * 0.75) {
      return { kind: 'none' };
    }
    if (rect.bottom <= 0) {
      return { kind: 'fixed', isBottom: false, distFromBottom: viewportH };
    }
    const isBottom = rect.top >= viewportH * 0.5;
    const distFromBottom = Math.max(0, viewportH - rect.top);
    return { kind: 'fixed', isBottom, distFromBottom };
  }

  return { kind: 'none' };
}

/**
 * Decide si un elemento `fixed` debe mostrarse o permanecer oculto en el bloque actual de scroll.
 * @param {{ isBottom: boolean, distFromBottom: number, appearedAfterScroll?: boolean }} entry
 * @param {{ isFirst: boolean, isLast: boolean, remainingBottomPx?: number }} tileCtx
 * @returns {boolean}
 */
export function shouldShowFixedElement(entry, tileCtx) {
  const { isBottom, distFromBottom, appearedAfterScroll = false } = entry;
  const { isFirst, isLast, remainingBottomPx } = tileCtx;

  if (!isBottom) {
    return Boolean(isFirst && !appearedAfterScroll);
  }

  if (!isLast) {
    return false;
  }
  if (isFirst) {
    return true;
  }
  return typeof remainingBottomPx !== 'number' || distFromBottom <= remainingBottomPx + 4;
}

const OBSTRUCTIVE_ID_RE =
  /\b(?:onetrust|cookie[-_ ]?(?:banner|consent|notice|bar|modal|popup|policy|wall|settings)|gdpr|privacy[-_ ]?banner|consent[-_ ]?banner|cc-window|didomi|cookiebot|truste|zip[-_ ]?code|postal[-_ ]?code|store[-_ ]?(?:selector|locator|location|modal|banner)|location[-_ ]?(?:modal|banner|popup|prompt)|delivery[-_ ]?(?:modal|location)|modal[-_ ]?backdrop|overlay[-_ ]?backdrop|promo[-_ ]?(?:modal|popup|banner|overlay)|newsletter[-_ ]?(?:modal|popup|overlay)|subscribe[-_ ]?(?:modal|popup)|app[-_ ]?download[-_ ]?banner|smart[-_ ]?banner|interstitial|chat[-_ ]?widget|intercom|zendesk|livechat|whatsapp[-_ ]?float)\b/i;

const ZIP_LOCATION_TEXT_RE =
  /(?:zip\s*code|c[oó]digo\s*postal|ingresa\s+tu\s+c\.?\s*p\.?|selecciona\s+tu\s+tienda|elige\s+tu\s+tienda|select\s+your\s+(?:store|location|zip)|choose\s+your\s+(?:location|store)|ubicación\s+de\s+entrega|delivery\s+location|store\s+location|set\s+(?:your\s+)?location)/i;

const COOKIE_TEXT_RE = /\bcookies?\b/i;
const COOKIE_ACTION_TEXT_RE =
  /(?:accept|aceptar|agree|consent|reject|rechazar|configurar|privacidad|privacy|preferences|preferencias)/i;

/**
 * Determina si un elemento flotante corresponde a un pop-up, modal o banner obstructivo
 * (cookies, código postal/ZIP, ubicación de tienda, promos o chats) que debe ocultarse
 * temporalmente antes de tomar la captura de pantalla.
 * @param {object} params
 * @returns {boolean}
 */
export function isObstructivePopupCandidate({
  tagName = '',
  role = '',
  ariaModal = false,
  id = '',
  className = '',
  ariaLabel = '',
  textSnippet = '',
  position = '',
  zIndex = 0,
  rect = null,
  viewportW = 0,
  viewportH = 0,
  containsMainContent = false,
} = {}) {
  if (containsMainContent) return false;
  const tag = String(tagName || '').toUpperCase();
  if (
    !tag ||
    tag === 'HTML' ||
    tag === 'BODY' ||
    tag === 'MAIN' ||
    tag === 'ARTICLE' ||
    tag === 'HEADER' ||
    tag === 'NAV'
  ) {
    return false;
  }
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;

  const idStr = String(id || '');
  if (idStr === '__fullcap_spark_comment_host__') return true;

  const pos = String(position || '').toLowerCase();
  const isModalRole =
    String(role || '').toLowerCase() === 'dialog' ||
    String(role || '').toLowerCase() === 'alertdialog' ||
    Boolean(ariaModal);
  const numericZ = Number.isFinite(Number(zIndex)) ? Number(zIndex) : 0;

  if (pos !== 'fixed' && !(pos === 'absolute' && (numericZ >= 50 || isModalRole))) {
    return false;
  }

  // No ocultar contenedores que cubran casi toda la página si son scrollers de contenido, salvo diálogos/backdrops explícitos
  const coversNearlyWholeScreen =
    viewportW > 0 &&
    viewportH > 0 &&
    rect.width >= viewportW * 0.85 &&
    rect.height >= viewportH * 0.85;

  const metaStr = `${idStr} ${String(className || '')} ${String(ariaLabel || '')}`;
  if (OBSTRUCTIVE_ID_RE.test(metaStr)) {
    return true;
  }

  const text = String(textSnippet || '').trim();
  if (coversNearlyWholeScreen && !isModalRole) {
    return false;
  }

  if (text && text.length <= 700 && ZIP_LOCATION_TEXT_RE.test(text)) {
    if (isModalRole || pos === 'fixed' || numericZ >= 50) {
      return true;
    }
  }

  const maxBannerH = viewportH > 0 ? viewportH * 0.55 : 420;
  if (
    (pos === 'fixed' || isModalRole) &&
    rect.height <= maxBannerH &&
    text &&
    text.length <= 650 &&
    COOKIE_TEXT_RE.test(text) &&
    COOKIE_ACTION_TEXT_RE.test(text)
  ) {
    return true;
  }

  return false;
}
