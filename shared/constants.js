/**
 * Constantes globales compartidas entre popup, service worker, content script, puente y vista previa.
 */

export const CAPTURE_MODES = Object.freeze({
  FULL_DESK: 'full_desk',
  PAGE_ONLY: 'page_only',
  VISIBLE_DESK: 'visible_desk',
  SEMI_MANUAL_SIDE: 'semi_manual_side',
});

export const MSG = Object.freeze({
  START_CAPTURE: 'START_CAPTURE',
  GET_PAGE_INFO: 'GET_PAGE_INFO',
  CAPTURE_DESKTOP_FRAME: 'CAPTURE_DESKTOP_FRAME',
  PREPARE_SCROLL: 'PREPARE_SCROLL',
  SCROLL_TO: 'SCROLL_TO',
  RESTORE_PAGE: 'RESTORE_PAGE',
  SEMI_MANUAL_START_SESSION: 'SEMI_MANUAL_START_SESSION',
  SEMI_MANUAL_SNAP: 'SEMI_MANUAL_SNAP',
  SEMI_MANUAL_FINISH: 'SEMI_MANUAL_FINISH',
  SEMI_MANUAL_CANCEL: 'SEMI_MANUAL_CANCEL',
  SEMI_MANUAL_STATUS: 'SEMI_MANUAL_STATUS',
  SEMI_MANUAL_UPDATE_HUD: 'SEMI_MANUAL_UPDATE_HUD',
  BRIDGE_READY: 'BRIDGE_READY',
  BRIDGE_START_WITH_STREAM_ID: 'BRIDGE_START_WITH_STREAM_ID',
  BRIDGE_SNAP_FRAME: 'BRIDGE_SNAP_FRAME',
  BRIDGE_STOP_STREAM: 'BRIDGE_STOP_STREAM',
  BRIDGE_MANUAL_CAPTURED: 'BRIDGE_MANUAL_CAPTURED',
  BRIDGE_ERROR: 'BRIDGE_ERROR',
  TRANSLATE_PAGE: 'TRANSLATE_PAGE',
  RESTORE_TRANSLATION: 'RESTORE_TRANSLATION',
  GET_TRANSLATION_STATE: 'GET_TRANSLATION_STATE',
  TRANSLATE_BATCH: 'TRANSLATE_BATCH',
  APPLY_PAGE_TRANSLATION: 'APPLY_PAGE_TRANSLATION',
  REVERT_PAGE_TRANSLATION: 'REVERT_PAGE_TRANSLATION',
  EXPAND_SECTIONS: 'EXPAND_SECTIONS',
  COLLAPSE_SECTIONS: 'COLLAPSE_SECTIONS',
  GET_EXPANDER_STATE: 'GET_EXPANDER_STATE',
  APPLY_EXPAND_SECTIONS: 'APPLY_EXPAND_SECTIONS',
  REVERT_EXPAND_SECTIONS: 'REVERT_EXPAND_SECTIONS',
  OPEN_COMMENT_PANEL: 'OPEN_COMMENT_PANEL',
  TOGGLE_COMMENT_PANEL: 'TOGGLE_COMMENT_PANEL',
});

export const SETTINGS_VERSION = 2;

export const TRANSLATE_LANGUAGES = Object.freeze([
  { code: 'en', label: 'Inglés' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Portugués' },
  { code: 'fr', label: 'Francés' },
  { code: 'de', label: 'Alemán' },
  { code: 'it', label: 'Italiano' },
  { code: 'ja', label: 'Japonés' },
  { code: 'zh-CN', label: 'Chino simplificado' },
  { code: 'ko', label: 'Coreano' },
  { code: 'ru', label: 'Ruso' },
]);

export const TRANSLATE_PROVIDERS = Object.freeze([
  { code: 'auto', label: 'Motor: Automático (más rápido)' },
  { code: 'yandex', label: 'Motor: Yandex rápido (paralelo)' },
  { code: 'local', label: 'Motor: IA local de Chrome' },
  { code: 'google', label: 'Motor: Google Translate' },
]);

export const DEFAULTS = Object.freeze({
  hideSticky: true,
  stepDelayMs: 550,
  format: 'png',
  jpegQuality: 0.92,
  includeHudbar: true,
  includeTaskbar: true,
  cropToWindow: false,
  translateTargetLang: 'es',
  translateProvider: 'auto',
  fastTranslateSkipFooter: true,
  autoTranslateOnLoad: false,
  autoTranslateBeforeCapture: false,
  translateOnShortcut: true,
  shortcutTranslateLang: 'en',
  autoExpandBeforeCapture: true,
  autoExpandOnLoad: false,
  autoDownloadAfterCapture: false,
  commentWorkflow: 'normal',
  commentStyle: 'single',
});

export const LIMITS = Object.freeze({
  MIN_CAPTURE_INTERVAL_MS: 550,
  MAX_TILES: 60,
  MAX_CANVAS_HEIGHT: 32000,
  MAX_CANVAS_PIXELS: 200_000_000,
  MAX_RETRIES: 3,
  KEEP_CAPTURES: 2,
});
