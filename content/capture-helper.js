/**
 * Script de contenido idempotente (script clásico, sin import/export).
 * Gestiona:
 * - Detección de scroll de documento o contenedor SPA interno
 * - Desactivación temporal de scroll-behavior: smooth y elementos fixed/sticky repetidos
 * - Captura directa de fotograma completo de escritorio (Primary Mode) usando streamId en el mismo origen
 */
(() => {
  if (window.__FULLCAP_HELPER_INSTALLED__) {
    return;
  }
  window.__FULLCAP_HELPER_INSTALLED__ = true;

  const STYLE_ID = '__fullcap_no_smooth__';
  const SEMI_HUD_ID = '__fullcap_semimanual_hud__';

  const state = {
    scrollContainer: null,
    isContainerScroll: false,
    originalScrollY: null,
    originalScrollX: null,
    savedDocOverflowX: null,
    savedBodyOverflowX: null,
    containerSavedOverflowX: null,
    containerOriginalScrollLeft: null,
    fixedMap: new Map(),
    stickyMap: new Map(),
    popupMap: new Map(),
    semiManual: {
      stream: null,
      trackEndedHandler: null,
      hudHost: null,
      hudStatusEl: null,
      hudCountEl: null,
      hudHintEl: null,
      shortcutLabel: 'Alt+Shift+L',
      frameCount: 0,
    },
  };

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function nextFrame(maxWaitMs = 120) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, maxWaitMs);
      requestAnimationFrame(finish);
    });
  }

  function grabFrameWithTimeout(imageCapture, timeoutMs = 1500) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(null);
      }, timeoutMs);
      Promise.resolve()
        .then(() => imageCapture.grabFrame())
        .then(
          (bitmap) => {
            if (settled) {
              bitmap?.close?.();
              return;
            }
            settled = true;
            clearTimeout(timer);
            resolve(bitmap);
          },
          () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(null);
          },
        );
    });
  }

  function findDominantScrollContainer() {
    const docEl = document.scrollingElement || document.documentElement;
    const docScrollH = Math.max(
      docEl ? docEl.scrollHeight : 0,
      document.documentElement ? document.documentElement.scrollHeight : 0,
      document.body ? document.body.scrollHeight : 0,
    );

    // Si el documento principal ya tiene desplazamiento real significativo, usarlo
    if (docScrollH > window.innerHeight + 20) {
      return null;
    }

    const minW = window.innerWidth * 0.5;
    const minH = window.innerHeight * 0.5;
    let bestEl = null;
    let bestScore = 0;

    const all = document.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === document.documentElement || el === document.body) continue;
      if (el.scrollHeight <= el.clientHeight + 50) continue;

      const style = getComputedStyle(el);
      const oy = style.overflowY;
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < minW || rect.height < minH) continue;
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) continue;

      const score = el.scrollHeight * rect.width;
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }
    return bestEl;
  }

  function getScrollMetrics() {
    const container = state.scrollContainer || findDominantScrollContainer();
    const docEl = document.scrollingElement || document.documentElement;
    const docClientW = document.documentElement?.clientWidth || window.innerWidth;
    const docClientH = document.documentElement?.clientHeight || window.innerHeight;
    const scrollbarCssWidth = Math.max(0, window.innerWidth - docClientW);
    const scrollbarCssHeight = Math.max(0, window.innerHeight - docClientH);

    const metrics = {
      screenX: window.screenX,
      screenY: window.screenY,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    };

    if (container) {
      const rect = container.getBoundingClientRect();
      const cs = getComputedStyle(container);
      const borderTop = parseFloat(cs.borderTopWidth) || 0;
      const borderBottom = parseFloat(cs.borderBottomWidth) || 0;
      const borderLeft = parseFloat(cs.borderLeftWidth) || 0;
      const borderRight = parseFloat(cs.borderRightWidth) || 0;
      const containerTopCss = Math.max(0, rect.top + borderTop);
      const containerLeftCss = Math.max(0, rect.left + borderLeft);
      const containerClientWidthCss = container.clientWidth;
      const containerClientHeightCss = Math.max(1, container.clientHeight);
      const containerScrollbarCss = Math.max(
        0,
        rect.width - borderLeft - borderRight - containerClientWidthCss,
      );
      const containerHScrollbarCss = Math.max(
        0,
        rect.height - borderTop - borderBottom - containerClientHeightCss,
      );

      return {
        isContainerScroll: true,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        clientWidth: docClientW,
        clientHeight: docClientH,
        scrollbarCssWidth,
        scrollbarCssHeight,
        scrollViewportHeight: containerClientHeightCss,
        scrollTotalHeight: Math.max(container.scrollHeight, containerClientHeightCss),
        maxScrollY: Math.max(0, container.scrollHeight - containerClientHeightCss),
        currentScrollY: container.scrollTop,
        containerTopCss,
        containerLeftCss,
        containerWidthCss: rect.width,
        containerClientWidthCss,
        containerClientHeightCss,
        containerScrollbarCss,
        containerHScrollbarCss,
        metrics,
      };
    }

    const totalH = Math.max(
      docEl ? docEl.scrollHeight : 0,
      document.documentElement ? document.documentElement.scrollHeight : 0,
      document.body ? document.body.scrollHeight : 0,
      docClientH,
    );

    return {
      isContainerScroll: false,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      clientWidth: docClientW,
      clientHeight: docClientH,
      scrollbarCssWidth,
      scrollbarCssHeight,
      scrollViewportHeight: docClientH,
      scrollTotalHeight: totalH,
      maxScrollY: Math.max(0, totalH - docClientH),
      currentScrollY: window.scrollY || (docEl ? docEl.scrollTop : 0) || 0,
      metrics,
    };
  }

  function setPageScrollY(y) {
    if (state.isContainerScroll && state.scrollContainer) {
      state.scrollContainer.scrollTop = y;
      return state.scrollContainer.scrollTop;
    }
    window.scrollTo({ left: 0, top: y, behavior: 'instant' });
    const docEl = document.scrollingElement || document.documentElement;
    return window.scrollY ?? (docEl ? docEl.scrollTop : 0);
  }

  function getCurrentScrollY() {
    if (state.isContainerScroll && state.scrollContainer) {
      return state.scrollContainer.scrollTop;
    }
    const docEl = document.scrollingElement || document.documentElement;
    return window.scrollY ?? (docEl ? docEl.scrollTop : 0);
  }

  function saveInlineProp(el, prop) {
    return {
      value: el.style.getPropertyValue(prop),
      priority: el.style.getPropertyPriority(prop),
    };
  }

  function restoreInlineProp(el, prop, saved) {
    if (!el || !el.isConnected) return;
    if (saved.value) {
      el.style.setProperty(prop, saved.value, saved.priority || '');
    } else {
      el.style.removeProperty(prop);
    }
  }

  function blurFocusedElement() {
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      active !== document.documentElement &&
      typeof active.blur === 'function'
    ) {
      try {
        active.blur();
      } catch {
        // ignorar
      }
    }
  }

  function neutralizeStickyElement(el) {
    el.setAttribute('data-fullcap-unsticky', '1');
    el.style.setProperty('position', 'relative', 'important');
    el.style.setProperty('top', 'auto', 'important');
    el.style.setProperty('right', 'auto', 'important');
    el.style.setProperty('bottom', 'auto', 'important');
    el.style.setProperty('left', 'auto', 'important');
  }

  function collectAllElements(root, out = []) {
    if (!root || !root.querySelectorAll) return out;
    const nodes = root.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      out.push(el);
      if (el.shadowRoot) {
        collectAllElements(el.shadowRoot, out);
      }
    }
    return out;
  }

  function classifyPinnedElement({ position, display, rect, viewportW, viewportH }) {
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
      return {
        kind: 'fixed',
        isBottom: rect.top >= viewportH * 0.5,
        distFromBottom: Math.max(0, viewportH - rect.top),
      };
    }
    return { kind: 'none' };
  }

  function shouldShowFixedElement(entry, tileCtx) {
    if (!entry.isBottom) {
      return Boolean(tileCtx.isFirst && !entry.appearedAfterScroll);
    }
    if (!tileCtx.isLast) {
      return false;
    }
    if (tileCtx.isFirst) {
      return true;
    }
    return (
      typeof tileCtx.remainingBottomPx !== 'number' ||
      entry.distFromBottom <= tileCtx.remainingBottomPx + 4
    );
  }

  function scanPinnedElements(hideSticky, appearedAfterScroll) {
    if (!hideSticky) return;

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const all = collectAllElements(document.documentElement);

    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === document.documentElement || el === document.body) continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;

      if (state.stickyMap.has(el)) {
        neutralizeStickyElement(el);
        continue;
      }

      if (state.fixedMap.has(el)) {
        continue;
      }

      if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;

      const rect = el.getBoundingClientRect();
      const info = classifyPinnedElement({
        position: cs.position,
        display: cs.display,
        rect,
        viewportW: vw,
        viewportH: vh,
      });

      if (info.kind === 'sticky') {
        state.stickyMap.set(el, {
          savedPosition: saveInlineProp(el, 'position'),
          savedTop: saveInlineProp(el, 'top'),
          savedRight: saveInlineProp(el, 'right'),
          savedBottom: saveInlineProp(el, 'bottom'),
          savedLeft: saveInlineProp(el, 'left'),
        });
        neutralizeStickyElement(el);

        if (appearedAfterScroll && info.stuckNearTop && !state.fixedMap.has(el)) {
          state.fixedMap.set(el, {
            isBottom: false,
            distFromBottom: vh,
            appearedAfterScroll: true,
            savedVisibility: saveInlineProp(el, 'visibility'),
            savedOpacity: saveInlineProp(el, 'opacity'),
          });
        }
        continue;
      }

      if (info.kind === 'fixed') {
        state.fixedMap.set(el, {
          isBottom: info.isBottom,
          distFromBottom: info.distFromBottom,
          appearedAfterScroll: Boolean(appearedAfterScroll),
          savedVisibility: saveInlineProp(el, 'visibility'),
          savedOpacity: saveInlineProp(el, 'opacity'),
        });
      }
    }
  }

  function applyFixedVisibility({ isFirst, isLast, remainingBottomPx }) {
    for (const [el, entry] of state.fixedMap.entries()) {
      if (!el.isConnected) continue;

      const shouldShow = shouldShowFixedElement(entry, { isFirst, isLast, remainingBottomPx });
      if (shouldShow) {
        el.removeAttribute('data-fullcap-hidden');
        restoreInlineProp(el, 'visibility', entry.savedVisibility);
        restoreInlineProp(el, 'opacity', entry.savedOpacity);
      } else {
        el.setAttribute('data-fullcap-hidden', '1');
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('opacity', '0', 'important');
      }
    }
  }

  const OBSTRUCTIVE_ID_RE =
    /\b(?:onetrust|cookie[-_ ]?(?:banner|consent|notice|bar|modal|popup|policy|wall|settings)|gdpr|privacy[-_ ]?banner|consent[-_ ]?banner|cc-window|didomi|cookiebot|truste|zip[-_ ]?code|postal[-_ ]?code|store[-_ ]?(?:selector|locator|location|modal|banner)|location[-_ ]?(?:modal|banner|popup|prompt)|delivery[-_ ]?(?:modal|location)|modal[-_ ]?backdrop|overlay[-_ ]?backdrop|promo[-_ ]?(?:modal|popup|banner|overlay)|newsletter[-_ ]?(?:modal|popup|overlay)|subscribe[-_ ]?(?:modal|popup)|app[-_ ]?download[-_ ]?banner|smart[-_ ]?banner|interstitial|chat[-_ ]?widget|intercom|zendesk|livechat|whatsapp[-_ ]?float)\b/i;

  const ZIP_LOCATION_TEXT_RE =
    /(?:zip\s*code|c[oó]digo\s*postal|ingresa\s+tu\s+c\.?\s*p\.?|selecciona\s+tu\s+tienda|elige\s+tu\s+tienda|select\s+your\s+(?:store|location|zip)|choose\s+your\s+(?:location|store)|ubicación\s+de\s+entrega|delivery\s+location|store\s+location|set\s+(?:your\s+)?location)/i;

  const COOKIE_TEXT_RE = /\bcookies?\b/i;
  const COOKIE_ACTION_TEXT_RE =
    /(?:accept|aceptar|agree|consent|reject|rechazar|configurar|privacidad|privacy|preferences|preferencias)/i;

  function isObstructivePopupCandidate({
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
    if (idStr === '__fullcap_spark_comment_host__' || idStr === SEMI_HUD_ID) return true;

    const pos = String(position || '').toLowerCase();
    const isModalRole =
      String(role || '').toLowerCase() === 'dialog' ||
      String(role || '').toLowerCase() === 'alertdialog' ||
      Boolean(ariaModal);
    const numericZ = Number.isFinite(Number(zIndex)) ? Number(zIndex) : 0;

    if (pos !== 'fixed' && !(pos === 'absolute' && (numericZ >= 50 || isModalRole))) {
      return false;
    }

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

  function hideObstructivePopups() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const mainEl = document.querySelector('main, [role="main"]');
    const all = document.querySelectorAll('*');

    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (state.popupMap.has(el)) continue;
      if (el === document.documentElement || el === document.body) continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;

      const pos = cs.position;
      const role = el.getAttribute('role') || '';
      const ariaModal = el.getAttribute('aria-modal') === 'true';
      const zIndex = Number.parseInt(cs.zIndex, 10) || 0;
      const isHost = el.id === '__fullcap_spark_comment_host__';

      if (!isHost && pos !== 'fixed' && !(pos === 'absolute' && (zIndex >= 50 || role === 'dialog' || ariaModal))) {
        continue;
      }

      const containsMainContent = Boolean(mainEl && (el === mainEl || el.contains(mainEl)));
      const rect = el.getBoundingClientRect();
      const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
      const textSnippet = String(el.textContent || '').trim().slice(0, 720);

      if (
        !isObstructivePopupCandidate({
          tagName: el.tagName,
          role,
          ariaModal,
          id: el.id || '',
          className: cls,
          ariaLabel: el.getAttribute('aria-label') || '',
          textSnippet,
          position: pos,
          zIndex,
          rect,
          viewportW: vw,
          viewportH: vh,
          containsMainContent,
        })
      ) {
        continue;
      }

      state.popupMap.set(el, {
        savedDisplay: saveInlineProp(el, 'display'),
        savedVisibility: saveInlineProp(el, 'visibility'),
        savedOpacity: saveInlineProp(el, 'opacity'),
        savedPointerEvents: saveInlineProp(el, 'pointer-events'),
      });
      el.setAttribute('data-fullcap-popup-hidden', '1');
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('opacity', '0', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
    }
  }

  function restorePageState() {
    const styleEl = document.getElementById(STYLE_ID);
    if (styleEl) styleEl.remove();

    for (const [el, entry] of state.popupMap.entries()) {
      if (el.isConnected) {
        el.removeAttribute('data-fullcap-popup-hidden');
        restoreInlineProp(el, 'display', entry.savedDisplay);
        restoreInlineProp(el, 'visibility', entry.savedVisibility);
        restoreInlineProp(el, 'opacity', entry.savedOpacity);
        restoreInlineProp(el, 'pointer-events', entry.savedPointerEvents);
      }
    }
    state.popupMap.clear();

    for (const [el, entry] of state.fixedMap.entries()) {
      if (el.isConnected) {
        el.removeAttribute('data-fullcap-hidden');
        restoreInlineProp(el, 'visibility', entry.savedVisibility);
        restoreInlineProp(el, 'opacity', entry.savedOpacity);
      }
    }
    for (const [el, entry] of state.stickyMap.entries()) {
      if (el.isConnected) {
        el.removeAttribute('data-fullcap-unsticky');
        restoreInlineProp(el, 'position', entry.savedPosition);
        restoreInlineProp(el, 'top', entry.savedTop);
        restoreInlineProp(el, 'right', entry.savedRight);
        restoreInlineProp(el, 'bottom', entry.savedBottom);
        restoreInlineProp(el, 'left', entry.savedLeft);
      }
    }
    state.fixedMap.clear();
    state.stickyMap.clear();

    if (state.savedDocOverflowX && document.documentElement) {
      restoreInlineProp(document.documentElement, 'overflow-x', state.savedDocOverflowX);
    }
    state.savedDocOverflowX = null;

    if (state.savedBodyOverflowX && document.body) {
      restoreInlineProp(document.body, 'overflow-x', state.savedBodyOverflowX);
    }
    state.savedBodyOverflowX = null;

    if (state.scrollContainer && state.containerSavedOverflowX) {
      restoreInlineProp(state.scrollContainer, 'overflow-x', state.containerSavedOverflowX);
      if (state.scrollContainer.isConnected && typeof state.containerOriginalScrollLeft === 'number') {
        state.scrollContainer.scrollLeft = state.containerOriginalScrollLeft;
      }
    }
    state.containerSavedOverflowX = null;
    state.containerOriginalScrollLeft = null;

    if (typeof state.originalScrollY === 'number') {
      if (!state.isContainerScroll) {
        window.scrollTo({
          left: typeof state.originalScrollX === 'number' ? state.originalScrollX : 0,
          top: state.originalScrollY,
          behavior: 'instant',
        });
      } else {
        setPageScrollY(state.originalScrollY);
      }
    }
    destroySemiManualSession();
    state.originalScrollY = null;
    state.originalScrollX = null;
    state.scrollContainer = null;
    state.isContainerScroll = false;
  }

  async function waitForVisibleImages(maxWaitMs = 450) {
    const all = collectAllElements(document.documentElement);
    const pending = [];
    const vh = window.innerHeight;
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.tagName !== 'IMG') continue;
      const r = el.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50 || r.width <= 0 || r.height <= 0) continue;

      if (!el.complete) {
        pending.push(
          new Promise((resolve) => {
            const done = () => {
              if (typeof el.decode === 'function') {
                el.decode().catch(() => {}).finally(resolve);
              } else {
                resolve();
              }
            };
            el.addEventListener('load', done, { once: true });
            el.addEventListener('error', done, { once: true });
          }),
        );
      } else if (el.naturalWidth > 0 && typeof el.decode === 'function') {
        pending.push(el.decode().catch(() => {}));
      }
    }
    if (pending.length > 0) {
      await Promise.race([Promise.all(pending), sleep(maxWaitMs)]);
    }
  }

  async function handlePrepareScroll({ hideSticky = true } = {}) {
    restorePageState();
    const container = findDominantScrollContainer();
    state.scrollContainer = container;
    state.isContainerScroll = Boolean(container);
    state.originalScrollY = getCurrentScrollY();
    state.originalScrollX = window.scrollX || 0;

    const preClipTotalH = Math.max(
      document.documentElement ? document.documentElement.scrollHeight : 0,
      document.body ? document.body.scrollHeight : 0,
    );

    if (document.documentElement) {
      state.savedDocOverflowX = saveInlineProp(document.documentElement, 'overflow-x');
      document.documentElement.style.setProperty('overflow-x', 'clip', 'important');
    }
    if (document.body) {
      state.savedBodyOverflowX = saveInlineProp(document.body, 'overflow-x');
      document.body.style.setProperty('overflow-x', 'clip', 'important');
    }
    if (state.isContainerScroll && container) {
      state.containerSavedOverflowX = saveInlineProp(container, 'overflow-x');
      state.containerOriginalScrollLeft = container.scrollLeft || 0;
      container.style.setProperty('overflow-x', 'clip', 'important');
      container.scrollLeft = 0;
    }

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = [
        'html, body { overflow-x: clip !important; }',
        'html, body, * { scroll-behavior: auto !important; overflow-anchor: none !important; }',
        '[data-fullcap-hidden="1"], [data-fullcap-hidden="1"] * { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }',
        '[data-fullcap-unsticky="1"] { position: relative !important; top: auto !important; right: auto !important; bottom: auto !important; left: auto !important; }',
      ].join('\n');
      (document.head || document.documentElement).appendChild(style);
    }

    blurFocusedElement();
    setPageScrollY(0);
    await nextFrame();
    await nextFrame();

    const residualHScroll =
      window.innerHeight - (document.documentElement?.clientHeight || window.innerHeight);
    if (residualHScroll > 0 && document.documentElement) {
      document.documentElement.style.setProperty('overflow-x', 'hidden', 'important');
      await nextFrame();
      const postH = Math.max(
        document.documentElement.scrollHeight || 0,
        document.body ? document.body.scrollHeight : 0,
      );
      if (preClipTotalH > window.innerHeight + 20 && postH <= window.innerHeight + 5) {
        document.documentElement.style.setProperty('overflow-x', 'clip', 'important');
        await nextFrame();
      }
    }

    if (state.isContainerScroll && container) {
      const csContainer = getComputedStyle(container);
      const cBorderTop = parseFloat(csContainer.borderTopWidth) || 0;
      const cBorderBottom = parseFloat(csContainer.borderBottomWidth) || 0;
      if (container.getBoundingClientRect().height - cBorderTop - cBorderBottom - container.clientHeight > 2) {
        container.style.setProperty('overflow-x', 'hidden', 'important');
        await nextFrame();
      }
    }

    const infoBefore = getScrollMetrics();
    hideObstructivePopups();
    scanPinnedElements(Boolean(hideSticky), false);
    applyFixedVisibility({
      isFirst: true,
      isLast: infoBefore.maxScrollY <= 2,
      remainingBottomPx: infoBefore.scrollViewportHeight || window.innerHeight,
    });
    await nextFrame();
    if (getCurrentScrollY() > 2) {
      blurFocusedElement();
      setPageScrollY(0);
      await nextFrame();
    }

    return getScrollMetrics();
  }

  async function handleScrollTo({ y, isFirst, isLast, remainingBottomPx, hideSticky, settleMs = 180 }) {
    if (isFirst || y === 0) {
      blurFocusedElement();
    }
    setPageScrollY(y);
    await nextFrame();
    await nextFrame();

    if (y === 0 && getCurrentScrollY() > 2) {
      setPageScrollY(0);
      await nextFrame();
    }

    // Pasada A: ocultar barras fijas iniciales y detectar barras activadas por scroll
    if (hideSticky) {
      scanPinnedElements(true, !isFirst);
      applyFixedVisibility({ isFirst, isLast, remainingBottomPx });
    }

    const waitMs = Math.max(80, Number(settleMs) || 180);
    await Promise.all([
      sleep(waitMs),
      waitForVisibleImages(Math.max(400, waitMs)),
    ]);

    if (y === 0 && getCurrentScrollY() > 2) {
      blurFocusedElement();
      setPageScrollY(0);
      await nextFrame();
    }

    // Pasada B (barrido final): atrapar barras dinámicas tardías o listeners throttled justo antes de la foto
    hideObstructivePopups();
    if (hideSticky) {
      scanPinnedElements(true, !isFirst);
      applyFixedVisibility({ isFirst, isLast, remainingBottomPx });
    }
    await nextFrame();
    await nextFrame();

    const preInfo = getScrollMetrics();
    const desiredY = Math.min(Math.max(0, y), preInfo.maxScrollY);
    if (Math.abs(getCurrentScrollY() - desiredY) > 2) {
      if (desiredY === 0) blurFocusedElement();
      setPageScrollY(desiredY);
      await nextFrame();
    }

    const actualY = getCurrentScrollY();
    const info = getScrollMetrics();
    return {
      actualY,
      scrollTotalHeight: info.scrollTotalHeight,
      maxScrollY: info.maxScrollY,
    };
  }

  async function getDesktopMediaStream(streamId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: streamId,
            maxWidth: 7680,
            maxHeight: 4320,
          },
        },
      });
    } catch {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: streamId,
          },
        },
      });
    }
  }

  async function grabCanvasFromDesktopStream(stream) {
    const [videoTrack] = stream.getVideoTracks();
    if (!videoTrack) {
      throw new Error('No se obtuvo pista de vídeo de la pantalla');
    }

    let canvas = null;
    if (typeof ImageCapture === 'function') {
      const imageCapture = new ImageCapture(videoTrack);
      for (let grabTry = 0; grabTry < 2 && !canvas; grabTry++) {
        if (grabTry > 0) await sleep(100);
        try {
          const bitmap = await grabFrameWithTimeout(imageCapture, 1500);
          if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
            canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
          } else if (bitmap) {
            bitmap.close();
          }
        } catch {
          canvas = null;
        }
      }
    }

    if (!canvas) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      try {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Tiempo agotado esperando vídeo de pantalla')), 4500);
          const onReady = async () => {
            try {
              await video.play();
              clearTimeout(timer);
              resolve();
            } catch (e) {
              clearTimeout(timer);
              reject(e);
            }
          };
          if (video.readyState >= 2) {
            onReady();
          } else {
            video.addEventListener('loadeddata', onReady, { once: true });
          }
        });
        if (typeof video.requestVideoFrameCallback === 'function') {
          await Promise.race([
            new Promise((resolve) => video.requestVideoFrameCallback(() => resolve())),
            sleep(300),
          ]);
        } else {
          await nextFrame();
          await nextFrame();
        }
        if (video.videoWidth <= 0 || video.videoHeight <= 0) {
          throw new Error('El vídeo de pantalla devolvió dimensiones 0x0');
        }
        canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
      } finally {
        video.srcObject = null;
      }
    }

    return canvas;
  }

  function encodeCanvasToDataUrl(canvas) {
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 20_000_000) {
      dataUrl = canvas.toDataURL('image/webp', 0.96);
    }
    return {
      ok: true,
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    };
  }

  function setSemiManualHudVisible(visible) {
    const host = state.semiManual.hudHost || document.getElementById(SEMI_HUD_ID);
    if (!host) return;
    host.style.setProperty('display', visible ? 'block' : 'none', 'important');
  }

  function destroySemiManualSession() {
    const sm = state.semiManual;
    if (sm.stream) {
      for (const track of sm.stream.getTracks()) {
        if (sm.trackEndedHandler) {
          try {
            track.removeEventListener('ended', sm.trackEndedHandler);
          } catch {}
        }
        try {
          track.stop();
        } catch {}
      }
    }
    sm.stream = null;
    sm.trackEndedHandler = null;
    if (sm.hudHost && sm.hudHost.isConnected) {
      sm.hudHost.remove();
    }
    const orphan = document.getElementById(SEMI_HUD_ID);
    if (orphan) orphan.remove();
    sm.hudHost = null;
    sm.hudStatusEl = null;
    sm.hudCountEl = null;
    sm.hudHintEl = null;
    sm.frameCount = 0;
  }

  function mountSemiManualHud({ frameCount = 1, shortcutLabel = 'Alt+Shift+L', statusText = '' } = {}) {
    const sm = state.semiManual;
    sm.frameCount = frameCount;
    if (shortcutLabel) sm.shortcutLabel = shortcutLabel;

    if (sm.hudHost && sm.hudHost.isConnected) {
      if (sm.hudCountEl) sm.hudCountEl.textContent = `Tramo ${sm.frameCount}`;
      if (sm.hudHintEl) {
        sm.hudHintEl.textContent = `Baja el scroll del panel y pulsa ${sm.shortcutLabel} o "+ Tramo"`;
      }
      if (sm.hudStatusEl) {
        sm.hudStatusEl.textContent = statusText || '';
        sm.hudStatusEl.style.display = statusText ? 'block' : 'none';
      }
      setSemiManualHudVisible(true);
      return;
    }

    const existing = document.getElementById(SEMI_HUD_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = SEMI_HUD_ID;
    host.className = 'notranslate';
    host.setAttribute('translate', 'no');
    host.style.cssText =
      'position:fixed !important;right:18px !important;bottom:18px !important;z-index:2147483647 !important;display:block !important;pointer-events:auto !important;';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      .hud {
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        background: rgba(15, 23, 42, 0.96);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.55);
        border-radius: 11px;
        box-shadow: 0 12px 28px rgba(2, 6, 23, 0.55);
        padding: 9px 11px;
        min-width: 245px;
        max-width: 300px;
      }
      .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .title { font-size: 12px; font-weight: 700; color: #e0f2fe; }
      .pill {
        font-size: 11px; font-weight: 700; color: #082f49; background: #38bdf8;
        border-radius: 999px; padding: 1px 8px;
      }
      .hint { font-size: 11px; color: #cbd5e1; margin: 5px 0 8px; line-height: 1.3; }
      .btns { display: flex; align-items: center; gap: 6px; }
      button {
        font-family: inherit; font-size: 11.5px; font-weight: 700; border-radius: 7px;
        border: 1px solid #334155; cursor: pointer; padding: 5px 9px; color: #f8fafc; background: #1e293b;
      }
      button:hover { filter: brightness(1.12); }
      .btn-snap { background: #0284c7; border-color: #38bdf8; color: #ffffff; flex: 1; }
      .btn-finish { background: #16a34a; border-color: #4ade80; color: #ffffff; flex: 1; }
      .btn-cancel { background: rgba(220, 38, 38, 0.18); border-color: rgba(248, 113, 113, 0.45); color: #fecaca; }
    `;

    const wrap = document.createElement('div');
    wrap.className = 'hud';

    const top = document.createElement('div');
    top.className = 'top';
    const titleEl = document.createElement('span');
    titleEl.className = 'title';
    titleEl.textContent = 'Panel lateral semimanual';
    const countEl = document.createElement('span');
    countEl.className = 'pill';
    countEl.textContent = `Tramo ${sm.frameCount}`;
    top.append(titleEl, countEl);

    const hintEl = document.createElement('div');
    hintEl.className = 'hint';
    hintEl.textContent = `Baja el scroll del panel y pulsa ${sm.shortcutLabel} o "+ Tramo"`;

    const statusEl = document.createElement('div');
    statusEl.className = 'hint';
    statusEl.style.margin = '0 0 6px';
    statusEl.style.color = '#38bdf8';
    statusEl.textContent = statusText || '';
    if (!statusText) statusEl.style.display = 'none';

    const btns = document.createElement('div');
    btns.className = 'btns';
    const btnSnap = document.createElement('button');
    btnSnap.type = 'button';
    btnSnap.className = 'btn-snap';
    btnSnap.textContent = '+ Tramo';
    btnSnap.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'SEMI_MANUAL_SNAP' }).catch(() => {});
    });

    const btnFinish = document.createElement('button');
    btnFinish.type = 'button';
    btnFinish.className = 'btn-finish';
    btnFinish.textContent = '✓ Finalizar';
    btnFinish.addEventListener('click', () => {
      btnFinish.disabled = true;
      btnSnap.disabled = true;
      statusEl.style.display = 'block';
      statusEl.textContent = 'Capturando página completa...';
      chrome.runtime.sendMessage({ type: 'SEMI_MANUAL_FINISH' }).catch(() => {});
    });

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'btn-cancel';
    btnCancel.title = 'Cancelar captura semimanual';
    btnCancel.textContent = '✕';
    btnCancel.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'SEMI_MANUAL_CANCEL' }).catch(() => {});
    });

    btns.append(btnSnap, btnFinish, btnCancel);
    wrap.append(top, hintEl, statusEl, btns);
    shadow.append(style, wrap);
    (document.body || document.documentElement).appendChild(host);

    sm.hudHost = host;
    sm.hudCountEl = countEl;
    sm.hudHintEl = hintEl;
    sm.hudStatusEl = statusEl;
  }

  async function startSemiManualSession({
    streamId,
    settleMs = 350,
    pinToTop = true,
    shortcutLabel = 'Alt+Shift+L',
  } = {}) {
    destroySemiManualSession();
    const stream = await getDesktopMediaStream(streamId);
    state.semiManual.stream = stream;
    state.semiManual.shortcutLabel = shortcutLabel || 'Alt+Shift+L';

    const [videoTrack] = stream.getVideoTracks();
    if (videoTrack) {
      const onEnded = () => {
        chrome.runtime.sendMessage({ type: 'SEMI_MANUAL_FINISH', fromTrackEnd: true }).catch(() => {});
      };
      state.semiManual.trackEndedHandler = onEnded;
      videoTrack.addEventListener('ended', onEnded, { once: true });
    }

    if (pinToTop) {
      blurFocusedElement();
      setPageScrollY(0);
    }
    await sleep(settleMs);
    if (pinToTop && getCurrentScrollY() > 2) {
      blurFocusedElement();
      setPageScrollY(0);
      await sleep(90);
    }

    const canvas = await grabCanvasFromDesktopStream(stream);
    const encoded = encodeCanvasToDataUrl(canvas);
    mountSemiManualHud({ frameCount: 1, shortcutLabel });
    return encoded;
  }

  async function snapSemiManualFrame(settleMs = 80, frameNumber = null) {
    if (!state.semiManual.stream) {
      throw new Error('No hay sesión semimanual activa en esta pestaña');
    }
    setSemiManualHudVisible(false);
    await nextFrame();
    await nextFrame();
    if (settleMs > 0) await sleep(settleMs);

    try {
      const canvas = await grabCanvasFromDesktopStream(state.semiManual.stream);
      const nextCount = typeof frameNumber === 'number' ? frameNumber : state.semiManual.frameCount + 1;
      mountSemiManualHud({ frameCount: nextCount });
      return encodeCanvasToDataUrl(canvas);
    } catch (err) {
      setSemiManualHudVisible(true);
      throw err;
    }
  }

  async function captureFrameWithStreamId(streamId, settleMs = 350, pinToTop = false) {
    let stream = null;
    try {
      stream = await getDesktopMediaStream(streamId);

      if (pinToTop) {
        blurFocusedElement();
        setPageScrollY(0);
      }

      // Esperar a que desaparezca completamente el diálogo nativo del selector
      await sleep(settleMs);

      if (pinToTop && getCurrentScrollY() > 2) {
        blurFocusedElement();
        setPageScrollY(0);
        await sleep(90);
      }

      const canvas = await grabCanvasFromDesktopStream(stream);
      return encodeCanvasToDataUrl(canvas);
    } finally {
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
      }
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    let responded = false;
    const reply = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch {
        // el canal pudo haberse cerrado si la pestaña navegó o cerró
      }
    };

    if (message.type === 'GET_PAGE_INFO') {
      try {
        reply({ ok: true, info: getScrollMetrics() });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    if (message.type === 'PREPARE_SCROLL') {
      Promise.resolve()
        .then(() => handlePrepareScroll(message))
        .then((info) => reply({ ok: true, info }))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'SCROLL_TO') {
      Promise.resolve()
        .then(() => handleScrollTo(message))
        .then((res) => reply({ ok: true, ...res }))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'RESTORE_PAGE') {
      try {
        restorePageState();
        reply({ ok: true });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    if (message.type === 'CAPTURE_DESKTOP_FRAME') {
      Promise.resolve()
        .then(() =>
          captureFrameWithStreamId(
            message.streamId,
            message.settleMs ?? 350,
            Boolean(message.pinToTop),
          ),
        )
        .then((res) => reply(res))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'SEMI_MANUAL_START_SESSION') {
      Promise.resolve()
        .then(() => startSemiManualSession(message))
        .then((res) => reply(res))
        .catch((err) => {
          destroySemiManualSession();
          reply({ ok: false, error: err?.message || String(err) });
        });
      return true;
    }

    if (message.type === 'SEMI_MANUAL_SNAP') {
      Promise.resolve()
        .then(() => snapSemiManualFrame(message.settleMs ?? 80, message.frameNumber ?? null))
        .then((res) => reply(res))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'SEMI_MANUAL_UPDATE_HUD') {
      try {
        if (message.visible === false) {
          setSemiManualHudVisible(false);
        } else {
          mountSemiManualHud({
            frameCount: message.frameCount ?? state.semiManual.frameCount ?? 1,
            shortcutLabel: message.shortcutLabel,
            statusText: message.statusText || '',
          });
        }
        reply({ ok: true });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    if (message.type === 'SEMI_MANUAL_FINISH' || message.type === 'SEMI_MANUAL_CANCEL') {
      try {
        destroySemiManualSession();
        reply({ ok: true });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    return false;
  });
})();
