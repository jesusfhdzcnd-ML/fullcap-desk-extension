/**
 * Script de contenido idempotente para traducción automática de páginas (script clásico, sin import/export).
 * Envía los lotes de texto al Service Worker (TRANSLATE_BATCH) para evitar bloqueos CORS/CSP de la página.
 */
(() => {
  if (window.__FULLCAP_TRANSLATOR_INSTALLED__) {
    return;
  }
  window.__FULLCAP_TRANSLATOR_INSTALLED__ = true;

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'CODE',
    'PRE',
    'KBD',
    'SAMP',
    'VAR',
    'SVG',
    'MATH',
    'CANVAS',
    'AUDIO',
    'VIDEO',
    'IFRAME',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'TEMPLATE',
    'HEAD',
  ]);

  const SKIP_ANCESTOR_SELECTOR =
    'script,style,noscript,code,pre,kbd,samp,var,svg,math,canvas,audio,video,iframe,textarea,input,select,option,template,head,[translate="no"],.notranslate,[contenteditable="true"],[contenteditable=""]';

  const CHUNK_UNIQUE_LIMIT = 200;

  const FAST_CAPTURE_SKIP_SELECTOR =
    'footer, [role="contentinfo"], [class*="nav-footer"], [class*="site-footer"], [class*="page-footer"], [class*="seo-links"], [class*="most-searched"]';

  const state = {
    isTranslated: false,
    targetLang: null,
    detectedLang: null,
    translatedCount: 0,
    generation: 0,
    originalTitle: null,
    lastTranslatedTitle: null,
    textOriginals: new Map(), // Text -> { original, leading, trailing, lastTranslated }
    placeholderOriginals: new Map(), // Element -> { original, lastTranslated }
    observer: null,
    pendingRoots: new Set(),
    mutationTimer: null,
  };

  function isTranslatableText(text) {
    if (typeof text !== 'string') return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (!/\p{L}/u.test(trimmed)) return false;
    if (/^https?:\/\/\S+$/i.test(trimmed)) return false;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
    return true;
  }

  function splitOuterWhitespace(raw) {
    if (typeof raw !== 'string' || !raw) {
      return { leading: '', core: '', trailing: '' };
    }
    const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) {
      return { leading: '', core: raw.replace(/\s*\r?\n\s*/g, ' '), trailing: '' };
    }
    const leading = match[1];
    const middle = match[2];
    const trailing = match[3];
    if (!middle) {
      return { leading: raw, core: '', trailing: '' };
    }
    return {
      leading,
      core: middle.replace(/\s*\r?\n\s*/g, ' '),
      trailing,
    };
  }

  function isElementHiddenForTranslation(el, hiddenMemo) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el === document.body || el === document.documentElement) return false;
    if (hiddenMemo && hiddenMemo.has(el)) {
      return hiddenMemo.get(el);
    }

    const chain = [];
    let cur = el;
    let hidden = false;

    while (cur && cur.nodeType === Node.ELEMENT_NODE) {
      if (cur === document.body || cur === document.documentElement) {
        break;
      }
      if (hiddenMemo && hiddenMemo.has(cur)) {
        hidden = hiddenMemo.get(cur);
        break;
      }
      chain.push(cur);

      if (cur.hidden) {
        hidden = true;
        break;
      }

      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(cur) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) {
        hidden = true;
        break;
      }

      cur = cur.parentElement;
    }

    if (hiddenMemo) {
      for (let i = 0; i < chain.length; i++) {
        hiddenMemo.set(chain[i], hidden);
      }
    }
    return hidden;
  }

  function shouldSkipElement(el, hiddenMemo, fastCaptureMode = false) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.closest && el.closest(SKIP_ANCESTOR_SELECTOR)) return true;
    if (fastCaptureMode && el.closest && el.closest(FAST_CAPTURE_SKIP_SELECTOR)) return true;
    if (isElementHiddenForTranslation(el, hiddenMemo)) return true;
    return false;
  }

  function collectTargetsFromRoot(
    rootEl,
    textItems,
    placeholderItems,
    hiddenMemo,
    fastCaptureMode = false,
    { targetLang = '', isManualPass = true, visitedRoots = new Set() } = {},
  ) {
    if (!rootEl || visitedRoots.has(rootEl)) return;
    visitedRoots.add(rootEl);

    if (rootEl.nodeType === Node.TEXT_NODE) {
      const parent = rootEl.parentElement;
      if (!shouldSkipElement(parent, hiddenMemo, fastCaptureMode)) {
        maybeQueueTextNode(rootEl, textItems, targetLang, isManualPass);
      }
      return;
    }

    const isFragment = rootEl.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
    if (
      (!isFragment && rootEl.nodeType !== Node.ELEMENT_NODE) ||
      (!isFragment && shouldSkipElement(rootEl, hiddenMemo, fastCaptureMode))
    ) {
      if (rootEl !== document.body && rootEl !== document.documentElement) {
        // Aún si rootEl es INPUT/TEXTAREA, revisar su placeholder si está visible y traducible
        if (
          rootEl.nodeType === Node.ELEMENT_NODE &&
          (rootEl.tagName === 'INPUT' || rootEl.tagName === 'TEXTAREA') &&
          !rootEl.closest('[translate="no"],.notranslate') &&
          !(fastCaptureMode && rootEl.closest(FAST_CAPTURE_SKIP_SELECTOR)) &&
          !isElementHiddenForTranslation(rootEl, hiddenMemo)
        ) {
          maybeQueuePlaceholder(rootEl, placeholderItems, targetLang, isManualPass);
        }
        return;
      }
    }

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) {
          return isFragment && node.parentNode === rootEl
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT;
        }
        if (shouldSkipElement(parent, hiddenMemo, fastCaptureMode)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node;
    while ((node = walker.nextNode())) {
      maybeQueueTextNode(node, textItems, targetLang, isManualPass);
    }

    if (!isFragment && rootEl.shadowRoot && !shouldSkipElement(rootEl, hiddenMemo, fastCaptureMode)) {
      collectTargetsFromRoot(rootEl.shadowRoot, textItems, placeholderItems, hiddenMemo, fastCaptureMode, {
        targetLang,
        isManualPass,
        visitedRoots,
      });
    }

    const allEls = rootEl.querySelectorAll ? rootEl.querySelectorAll('*') : [];
    for (let i = 0; i < allEls.length; i++) {
      const el = allEls[i];
      if (
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') &&
        el.hasAttribute('placeholder') &&
        !el.closest('[translate="no"],.notranslate') &&
        !(fastCaptureMode && el.closest(FAST_CAPTURE_SKIP_SELECTOR)) &&
        !isElementHiddenForTranslation(el, hiddenMemo)
      ) {
        maybeQueuePlaceholder(el, placeholderItems, targetLang, isManualPass);
      }
      if (el.shadowRoot && !shouldSkipElement(el, hiddenMemo, fastCaptureMode)) {
        collectTargetsFromRoot(el.shadowRoot, textItems, placeholderItems, hiddenMemo, fastCaptureMode, {
          targetLang,
          isManualPass,
          visitedRoots,
        });
      }
    }
  }

  function maybeQueueTextNode(node, textItems, targetLang = '', isManualPass = true) {
    const raw = node.nodeValue;
    if (!raw) return;

    const existing = state.textOriginals.get(node);
    if (existing && existing.lastTranslated !== null && raw === existing.lastTranslated) {
      return;
    }
    if (
      existing &&
      !isManualPass &&
      existing.attemptedTargetLang === targetLang &&
      raw === existing.lastAttemptedRaw
    ) {
      return;
    }

    const { leading, core, trailing } = splitOuterWhitespace(raw);
    if (!isTranslatableText(core)) return;

    const keepOriginal = existing && raw === existing.lastAttemptedRaw;
    state.textOriginals.set(node, {
      original: keepOriginal ? existing.original : raw,
      leading,
      trailing,
      lastTranslated: keepOriginal ? existing.lastTranslated : null,
      attemptedTargetLang: existing ? existing.attemptedTargetLang : null,
      lastAttemptedRaw: existing ? existing.lastAttemptedRaw : null,
    });
    textItems.push({ node, core, leading, trailing, raw });
  }

  function maybeQueuePlaceholder(el, placeholderItems, targetLang = '', isManualPass = true) {
    const raw = el.getAttribute('placeholder');
    if (!raw) return;

    const existing = state.placeholderOriginals.get(el);
    if (existing && existing.lastTranslated !== null && raw === existing.lastTranslated) {
      return;
    }
    if (
      existing &&
      !isManualPass &&
      existing.attemptedTargetLang === targetLang &&
      raw === existing.lastAttemptedRaw
    ) {
      return;
    }

    const { leading, core, trailing } = splitOuterWhitespace(raw);
    if (!isTranslatableText(core)) return;

    const keepOriginal = existing && raw === existing.lastAttemptedRaw;
    state.placeholderOriginals.set(el, {
      original: keepOriginal ? existing.original : raw,
      lastTranslated: keepOriginal ? existing.lastTranslated : null,
      attemptedTargetLang: existing ? existing.attemptedTargetLang : null,
      lastAttemptedRaw: existing ? existing.lastAttemptedRaw : null,
    });
    placeholderItems.push({ el, core, leading, trailing, raw });
  }

  function pushToCoreMap(map, core, item) {
    let list = map.get(core);
    if (!list) {
      list = [];
      map.set(core, list);
    }
    list.push(item);
  }

  function applyChunkToDom(chunk, translations, textByCore, placeholderByCore, titleCore, targetLang = '') {
    let applied = 0;

    for (let j = 0; j < chunk.length; j++) {
      const core = chunk[j];
      const translatedCore = typeof translations[j] === 'string' ? translations[j] : core;

      const matchedTexts = textByCore.get(core);
      if (matchedTexts) {
        for (let k = 0; k < matchedTexts.length; k++) {
          const item = matchedTexts[k];
          if (!item.node.isConnected) continue;
          const nextVal = item.leading + translatedCore + item.trailing;
          const rec = state.textOriginals.get(item.node);
          if (rec) {
            rec.attemptedTargetLang = targetLang;
            rec.lastAttemptedRaw = item.raw;
            if (translatedCore !== core) {
              rec.lastTranslated = nextVal;
            }
          }
          if (item.node.nodeValue !== nextVal) {
            item.node.nodeValue = nextVal;
            applied++;
          }
        }
      }

      const matchedPlaceholders = placeholderByCore.get(core);
      if (matchedPlaceholders) {
        for (let k = 0; k < matchedPlaceholders.length; k++) {
          const item = matchedPlaceholders[k];
          if (!item.el.isConnected) continue;
          const nextVal = item.leading + translatedCore + item.trailing;
          const rec = state.placeholderOriginals.get(item.el);
          if (rec) {
            rec.attemptedTargetLang = targetLang;
            rec.lastAttemptedRaw = item.raw;
            if (translatedCore !== core) {
              rec.lastTranslated = nextVal;
            }
          }
          if (item.el.getAttribute('placeholder') !== nextVal) {
            item.el.setAttribute('placeholder', nextVal);
            applied++;
          }
        }
      }

      if (titleCore && core === titleCore) {
        state.lastTranslatedTitle = translatedCore;
        document.title = translatedCore;
      }
    }

    return applied;
  }

  function getDistinctBaseLang(candidate, targetLang) {
    if (typeof candidate !== 'string' || !candidate.trim()) return '';
    const base = candidate.trim().replace(/_/g, '-').toLowerCase().split('-')[0];
    const targetBase = String(targetLang || '').trim().replace(/_/g, '-').toLowerCase().split('-')[0];
    if (!base || base === 'und' || base === 'unknown' || base === 'auto' || base === targetBase) {
      return '';
    }
    return candidate.trim();
  }

  async function translateRoots(
    roots,
    targetLang,
    gen,
    includeTitle,
    fastCaptureMode = false,
    { sourceLang = '', isManualPass = true } = {},
  ) {
    const textItems = [];
    const placeholderItems = [];
    const hiddenMemo = typeof WeakMap === 'function' ? new WeakMap() : null;
    const visitedRoots = new Set();

    for (const root of roots) {
      if (root && root.isConnected) {
        collectTargetsFromRoot(root, textItems, placeholderItems, hiddenMemo, fastCaptureMode, {
          targetLang,
          isManualPass,
          visitedRoots,
        });
      }
    }

    let titleCore = null;
    if (includeTitle) {
      const currentTitle = document.title || '';
      if (
        currentTitle &&
        currentTitle !== state.lastTranslatedTitle &&
        isTranslatableText(currentTitle)
      ) {
        state.originalTitle = currentTitle;
        titleCore = splitOuterWhitespace(currentTitle).core;
      }
    }

    if (textItems.length === 0 && placeholderItems.length === 0 && !titleCore) {
      return { translatedNow: 0, detectedLang: state.detectedLang };
    }

    const uniqueSet = new Set();
    const textByCore = new Map();
    const placeholderByCore = new Map();

    for (const item of textItems) {
      uniqueSet.add(item.core);
      pushToCoreMap(textByCore, item.core, item);
    }
    for (const item of placeholderItems) {
      uniqueSet.add(item.core);
      pushToCoreMap(placeholderByCore, item.core, item);
    }
    if (titleCore) {
      uniqueSet.add(titleCore);
    }

    const uniqueTexts = Array.from(uniqueSet);
    const effectiveSourceLang = getDistinctBaseLang(
      sourceLang || state.detectedLang || document.documentElement?.lang || '',
      targetLang,
    );
    let translatedNow = 0;
    let succeededChunks = 0;
    let firstErr = null;

    const sendChunk = async (chunk) => {
      const res = await chrome.runtime.sendMessage({
        type: 'TRANSLATE_BATCH',
        texts: chunk,
        targetLang,
        sourceLang: effectiveSourceLang,
      });
      if (gen !== state.generation) {
        return { cancelled: true };
      }
      if (!res?.ok) {
        throw new Error(res?.error || 'No se pudo traducir un lote de texto');
      }
      if (!state.detectedLang && res.detectedLang) {
        state.detectedLang = res.detectedLang;
      }
      succeededChunks++;
      const delta = applyChunkToDom(
        chunk,
        res.translations || [],
        textByCore,
        placeholderByCore,
        titleCore,
        targetLang,
      );
      translatedNow += delta;
      state.translatedCount += delta;
      return { cancelled: false };
    };

    const failedChunks = [];
    for (let i = 0; i < uniqueTexts.length; i += CHUNK_UNIQUE_LIMIT) {
      if (gen !== state.generation) {
        return { cancelled: true, translatedNow };
      }

      const chunk = uniqueTexts.slice(i, i + CHUNK_UNIQUE_LIMIT);
      try {
        const status = await sendChunk(chunk);
        if (status.cancelled) return { cancelled: true, translatedNow };
      } catch (err) {
        if (gen !== state.generation) {
          return { cancelled: true, translatedNow };
        }
        failedChunks.push(chunk);
        if (!firstErr) {
          firstErr = err;
        }
      }
    }

    for (const failedChunk of failedChunks) {
      for (let i = 0; i < failedChunk.length; i += 50) {
        if (gen !== state.generation) {
          return { cancelled: true, translatedNow };
        }
        const subChunk = failedChunk.slice(i, i + 50);
        try {
          const status = await sendChunk(subChunk);
          if (status.cancelled) return { cancelled: true, translatedNow };
        } catch (err) {
          if (gen !== state.generation) {
            return { cancelled: true, translatedNow };
          }
          if (!firstErr) {
            firstErr = err;
          }
        }
      }
    }

    if (succeededChunks === 0 && firstErr) {
      throw firstErr;
    }

    return { translatedNow, detectedLang: state.detectedLang };
  }

  function stopObserver() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    if (state.mutationTimer) {
      clearTimeout(state.mutationTimer);
      state.mutationTimer = null;
    }
    state.pendingRoots.clear();
  }

  function startObserver(targetLang) {
    stopObserver();
    if (!document.body) return;

    state.observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          const t = m.target;
          if (t && t.nodeType === Node.TEXT_NODE) {
            const rec = state.textOriginals.get(t);
            if (!rec || t.nodeValue !== rec.lastTranslated) {
              state.pendingRoots.add(t);
            }
          }
          continue;
        }
        const added = m.addedNodes;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.TEXT_NODE) {
            state.pendingRoots.add(n);
          }
        }
      }
      if (state.pendingRoots.size === 0) return;
      clearTimeout(state.mutationTimer);
      state.mutationTimer = setTimeout(() => {
        const roots = Array.from(state.pendingRoots);
        state.pendingRoots.clear();
        if (!state.isTranslated || state.targetLang !== targetLang) return;
        const gen = state.generation;
        translateRoots(roots, targetLang, gen, false, false, { isManualPass: false }).catch(() => {});
      }, 500);
    });

    state.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function revertTranslations() {
    state.generation++;
    stopObserver();

    for (const [node, entry] of state.textOriginals.entries()) {
      if (node.isConnected && node.nodeValue !== entry.original) {
        node.nodeValue = entry.original;
      }
    }
    for (const [el, entry] of state.placeholderOriginals.entries()) {
      if (el.isConnected && el.getAttribute('placeholder') !== entry.original) {
        el.setAttribute('placeholder', entry.original);
      }
    }
    if (state.originalTitle !== null && document.title === state.lastTranslatedTitle) {
      document.title = state.originalTitle;
    }

    state.textOriginals.clear();
    state.placeholderOriginals.clear();
    state.originalTitle = null;
    state.lastTranslatedTitle = null;
    state.isTranslated = false;
    state.targetLang = null;
    state.translatedCount = 0;
    delete document.documentElement.dataset.fullcapTranslated;

    return { ok: true, isTranslated: false };
  }

  async function applyPageTranslation({
    targetLang,
    observeMutations = true,
    fastCaptureMode = false,
    sourceLang = '',
  } = {}) {
    if (!targetLang) {
      throw new Error('Falta el idioma destino de traducción');
    }

    if (state.isTranslated && state.targetLang && state.targetLang !== targetLang) {
      revertTranslations();
    }

    const distinctSource = getDistinctBaseLang(sourceLang, targetLang);
    if (distinctSource && !state.detectedLang) {
      state.detectedLang = distinctSource;
    }

    const wasAlreadyTranslated = state.isTranslated;
    const gen = ++state.generation;
    const root = document.body || document.documentElement;
    const res = await translateRoots([root], targetLang, gen, true, Boolean(fastCaptureMode), {
      sourceLang: distinctSource || state.detectedLang || document.documentElement?.lang || '',
      isManualPass: true,
    });
    if (res.cancelled) {
      return { ok: true, isTranslated: state.isTranslated, cancelled: true };
    }

    state.targetLang = targetLang;
    state.isTranslated = true;
    document.documentElement.dataset.fullcapTranslated = targetLang;

    if (observeMutations) {
      startObserver(targetLang);
    } else {
      stopObserver();
    }

    return {
      ok: true,
      isTranslated: true,
      wasAlreadyTranslated,
      targetLang: state.targetLang,
      detectedLang: state.detectedLang,
      translatedCount: state.translatedCount,
    };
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

    if (message.type === 'APPLY_PAGE_TRANSLATION') {
      Promise.resolve()
        .then(() => applyPageTranslation(message))
        .then((res) => reply(res))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'REVERT_PAGE_TRANSLATION') {
      try {
        reply(revertTranslations());
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    if (message.type === 'GET_TRANSLATION_STATE') {
      try {
        reply({
          ok: true,
          isTranslated: state.isTranslated,
          targetLang: state.targetLang,
          detectedLang: state.detectedLang,
          translatedCount: state.translatedCount,
          htmlLang: document.documentElement?.lang || '',
        });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    return false;
  });
})();
