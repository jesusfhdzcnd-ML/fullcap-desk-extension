/**
 * Service Worker principal (Manifest V3, compatible con Chrome y Edge).
 * Orquesta:
 * - Captura completa del monitor (Modo Primario en content script o Modo Puente en ventana auxiliar)
 * - Captura secuencial por desplazamiento respetando límites de API (captureVisibleTab)
 * - Almacenamiento directo de Blobs en IndexedDB
 * - Apertura de la vista previa interactiva
 */

import { CAPTURE_MODES, DEFAULTS, LIMITS, MSG, SETTINGS_VERSION } from '../shared/constants.js';
import {
  deleteCapture,
  getPartnerCaptureId,
  getSideFramesCaptureId,
  pruneOldCaptures,
  saveCaptureMeta,
  saveTile,
  updateCaptureScreenFrame,
} from '../shared/db.js';
import {
  findDisplayForWindow,
  findSplitViewPartnerTab,
  isRestrictedUrl,
  isSecureForContentCapture,
} from '../shared/geometry.js';
import { isSearchEngineUrl } from '../shared/expander.js';
import {
  normalizeLangCode,
  resolvePreCaptureTranslation,
  shouldAutoTranslate,
  translateStringsWithFetcher,
} from '../shared/translator.js';
import {
  createCancelledError,
  formatCaptureError,
  isExpectedCaptureInterruption,
  isMessageChannelClosedError,
  isTabOrWindowGoneError,
} from '../shared/messaging.js';

let activeCaptureRunning = false;
let activeSemiManualSession = null;
let lastCaptureTimestamp = 0;
const translationCache = new Map();
const providerCooldownState = { googleUntil: 0 };
const GOOGLE_COOLDOWN_STORAGE_KEY = 'translatorGoogleCooldownUntil';
let cooldownHydrated = false;
const activeTranslations = new Set();

async function ensureCooldownLoaded() {
  if (cooldownHydrated) return;
  cooldownHydrated = true;
  try {
    const data = await chrome.storage.local.get(GOOGLE_COOLDOWN_STORAGE_KEY);
    const savedUntil = Number(data?.[GOOGLE_COOLDOWN_STORAGE_KEY]) || 0;
    providerCooldownState.googleUntil = Math.max(providerCooldownState.googleUntil, savedUntil);
  } catch {
    // ignorar fallos de lectura de storage
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label = 'operación') {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Tiempo de espera agotado (${ms}ms) en ${label}`));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function waitForTabComplete(tabId, maxWaitMs = 3000) {
  const cur = await chrome.tabs.get(tabId).catch(() => null);
  if (!cur) return null;
  if (cur.status === 'complete') return cur;

  await new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onUpdated = (id, changeInfo) => {
      if (id === tabId && changeInfo.status === 'complete') {
        finish();
      }
    };
    const onRemoved = (closedId) => {
      if (closedId === tabId) {
        finish();
      }
    };
    const timer = setTimeout(finish, maxWaitMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
  });

  return chrome.tabs.get(tabId).catch(() => null);
}

async function sendCaptureHelperMessage(
  tabId,
  message,
  {
    timeoutMs = 12000,
    retryOnChannelClose = true,
    reinject = true,
    expectedUrl = null,
    prepareOnReinject = null,
  } = {},
) {
  try {
    return await withTimeout(
      chrome.tabs.sendMessage(tabId, message, { frameId: 0 }),
      timeoutMs,
      message?.type || 'helper-message',
    );
  } catch (err) {
    if (isTabOrWindowGoneError(err)) {
      throw createCancelledError('La pestaña se cerró durante la captura.');
    }
    if (!retryOnChannelClose || !isMessageChannelClosedError(err)) {
      throw err;
    }

    const liveTab = await waitForTabComplete(tabId, 3000);
    if (!liveTab) {
      throw createCancelledError('La pestaña se cerró durante la captura.');
    }
    if (isRestrictedUrl(liveTab.url)) {
      const restrictedErr = new Error(
        'La pestaña cambió a una página interna que no permite captura.',
      );
      restrictedErr.expectedInterruption = true;
      throw restrictedErr;
    }
    if (expectedUrl && liveTab.url && liveTab.url !== expectedUrl) {
      const navErr = new Error('La pestaña navegó a otra página durante la captura.');
      navErr.expectedInterruption = true;
      throw navErr;
    }

    try {
      if (reinject) {
        await ensureHelperInjected(tabId);
        if (prepareOnReinject) {
          await withTimeout(
            chrome.tabs.sendMessage(
              tabId,
              {
                type: MSG.PREPARE_SCROLL,
                hideSticky: Boolean(prepareOnReinject.hideSticky),
              },
              { frameId: 0 },
            ),
            8000,
            MSG.PREPARE_SCROLL,
          );
        }
      }
      return await withTimeout(
        chrome.tabs.sendMessage(tabId, message, { frameId: 0 }),
        timeoutMs,
        message?.type || 'helper-message',
      );
    } catch (retryErr) {
      if (isTabOrWindowGoneError(retryErr)) {
        throw createCancelledError('La pestaña se cerró durante la captura.');
      }
      throw retryErr;
    }
  }
}

function setBadge(text, color = '#4f46e5') {
  chrome.action.setBadgeBackgroundColor({ color }).catch(() => {});
  chrome.action.setBadgeText({ text }).catch(() => {});
}

function dataUrlToBlob(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const b64 = dataUrl.slice(commaIdx + 1);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function loadSettings() {
  const stored = await chrome.storage.local.get([...Object.keys(DEFAULTS), 'settingsVersion']);
  const merged = { ...DEFAULTS, ...stored };
  if ((stored.settingsVersion || 1) < SETTINGS_VERSION) {
    merged.autoExpandBeforeCapture = true;
    await chrome.storage.local.set({
      autoExpandBeforeCapture: true,
      settingsVersion: SETTINGS_VERSION,
    });
  }
  delete merged.settingsVersion;
  return merged;
}

async function getDisplaysSafe() {
  try {
    return await chrome.system.display.getInfo();
  } catch {
    return [];
  }
}

/**
 * Ejecuta chrome.tabs.captureVisibleTab respetando el intervalo mínimo (550 ms)
 * y reintentando con espera progresiva si el navegador reporta cuota temporal.
 */
async function captureVisibleTabThrottled(
  windowId,
  minIntervalMs = LIMITS.MIN_CAPTURE_INTERVAL_MS,
  tabId = null,
) {
  const effectiveInterval = Math.max(LIMITS.MIN_CAPTURE_INTERVAL_MS, minIntervalMs || 0);

  for (let attempt = 0; attempt <= LIMITS.MAX_RETRIES; attempt++) {
    const elapsed = Date.now() - lastCaptureTimestamp;
    if (elapsed < effectiveInterval) {
      await sleep(effectiveInterval - elapsed);
    }

    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
      lastCaptureTimestamp = Date.now();
      return dataUrl;
    } catch (err) {
      const msg = err?.message || String(err);
      const isQuota = msg.includes('MAX_CAPTURE_VISIBLE_TAB') || msg.includes('quota');
      const isTransientFocus =
        /cannot be edited right now|no active web contents|image readback failed/i.test(msg);
      if (attempt < LIMITS.MAX_RETRIES && (isQuota || isTransientFocus)) {
        if (isTransientFocus && tabId) {
          await chrome.tabs.update(tabId, { active: true }).catch(() => {});
        }
        await sleep((isQuota ? 650 : 250) * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw new Error('No se pudo capturar la pestaña visible tras varios reintentos');
}

async function ensureHelperInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/capture-helper.js'],
  });
}

async function ensureTranslatorInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/translator-helper.js'],
  });
}

async function ensureCommentHelperInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/comment-helper.js'],
  });
}

async function openCommentPanelInTab(tab) {
  if (!tab?.id || isRestrictedUrl(tab.url)) {
    return {
      ok: false,
      restricted: true,
      error: 'Esta página interna del navegador no permite abrir el panel de comentarios.',
    };
  }

  const settings = await loadSettings();
  const payload = {
    type: MSG.TOGGLE_COMMENT_PANEL,
    defaultWorkflow: settings.commentWorkflow || DEFAULTS.commentWorkflow,
    defaultStyle: settings.commentStyle || DEFAULTS.commentStyle,
  };

  let res = null;
  try {
    res = await chrome.tabs.sendMessage(tab.id, payload, { frameId: 0 });
  } catch {
    res = null;
  }

  if (!res) {
    await ensureCommentHelperInjected(tab.id);
    res = await chrome.tabs.sendMessage(tab.id, payload, { frameId: 0 });
  }

  if (!res?.ok) {
    return {
      ok: false,
      error: res?.error || 'No se pudo abrir el panel de comentarios en esta pestaña.',
    };
  }

  return res;
}

async function detectTabLanguageSafe(tabId) {
  try {
    const lang = await chrome.tabs.detectLanguage(tabId);
    return normalizeLangCode(lang);
  } catch {
    return null;
  }
}

async function getTabTranslationState(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab || isRestrictedUrl(tab.url)) {
    return { ok: true, restricted: true, isTranslated: false, detectedLang: null, htmlLang: '' };
  }

  const detectedLang = await detectTabLanguageSafe(tabId);
  let helperState = null;

  try {
    helperState = await chrome.tabs.sendMessage(
      tabId,
      { type: MSG.GET_TRANSLATION_STATE },
      { frameId: 0 },
    );
  } catch {
    helperState = null;
  }

  if (!helperState && !detectedLang) {
    try {
      await ensureTranslatorInjected(tabId);
      helperState = await chrome.tabs.sendMessage(
        tabId,
        { type: MSG.GET_TRANSLATION_STATE },
        { frameId: 0 },
      );
    } catch {
      helperState = null;
    }
  }

  return {
    ok: true,
    restricted: false,
    isTranslated: Boolean(helperState?.isTranslated),
    targetLang: helperState?.targetLang || null,
    detectedLang: normalizeLangCode(helperState?.detectedLang) || detectedLang,
    translatedCount: helperState?.translatedCount || 0,
    htmlLang: helperState?.htmlLang || '',
  };
}

async function translateTab(
  tabId,
  targetLang,
  { observeMutations = true, showBadge = true, fastCaptureMode = false } = {},
) {
  if (activeTranslations.has(tabId)) {
    return { ok: false, busy: true, error: 'Ya hay una traducción en curso en esta pestaña.' };
  }

  activeTranslations.add(tabId);
  if (showBadge) {
    setBadge('TR', '#0891b2');
  }

  try {
    const preDetectedLang = await detectTabLanguageSafe(tabId);
    await ensureTranslatorInjected(tabId);
    const res = await chrome.tabs.sendMessage(tabId, {
      type: MSG.APPLY_PAGE_TRANSLATION,
      targetLang,
      sourceLang: preDetectedLang || '',
      observeMutations,
      fastCaptureMode: Boolean(fastCaptureMode),
    });
    if (!res?.ok) {
      throw new Error(res?.error || 'Error aplicando traducción a la página');
    }
    const detectedLang = normalizeLangCode(res.detectedLang) || preDetectedLang;
    return { ...res, detectedLang };
  } finally {
    activeTranslations.delete(tabId);
    if (showBadge && !activeCaptureRunning) {
      setBadge('');
    }
  }
}

async function restoreTabTranslation(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: MSG.REVERT_PAGE_TRANSLATION });
    return res || { ok: true, isTranslated: false };
  } catch {
    return { ok: true, isTranslated: false };
  }
}

async function ensureExpanderInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/expander-helper.js'],
  });
}

async function expandTabSections(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.url && isSearchEngineUrl(tab.url)) {
    return {
      ok: true,
      skipped: true,
      reason: 'search-engine',
      expandedNow: 0,
      totalExpanded: 0,
    };
  }
  await ensureExpanderInjected(tabId);
  const res = await chrome.tabs.sendMessage(tabId, { type: MSG.APPLY_EXPAND_SECTIONS });
  if (!res?.ok) {
    throw new Error(res?.error || 'No se pudieron desplegar las secciones');
  }
  return res;
}

async function collapseTabSections(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: MSG.REVERT_EXPAND_SECTIONS });
    return res || { ok: true, totalExpanded: 0 };
  } catch {
    return { ok: true, totalExpanded: 0 };
  }
}

async function getTabExpanderState(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab || isRestrictedUrl(tab.url)) {
    return { ok: true, restricted: true, totalExpanded: 0 };
  }
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: MSG.GET_EXPANDER_STATE });
    return { ok: true, restricted: false, totalExpanded: res?.totalExpanded || 0 };
  } catch {
    return { ok: true, restricted: false, totalExpanded: 0 };
  }
}

function chooseDesktopScreen(targetTab) {
  return new Promise((resolve, reject) => {
    try {
      chrome.desktopCapture.chooseDesktopMedia(['screen'], targetTab, (streamId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(streamId || null);
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function captureScreenViaPrimary(tab, captureId, { pinToTop = false } = {}) {
  if (!isSecureForContentCapture(tab.url)) {
    return { ok: false, reason: 'insecure-origin' };
  }

  let streamId = null;
  try {
    streamId = await chooseDesktopScreen(tab);
  } catch (err) {
    if (isTabOrWindowGoneError(err) || !(await chrome.tabs.get(tab.id).catch(() => null))) {
      return { ok: false, cancelled: true };
    }
    return { ok: false, reason: 'choose-failed', error: err?.message || String(err) };
  }
  if (!streamId) {
    return { ok: false, cancelled: true };
  }

  try {
    const res = await withTimeout(
      chrome.tabs.sendMessage(
        tab.id,
        {
          type: MSG.CAPTURE_DESKTOP_FRAME,
          streamId,
          settleMs: 360,
          pinToTop: Boolean(pinToTop),
        },
        { frameId: 0 },
      ),
      10000,
      MSG.CAPTURE_DESKTOP_FRAME,
    );

    if (res?.ok && res.dataUrl) {
      const blob = dataUrlToBlob(res.dataUrl);
      await updateCaptureScreenFrame(captureId, blob, res.width, res.height);
      return { ok: true, width: res.width, height: res.height };
    }
    return { ok: false, reason: 'content-failed', error: res?.error || 'Error en captura primaria' };
  } catch (err) {
    if (isTabOrWindowGoneError(err) || !(await chrome.tabs.get(tab.id).catch(() => null))) {
      return { ok: false, cancelled: true };
    }
    return { ok: false, reason: 'content-failed', error: err?.message || String(err) };
  }
}

async function captureScreenViaBridge(
  originalTab,
  originalWin,
  captureId,
  {
    pinToTop = false,
    hideSticky = true,
    isShortPage = false,
    keepBridgeOpen = false,
    sideFrameIndex = null,
  } = {},
) {
  const popupW = 720;
  const popupH = 560;
  const left =
    typeof originalWin.left === 'number' && typeof originalWin.width === 'number'
      ? Math.max(20, Math.round(originalWin.left + (originalWin.width - popupW) / 2))
      : 120;
  const top =
    typeof originalWin.top === 'number' && typeof originalWin.height === 'number'
      ? Math.max(20, Math.round(originalWin.top + (originalWin.height - popupH) / 2))
      : 120;

  let bridgeWinId = null;
  let bridgeWinClosed = false;
  let keepBridgeOpenSucceeded = false;
  const onBridgeWindowRemoved = (closedId) => {
    if (closedId === bridgeWinId) {
      bridgeWinClosed = true;
    }
  };
  chrome.windows.onRemoved.addListener(onBridgeWindowRemoved);

  const waitForBridgeSignal = (expectedTypes, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        chrome.runtime.onMessage.removeListener(onMessage);
        chrome.windows.onRemoved.removeListener(onRemoved);
        clearTimeout(timer);
      };

      const onMessage = (msg) => {
        if (!msg || msg.captureId !== captureId) return;
        if (expectedTypes.includes(msg.type)) {
          settled = true;
          cleanup();
          resolve(msg);
        }
      };

      const onRemoved = (closedId) => {
        if (closedId === bridgeWinId && !settled) {
          settled = true;
          cleanup();
          resolve({ type: 'CLOSED' });
        }
      };

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new Error('Tiempo agotado esperando la ventana puente'));
        }
      }, timeoutMs);

      chrome.runtime.onMessage.addListener(onMessage);
      chrome.windows.onRemoved.addListener(onRemoved);
    });

  try {
    const readyPromise = waitForBridgeSignal([MSG.BRIDGE_READY], 10000);
    const bridgeWin = await chrome.windows.create({
      url: chrome.runtime.getURL(`bridge/capture-bridge.html?captureId=${encodeURIComponent(captureId)}`),
      type: 'popup',
      width: popupW,
      height: popupH,
      left,
      top,
      focused: true,
    });

    bridgeWinId = bridgeWin.id;
    const bridgeTabId = bridgeWin.tabs?.[0]?.id;
    if (!bridgeTabId) {
      throw new Error('No se pudo inicializar la pestaña de puente');
    }

    const readySignal = await readyPromise;
    if (readySignal.type === 'CLOSED' || bridgeWinClosed) {
      return { ok: false, cancelled: true };
    }

    const bridgeTab = await chrome.tabs.get(bridgeTabId).catch(() => null);
    if (!bridgeTab) {
      return { ok: false, cancelled: true };
    }

    let streamId = null;
    let chooseThrew = false;
    try {
      streamId = await chooseDesktopScreen(bridgeTab);
    } catch {
      chooseThrew = true;
    }

    let streamAcquired = false;
    if (streamId) {
      try {
        const startRes = await withTimeout(
          chrome.tabs.sendMessage(
            bridgeTabId,
            {
              type: MSG.BRIDGE_START_WITH_STREAM_ID,
              captureId,
              streamId,
            },
            { frameId: 0 },
          ),
          10000,
          MSG.BRIDGE_START_WITH_STREAM_ID,
        );
        streamAcquired = Boolean(startRes?.ok);
      } catch (err) {
        if (
          bridgeWinClosed ||
          isTabOrWindowGoneError(err) ||
          !(await chrome.windows.get(bridgeWinId).catch(() => null))
        ) {
          return { ok: false, cancelled: true };
        }
        streamAcquired = false;
      }
    } else if (!chooseThrew) {
      return { ok: false, cancelled: true };
    }

    if (!streamAcquired) {
      // Esperar a que el usuario use el botón manual de la ventana puente o la cierre
      const manualSig = await waitForBridgeSignal([MSG.BRIDGE_MANUAL_CAPTURED], 120000);
      if (manualSig.type === 'CLOSED' || bridgeWinClosed) {
        return { ok: false, cancelled: true };
      }
    }

    // Enfocar la ventana original delante de la ventana puente (sin minimizarla)
    try {
      await chrome.windows.update(originalWin.id, { focused: true });
      await chrome.tabs.update(originalTab.id, { active: true });
    } catch (err) {
      if (isTabOrWindowGoneError(err)) {
        return { ok: false, cancelled: true };
      }
      throw err;
    }
    const focusWaitMs = originalWin.state === 'fullscreen' ? 750 : pinToTop ? 300 : 450;
    await sleep(focusWaitMs);

    if (pinToTop) {
      await chrome.tabs
        .sendMessage(
          originalTab.id,
          {
            type: MSG.SCROLL_TO,
            y: 0,
            tileIndex: 0,
            isFirst: true,
            isLast: Boolean(isShortPage),
            remainingBottomPx: 900,
            hideSticky: Boolean(hideSticky),
            settleMs: 120,
          },
          { frameId: 0 },
        )
        .catch(() => {});
      await sleep(150);
    }

    let snapRes;
    try {
      snapRes = await withTimeout(
        chrome.tabs.sendMessage(
          bridgeTabId,
          {
            type: MSG.BRIDGE_SNAP_FRAME,
            captureId,
            keepStream: Boolean(keepBridgeOpen),
            sideFrameIndex: typeof sideFrameIndex === 'number' ? sideFrameIndex : undefined,
          },
          { frameId: 0 },
        ),
        12000,
        MSG.BRIDGE_SNAP_FRAME,
      );
    } catch (err) {
      if (
        bridgeWinClosed ||
        isTabOrWindowGoneError(err) ||
        !(await chrome.windows.get(bridgeWinId).catch(() => null))
      ) {
        return { ok: false, cancelled: true };
      }
      throw new Error(formatCaptureError(err));
    }

    if (!snapRes?.ok) {
      throw new Error(snapRes?.error || 'Falló la captura de pantalla en el puente');
    }

    keepBridgeOpenSucceeded = Boolean(keepBridgeOpen);
    return {
      ok: true,
      width: snapRes.width,
      height: snapRes.height,
      bridgeWinId,
      bridgeTabId,
    };
  } finally {
    chrome.windows.onRemoved.removeListener(onBridgeWindowRemoved);
    if (bridgeWinId !== null && !keepBridgeOpenSucceeded) {
      try {
        await chrome.windows.remove(bridgeWinId);
      } catch {
        // La ventana ya pudo haber sido cerrada
      }
    }
  }
}

async function runScrollCapture(tab, captureId, settings, initialPageInfo) {
  const stepCss = initialPageInfo.scrollViewportHeight || initialPageInfo.viewportHeight;
  let maxScrollY = initialPageInfo.maxScrollY || 0;
  let totalHeightCss = initialPageInfo.scrollTotalHeight || stepCss;

  const tilesMeta = [];
  let prevActualY = -1;
  let prevCoveredBottom = 0;
  let hitTileLimit = false;

  for (let tileIndex = 0; tileIndex < LIMITS.MAX_TILES; tileIndex++) {
    let targetY = 0;
    let actualY = 0;

    if (tileIndex === 0) {
      const scrollRes = await sendCaptureHelperMessage(
        tab.id,
        {
          type: MSG.SCROLL_TO,
          y: 0,
          tileIndex: 0,
          isFirst: true,
          isLast: maxScrollY <= 2,
          remainingBottomPx: stepCss,
          hideSticky: settings.hideSticky,
          settleMs: 120,
        },
        {
          timeoutMs: 12000,
          expectedUrl: tab.url,
          prepareOnReinject: { hideSticky: settings.hideSticky },
        },
      );

      if (!scrollRes?.ok) {
        throw new Error(scrollRes?.error || 'Error posicionando el inicio de la página');
      }

      actualY = scrollRes.actualY;
      maxScrollY = scrollRes.maxScrollY;
      totalHeightCss = scrollRes.scrollTotalHeight;
    } else {
      targetY = Math.min(maxScrollY, Math.max(0, prevActualY) + stepCss);
      const isLastGuess = targetY >= maxScrollY - 1;
      const remainingBottomPx = Math.max(0, targetY + stepCss - prevCoveredBottom);
      const effectiveInterval = Math.max(LIMITS.MIN_CAPTURE_INTERVAL_MS, settings.stepDelayMs || 0);
      const elapsedSinceLast = Date.now() - lastCaptureTimestamp;
      const settleMs = Math.max(180, effectiveInterval - elapsedSinceLast - 40);

      const scrollRes = await sendCaptureHelperMessage(
        tab.id,
        {
          type: MSG.SCROLL_TO,
          y: targetY,
          tileIndex,
          isFirst: false,
          isLast: isLastGuess,
          remainingBottomPx,
          hideSticky: settings.hideSticky,
          settleMs,
        },
        {
          timeoutMs: Math.max(12000, settleMs + 6000),
          expectedUrl: tab.url,
          prepareOnReinject: { hideSticky: settings.hideSticky },
        },
      );

      if (!scrollRes?.ok) {
        throw new Error(scrollRes?.error || 'Error desplazando la página');
      }

      actualY = scrollRes.actualY;
      maxScrollY = scrollRes.maxScrollY;
      totalHeightCss = scrollRes.scrollTotalHeight;

      if (actualY > prevCoveredBottom + 2 && prevCoveredBottom <= maxScrollY) {
        const retryY = Math.min(maxScrollY, prevCoveredBottom);
        const retryRes = await chrome.tabs
          .sendMessage(
            tab.id,
            {
              type: MSG.SCROLL_TO,
              y: retryY,
              tileIndex,
              isFirst: false,
              isLast: retryY >= maxScrollY - 1,
              remainingBottomPx: Math.max(0, retryY + stepCss - prevCoveredBottom),
              hideSticky: settings.hideSticky,
              settleMs: 120,
            },
            { frameId: 0 },
          )
          .catch(() => null);
        if (retryRes?.ok) {
          actualY = retryRes.actualY;
          maxScrollY = retryRes.maxScrollY;
          totalHeightCss = retryRes.scrollTotalHeight;
        }
      }

      if (actualY <= prevActualY + 1) {
        break;
      }
    }

    const dataUrl = await captureVisibleTabThrottled(tab.windowId, settings.stepDelayMs, tab.id);
    const blob = dataUrlToBlob(dataUrl);

    await saveTile(captureId, tileIndex, {
      y: targetY,
      actualY,
      blob,
    });

    tilesMeta.push({ index: tileIndex, y: targetY, actualY });

    const estimatedTotalTiles = Math.max(1, Math.ceil(totalHeightCss / Math.max(1, stepCss)));
    const pct = Math.min(95, Math.max(12, Math.round(((tileIndex + 1) / estimatedTotalTiles) * 90)));
    setBadge(`${pct}%`);

    prevActualY = actualY;
    prevCoveredBottom = actualY + stepCss;

    if (actualY >= maxScrollY - 1 || targetY >= maxScrollY - 1) {
      break;
    }

    if (tileIndex === LIMITS.MAX_TILES - 1) {
      hitTileLimit = true;
    }
  }

  return {
    tilesMeta,
    totalHeightCss,
    maxScrollY,
    hitTileLimit,
  };
}

async function prepareMainTabForCapture(tab, settings, { triggeredByShortcut = false } = {}) {
  if (settings.autoExpandBeforeCapture) {
    try {
      setBadge('EXP', '#0ea5e9');
      const expRes = await withTimeout(expandTabSections(tab.id), 8000, 'expansión previa');
      if (expRes?.expandedNow > 0) {
        await sleep(350);
      }
    } catch (expErr) {
      console.warn('[FullCap] Expansión previa a captura omitida:', expErr?.message || expErr);
    }
  }

  try {
    const trState = await getTabTranslationState(tab.id);
    const preTr = resolvePreCaptureTranslation(settings, { triggeredByShortcut });
    const targetLang =
      preTr.targetLang || settings.translateTargetLang || DEFAULTS.translateTargetLang;
    const alreadyAtTarget =
      trState.isTranslated &&
      normalizeLangCode(trState.targetLang) === normalizeLangCode(targetLang);

    const languageUndetected =
      !normalizeLangCode(trState.detectedLang) && !normalizeLangCode(trState.htmlLang);
    const needsTranslation =
      preTr.enabled &&
      !alreadyAtTarget &&
      (shouldAutoTranslate(trState.detectedLang, targetLang, trState.htmlLang) ||
        trState.isTranslated ||
        (preTr.source === 'shortcut' && languageUndetected));

    if (needsTranslation) {
      setBadge('TR', '#0891b2');
      await withTimeout(
        translateTab(tab.id, targetLang, {
          observeMutations: false,
          showBadge: false,
          fastCaptureMode: Boolean(settings.fastTranslateSkipFooter),
        }),
        30000,
        'traducción previa',
      );
      await sleep(250);
      tab = await chrome.tabs.get(tab.id).catch(() => tab);
    } else if (trState.isTranslated && trState.targetLang) {
      // Pausar el MutationObserver mientras se miden y capturan los bloques
      await withTimeout(
        chrome.tabs.sendMessage(tab.id, {
          type: MSG.APPLY_PAGE_TRANSLATION,
          targetLang: trState.targetLang,
          observeMutations: false,
        }),
        10000,
        'pausa traducción',
      ).catch(() => {});
    }
  } catch (trErr) {
    console.warn('[FullCap] Traducción previa a captura omitida:', trErr?.message || trErr);
  }
  setBadge('...');

  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  const readyTab = await waitForTabComplete(tab.id, 3000);
  if (!readyTab) {
    throw createCancelledError('La pestaña se cerró antes de iniciar la captura.');
  }
  tab = readyTab;
  if (isRestrictedUrl(tab.url)) {
    throw new Error(
      'La pestaña cambió a una página interna que no permite desplazamiento ni scripting.',
    );
  }

  await ensureHelperInjected(tab.id);

  const prepRes = await sendCaptureHelperMessage(
    tab.id,
    {
      type: MSG.PREPARE_SCROLL,
      hideSticky: settings.hideSticky,
    },
    { timeoutMs: 12000, retryOnChannelClose: true },
  );
  if (!prepRes?.ok || !prepRes.info) {
    throw new Error(prepRes?.error || 'No se pudo preparar el desplazamiento de la página');
  }

  return { tab, pageInfo: prepRes.info };
}

async function getSemiManualShortcutLabel() {
  try {
    const cmds = await chrome.commands.getAll();
    const hit = cmds.find((c) => c.name === 'capture-semi-manual-side');
    if (hit?.shortcut) return hit.shortcut;
  } catch {}
  return 'Alt+Shift+L';
}

async function cleanupSemiManualStreamResources(session) {
  if (!session) return;
  if (session.tab?.id) {
    await chrome.tabs
      .sendMessage(session.tab.id, { type: MSG.SEMI_MANUAL_FINISH }, { frameId: 0 })
      .catch(() => {});
  }
  if (session.bridgeWinId !== null && session.bridgeWinId !== undefined) {
    if (session.bridgeTabId) {
      await chrome.tabs
        .sendMessage(
          session.bridgeTabId,
          { type: MSG.BRIDGE_STOP_STREAM, captureId: session.captureId },
          { frameId: 0 },
        )
        .catch(() => {});
    }
    await chrome.windows.remove(session.bridgeWinId).catch(() => {});
  }
}

async function startSemiManualSession(
  tab,
  settings,
  delayBeforeStartMs = 0,
  { triggeredByShortcut = false } = {},
) {
  if (activeCaptureRunning || activeSemiManualSession) {
    return { ok: false, error: 'Ya hay una captura o sesión semimanual en progreso.' };
  }

  activeCaptureRunning = true;
  const captureId = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let helperInjected = false;
  let captureStarted = false;
  let keepErrorBadge = false;

  chrome.storage.local.remove('lastCaptureError').catch(() => {});

  try {
    if (delayBeforeStartMs > 0) {
      await sleep(delayBeforeStartMs);
    }
    if (!tab || !tab.id) {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = activeTab;
    }
    if (!tab || !tab.id) {
      throw new Error('No se encontró una pestaña activa para capturar.');
    }
    if (isRestrictedUrl(tab.url)) {
      throw new Error('Las páginas internas del navegador no permiten captura semimanual con scroll.');
    }

    const win = await chrome.windows.get(tab.windowId);
    const displays = await getDisplaysSafe();
    const matchedDisplay = findDisplayForWindow(win, displays);

    setBadge('...');
    const prepared = await prepareMainTabForCapture(tab, settings, { triggeredByShortcut });
    tab = prepared.tab;
    const pageInfo = prepared.pageInfo;
    helperInjected = true;
    const tabZoom = await chrome.tabs.getZoom(tab.id).catch(() => 1);
    const shortcutLabel = await getSemiManualShortcutLabel();

    await saveCaptureMeta({
      id: captureId,
      createdAt: Date.now(),
      mode: CAPTURE_MODES.FULL_DESK,
      requestedMode: CAPTURE_MODES.SEMI_MANUAL_SIDE,
      restrictedNotice: false,
      url: tab.url || '',
      title: tab.title || 'Captura',
      windowInfo: {
        id: win.id,
        left: win.left,
        top: win.top,
        width: win.width,
        height: win.height,
        state: win.state,
      },
      displayInfo: matchedDisplay
        ? {
            id: matchedDisplay.id,
            bounds: matchedDisplay.bounds,
            workArea: matchedDisplay.workArea,
            isPrimary: matchedDisplay.isPrimary,
          }
        : null,
      pageInfo,
      tabZoom,
      settings,
      semiManualSideCount: 0,
    });

    setBadge('SCR');
    let streamMode = 'primary';
    let bridgeWinId = null;
    let bridgeTabId = null;
    let firstFrameOk = false;

    if (isSecureForContentCapture(tab.url)) {
      let streamId = null;
      let cancelledByChoose = false;
      try {
        streamId = await chooseDesktopScreen(tab);
        if (!streamId) cancelledByChoose = true;
      } catch (err) {
        if (isTabOrWindowGoneError(err) || !(await chrome.tabs.get(tab.id).catch(() => null))) {
          cancelledByChoose = true;
        }
      }
      if (cancelledByChoose) {
        await deleteCapture(captureId).catch(() => {});
        return { ok: false, cancelled: true };
      }

      if (streamId) {
        try {
          const startRes = await withTimeout(
            chrome.tabs.sendMessage(
              tab.id,
              {
                type: MSG.SEMI_MANUAL_START_SESSION,
                streamId,
                settleMs: 360,
                pinToTop: true,
                shortcutLabel,
              },
              { frameId: 0 },
            ),
            10000,
            MSG.SEMI_MANUAL_START_SESSION,
          );
          if (startRes?.ok && startRes.dataUrl) {
            const blob = dataUrlToBlob(startRes.dataUrl);
            await updateCaptureScreenFrame(captureId, blob, startRes.width, startRes.height);
            await saveTile(getSideFramesCaptureId(captureId), 0, {
              blob,
              width: startRes.width,
              height: startRes.height,
            });
            firstFrameOk = true;
          }
        } catch {
          firstFrameOk = false;
        }
      }
    }

    if (!firstFrameOk) {
      streamMode = 'bridge';
      const bridgeRes = await captureScreenViaBridge(tab, win, captureId, {
        pinToTop: true,
        hideSticky: settings.hideSticky,
        isShortPage: (pageInfo?.maxScrollY || 0) <= 2,
        keepBridgeOpen: true,
        sideFrameIndex: 0,
      });
      if (bridgeRes.cancelled) {
        await deleteCapture(captureId).catch(() => {});
        return { ok: false, cancelled: true };
      }
      if (!bridgeRes.ok) {
        throw new Error(bridgeRes.error || 'No se pudo iniciar la transmisión para captura semimanual');
      }
      bridgeWinId = bridgeRes.bridgeWinId ?? null;
      bridgeTabId = bridgeRes.bridgeTabId ?? null;
      await chrome.tabs
        .sendMessage(
          tab.id,
          {
            type: MSG.SEMI_MANUAL_UPDATE_HUD,
            frameCount: 1,
            shortcutLabel,
          },
          { frameId: 0 },
        )
        .catch(() => {});
    }

    activeSemiManualSession = {
      captureId,
      tab,
      win,
      settings,
      pageInfo,
      streamMode,
      bridgeWinId,
      bridgeTabId,
      shortcutLabel,
      frameCount: 1,
      busy: false,
      finishing: false,
    };
    await saveCaptureMeta({ id: captureId, semiManualSideCount: 1 });
    captureStarted = true;
    setBadge('L1', '#0284c7');
    return { ok: true, captureId, frameCount: 1 };
  } catch (err) {
    if (err?.cancelled) {
      await deleteCapture(captureId).catch(() => {});
      return { ok: false, cancelled: true };
    }
    const errMsg = formatCaptureError(err);
    await chrome.storage.local
      .set({ lastCaptureError: { message: errMsg, ts: Date.now() } })
      .catch(() => {});
    keepErrorBadge = true;
    setBadge('ERR', '#dc2626');
    setTimeout(() => {
      if (!activeCaptureRunning && !activeSemiManualSession) setBadge('');
    }, 4000);
    await deleteCapture(captureId).catch(() => {});
    return { ok: false, error: errMsg };
  } finally {
    if (!captureStarted) {
      if (helperInjected && tab?.id) {
        chrome.tabs.sendMessage(tab.id, { type: MSG.RESTORE_PAGE }, { frameId: 0 }).catch(() => {});
      }
      if (!keepErrorBadge) setBadge('');
      activeCaptureRunning = false;
    }
  }
}

async function snapNextSemiManualFrame() {
  const session = activeSemiManualSession;
  if (!session || session.busy || session.finishing) {
    return { ok: false, error: 'Sesión semimanual ocupada o inactiva.' };
  }
  if (session.frameCount >= 25) {
    return { ok: false, error: 'Se alcanzó el máximo de 25 tramos semimanuales.' };
  }

  session.busy = true;
  const nextIndex = session.frameCount;
  try {
    await chrome.windows.update(session.win.id, { focused: true }).catch(() => {});
    await chrome.tabs.update(session.tab.id, { active: true }).catch(() => {});

    if (session.streamMode === 'primary') {
      const snapRes = await withTimeout(
        chrome.tabs.sendMessage(
          session.tab.id,
          {
            type: MSG.SEMI_MANUAL_SNAP,
            settleMs: 90,
            frameNumber: nextIndex + 1,
          },
          { frameId: 0 },
        ),
        10000,
        MSG.SEMI_MANUAL_SNAP,
      );
      if (!snapRes?.ok || !snapRes.dataUrl) {
        throw new Error(snapRes?.error || 'No se pudo capturar el tramo semimanual');
      }
      const blob = dataUrlToBlob(snapRes.dataUrl);
      await saveTile(getSideFramesCaptureId(session.captureId), nextIndex, {
        blob,
        width: snapRes.width,
        height: snapRes.height,
      });
    } else {
      await chrome.tabs
        .sendMessage(
          session.tab.id,
          { type: MSG.SEMI_MANUAL_UPDATE_HUD, visible: false },
          { frameId: 0 },
        )
        .catch(() => {});
      await sleep(90);
      const snapRes = await withTimeout(
        chrome.tabs.sendMessage(
          session.bridgeTabId,
          {
            type: MSG.BRIDGE_SNAP_FRAME,
            captureId: session.captureId,
            keepStream: true,
            sideFrameIndex: nextIndex,
          },
          { frameId: 0 },
        ),
        12000,
        MSG.BRIDGE_SNAP_FRAME,
      );
      await chrome.tabs
        .sendMessage(
          session.tab.id,
          {
            type: MSG.SEMI_MANUAL_UPDATE_HUD,
            visible: true,
            frameCount: nextIndex + 1,
            shortcutLabel: session.shortcutLabel,
          },
          { frameId: 0 },
        )
        .catch(() => {});
      if (!snapRes?.ok) {
        throw new Error(snapRes?.error || 'No se pudo capturar el tramo desde el puente');
      }
    }

    session.frameCount = nextIndex + 1;
    await saveCaptureMeta({ id: session.captureId, semiManualSideCount: session.frameCount });
    setBadge(`L${session.frameCount}`, '#0284c7');
    return { ok: true, frameCount: session.frameCount };
  } finally {
    session.busy = false;
  }
}

async function finishSemiManualSession() {
  const session = activeSemiManualSession;
  if (!session || session.finishing) {
    return { ok: false, error: 'No hay sesión semimanual activa.' };
  }
  session.finishing = true;
  const { captureId, settings, pageInfo } = session;
  let tab = session.tab;
  let completed = false;
  let keepErrBadge = false;

  try {
    await cleanupSemiManualStreamResources(session);
    await saveCaptureMeta({ id: captureId, semiManualSideCount: session.frameCount });

    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    setBadge('10%');
    const scrollSummary = await runScrollCapture(tab, captureId, settings, pageInfo);

    await saveCaptureMeta({
      id: captureId,
      tileCount: scrollSummary.tilesMeta.length,
      totalHeightCss: scrollSummary.totalHeightCss,
      hitTileLimit: scrollSummary.hitTileLimit,
      semiManualSideCount: session.frameCount,
    });

    await pruneOldCaptures(LIMITS.KEEP_CAPTURES);
    completed = true;

    await chrome.tabs.create({
      url: chrome.runtime.getURL(`preview/preview.html?id=${encodeURIComponent(captureId)}`),
      index: typeof tab.index === 'number' ? tab.index + 1 : undefined,
      windowId: tab.windowId,
      active: true,
    });

    return { ok: true, captureId, frameCount: session.frameCount };
  } catch (err) {
    if (!completed) {
      deleteCapture(captureId).catch(() => {});
    }
    const errMsg = formatCaptureError(err);
    await chrome.storage.local
      .set({ lastCaptureError: { message: errMsg, ts: Date.now() } })
      .catch(() => {});
    keepErrBadge = true;
    setBadge('ERR', '#dc2626');
    setTimeout(() => {
      if (!activeCaptureRunning && !activeSemiManualSession) setBadge('');
    }, 4000);
    return { ok: false, error: errMsg };
  } finally {
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, { type: MSG.RESTORE_PAGE }, { frameId: 0 }).catch(() => {});
    }
    activeSemiManualSession = null;
    activeCaptureRunning = false;
    if (!keepErrBadge) setBadge('');
  }
}

async function cancelSemiManualSession() {
  const session = activeSemiManualSession;
  if (!session) return { ok: true };
  session.finishing = true;
  try {
    await cleanupSemiManualStreamResources(session);
    if (session.tab?.id) {
      await chrome.tabs
        .sendMessage(session.tab.id, { type: MSG.RESTORE_PAGE }, { frameId: 0 })
        .catch(() => {});
    }
    await deleteCapture(session.captureId).catch(() => {});
    return { ok: true };
  } finally {
    activeSemiManualSession = null;
    activeCaptureRunning = false;
    setBadge('');
  }
}

async function runCapture(
  tab,
  requestedMode,
  settings,
  delayBeforeStartMs = 0,
  { triggeredByShortcut = false } = {},
) {
  if (requestedMode === CAPTURE_MODES.SEMI_MANUAL_SIDE) {
    return startSemiManualSession(tab, settings, delayBeforeStartMs, { triggeredByShortcut });
  }
  if (activeCaptureRunning || activeSemiManualSession) {
    return { ok: false, error: 'Ya hay una captura en progreso.' };
  }

  activeCaptureRunning = true;
  const captureId = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let helperInjected = false;
  let contentCaptureReady = false;
  let captureCompleted = false;
  let keepErrorBadge = false;
  let partnerTab = null;
  let partnerPrepared = false;
  let partnerPageInfo = null;
  let partnerTabZoom = 1;

  chrome.storage.local.remove('lastCaptureError').catch(() => {});

  try {
    if (delayBeforeStartMs > 0) {
      await sleep(delayBeforeStartMs);
    }

    if (!tab || !tab.id) {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = activeTab;
    }
    if (!tab || !tab.id) {
      throw new Error('No se encontró una pestaña activa para capturar.');
    }

    const restricted = isRestrictedUrl(tab.url);
    if (restricted && requestedMode === CAPTURE_MODES.PAGE_ONLY) {
      throw new Error('Esta página interna del navegador no permite desplazamiento ni scripting.');
    }

    const effectiveMode =
      restricted && requestedMode === CAPTURE_MODES.FULL_DESK
        ? CAPTURE_MODES.VISIBLE_DESK
        : requestedMode;

    const win = await chrome.windows.get(tab.windowId);
    const displays = await getDisplaysSafe();
    const matchedDisplay = findDisplayForWindow(win, displays);

    setBadge('...');

    let pageInfo = null;
    if (!restricted && effectiveMode !== CAPTURE_MODES.VISIBLE_DESK) {
      const prepared = await prepareMainTabForCapture(tab, settings, { triggeredByShortcut });
      tab = prepared.tab;
      pageInfo = prepared.pageInfo;
      helperInjected = true;
      contentCaptureReady = true;

      if (effectiveMode === CAPTURE_MODES.FULL_DESK) {
        const windowTabs = await chrome.tabs.query({ windowId: tab.windowId }).catch(() => []);
        const splitNone =
          typeof chrome.tabs?.SPLIT_VIEW_ID_NONE === 'number' ? chrome.tabs.SPLIT_VIEW_ID_NONE : -1;
        const candidatePartner = findSplitViewPartnerTab(tab, windowTabs, splitNone);
        if (candidatePartner?.id) {
          try {
            await ensureHelperInjected(candidatePartner.id);
            const prepPartnerRes = await sendCaptureHelperMessage(
              candidatePartner.id,
              {
                type: MSG.PREPARE_SCROLL,
                hideSticky: settings.hideSticky,
              },
              { timeoutMs: 10000, retryOnChannelClose: true },
            );
            if (prepPartnerRes?.ok && prepPartnerRes.info) {
              partnerTab = candidatePartner;
              partnerPrepared = true;
              partnerPageInfo = prepPartnerRes.info;
              partnerTabZoom = await chrome.tabs.getZoom(candidatePartner.id).catch(() => 1);
            }
          } catch (partnerPrepErr) {
            console.warn(
              '[FullCap] No se pudo preparar el panel compañero de vista dividida:',
              partnerPrepErr?.message || partnerPrepErr,
            );
            partnerTab = null;
            partnerPrepared = false;
            partnerPageInfo = null;
          } finally {
            await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
            await sleep(120);
          }
        }
      }
    } else if (!restricted && effectiveMode === CAPTURE_MODES.VISIBLE_DESK) {
      try {
        await ensureHelperInjected(tab.id);
        contentCaptureReady = true;
        const infoRes = await chrome.tabs.sendMessage(
          tab.id,
          { type: MSG.GET_PAGE_INFO },
          { frameId: 0 },
        );
        if (infoRes?.ok) {
          pageInfo = infoRes.info;
        }
      } catch {
        pageInfo = null;
      }
    }

    const tabZoom = await chrome.tabs.getZoom(tab.id).catch(() => 1);

    await saveCaptureMeta({
      id: captureId,
      createdAt: Date.now(),
      mode: effectiveMode,
      requestedMode,
      restrictedNotice: restricted,
      url: tab.url || '',
      title: tab.title || 'Captura',
      windowInfo: {
        id: win.id,
        left: win.left,
        top: win.top,
        width: win.width,
        height: win.height,
        state: win.state,
      },
      displayInfo: matchedDisplay
        ? {
            id: matchedDisplay.id,
            bounds: matchedDisplay.bounds,
            workArea: matchedDisplay.workArea,
            isPrimary: matchedDisplay.isPrimary,
          }
        : null,
      pageInfo,
      tabZoom,
      settings,
    });

    // Captura de monitor completo (hudbar + barra de tareas + escritorio)
    if (effectiveMode === CAPTURE_MODES.FULL_DESK || effectiveMode === CAPTURE_MODES.VISIBLE_DESK) {
      const pinToTop = Boolean(helperInjected && effectiveMode === CAPTURE_MODES.FULL_DESK);
      setBadge('SCR');
      let screenRes =
        contentCaptureReady && isSecureForContentCapture(tab.url)
          ? await captureScreenViaPrimary(tab, captureId, { pinToTop })
          : { ok: false, reason: 'bridge-direct' };
      if (screenRes.cancelled) {
        await deleteCapture(captureId);
        return { ok: false, cancelled: true };
      }

      if (!screenRes.ok) {
        screenRes = await captureScreenViaBridge(tab, win, captureId, {
          pinToTop,
          hideSticky: settings.hideSticky,
          isShortPage: (pageInfo?.maxScrollY || 0) <= 2,
        });
        if (screenRes.cancelled) {
          await deleteCapture(captureId);
          return { ok: false, cancelled: true };
        }
        if (!screenRes.ok) {
          throw new Error(screenRes.error || 'No se pudo capturar la pantalla completa');
        }
        await sleep(150);
      }
    }

    let scrollSummary = {
      tilesMeta: [],
      totalHeightCss: pageInfo?.scrollTotalHeight || 0,
      maxScrollY: pageInfo?.maxScrollY || 0,
      hitTileLimit: false,
    };

    if (effectiveMode === CAPTURE_MODES.FULL_DESK || effectiveMode === CAPTURE_MODES.PAGE_ONLY) {
      await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
      setBadge('10%');
      scrollSummary = await runScrollCapture(tab, captureId, settings, pageInfo);
    }

    await saveCaptureMeta({
      id: captureId,
      tileCount: scrollSummary.tilesMeta.length,
      totalHeightCss: scrollSummary.totalHeightCss,
      hitTileLimit: scrollSummary.hitTileLimit,
    });

    if (effectiveMode === CAPTURE_MODES.FULL_DESK && partnerTab && partnerPrepared && partnerPageInfo) {
      try {
        setBadge('2/2');
        await chrome.tabs.update(partnerTab.id, { active: true }).catch(() => {});
        await sleep(220);
        const partnerCaptureId = getPartnerCaptureId(captureId);
        const partnerSummary = await runScrollCapture(
          partnerTab,
          partnerCaptureId,
          settings,
          partnerPageInfo,
        );
        await saveCaptureMeta({
          id: captureId,
          partnerPane: {
            url: partnerTab.url || '',
            title: partnerTab.title || '',
            pageInfo: partnerPageInfo,
            tabZoom: partnerTabZoom,
            tileCount: partnerSummary.tilesMeta.length,
            totalHeightCss: partnerSummary.totalHeightCss,
            hitTileLimit: partnerSummary.hitTileLimit,
          },
        });
      } catch (partnerCapErr) {
        console.warn(
          '[FullCap] Error capturando panel compañero de vista dividida (se conserva panel principal):',
          partnerCapErr?.message || partnerCapErr,
        );
      } finally {
        await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
      }
    }

    await pruneOldCaptures(LIMITS.KEEP_CAPTURES);
    captureCompleted = true;

    await chrome.tabs.create({
      url: chrome.runtime.getURL(`preview/preview.html?id=${encodeURIComponent(captureId)}`),
      index: typeof tab.index === 'number' ? tab.index + 1 : undefined,
      windowId: tab.windowId,
      active: true,
    });

    return { ok: true, captureId };
  } catch (err) {
    if (err?.cancelled) {
      if (!captureCompleted) {
        deleteCapture(captureId).catch(() => {});
      }
      return { ok: false, cancelled: true };
    }

    const errMsg = formatCaptureError(err);
    if (isExpectedCaptureInterruption(err)) {
      console.warn('[FullCap] Captura interrumpida:', errMsg);
    } else {
      console.warn('[FullCap] Error durante la captura:', errMsg, err);
    }

    await chrome.storage.local
      .set({ lastCaptureError: { message: errMsg, ts: Date.now() } })
      .catch(() => {});
    keepErrorBadge = true;
    setBadge('ERR', '#dc2626');
    setTimeout(() => {
      if (!activeCaptureRunning) setBadge('');
    }, 4000);
    if (!captureCompleted) {
      deleteCapture(captureId).catch(() => {});
    }
    return { ok: false, error: errMsg };
  } finally {
    if (helperInjected && tab?.id) {
      chrome.tabs.sendMessage(tab.id, { type: MSG.RESTORE_PAGE }, { frameId: 0 }).catch(() => {});
    }
    if (partnerPrepared && partnerTab?.id) {
      chrome.tabs.sendMessage(partnerTab.id, { type: MSG.RESTORE_PAGE }, { frameId: 0 }).catch(() => {});
    }
    if (!keepErrorBadge) {
      setBadge('');
    }
    activeCaptureRunning = false;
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
      // el canal pudo haberse cerrado (por ejemplo, al cerrar el popup)
    }
  };

  if (message.type === MSG.TRANSLATE_BATCH) {
    (async () => {
      await ensureCooldownLoaded();
      const settings = await loadSettings();
      const prevUntil = providerCooldownState.googleUntil;
      try {
        return await translateStringsWithFetcher(
          message.texts,
          message.targetLang || DEFAULTS.translateTargetLang,
          (...args) => globalThis.fetch(...args),
          {
            cache: translationCache,
            sourceLang: message.sourceLang || null,
            cooldownState: providerCooldownState,
            allowBuiltInTranslator: true,
            preferredProvider: settings.translateProvider || DEFAULTS.translateProvider,
          },
        );
      } finally {
        if (providerCooldownState.googleUntil > prevUntil) {
          chrome.storage.local
            .set({ [GOOGLE_COOLDOWN_STORAGE_KEY]: providerCooldownState.googleUntil })
            .catch(() => {});
        }
      }
    })()
      .then((res) => reply({ ok: true, ...res }))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.TRANSLATE_PAGE) {
    (async () => {
      const settings = await loadSettings();
      const targetLang = message.targetLang || settings.translateTargetLang || DEFAULTS.translateTargetLang;
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id || isRestrictedUrl(activeTab.url)) {
        throw new Error('Esta página no permite traducción automática.');
      }
      return translateTab(activeTab.id, targetLang, { observeMutations: true, showBadge: true });
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.RESTORE_TRANSLATION) {
    (async () => {
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) return { ok: true, isTranslated: false };
      return restoreTabTranslation(activeTab.id);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.GET_TRANSLATION_STATE) {
    (async () => {
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        return { ok: true, restricted: true, isTranslated: false, detectedLang: null };
      }
      return getTabTranslationState(activeTab.id);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.EXPAND_SECTIONS) {
    (async () => {
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id || isRestrictedUrl(activeTab.url)) {
        throw new Error('Esta página no permite desplegar secciones.');
      }
      return expandTabSections(activeTab.id);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.COLLAPSE_SECTIONS) {
    (async () => {
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) return { ok: true, totalExpanded: 0 };
      return collapseTabSections(activeTab.id);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.GET_EXPANDER_STATE) {
    (async () => {
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) return { ok: true, restricted: true, totalExpanded: 0 };
      return getTabExpanderState(activeTab.id);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.OPEN_COMMENT_PANEL) {
    (async () => {
      const targetTab = message.tabId
        ? await chrome.tabs.get(message.tabId)
        : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      return openCommentPanelInTab(targetTab);
    })()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.SEMI_MANUAL_STATUS) {
    reply({
      ok: true,
      active: Boolean(activeSemiManualSession),
      frameCount: activeSemiManualSession?.frameCount || 0,
      tabId: activeSemiManualSession?.tab?.id || null,
      shortcutLabel: activeSemiManualSession?.shortcutLabel || 'Alt+Shift+L',
    });
    return false;
  }

  if (message.type === MSG.SEMI_MANUAL_SNAP) {
    snapNextSemiManualFrame()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.SEMI_MANUAL_FINISH) {
    finishSemiManualSession()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.SEMI_MANUAL_CANCEL) {
    cancelSemiManualSession()
      .then((res) => reply(res))
      .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === MSG.START_CAPTURE) {
    if (activeCaptureRunning || activeSemiManualSession) {
      reply({ ok: false, error: 'Ya hay una captura en progreso.' });
      return false;
    }

    reply({ ok: true, accepted: true });

    (async () => {
      const settings = { ...(await loadSettings()), ...(message.settings || {}) };
      const mode = message.mode || CAPTURE_MODES.FULL_DESK;
      const [activeTab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });

      // Esperar ~180 ms para que el popup se cierre limpiamente antes de abrir el selector
      const res = await runCapture(activeTab, mode, settings, 180, {
        triggeredByShortcut: Boolean(message.triggeredByShortcut),
      });
      if (res && !res.ok && !res.cancelled && res.error) {
        await chrome.storage.local
          .set({ lastCaptureError: { message: res.error, ts: Date.now() } })
          .catch(() => {});
      }
    })().catch(async (err) => {
      if (err?.cancelled) return;
      const errMsg = formatCaptureError(err);
      await chrome.storage.local
        .set({ lastCaptureError: { message: errMsg, ts: Date.now() } })
        .catch(() => {});
      setBadge('ERR', '#dc2626');
      setTimeout(() => {
        if (!activeCaptureRunning) setBadge('');
      }, 4000);
    });

    return false;
  }

  return false;
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  try {
    if (changeInfo.status !== 'complete') return;
    if (activeCaptureRunning) return;
    if (!tab?.url || isRestrictedUrl(tab.url)) return;

    const settings = await loadSettings();
    if (!settings.autoExpandOnLoad && !settings.autoTranslateOnLoad) return;

    if (settings.autoExpandOnLoad) {
      try {
        await sleep(600);
        if (!activeCaptureRunning) {
          await expandTabSections(tabId);
        }
      } catch (expErr) {
        console.warn('[FullCap] Auto-despliegue al cargar omitido:', expErr?.message || expErr);
      }
    }

    if (!settings.autoTranslateOnLoad) return;

    try {
      const trState = await getTabTranslationState(tabId);
      if (trState.restricted) return;
      const target = settings.translateTargetLang || DEFAULTS.translateTargetLang;
      if (trState.isTranslated && normalizeLangCode(trState.targetLang) === normalizeLangCode(target)) {
        return;
      }
      if (shouldAutoTranslate(trState.detectedLang, target, trState.htmlLang)) {
        await translateTab(tabId, target, { observeMutations: true, showBadge: true });
      }
    } catch (err) {
      console.warn('[FullCap] Auto-traducción al cargar omitida:', err?.message || err);
    }
  } catch (err) {
    console.warn('[FullCap] tabs.onUpdated omitido:', err?.message || err);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeSemiManualSession && activeSemiManualSession.tab?.id === tabId) {
    cancelSemiManualSession().catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'capture-full-desk') {
    try {
      const settings = await loadSettings();
      await runCapture(tab, CAPTURE_MODES.FULL_DESK, settings, 50, { triggeredByShortcut: true });
    } catch (err) {
      console.warn('[FullCap] Error en atajo de captura:', err?.message || err);
    }
    return;
  }

  if (command === 'capture-semi-manual-side') {
    try {
      if (activeSemiManualSession) {
        await snapNextSemiManualFrame();
      } else {
        const settings = await loadSettings();
        await startSemiManualSession(tab, settings, 50, { triggeredByShortcut: true });
      }
    } catch (err) {
      console.warn('[FullCap] Error en atajo semimanual:', err?.message || err);
    }
    return;
  }

  if (command === 'insert-standard-comment') {
    try {
      const targetTab = tab?.id
        ? tab
        : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      await openCommentPanelInTab(targetTab);
    } catch (err) {
      console.warn('[FullCap] Error abriendo panel de comentarios:', err?.message || err);
    }
  }
});
