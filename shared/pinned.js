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
