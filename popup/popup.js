/**
 * Lógica de la ventana emergente (Popup).
 * Carga información de la pestaña activa, persiste preferencias, gestiona traducción en vivo
 * (incluyendo botones directos a Inglés/Español), despliegue de viñetas/pestañas y captura.
 */

import {
  CAPTURE_MODES,
  DEFAULTS,
  MSG,
  SETTINGS_VERSION,
  TRANSLATE_LANGUAGES,
  TRANSLATE_PROVIDERS,
} from '../shared/constants.js';
import { isRestrictedUrl } from '../shared/geometry.js';
import { normalizeLangCode } from '../shared/translator.js';

const tabTitleEl = document.getElementById('tabTitle');
const restrictedWarnEl = document.getElementById('restrictedWarn');
const shortcutBadgeEl = document.getElementById('shortcutBadge');
const captureErrorEl = document.getElementById('captureError');
const shortcutTranslateKbdEl = document.getElementById('shortcutTranslateKbd');

const btnFullDesk = document.getElementById('btnFullDesk');
const btnPageOnly = document.getElementById('btnPageOnly');
const btnVisibleDesk = document.getElementById('btnVisibleDesk');
const btnSemiManualSide = document.getElementById('btnSemiManualSide');
const semiManualShortcutBadgeEl = document.getElementById('semiManualShortcutBadge');
const semiManualActiveBoxEl = document.getElementById('semiManualActiveBox');
const semiManualCountBadgeEl = document.getElementById('semiManualCountBadge');
const btnSemiManualSnap = document.getElementById('btnSemiManualSnap');
const btnSemiManualFinish = document.getElementById('btnSemiManualFinish');
const btnSemiManualCancel = document.getElementById('btnSemiManualCancel');

const translateStatusEl = document.getElementById('translateStatus');
const btnTranslateEn = document.getElementById('btnTranslateEn');
const btnTranslateEs = document.getElementById('btnTranslateEs');
const optTranslateLang = document.getElementById('optTranslateLang');
const btnTranslateNow = document.getElementById('btnTranslateNow');
const btnRestoreTranslate = document.getElementById('btnRestoreTranslate');
const optTranslateProvider = document.getElementById('optTranslateProvider');
const btnWarmLocalTranslator = document.getElementById('btnWarmLocalTranslator');
const translateErrorEl = document.getElementById('translateError');
const optTranslateOnShortcut = document.getElementById('optTranslateOnShortcut');
const optShortcutTranslateLang = document.getElementById('optShortcutTranslateLang');
const optAutoTranslateCapture = document.getElementById('optAutoTranslateCapture');
const optFastTranslateCapture = document.getElementById('optFastTranslateCapture');
const optAutoTranslateLoad = document.getElementById('optAutoTranslateLoad');

const expandStatusEl = document.getElementById('expandStatus');
const btnExpandNow = document.getElementById('btnExpandNow');
const btnCollapseNow = document.getElementById('btnCollapseNow');
const optAutoExpandCapture = document.getElementById('optAutoExpandCapture');
const optAutoExpandLoad = document.getElementById('optAutoExpandLoad');
const commentShortcutBadgeEl = document.getElementById('commentShortcutBadge');
const btnOpenCommentPanel = document.getElementById('btnOpenCommentPanel');

const optHideSticky = document.getElementById('optHideSticky');
const optStepDelay = document.getElementById('optStepDelay');
const optFormat = document.getElementById('optFormat');
const optAutoDownloadCapture = document.getElementById('optAutoDownloadCapture');

let currentTab = null;
let isTabRestricted = false;

function populateLanguageSelect() {
  for (const selectEl of [optTranslateLang, optShortcutTranslateLang]) {
    if (!selectEl) continue;
    selectEl.textContent = '';
    for (const lang of TRANSLATE_LANGUAGES) {
      const option = document.createElement('option');
      option.value = lang.code;
      option.textContent = `${lang.label} (${lang.code})`;
      selectEl.appendChild(option);
    }
  }

  if (optTranslateProvider) {
    optTranslateProvider.textContent = '';
    for (const prov of TRANSLATE_PROVIDERS) {
      const option = document.createElement('option');
      option.value = prov.code;
      option.textContent = prov.label;
      optTranslateProvider.appendChild(option);
    }
  }
}

function readFormSettings() {
  return {
    hideSticky: Boolean(optHideSticky.checked),
    stepDelayMs: Number(optStepDelay.value) || DEFAULTS.stepDelayMs,
    format: optFormat.value || DEFAULTS.format,
    translateTargetLang: optTranslateLang.value || DEFAULTS.translateTargetLang,
    translateProvider: optTranslateProvider?.value || DEFAULTS.translateProvider,
    fastTranslateSkipFooter: Boolean(optFastTranslateCapture?.checked ?? DEFAULTS.fastTranslateSkipFooter),
    autoTranslateOnLoad: Boolean(optAutoTranslateLoad.checked),
    autoTranslateBeforeCapture: Boolean(optAutoTranslateCapture.checked),
    translateOnShortcut: Boolean(optTranslateOnShortcut.checked),
    shortcutTranslateLang: optShortcutTranslateLang.value || DEFAULTS.shortcutTranslateLang,
    autoExpandBeforeCapture: Boolean(optAutoExpandCapture.checked),
    autoExpandOnLoad: Boolean(optAutoExpandLoad.checked),
    autoDownloadAfterCapture: Boolean(optAutoDownloadCapture?.checked),
  };
}

async function saveFormSettings() {
  const settings = readFormSettings();
  await chrome.storage.local.set({
    ...settings,
    settingsVersion: SETTINGS_VERSION,
  });
  return settings;
}

function setTranslateError(msg) {
  if (!msg) {
    translateErrorEl.textContent = '';
    translateErrorEl.classList.add('hidden');
  } else {
    translateErrorEl.textContent = msg;
    translateErrorEl.classList.remove('hidden');
  }
}

function setCaptureError(msg) {
  if (!captureErrorEl) return;
  if (!msg) {
    captureErrorEl.textContent = '';
    captureErrorEl.classList.add('hidden');
  } else {
    captureErrorEl.textContent = msg;
    captureErrorEl.classList.remove('hidden');
  }
}

function setTranslationControlsBusy(busy) {
  const disabled = isTabRestricted || busy;
  btnTranslateEn.disabled = disabled;
  btnTranslateEs.disabled = disabled;
  btnTranslateNow.disabled = disabled;
  if (busy) {
    btnRestoreTranslate.disabled = true;
  }
}

function renderTranslationState(state) {
  translateStatusEl.classList.remove('active', 'muted');

  if (!currentTab || isTabRestricted || state?.restricted) {
    translateStatusEl.textContent = 'No disponible';
    translateStatusEl.classList.add('muted');
    btnTranslateEn.disabled = true;
    btnTranslateEs.disabled = true;
    btnTranslateNow.disabled = true;
    btnRestoreTranslate.disabled = true;
    return;
  }

  btnTranslateEn.disabled = false;
  btnTranslateEs.disabled = false;
  btnTranslateNow.disabled = false;

  if (state?.isTranslated) {
    const code = (state.targetLang || optTranslateLang.value || 'ES').toUpperCase();
    translateStatusEl.textContent = `Traducida → ${code}`;
    translateStatusEl.classList.add('active');
    btnRestoreTranslate.disabled = false;
  } else {
    const detected = normalizeLangCode(state?.detectedLang) || normalizeLangCode(state?.htmlLang);
    translateStatusEl.textContent = detected ? `Detectado: ${detected.toUpperCase()}` : 'Original';
    btnRestoreTranslate.disabled = true;
  }
}

async function refreshTranslationState() {
  if (!currentTab?.id || isTabRestricted) {
    renderTranslationState({ restricted: true });
    return;
  }
  try {
    const state = await chrome.runtime.sendMessage({
      type: MSG.GET_TRANSLATION_STATE,
      tabId: currentTab.id,
    });
    renderTranslationState(state);
  } catch {
    renderTranslationState({ isTranslated: false, detectedLang: null });
  }
}

function renderExpanderState(state) {
  expandStatusEl.classList.remove('active', 'muted');

  if (!currentTab || isTabRestricted || state?.restricted) {
    expandStatusEl.textContent = 'No disponible';
    expandStatusEl.classList.add('muted');
    btnExpandNow.disabled = true;
    btnCollapseNow.disabled = true;
    return;
  }

  btnExpandNow.disabled = false;
  const total = Number(state?.totalExpanded) || 0;
  if (total > 0) {
    expandStatusEl.textContent = `${total} desplegada${total === 1 ? '' : 's'}`;
    expandStatusEl.classList.add('active');
    btnCollapseNow.disabled = false;
  } else {
    expandStatusEl.textContent = 'Sin desplegar';
    expandStatusEl.classList.add('muted');
    btnCollapseNow.disabled = true;
  }
}

async function refreshExpanderState() {
  if (!currentTab?.id || isTabRestricted) {
    renderExpanderState({ restricted: true });
    return;
  }
  try {
    const state = await chrome.runtime.sendMessage({
      type: MSG.GET_EXPANDER_STATE,
      tabId: currentTab.id,
    });
    renderExpanderState(state);
  } catch {
    renderExpanderState({ totalExpanded: 0 });
  }
}

function getPrimaryLocalPair() {
  const rawTarget =
    optShortcutTranslateLang?.value ||
    optTranslateLang?.value ||
    DEFAULTS.shortcutTranslateLang ||
    'en';
  const dst = normalizeLangCode(rawTarget) || 'en';
  const src = dst === 'es' ? 'en' : 'es';
  return { src, dst };
}

async function refreshLocalTranslatorButton() {
  if (!btnWarmLocalTranslator) return;
  if (typeof self.Translator?.availability !== 'function') {
    btnWarmLocalTranslator.classList.add('hidden');
    return;
  }
  try {
    const { src, dst } = getPrimaryLocalPair();
    const avail = await self.Translator.availability({
      sourceLanguage: src,
      targetLanguage: dst,
    });
    btnWarmLocalTranslator.classList.remove('btn-local-ready');
    if (avail === 'available') {
      btnWarmLocalTranslator.classList.remove('hidden');
      btnWarmLocalTranslator.classList.add('btn-local-ready');
      btnWarmLocalTranslator.textContent = 'IA local lista ⚡';
      btnWarmLocalTranslator.disabled = true;
    } else if (avail === 'downloadable' || avail === 'downloading') {
      btnWarmLocalTranslator.classList.remove('hidden');
      btnWarmLocalTranslator.textContent =
        avail === 'downloading' ? 'Descargando...' : 'Activar IA local';
      btnWarmLocalTranslator.disabled = avail === 'downloading';
    } else {
      btnWarmLocalTranslator.classList.add('hidden');
    }
  } catch {
    btnWarmLocalTranslator.classList.add('hidden');
  }
}

async function handleWarmLocalTranslator() {
  if (!btnWarmLocalTranslator || typeof self.Translator?.create !== 'function') return;
  setTranslateError('');
  const { src, dst } = getPrimaryLocalPair();
  btnWarmLocalTranslator.disabled = true;
  btnWarmLocalTranslator.classList.remove('btn-local-ready');
  btnWarmLocalTranslator.textContent = 'Descargando 0%...';

  try {
    const tr = await self.Translator.create({
      sourceLanguage: src,
      targetLanguage: dst,
      monitor(m) {
        m.addEventListener('downloadprogress', (e) => {
          const pct = Math.min(99, Math.max(0, Math.round((Number(e.loaded) || 0) * 100)));
          btnWarmLocalTranslator.textContent = `Descargando ${pct}%...`;
        });
      },
    });
    tr?.destroy?.();

    try {
      const revAvail = await self.Translator.availability({
        sourceLanguage: dst,
        targetLanguage: src,
      });
      if (revAvail === 'downloadable') {
        const revTr = await self.Translator.create({
          sourceLanguage: dst,
          targetLanguage: src,
        });
        revTr?.destroy?.();
      }
    } catch {
      // el par inverso es opcional
    }

    await refreshLocalTranslatorButton();
  } catch (err) {
    setTranslateError(err?.message || 'No se pudo descargar el modelo local de Chrome');
    btnWarmLocalTranslator.disabled = false;
    await refreshLocalTranslatorButton();
  }
}

async function init() {
  populateLanguageSelect();

  if (shortcutBadgeEl || shortcutTranslateKbdEl || commentShortcutBadgeEl || semiManualShortcutBadgeEl) {
    const isMac = /Mac/i.test(navigator.platform || navigator.userAgent || '');
    let shortcutText = isMac ? '⌥⇧S' : 'Alt+Shift+S';
    let commentShortcutText = isMac ? '⌥⇧C' : 'Alt+Shift+C';
    let semiManualShortcutText = isMac ? '⌥⇧L' : 'Alt+Shift+L';
    try {
      const commands = await chrome.commands?.getAll?.();
      const cmd = commands?.find((c) => c.name === 'capture-full-desk');
      if (cmd?.shortcut) {
        shortcutText = cmd.shortcut;
      }
      const commentCmd = commands?.find((c) => c.name === 'insert-standard-comment');
      if (commentCmd?.shortcut) {
        commentShortcutText = commentCmd.shortcut;
      }
      const semiCmd = commands?.find((c) => c.name === 'capture-semi-manual-side');
      if (semiCmd?.shortcut) {
        semiManualShortcutText = semiCmd.shortcut;
      }
    } catch {
      // mantener respaldo según plataforma
    }
    if (shortcutBadgeEl) shortcutBadgeEl.textContent = shortcutText;
    if (shortcutTranslateKbdEl) shortcutTranslateKbdEl.textContent = shortcutText;
    if (commentShortcutBadgeEl) commentShortcutBadgeEl.textContent = commentShortcutText;
    if (semiManualShortcutBadgeEl) semiManualShortcutBadgeEl.textContent = semiManualShortcutText;
  }

  const stored = await chrome.storage.local.get([
    ...Object.keys(DEFAULTS),
    'settingsVersion',
    'lastCaptureError',
  ]);
  const merged = { ...DEFAULTS, ...stored };

  if (stored.lastCaptureError?.message && Date.now() - (stored.lastCaptureError.ts || 0) < 120000) {
    setCaptureError(`Último error de captura: ${stored.lastCaptureError.message}`);
    chrome.storage.local.remove('lastCaptureError').catch(() => {});
  }

  if ((stored.settingsVersion || 1) < SETTINGS_VERSION) {
    merged.autoExpandBeforeCapture = true;
    await chrome.storage.local.set({
      autoExpandBeforeCapture: true,
      settingsVersion: SETTINGS_VERSION,
    });
  }

  optHideSticky.checked = Boolean(merged.hideSticky);
  optStepDelay.value = String(merged.stepDelayMs);
  optFormat.value = merged.format;
  optTranslateLang.value = merged.translateTargetLang || DEFAULTS.translateTargetLang;
  if (optTranslateProvider) {
    optTranslateProvider.value = merged.translateProvider || DEFAULTS.translateProvider;
  }
  if (optFastTranslateCapture) {
    optFastTranslateCapture.checked = Boolean(merged.fastTranslateSkipFooter);
  }
  optAutoTranslateLoad.checked = Boolean(merged.autoTranslateOnLoad);
  optAutoTranslateCapture.checked = Boolean(merged.autoTranslateBeforeCapture);
  optTranslateOnShortcut.checked = Boolean(merged.translateOnShortcut);
  optShortcutTranslateLang.value = merged.shortcutTranslateLang || DEFAULTS.shortcutTranslateLang;
  optShortcutTranslateLang.disabled = !optTranslateOnShortcut.checked;
  optAutoExpandCapture.checked = Boolean(merged.autoExpandBeforeCapture);
  optAutoExpandLoad.checked = Boolean(merged.autoExpandOnLoad);
  if (optAutoDownloadCapture) {
    optAutoDownloadCapture.checked = Boolean(merged.autoDownloadAfterCapture);
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab || null;

  if (currentTab) {
    tabTitleEl.textContent = currentTab.title || currentTab.url || 'Pestaña activa';
    isTabRestricted = isRestrictedUrl(currentTab.url);
    restrictedWarnEl.classList.toggle('hidden', !isTabRestricted);
    btnPageOnly.disabled = isTabRestricted;
    if (btnSemiManualSide) btnSemiManualSide.disabled = isTabRestricted;
    if (btnOpenCommentPanel) btnOpenCommentPanel.disabled = isTabRestricted;
  } else {
    tabTitleEl.textContent = 'Sin pestaña activa';
    isTabRestricted = true;
    if (btnSemiManualSide) btnSemiManualSide.disabled = true;
    if (btnOpenCommentPanel) btnOpenCommentPanel.disabled = true;
  }

  await Promise.all([
    refreshTranslationState(),
    refreshExpanderState(),
    refreshLocalTranslatorButton(),
    refreshSemiManualStatus(),
  ]);
}

async function refreshSemiManualStatus() {
  if (!semiManualActiveBoxEl) return;
  try {
    const status = await chrome.runtime.sendMessage({ type: MSG.SEMI_MANUAL_STATUS });
    const active = Boolean(status?.active);
    semiManualActiveBoxEl.classList.toggle('hidden', !active);
    if (active && semiManualCountBadgeEl) {
      semiManualCountBadgeEl.textContent = `Tramo ${status.frameCount || 1}`;
    }
  } catch {
    semiManualActiveBoxEl.classList.add('hidden');
  }
}

async function translateToLang(targetLang, triggerBtn) {
  if (!currentTab?.id || isTabRestricted) return;
  optTranslateLang.value = targetLang;
  const settings = await saveFormSettings();
  setTranslateError('');
  const originalLabel = triggerBtn.textContent;
  setTranslationControlsBusy(true);
  triggerBtn.textContent = 'Traduciendo...';

  try {
    const res = await chrome.runtime.sendMessage({
      type: MSG.TRANSLATE_PAGE,
      tabId: currentTab.id,
      targetLang: settings.translateTargetLang,
    });
    if (!res?.ok) {
      throw new Error(res?.error || 'No se pudo traducir esta página');
    }
    renderTranslationState(res);
  } catch (err) {
    setTranslateError(err?.message || 'Error al traducir la página');
    await refreshTranslationState();
  } finally {
    triggerBtn.textContent = originalLabel;
    setTranslationControlsBusy(false);
  }
}

async function handleRestoreTranslate() {
  if (!currentTab?.id || isTabRestricted) return;
  setTranslateError('');
  btnRestoreTranslate.disabled = true;
  try {
    await chrome.runtime.sendMessage({
      type: MSG.RESTORE_TRANSLATION,
      tabId: currentTab.id,
    });
  } catch (err) {
    setTranslateError(err?.message || 'No se pudo restaurar el texto original');
  } finally {
    await refreshTranslationState();
  }
}

async function handleExpandNow() {
  if (!currentTab?.id || isTabRestricted) return;
  setTranslateError('');
  btnExpandNow.disabled = true;
  btnCollapseNow.disabled = true;
  btnExpandNow.textContent = 'Desplegando...';
  try {
    const res = await chrome.runtime.sendMessage({
      type: MSG.EXPAND_SECTIONS,
      tabId: currentTab.id,
    });
    if (!res?.ok) {
      throw new Error(res?.error || 'No se pudieron desplegar las viñetas');
    }
    renderExpanderState(res);
  } catch (err) {
    setTranslateError(err?.message || 'Error al desplegar viñetas');
    await refreshExpanderState();
  } finally {
    btnExpandNow.textContent = 'Desplegar viñetas ahora';
    btnExpandNow.disabled = isTabRestricted;
  }
}

async function handleCollapseNow() {
  if (!currentTab?.id || isTabRestricted) return;
  btnCollapseNow.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      type: MSG.COLLAPSE_SECTIONS,
      tabId: currentTab.id,
    });
    renderExpanderState(res);
  } catch (err) {
    setTranslateError(err?.message || 'No se pudieron contraer las secciones');
    await refreshExpanderState();
  }
}

async function triggerCapture(mode) {
  setCaptureError('');
  btnFullDesk.disabled = true;
  btnPageOnly.disabled = true;
  btnVisibleDesk.disabled = true;
  if (btnSemiManualSide) btnSemiManualSide.disabled = true;

  try {
    const settings = await saveFormSettings();
    const res = await chrome.runtime.sendMessage({
      type: MSG.START_CAPTURE,
      mode,
      tabId: currentTab?.id,
      settings,
    });
    if (!res?.ok) {
      throw new Error(res?.error || 'No se pudo iniciar la captura');
    }
    window.close();
  } catch (err) {
    setCaptureError(err?.message || 'Error iniciando captura');
    btnFullDesk.disabled = false;
    btnPageOnly.disabled = isTabRestricted;
    btnVisibleDesk.disabled = false;
    if (btnSemiManualSide) btnSemiManualSide.disabled = isTabRestricted;
  }
}

optHideSticky.addEventListener('change', saveFormSettings);
optStepDelay.addEventListener('change', saveFormSettings);
optFormat.addEventListener('change', saveFormSettings);
optTranslateLang.addEventListener('change', () => {
  saveFormSettings();
  refreshLocalTranslatorButton();
});
optTranslateProvider?.addEventListener('change', saveFormSettings);
optFastTranslateCapture?.addEventListener('change', saveFormSettings);
optTranslateOnShortcut.addEventListener('change', () => {
  optShortcutTranslateLang.disabled = !optTranslateOnShortcut.checked;
  saveFormSettings();
});
optShortcutTranslateLang.addEventListener('change', () => {
  saveFormSettings();
  refreshLocalTranslatorButton();
});
optAutoTranslateLoad.addEventListener('change', saveFormSettings);
optAutoTranslateCapture.addEventListener('change', saveFormSettings);
optAutoExpandCapture.addEventListener('change', saveFormSettings);
optAutoExpandLoad.addEventListener('change', saveFormSettings);
optAutoDownloadCapture?.addEventListener('change', saveFormSettings);

btnTranslateEn.addEventListener('click', () => translateToLang('en', btnTranslateEn));
btnTranslateEs.addEventListener('click', () => translateToLang('es', btnTranslateEs));
btnTranslateNow.addEventListener('click', () => translateToLang(optTranslateLang.value, btnTranslateNow));
btnRestoreTranslate.addEventListener('click', handleRestoreTranslate);
btnWarmLocalTranslator?.addEventListener('click', handleWarmLocalTranslator);
async function handleOpenCommentPanel() {
  if (!currentTab?.id || isTabRestricted) return;
  setCaptureError('');
  try {
    const res = await chrome.runtime.sendMessage({
      type: MSG.OPEN_COMMENT_PANEL,
      tabId: currentTab.id,
    });
    if (!res?.ok) {
      setCaptureError(res?.error || 'No se pudo abrir el panel de comentarios.');
      return;
    }
    window.close();
  } catch (err) {
    setCaptureError(err?.message || 'Error abriendo el panel de comentarios.');
  }
}

btnExpandNow.addEventListener('click', handleExpandNow);
btnCollapseNow.addEventListener('click', handleCollapseNow);
btnOpenCommentPanel?.addEventListener('click', handleOpenCommentPanel);

btnFullDesk.addEventListener('click', () => triggerCapture(CAPTURE_MODES.FULL_DESK));
btnPageOnly.addEventListener('click', () => triggerCapture(CAPTURE_MODES.PAGE_ONLY));
btnVisibleDesk.addEventListener('click', () => triggerCapture(CAPTURE_MODES.VISIBLE_DESK));
btnSemiManualSide?.addEventListener('click', () => triggerCapture(CAPTURE_MODES.SEMI_MANUAL_SIDE));
btnSemiManualSnap?.addEventListener('click', async () => {
  setCaptureError('');
  try {
    const res = await chrome.runtime.sendMessage({ type: MSG.SEMI_MANUAL_SNAP });
    if (!res?.ok) throw new Error(res?.error || 'No se pudo capturar el tramo');
    await refreshSemiManualStatus();
  } catch (err) {
    setCaptureError(err?.message || 'Error capturando tramo');
  }
});
btnSemiManualFinish?.addEventListener('click', async () => {
  chrome.runtime.sendMessage({ type: MSG.SEMI_MANUAL_FINISH }).catch(() => {});
  window.close();
});
btnSemiManualCancel?.addEventListener('click', async () => {
  chrome.runtime.sendMessage({ type: MSG.SEMI_MANUAL_CANCEL }).catch(() => {});
  window.close();
});

init().catch((err) => {
  console.error('[FullCap Popup]', err);
  tabTitleEl.textContent = 'Error cargando pestaña';
});
