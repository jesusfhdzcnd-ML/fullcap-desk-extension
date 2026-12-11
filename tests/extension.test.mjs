import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeCompositeLayout,
  computeSplitCompositeLayout,
  computeTileContentBounds,
  computeTileDrawRect,
  detectSidePanelScrollDelta,
  estimateViewportRect,
  findDisplayForWindow,
  findSplitViewPartnerTab,
  findViewportInScreen,
  isRestrictedUrl,
  isSecureForContentCapture,
  sampleMarginBackgroundColor,
} from '../shared/geometry.js';
import { buildSinglePagePdfFromJpeg } from '../shared/pdf-exporter.js';
import {
  buildTranslationBatches,
  isTranslatableText,
  normalizeLangCode,
  parseGoogleGtxResponse,
  parseGoogleTranslateResponse,
  parseMyMemoryResponse,
  parseYandexResponse,
  resolvePreCaptureTranslation,
  shouldAutoTranslate,
  splitOuterWhitespace,
  translateStringsWithFetcher,
} from '../shared/translator.js';
import {
  CAPTURE_MODES,
  DEFAULTS,
  MSG,
  SETTINGS_VERSION,
  TRANSLATE_LANGUAGES,
  TRANSLATE_PROVIDERS,
} from '../shared/constants.js';
import {
  EXCLUDED_REGION_SELECTOR,
  isCloseButtonDescriptor,
  isDangerousButtonText,
  isExpandSectionActionText,
  isFilterHintText,
  isFilterTriggerText,
  isInfoTriggerText,
  isKnownSectionTitle,
  isModalHintText,
  isModalOverlayCandidate,
  isNavigableHref,
  isSafeAccordionCandidate,
  isSafeContentTab,
  isSafeInlinePanel,
  isSearchEngineUrl,
  isShowMoreText,
} from '../shared/expander.js';
import {
  classifyPinnedElement,
  isObstructivePopupCandidate,
  shouldShowFixedElement,
} from '../shared/pinned.js';
import {
  createCancelledError,
  formatCaptureError,
  isExpectedCaptureInterruption,
  isMessageChannelClosedError,
  isTabOrWindowGoneError,
} from '../shared/messaging.js';
import {
  SPARK_COMMENT_TEMPLATES,
  SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS,
  SPARK_NOTE_KEYWORDS,
  SPARK_QUICK_RULES,
  SPARK_WORKFLOWS,
  buildSparkComment,
  buildSparkExplanation,
  buildSparkNote,
  getNewCvChecklist,
  getTemplateById,
  getTemplatesForWorkflow,
} from '../shared/comments.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeRgba(w, h, fillFn) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = fillFn(x, y);
      const i = (y * w + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = a;
    }
  }
  return buf;
}

function blitRgba(dst, dstW, src, srcW, srcH, ox, oy) {
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const si = (y * srcW + x) * 4;
      const di = ((oy + y) * dstW + (ox + x)) * 4;
      dst[di] = src[si];
      dst[di + 1] = src[si + 1];
      dst[di + 2] = src[si + 2];
      dst[di + 3] = src[si + 3];
    }
  }
}

function drawSolidRect(dst, dstW, rx, ry, rw, rh, rgb) {
  for (let y = ry; y < ry + rh; y++) {
    for (let x = rx; x < rx + rw; x++) {
      const i = (y * dstW + x) * 4;
      dst[i] = rgb[0];
      dst[i + 1] = rgb[1];
      dst[i + 2] = rgb[2];
      dst[i + 3] = 255;
    }
  }
}

function makeRichPagePattern(w, h) {
  return makeRgba(w, h, (x, y) => {
    const blockX = Math.floor(x / 16);
    const blockY = Math.floor(y / 14);
    const r = ((x * 13 + y * 7 + blockX * 37) % 210) + 20;
    const g = ((x * 5 + y * 19 + blockY * 53) % 210) + 20;
    const b = (((x ^ y) * 11 + (blockX + blockY) * 29) % 210) + 20;
    return [r, g, b, 255];
  });
}

test('manifest.json MV3 válido, archivos referenciados existen e iconos PNG son válidos', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.author, 'Jesus Faustino Hernandez Conde');
  assert.equal(manifest.homepage_url, 'https://github.com/jesusfhdzcnd-ML/fullcap-desk-extension');

  for (const rel of ['popup/popup.html', 'preview/preview.html', 'content/comment-helper.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.includes('Jesus Faustino Hernandez Conde'), `Falta nombre de autor en ${rel}`);
    assert.ok(src.includes('https://github.com/jesusfhdzcnd-ML'), `Falta enlace GitHub en ${rel}`);
  }
  assert.equal(manifest.background.type, 'module');
  assert.ok(manifest.permissions.includes('desktopCapture'));
  assert.ok(manifest.permissions.includes('system.display'));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.permissions.includes('tabs'));
  assert.ok(manifest.host_permissions.includes('<all_urls>'));
  assert.ok(manifest.commands['capture-full-desk']);

  const referenced = [
    manifest.action.default_popup,
    manifest.background.service_worker,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    'content/capture-helper.js',
    'content/comment-helper.js',
    'content/expander-helper.js',
    'content/translator-helper.js',
    'bridge/capture-bridge.html',
    'bridge/capture-bridge.js',
    'preview/preview.html',
    'preview/preview.js',
    'preview/preview.css',
    'shared/comments.js',
    'shared/constants.js',
    'shared/db.js',
    'shared/expander.js',
    'shared/geometry.js',
    'shared/messaging.js',
    'shared/pdf-exporter.js',
    'shared/pinned.js',
    'shared/translator.js',
    'README.md',
  ];

  for (const rel of referenced) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Falta archivo requerido: ${rel}`);
  }

  for (const [sizeStr, rel] of Object.entries(manifest.icons)) {
    const expectedSize = Number(sizeStr);
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.deepEqual(
      [...buf.subarray(0, 8)],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      `Firma PNG inválida en ${rel}`,
    );
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.equal(width, expectedSize, `Ancho incorrecto en ${rel}`);
    assert.equal(height, expectedSize, `Alto incorrecto en ${rel}`);
  }
});

test('isRestrictedUrl e isSecureForContentCapture clasifican correctamente Chrome y Edge', () => {
  assert.equal(isRestrictedUrl('chrome://extensions'), true);
  assert.equal(isRestrictedUrl('edge://settings'), true);
  assert.equal(isRestrictedUrl('https://chromewebstore.google.com/detail/abc'), true);
  assert.equal(isRestrictedUrl('https://microsoftedge.microsoft.com/addons/detail/abc'), true);
  assert.equal(isRestrictedUrl('https://example.com/page'), false);
  assert.equal(isRestrictedUrl('file:///C:/test/index.html'), false);

  assert.equal(isSecureForContentCapture('https://example.com'), true);
  assert.equal(isSecureForContentCapture('http://localhost:3000'), true);
  assert.equal(isSecureForContentCapture('http://127.0.0.1:8080/app'), true);
  assert.equal(isSecureForContentCapture('http://example.com'), false);
  assert.equal(isSecureForContentCapture('file:///C:/test/index.html'), false);
  assert.equal(isSecureForContentCapture('chrome://settings'), false);
});

test('findDisplayForWindow soporta pantalla única, múltiples monitores con coordenadas negativas y DPI', () => {
  const displays = [
    { id: 'left', isPrimary: false, bounds: { left: -1920, top: 0, width: 1920, height: 1080 } },
    { id: 'main', isPrimary: true, bounds: { left: 0, top: 0, width: 2560, height: 1440 } },
  ];

  const onLeft = findDisplayForWindow({ left: -1600, top: 100, width: 1200, height: 800 }, displays);
  assert.equal(onLeft.id, 'left');

  const onMain = findDisplayForWindow({ left: 100, top: 50, width: 1280, height: 900 }, displays);
  assert.equal(onMain.id, 'main');

  const single = findDisplayForWindow({ left: 0, top: 0, width: 1440, height: 900 }, [displays[1]]);
  assert.equal(single.id, 'main');
});

test('computeTileDrawRect calcula recorte exacto sin duplicados incluso con DPR fraccionario', () => {
  const scaleY = 1.25;
  const vpH = 800;
  const tilePxH = Math.round(vpH * scaleY); // 1000 px

  const t0 = computeTileDrawRect({
    actualY: 0,
    prevCoveredBottom: 0,
    viewportHeight: vpH,
    tilePixelHeight: tilePxH,
    tileScaleY: scaleY,
  });
  assert.equal(t0.srcY, 0);
  assert.equal(t0.srcH, 1000);
  assert.equal(t0.dstY, 0);
  assert.equal(t0.newCoveredBottom, 800);

  const t1 = computeTileDrawRect({
    actualY: 800,
    prevCoveredBottom: 800,
    viewportHeight: vpH,
    tilePixelHeight: tilePxH,
    tileScaleY: scaleY,
  });
  assert.equal(t1.srcY, 0);
  assert.equal(t1.srcH, 1000);
  assert.equal(t1.dstY, 1000);
  assert.equal(t1.newCoveredBottom, 1600);

  // Último tile limitado a maxScrollY = 1100 (solapamiento de 500 CSS px = 625 px reales)
  const t2 = computeTileDrawRect({
    actualY: 1100,
    prevCoveredBottom: 1600,
    viewportHeight: vpH,
    tilePixelHeight: tilePxH,
    tileScaleY: scaleY,
  });
  assert.equal(t2.overlapCss, 500);
  assert.equal(t2.srcY, 625);
  assert.equal(t2.srcH, 375);
  assert.equal(t2.dstY, 2000);
  assert.equal(t2.dstY + t2.srcH, 2375); // (1100 + 800) * 1.25 = 2375 px exactos

  // Guarda si no aporta nueva altura
  const empty = computeTileDrawRect({
    actualY: 1100,
    prevCoveredBottom: 1900,
    viewportHeight: vpH,
    tilePixelHeight: tilePxH,
    tileScaleY: scaleY,
  });
  assert.equal(empty.srcH, 0);
});

test('estimateViewportRect maneja Windows maximizado (-8px DWM), macOS Retina 2x y pestañas verticales de Edge', () => {
  // Caso Windows maximizado 1920x1080 con barra de tareas de 40px
  const winEst = estimateViewportRect({
    screenW: 1920,
    screenH: 1080,
    viewportW: 1920,
    viewportH: 945,
    win: { left: -8, top: -8, width: 1936, height: 1048, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1920, height: 1080 } },
    metrics: { screenX: -8, screenY: -8, outerWidth: 1936, outerHeight: 1048, devicePixelRatio: 1 },
  });
  assert.equal(winEst.x, 0);
  assert.equal(winEst.y, 87); // -8 + (1048 - 945 - 8) = 87
  assert.equal(winEst.width, 1920);
  assert.equal(winEst.height, 945);

  // Caso macOS Retina 2x (lógico 1440x900 -> físico 2880x1800)
  const macEst = estimateViewportRect({
    screenW: 2880,
    screenH: 1800,
    viewportW: 1200,
    viewportH: 700,
    win: { left: 100, top: 40, width: 1200, height: 790, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: 1440, height: 900 } },
    metrics: { screenX: 100, screenY: 40, outerWidth: 1200, outerHeight: 790, devicePixelRatio: 2 },
  });
  assert.equal(macEst.scaleX, 2);
  assert.equal(macEst.x, 200);
  assert.equal(macEst.y, 260); // (40 + 90) * 2
  assert.equal(macEst.width, 2400);
  assert.equal(macEst.height, 1400);

  // Caso Edge con pestañas verticales (240px) + barra lateral (240px)
  const edgeEst = estimateViewportRect({
    screenW: 1280,
    screenH: 720,
    viewportW: 800,
    viewportH: 590,
    win: { left: 0, top: 0, width: 1280, height: 680, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: 1280, height: 720 } },
    metrics: { screenX: 0, screenY: 0, outerWidth: 1280, outerHeight: 680, devicePixelRatio: 1 },
  });
  assert.ok(edgeEst.searchBounds.minX <= 240 && edgeEst.searchBounds.maxX >= 240);
});

test('findViewportInScreen alinea al píxel Windows con píldora flotante, macOS Retina y Edge lateral', () => {
  // 1. Windows 1920x1080 con hudbar, barra de tareas y píldora flotante en zona inferior central
  const screenW = 1920;
  const screenH = 1080;
  const vpW = 1920;
  const vpH = 940;
  const trueX = 0;
  const trueY = 92;

  const screen1 = makeRgba(screenW, screenH, (_x, y) => (y < 92 ? [42, 48, 60] : [25, 30, 42]));
  const vp0 = makeRichPagePattern(vpW, vpH);
  blitRgba(screen1, screenW, vp0, vpW, vpH, trueX, trueY);
  // Simular píldora flotante "está compartiendo su pantalla" dentro del viewport inferior central
  drawSolidRect(screen1, screenW, 740, trueY + vpH - 65, 440, 48, [245, 245, 245]);

  const est1 = estimateViewportRect({
    screenW,
    screenH,
    viewportW: vpW,
    viewportH: vpH,
    win: { left: -8, top: -8, width: 1936, height: 1048, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1920, height: 1080 } },
  });
  const res1 = findViewportInScreen({
    screenRgba: screen1,
    screenW,
    screenH,
    vpRgba: vp0,
    vpW,
    vpH,
    estimate: est1,
    searchBounds: est1.searchBounds,
  });
  assert.equal(res1.status, 'matched');
  assert.equal(res1.x, trueX);
  assert.equal(res1.y, trueY);

  // 2. macOS Retina simulado (barra menú superior + hudbar + Dock inferior)
  const macW = 1440;
  const macH = 900;
  const macVpW = 1100;
  const macVpH = 660;
  const macTrueX = 170;
  const macTrueY = 145;
  const macScreen = makeRgba(macW, macH, (_x, y) => (y < 32 ? [30, 30, 35] : [20, 40, 70]));
  const macVp = makeRichPagePattern(macVpW, macVpH);
  blitRgba(macScreen, macW, macVp, macVpW, macVpH, macTrueX, macTrueY);
  drawSolidRect(macScreen, macW, 320, 825, 800, 68, [210, 215, 225]); // Dock

  const macEst = estimateViewportRect({
    screenW: macW,
    screenH: macH,
    viewportW: macVpW,
    viewportH: macVpH,
    win: { left: 170, top: 55, width: 1100, height: 750, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: macW, height: macH } },
  });
  const resMac = findViewportInScreen({
    screenRgba: macScreen,
    screenW: macW,
    screenH: macH,
    vpRgba: macVp,
    vpW: macVpW,
    vpH: macVpH,
    estimate: macEst,
    searchBounds: macEst.searchBounds,
  });
  assert.equal(resMac.status, 'matched');
  assert.equal(resMac.x, macTrueX);
  assert.equal(resMac.y, macTrueY);

  // 3. Edge con pestañas verticales a la izquierda (243px) y barra lateral a la derecha
  const eW = 1280;
  const eH = 720;
  const eVpW = 800;
  const eVpH = 580;
  const eTrueX = 243;
  const eTrueY = 96;
  const edgeScreen = makeRgba(eW, eH, (x, y) => (x < 243 ? [35, 39, 48] : y < 96 ? [45, 52, 64] : [30, 34, 42]));
  const edgeVp = makeRichPagePattern(eVpW, eVpH);
  blitRgba(edgeScreen, eW, edgeVp, eVpW, eVpH, eTrueX, eTrueY);

  const edgeEst = estimateViewportRect({
    screenW: eW,
    screenH: eH,
    viewportW: eVpW,
    viewportH: eVpH,
    win: { left: 0, top: 0, width: 1280, height: 680, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: 1280, height: 720 } },
  });
  const resEdge = findViewportInScreen({
    screenRgba: edgeScreen,
    screenW: eW,
    screenH: eH,
    vpRgba: edgeVp,
    vpW: eVpW,
    vpH: eVpH,
    estimate: edgeEst,
    searchBounds: edgeEst.searchBounds,
  });
  assert.equal(resEdge.status, 'matched');
  assert.equal(resEdge.x, eTrueX);
  assert.equal(resEdge.y, eTrueY);
});

test('findViewportInScreen detecta borde horizontal en página en blanco y detecta monitor incorrecto', () => {
  // Página completamente blanca -> Etapa 3 debe detectar exactamente el límite en y = 86
  const w = 800;
  const h = 600;
  const vpW = 800;
  const vpH = 470;
  const blankScreen = makeRgba(w, h, (_x, y) => (y < 86 ? [48, 52, 64] : y < 556 ? [255, 255, 255] : [30, 35, 45]));
  const blankVp = makeRgba(vpW, vpH, () => [255, 255, 255]);

  const resBlank = findViewportInScreen({
    screenRgba: blankScreen,
    screenW: w,
    screenH: h,
    vpRgba: blankVp,
    vpW,
    vpH,
    estimate: { x: 0, y: 78, width: vpW, height: vpH, searchBounds: { minX: 0, maxX: 0, minY: 40, maxY: 130 } },
  });
  assert.equal(resBlank.method, 'boundary');
  assert.equal(resBlank.y, 86);

  // Monitor incorrecto (contenido totalmente distinto) -> status === 'mismatch'
  const wrongScreen = makeRgba(w, h, (x, y) => [((x * 3) % 120) + 10, ((y * 5) % 120) + 10, 220]);
  const richVp = makeRichPagePattern(vpW, vpH);
  const resMismatch = findViewportInScreen({
    screenRgba: wrongScreen,
    screenW: w,
    screenH: h,
    vpRgba: richVp,
    vpW,
    vpH,
    estimate: { x: 0, y: 86, width: vpW, height: vpH, searchBounds: { minX: 0, maxX: 0, minY: 60, maxY: 120 } },
  });
  assert.equal(resMismatch.status, 'mismatch');
});

test('computeCompositeLayout combina capas, recorte a ventana, ajustes finos y límites máximos', () => {
  const baseParams = {
    screenW: 1920,
    screenH: 1080,
    vpRect: { x: 200, y: 90, width: 1400, height: 940 },
    pageW: 1400,
    pageH: 3500,
  };

  const full = computeCompositeLayout(baseParams);
  assert.equal(full.outW, 1920);
  assert.equal(full.hudHeight, 90);
  assert.equal(full.taskbarHeight, 50);
  assert.equal(full.outH, 90 + 3500 + 50);
  assert.equal(full.pageDrawX, 200);
  assert.equal(full.wasDownscaled, false);

  const cropped = computeCompositeLayout({
    ...baseParams,
    includeHudbar: true,
    includeTaskbar: false,
    cropToWindow: true,
    topAdjustPx: 10,
    bottomAdjustPx: -5,
  });
  assert.equal(cropped.outW, 1400);
  assert.equal(cropped.hudHeight, 100);
  assert.equal(cropped.taskbarHeight, 0);
  assert.equal(cropped.pageDrawX, 0);
  assert.equal(cropped.outH, 100 + 3500);

  // Límite de 32000 px de altura
  const ultraTall = computeCompositeLayout({
    ...baseParams,
    pageH: 63860,
    maxHeight: 32000,
    maxPixels: 200_000_000,
  });
  assert.equal(ultraTall.wasDownscaled, true);
  assert.ok(ultraTall.outH <= 32000);

  // Límite de 200M píxeles en pantalla ancha 8K
  const ultraWide = computeCompositeLayout({
    screenW: 7680,
    screenH: 4320,
    vpRect: { x: 0, y: 120, width: 7680, height: 4000 },
    pageW: 7680,
    pageH: 30000,
    maxHeight: 32000,
    maxPixels: 200_000_000,
  });
  assert.equal(ultraWide.wasDownscaled, true);
  assert.ok(ultraWide.outW * ultraWide.outH <= 200_000_000);
});

test('buildSinglePagePdfFromJpeg genera PDF 1.4 válido con MediaBox seguro y tabla xref exacta', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

  const pdfBytes = buildSinglePagePdfFromJpeg(fakeJpeg, 1920, 4800);
  const text = Buffer.from(pdfBytes).toString('latin1');

  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.includes('/Width 1920'));
  assert.ok(text.includes('/Height 4800'));
  assert.ok(text.includes('xref\n0 6\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));

  // Verificar que los offsets de xref apuntan exactamente al inicio de cada objeto
  const xrefIdx = text.indexOf('xref\n');
  const startXrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startXrefMatch);
  assert.equal(Number(startXrefMatch[1]), xrefIdx);

  const entryMatches = [...text.slice(xrefIdx).matchAll(/(\d{10}) 00000 n \n/g)];
  assert.equal(entryMatches.length, 5);
  for (let i = 0; i < 5; i++) {
    const offset = Number(entryMatches[i][1]);
    assert.ok(text.slice(offset, offset + 10).startsWith(`${i + 1} 0 obj`));
  }

  // Verificar límite <= 14400 pt para capturas extremadamente altas
  const tallPdf = buildSinglePagePdfFromJpeg(fakeJpeg, 1000, 32000);
  const tallText = Buffer.from(tallPdf).toString('latin1');
  const boxMatch = tallText.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(boxMatch);
  assert.ok(Number(boxMatch[1]) <= 14400);
  assert.ok(Number(boxMatch[2]) <= 14400);
});


test('normalizeLangCode y shouldAutoTranslate manejan variantes regionales, zh-CN/zh-TW y respaldo htmlLang', () => {
  assert.equal(normalizeLangCode('es-MX'), 'es');
  assert.equal(normalizeLangCode('EN_us'), 'en');
  assert.equal(normalizeLangCode('zh-CN'), 'zh-cn');
  assert.equal(normalizeLangCode('zh-TW'), 'zh-tw');
  assert.equal(normalizeLangCode('und'), null);
  assert.equal(normalizeLangCode(''), null);

  assert.equal(shouldAutoTranslate('es-MX', 'es'), false);
  assert.equal(shouldAutoTranslate('en-US', 'es'), true);
  assert.equal(shouldAutoTranslate('zh-TW', 'zh-CN'), true);
  assert.equal(shouldAutoTranslate('und', 'es', 'fr-FR'), true);
  assert.equal(shouldAutoTranslate('und', 'es', 'es-AR'), false);
  assert.equal(shouldAutoTranslate('und', 'es', ''), false);
});

test('isTranslatableText y splitOuterWhitespace filtran no-texto y preservan espacios externos', () => {
  assert.equal(isTranslatableText('Hello world'), true);
  assert.equal(isTranslatableText('Café mañana'), true);
  assert.equal(isTranslatableText('日本語テスト'), true);
  assert.equal(isTranslatableText('12345 - 678'), false);
  assert.equal(isTranslatableText('https://example.com/path?a=1'), false);
  assert.equal(isTranslatableText('user@example.com'), false);
  assert.equal(isTranslatableText('   \n\t  '), false);

  const split = splitOuterWhitespace('  Hello\r\n   world  ');
  assert.deepEqual(split, { leading: '  ', core: 'Hello world', trailing: '  ' });

  const blankSplit = splitOuterWhitespace('   \n ');
  assert.deepEqual(blankSplit, { leading: '   \n ', core: '', trailing: '' });
});

test('buildTranslationBatches y parseGoogleGtxResponse respetan límites y ensamblan segmentos', () => {
  const batches = buildTranslationBatches(['uno', 'dos', 'tres', 'cuatro', 'cinco'], {
    maxItems: 2,
    maxChars: 10,
  });
  assert.deepEqual(batches, [['uno', 'dos'], ['tres'], ['cuatro'], ['cinco']]);

  const oversized = buildTranslationBatches(['a'.repeat(50), 'ok'], { maxItems: 5, maxChars: 10 });
  assert.equal(oversized.length, 2);
  assert.equal(oversized[0][0].length, 50);
  assert.deepEqual(oversized[1], ['ok']);

  const parsed = parseGoogleGtxResponse([
    [
      ['Hola ', 'Hello ', null, null, 1],
      ['mundo', 'world', null, null, 1],
    ],
    null,
    'en',
  ]);
  assert.equal(parsed.translatedText, 'Hola mundo');
  assert.equal(parsed.detectedLang, 'en');
});

test('translateStringsWithFetcher deduplica, usa caché, divide por bisección y reintenta HTTP 503', async () => {
  const cache = new Map();
  let calls = 0;

  const dict = {
    Hello: 'Hola',
    World: 'Mundo',
    Apple: 'Manzana',
    Book: 'Libro',
  };

  // Simular servicio que en lote de 4 devuelve líneas desalineadas (forzando bisección)
  // y falla con HTTP 503 en la primera llamada
  let firstCallFailed = false;
  const mockFetch = async (_url, opts) => {
    calls++;
    const params = new URLSearchParams(opts.body);
    const q = params.get('q') || '';
    const items = q.split('\n');

    if (!firstCallFailed) {
      firstCallFailed = true;
      return { status: 503, ok: false, json: async () => ({}) };
    }

    if (items.length === 4) {
      // Desalinear intencionadamente (3 líneas en vez de 4) para activar bisección binaria
      return {
        status: 200,
        ok: true,
        json: async () => [[['Hola Mundo\nManzana\nLibro', q]], null, 'en'],
      };
    }

    const translated = items.map((s) => dict[s] || s).join('\n');
    return {
      status: 200,
      ok: true,
      json: async () => [[[translated, q]], null, 'en'],
    };
  };

  const firstRun = await translateStringsWithFetcher(
    ['Hello', 'World', 'Hello', 'Apple', 'Book', 'World'],
    'es',
    mockFetch,
    { cache, concurrency: 2, retryDelayMs: 1 },
  );

  assert.deepEqual(firstRun.translations, ['Hola', 'Mundo', 'Hola', 'Manzana', 'Libro', 'Mundo']);
  assert.equal(firstRun.detectedLang, 'en');
  assert.ok(calls >= 3);

  // Segunda llamada con las mismas cadenas debe usar 100% la caché (0 peticiones fetch extra)
  const callsBeforeSecond = calls;
  const secondRun = await translateStringsWithFetcher(
    ['Book', 'Hello'],
    'es',
    mockFetch,
    { cache, concurrency: 2, retryDelayMs: 1 },
  );
  assert.deepEqual(secondRun.translations, ['Libro', 'Hola']);
  assert.equal(calls, callsBeforeSecond);

  // Error HTTP 400 no debe reintentar ni silenciarse
  let badCalls = 0;
  await assert.rejects(
    () =>
      translateStringsWithFetcher(
        ['Uncached'],
        'es',
        async () => {
          badCalls++;
          return { status: 400, ok: false, json: async () => ({}) };
        },
        { cache, retryDelayMs: 1 },
      ),
    /HTTP 400/,
  );
  assert.equal(badCalls, 1);
});


test('isDangerousButtonText, isShowMoreText e isNavigableHref filtran correctamente acciones y enlaces', () => {
  assert.equal(isDangerousButtonText('Add to cart'), true);
  assert.equal(isDangerousButtonText('Comprar ahora'), true);
  assert.equal(isDangerousButtonText('Sign in to account'), true);
  assert.equal(isDangerousButtonText('Specifications'), false);

  assert.equal(isShowMoreText('Show more'), true);
  assert.equal(isShowMoreText('Ver más...'), true);
  assert.equal(isShowMoreText('+ Mostrar todo (14)'), true);
  assert.equal(isShowMoreText('More details'), false);
  assert.equal(isShowMoreText('Más detalles'), false);
  assert.equal(isShowMoreText('Show full specifications'), false);
  assert.equal(isShowMoreText('Ver especificaciones'), false);
  assert.equal(
    isShowMoreText('Texto demasiado largo para ser un botón corto de mostrar más detalles en línea'),
    false,
  );

  assert.equal(isNavigableHref('/product/specs'), true);
  assert.equal(isNavigableHref('https://example.com/specs'), true);
  assert.equal(isNavigableHref('#specs'), false);
  assert.equal(isNavigableHref('javascript:void(0)'), false);
  assert.equal(isNavigableHref(''), false);
});

test('isSafeAccordionCandidate acepta acordeones seguros y rechaza menús, enlaces, tabs y acciones peligrosas', () => {
  const baseSafe = {
    tagName: 'BUTTON',
    type: 'button',
    href: '',
    role: '',
    ariaExpanded: '',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    inHeading: false,
    hasAccordionHint: false,
    hasChevronIcon: false,
    panelCollapsed: false,
    text: 'Specifications',
    width: 640,
    height: 52,
    visible: true,
  };

  // Acepta: Specifications con aria-expanded="false"
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, ariaExpanded: 'false', hasChevronIcon: true }),
    { expand: true, reason: 'aria-expanded' },
  );

  // Acepta: tarjeta Radix data-state="closed"
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, dataState: 'closed' }),
    { expand: true, reason: 'data-state' },
  );

  // Acepta: Bootstrap data-toggle="collapse" con panel colapsado
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, dataToggle: 'collapse', panelCollapsed: true }),
    { expand: true, reason: 'data-collapse' },
  );

  // Acepta: heurística encabezado + chevron + panel colapsado
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, tagName: 'DIV', role: 'button', inHeading: true, hasChevronIcon: true, panelCollapsed: true }),
    { expand: true, reason: 'heuristic-panel' },
  );

  // Acepta: botón corto "Show more" / "Ver más"
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, text: 'Show more', width: 120, height: 34 }),
    { expand: true, reason: 'show-more' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, text: 'Ver más', width: 110, height: 32 }),
    { expand: true, reason: 'show-more' },
  );

  // Rechaza: dentro de header/nav
  assert.equal(
    isSafeAccordionCandidate({ ...baseSafe, ariaExpanded: 'false', inExcludedRegion: true }).expand,
    false,
  );

  // Rechaza: aria-haspopup menu / listbox / dialog
  for (const hp of ['menu', 'listbox', 'dialog']) {
    assert.equal(
      isSafeAccordionCandidate({ ...baseSafe, ariaExpanded: 'false', ariaHaspopup: hp }).expand,
      false,
    );
  }

  // Rechaza: ya abierto
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, ariaExpanded: 'true' }),
    { expand: false, reason: 'already-open' },
  );

  // Rechaza: enlace navegable <a href="/specs">
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, tagName: 'A', href: '/specs', ariaExpanded: 'false' }),
    { expand: false, reason: 'navigable-link' },
  );

  // Rechaza: textos peligrosos
  for (const danger of ['Add to cart', 'Comprar ahora', 'Sign in']) {
    assert.deepEqual(
      isSafeAccordionCandidate({ ...baseSafe, ariaExpanded: 'false', text: danger }),
      { expand: false, reason: 'dangerous-action' },
    );
  }

  // Rechaza: role="tab" y type="submit"
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, role: 'tab', ariaExpanded: 'false' }),
    { expand: false, reason: 'excluded-role' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...baseSafe, type: 'submit', ariaExpanded: 'false' }),
    { expand: false, reason: 'submit' },
  );
});


test('classifyPinnedElement clasifica barras fixed, offscreen, wrappers, bottom widgets y sticky', () => {
  const viewportW = 1440;
  const viewportH = 900;

  // Header superior normal
  assert.deepEqual(
    classifyPinnedElement({
      position: 'fixed',
      display: 'flex',
      rect: { top: 0, bottom: 72, width: 1440, height: 72 },
      viewportW,
      viewportH,
    }),
    { kind: 'fixed', isBottom: false, distFromBottom: 900 },
  );

  // Barra deslizante oculta por arriba (rect.bottom <= 0)
  assert.deepEqual(
    classifyPinnedElement({
      position: 'fixed',
      display: 'block',
      rect: { top: -80, bottom: 0, width: 1440, height: 80 },
      viewportW,
      viewportH,
    }),
    { kind: 'fixed', isBottom: false, distFromBottom: 900 },
  );

  // Botón inferior flotante (WhatsApp / chat)
  assert.deepEqual(
    classifyPinnedElement({
      position: 'fixed',
      display: 'flex',
      rect: { top: 820, bottom: 876, width: 56, height: 56 },
      viewportW,
      viewportH,
    }),
    { kind: 'fixed', isBottom: true, distFromBottom: 80 },
  );

  // Contenedor de aplicación a pantalla completa (>= 75% x 75%) debe ignorarse
  assert.deepEqual(
    classifyPinnedElement({
      position: 'fixed',
      display: 'block',
      rect: { top: 0, bottom: 900, width: 1440, height: 900 },
      viewportW,
      viewportH,
    }),
    { kind: 'none' },
  );

  // display: none se ignora en esa pasada hasta que aparezca
  assert.deepEqual(
    classifyPinnedElement({
      position: 'fixed',
      display: 'none',
      rect: { top: 0, bottom: 0, width: 0, height: 0 },
      viewportW,
      viewportH,
    }),
    { kind: 'none' },
  );

  // Barra sticky pegada arriba tras hacer scroll
  assert.deepEqual(
    classifyPinnedElement({
      position: 'sticky',
      display: 'flex',
      rect: { top: 0, bottom: 76, width: 1440, height: 76 },
      viewportW,
      viewportH,
    }),
    { kind: 'sticky', stuckNearTop: true },
  );
});

test('shouldShowFixedElement evita barras superiores dinámicas tras scroll y widgets inferiores duplicados', () => {
  // Header superior presente al inicio (y = 0) -> visible solo en Tile 0
  const topInitial = { isBottom: false, distFromBottom: 900, appearedAfterScroll: false };
  assert.equal(shouldShowFixedElement(topInitial, { isFirst: true, isLast: false }), true);
  assert.equal(shouldShowFixedElement(topInitial, { isFirst: false, isLast: false }), false);
  assert.equal(shouldShowFixedElement(topInitial, { isFirst: false, isLast: true }), false);

  // Barra de compra activada tras scroll (p. ej. Soriana GERBER Puffs $64.50) -> oculta en Tiles 1..N-1
  const topAfterScroll = { isBottom: false, distFromBottom: 900, appearedAfterScroll: true };
  assert.equal(shouldShowFixedElement(topAfterScroll, { isFirst: false, isLast: false }), false);
  assert.equal(shouldShowFixedElement(topAfterScroll, { isFirst: false, isLast: true }), false);

  // Widget inferior fijo (WhatsApp, distFromBottom = 80)
  const bottomWidget = { isBottom: true, distFromBottom: 80, appearedAfterScroll: false };
  assert.equal(shouldShowFixedElement(bottomWidget, { isFirst: true, isLast: false, remainingBottomPx: 900 }), false);
  assert.equal(shouldShowFixedElement(bottomWidget, { isFirst: false, isLast: false, remainingBottomPx: 900 }), false);
  // En último tile: visible si cabe en la porción nueva (remainingBottomPx >= 80), oculto si se cortaría
  assert.equal(shouldShowFixedElement(bottomWidget, { isFirst: false, isLast: true, remainingBottomPx: 320 }), true);
  assert.equal(shouldShowFixedElement(bottomWidget, { isFirst: false, isLast: true, remainingBottomPx: 40 }), false);
});


test('DEFAULTS y TRANSLATE_LANGUAGES priorizan Inglés/Español y activan autoExpandBeforeCapture por defecto', () => {
  assert.equal(SETTINGS_VERSION, 2);
  assert.equal(DEFAULTS.autoExpandBeforeCapture, true);
  assert.equal(DEFAULTS.autoExpandOnLoad, false);
  assert.equal(TRANSLATE_LANGUAGES[0].code, 'en');
  assert.equal(TRANSLATE_LANGUAGES[1].code, 'es');
});

test('isKnownSectionTitle y chevron-section-card soportan tarjetas React sin aria-expanded', () => {
  assert.equal(isKnownSectionTitle('Specifications'), true);
  assert.equal(isKnownSectionTitle('Specifications ⌄'), true);
  assert.equal(isKnownSectionTitle('Características'), true);
  assert.equal(isKnownSectionTitle('Ficha técnica (12)'), true);
  assert.equal(isKnownSectionTitle('Random unrelated text block'), false);

  const reactCardBase = {
    tagName: 'DIV',
    type: '',
    href: '',
    role: '',
    ariaExpanded: '',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    inHeading: false,
    hasAccordionHint: false,
    hasChevronIcon: true,
    chevronPointingUp: false,
    isClickableCard: true,
    panelCollapsed: false,
    text: 'Specifications',
    width: 680,
    height: 56,
    visible: true,
  };

  assert.deepEqual(isSafeAccordionCandidate(reactCardBase), {
    expand: true,
    reason: 'chevron-section-card',
  });

  // Si la flecha apunta hacia arriba (ya abierta visualmente), no debe hacer clic para evitar cerrarla
  assert.deepEqual(isSafeAccordionCandidate({ ...reactCardBase, chevronPointingUp: true }), {
    expand: false,
    reason: 'already-open',
  });
});

test('isSafeContentTab acepta pestañas de producto inactivas y rechaza activas, nav o sin panel', () => {
  const baseTab = {
    tagName: 'BUTTON',
    href: '',
    role: 'tab',
    dataToggle: '',
    ariaSelected: 'false',
    isActiveTab: false,
    inExcludedRegion: false,
    hasPanel: true,
    text: 'Characteristics',
    visible: true,
  };

  assert.deepEqual(isSafeContentTab(baseTab), { expand: true, reason: 'content-tab' });
  assert.deepEqual(isSafeContentTab({ ...baseTab, ariaSelected: 'true' }), {
    expand: false,
    reason: 'already-active-tab',
  });
  assert.deepEqual(isSafeContentTab({ ...baseTab, isActiveTab: true }), {
    expand: false,
    reason: 'already-active-tab',
  });
  assert.deepEqual(isSafeContentTab({ ...baseTab, inExcludedRegion: true }), {
    expand: false,
    reason: 'excluded-region',
  });
  assert.deepEqual(isSafeContentTab({ ...baseTab, hasPanel: false }), {
    expand: false,
    reason: 'no-panel',
  });
  assert.deepEqual(isSafeContentTab({ ...baseTab, tagName: 'A', href: '/specs' }), {
    expand: false,
    reason: 'navigable-link',
  });
});


test('isModalHintText y isSafeAccordionCandidate bloquean disparadores de modales y flechas a la derecha', () => {
  assert.equal(isModalHintText('specs-modal'), true);
  assert.equal(isModalHintText('open-dialog-btn'), true);
  assert.equal(isModalHintText('drawer-trigger'), true);
  assert.equal(isModalHintText('popover_btn'), true);
  assert.equal(isModalHintText('accordion-header'), false);

  const base = {
    tagName: 'BUTTON',
    type: 'button',
    href: '',
    role: '',
    ariaExpanded: '',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    hasModalHint: false,
    hasRightArrowOnly: false,
    inHeading: false,
    hasAccordionHint: false,
    hasChevronIcon: true,
    chevronPointingUp: false,
    isClickableCard: false,
    panelCollapsed: false,
    text: 'Specifications',
    width: 320,
    height: 44,
    visible: true,
  };

  assert.deepEqual(isSafeAccordionCandidate({ ...base, hasModalHint: true, ariaExpanded: 'false' }), {
    expand: false,
    reason: 'modal-trigger',
  });

  // Píldoras como "Return not available >" sin aria-expanded="false" ni panel colapsado deben rechazarse
  assert.deepEqual(
    isSafeAccordionCandidate({ ...base, text: 'Return not available >', hasRightArrowOnly: true }),
    { expand: false, reason: 'right-arrow-trigger' },
  );

  // Pero si explícitamente tiene aria-expanded="false" con panel colapsado sí es un acordeón legítimo
  assert.deepEqual(
    isSafeAccordionCandidate({ ...base, text: 'Specifications', hasRightArrowOnly: true, ariaExpanded: 'false' }),
    { expand: true, reason: 'aria-expanded' },
  );
});

test('isModalOverlayCandidate e isCloseButtonDescriptor identifican modales, popovers y botones de cierre', () => {
  const vw = 1440;
  const vh = 900;

  // Diálogo ARIA explícito
  assert.equal(
    isModalOverlayCandidate({
      role: 'dialog',
      ariaModal: '',
      tagName: 'DIV',
      isOpenDialog: false,
      position: 'fixed',
      zIndex: 10,
      width: 520,
      height: 600,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: true,
      hasModalClass: false,
      hasPopoverClass: false,
      visible: true,
    }),
    true,
  );

  // aria-modal="true"
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: 'true',
      tagName: 'DIV',
      position: 'fixed',
      zIndex: 1,
      width: 400,
      height: 300,
      viewportW: vw,
      viewportH: vh,
      visible: true,
    }),
    true,
  );

  // Modal fijo de z-index alto con botón de cerrar
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: '',
      tagName: 'DIV',
      position: 'fixed',
      zIndex: 1000,
      width: 580,
      height: 620,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: true,
      hasModalClass: false,
      hasPopoverClass: false,
      visible: true,
    }),
    true,
  );

  // Backdrop oscuro de pantalla completa
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: '',
      tagName: 'DIV',
      position: 'fixed',
      zIndex: 999,
      width: 1440,
      height: 900,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: false,
      hasModalClass: false,
      hasPopoverClass: false,
      visible: true,
    }),
    true,
  );

  // Popover flotante ("...to buy. [x]")
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: '',
      tagName: 'DIV',
      position: 'absolute',
      zIndex: 40,
      width: 240,
      height: 70,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: true,
      hasModalClass: false,
      hasPopoverClass: true,
      visible: true,
    }),
    true,
  );

  // Contenido en línea normal o header bajo de z-index no debe confundirse con modal
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: '',
      tagName: 'DIV',
      position: 'static',
      zIndex: 0,
      width: 900,
      height: 400,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: false,
      hasModalClass: false,
      hasPopoverClass: false,
      visible: true,
    }),
    false,
  );
  assert.equal(
    isModalOverlayCandidate({
      role: '',
      ariaModal: '',
      tagName: 'HEADER',
      position: 'fixed',
      zIndex: 20,
      width: 1440,
      height: 72,
      viewportW: vw,
      viewportH: vh,
      hasCloseButton: false,
      hasModalClass: false,
      hasPopoverClass: false,
      visible: true,
    }),
    false,
  );

  // Botones de cerrar
  assert.equal(
    isCloseButtonDescriptor({
      tagName: 'BUTTON',
      role: '',
      ariaLabel: 'Close',
      title: '',
      className: '',
      testId: '',
      text: '',
      width: 36,
      height: 36,
      visible: true,
    }),
    true,
  );
  assert.equal(
    isCloseButtonDescriptor({
      tagName: 'BUTTON',
      role: '',
      ariaLabel: '',
      title: 'Cerrar',
      className: '',
      testId: '',
      text: '',
      width: 32,
      height: 32,
      visible: true,
    }),
    true,
  );
  assert.equal(
    isCloseButtonDescriptor({
      tagName: 'BUTTON',
      role: '',
      ariaLabel: '',
      title: '',
      className: '',
      testId: '',
      text: '×',
      width: 28,
      height: 28,
      visible: true,
    }),
    true,
  );
  assert.equal(
    isCloseButtonDescriptor({
      tagName: 'BUTTON',
      role: '',
      ariaLabel: '',
      title: '',
      className: '',
      testId: '',
      text: 'Add to cart',
      width: 220,
      height: 44,
      visible: true,
    }),
    false,
  );
});

test('estimateViewportRect compensa zoom de Edge (80% y 125% DPI + 90%) sin cubrir barra de URL', () => {
  // Caso Edge a 80 % zoom en monitor 1920x1080 maximizado (100 % DPI):
  // window.innerWidth/Height = 2400x1155 CSS px -> 1920x924 DIPs físicos; hudbar Edge ~116px
  const edgeZoom80 = estimateViewportRect({
    screenW: 1920,
    screenH: 1080,
    viewportW: 2400,
    viewportH: 1155,
    tileW: 1920,
    tileH: 924,
    tabZoom: 0.8,
    win: { left: -8, top: -8, width: 1936, height: 1048, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1920, height: 1080 } },
    metrics: { screenX: -8, screenY: -8, outerWidth: 1936, outerHeight: 1048, devicePixelRatio: 0.8 },
  });
  assert.equal(edgeZoom80.zoom, 0.8);
  assert.equal(edgeZoom80.width, 1920);
  assert.equal(edgeZoom80.height, 924);
  assert.equal(edgeZoom80.x, 0);
  assert.equal(edgeZoom80.y, 108); // -8 + (1048 - 924 - 8) = 108 (deja intacta la barra de direcciones)
  assert.ok(edgeZoom80.searchBounds.maxY >= 108);

  // Caso Windows 125 % DPI (1536x864 DIPs -> 1920x1080 px) + 90 % zoom (explicit tabZoom = 0.9)
  const dpi125Zoom90 = estimateViewportRect({
    screenW: 1920,
    screenH: 1080,
    viewportW: 1707, // 1536 / 0.9
    viewportH: 827,  // 744 / 0.9
    tileW: 1920,
    tileH: 930,
    tabZoom: 0.9,
    win: { left: -8, top: -8, width: 1552, height: 832, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1536, height: 864 } },
    metrics: { screenX: -8, screenY: -8, outerWidth: 1552, outerHeight: 832, devicePixelRatio: 1.125 },
  });
  assert.equal(dpi125Zoom90.scaleX, 1.25);
  assert.equal(dpi125Zoom90.zoom, 0.9);
  assert.equal(dpi125Zoom90.width, 1920);
  assert.equal(dpi125Zoom90.height, 930);
  assert.equal(dpi125Zoom90.x, 0);
  assert.equal(dpi125Zoom90.y, 90); // (-8 + (832 - 744.3 - 8)) * 1.25 = 89.625 -> 90

  // Inferencia de zoom cuando se omite tabZoom (via devicePixelRatio / scaleX)
  const inferredViaDpr = estimateViewportRect({
    screenW: 1920,
    screenH: 1080,
    viewportW: 1707,
    viewportH: 827,
    win: { left: -8, top: -8, width: 1552, height: 832, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1536, height: 864 } },
    metrics: { screenX: -8, screenY: -8, outerWidth: 1552, outerHeight: 832, devicePixelRatio: 1.125 },
  });
  assert.equal(inferredViaDpr.zoom, 0.9);
  assert.equal(inferredViaDpr.width, 1920);
  assert.equal(inferredViaDpr.height, 930);
  assert.equal(inferredViaDpr.y, 90);

  // Inferencia de zoom cuando se omiten tanto tabZoom como metrics (via tileW / (viewportW * scaleX))
  const inferredViaTile = estimateViewportRect({
    screenW: 1920,
    screenH: 1080,
    viewportW: 1707,
    viewportH: 827,
    tileW: 1920,
    tileH: 930,
    win: { left: -8, top: -8, width: 1552, height: 832, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1536, height: 864 } },
  });
  assert.ok(Math.abs(inferredViaTile.zoom - 0.9) < 0.002);
  assert.equal(inferredViaTile.width, 1920);
  assert.equal(inferredViaTile.height, 930);
  assert.equal(inferredViaTile.y, 90);
});

test('findViewportInScreen resiste banner superior animado (~120px) cambiado entre screenFrame y tile0', () => {
  const screenW = 1920;
  const screenH = 1080;
  const vpW = 1920;
  const vpH = 924;
  const trueX = 0;
  const trueY = 116;

  const screenFrame = makeRgba(screenW, screenH, (_x, y) => (y < trueY ? [36, 40, 52] : [24, 28, 36]));
  const vp0 = makeRichPagePattern(vpW, vpH);
  // Poner un banner superior de altísimo contraste (0..120px en tile0) para atraer parches en la franja superior
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < vpW; x++) {
      const i = (y * vpW + x) * 4;
      const stripe = ((Math.floor(x / 4) + Math.floor(y / 4)) % 2) === 0;
      vp0[i] = stripe ? 255 : 200;
      vp0[i + 1] = stripe ? 255 : 15;
      vp0[i + 2] = stripe ? 255 : 15;
      vp0[i + 3] = 255;
    }
  }

  blitRgba(screenFrame, screenW, vp0, vpW, vpH, trueX, trueY);
  // Simular rotación del carrusel promocional (~120px) justo entre screenFrame y tile0
  drawSolidRect(screenFrame, screenW, trueX, trueY, vpW, 120, [10, 90, 210]);

  const estimate = estimateViewportRect({
    screenW,
    screenH,
    viewportW: 2400,
    viewportH: 1155,
    tileW: vpW,
    tileH: vpH,
    tabZoom: 0.8,
    win: { left: -8, top: -8, width: 1936, height: 1048, state: 'maximized' },
    display: { bounds: { left: 0, top: 0, width: 1920, height: 1080 } },
  });

  const aligned = findViewportInScreen({
    screenRgba: screenFrame,
    screenW,
    screenH,
    vpRgba: vp0,
    vpW,
    vpH,
    estimate,
    searchBounds: estimate.searchBounds,
  });

  assert.equal(aligned.status, 'matched');
  assert.equal(aligned.x, trueX);
  assert.equal(aligned.y, trueY);
});

test('classifyPinnedElement distingue barras sticky superiores de columnas altas tipo Mercado Libre', () => {
  const viewportW = 1440;
  const viewportH = 900;

  // Barra sticky superior corta (p. ej. header de compra) -> stuckNearTop: true
  assert.deepEqual(
    classifyPinnedElement({
      position: 'sticky',
      display: 'flex',
      rect: { top: 0, bottom: 76, width: 1440, height: 76 },
      viewportW,
      viewportH,
    }),
    { kind: 'sticky', stuckNearTop: true },
  );

  // Columna sticky alta (Buy Box derecha de Mercado Libre, 380x650) -> stuckNearTop: false
  assert.deepEqual(
    classifyPinnedElement({
      position: 'sticky',
      display: 'block',
      rect: { top: 16, bottom: 666, width: 380, height: 650 },
      viewportW,
      viewportH,
    }),
    { kind: 'sticky', stuckNearTop: false },
  );

  // Galería sticky vertical (820x720) -> stuckNearTop: false
  assert.deepEqual(
    classifyPinnedElement({
      position: 'sticky',
      display: 'block',
      rect: { top: 16, bottom: 736, width: 820, height: 720 },
      viewportW,
      viewportH,
    }),
    { kind: 'sticky', stuckNearTop: false },
  );

  // Badge o pill sticky estrecho (120x48) -> stuckNearTop: false
  assert.deepEqual(
    classifyPinnedElement({
      position: 'sticky',
      display: 'inline-flex',
      rect: { top: 12, bottom: 60, width: 120, height: 48 },
      viewportW,
      viewportH,
    }),
    { kind: 'sticky', stuckNearTop: false },
  );
});

test('EXCLUDED_REGION_SELECTOR excluye footer e isSafeInlinePanel protege popovers flotantes', () => {
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('footer'));
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[role="contentinfo"]'));

  assert.equal(isSafeInlinePanel({ position: 'static', role: '', ariaModal: '', isModalOverlay: false }), true);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: 'region', ariaModal: '', isModalOverlay: false }), true);

  assert.equal(isSafeInlinePanel({ position: 'absolute', role: '', ariaModal: '', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'fixed', role: '', ariaModal: '', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: 'tooltip', ariaModal: '', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: 'dialog', ariaModal: '', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: 'menu', ariaModal: '', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: '', ariaModal: 'true', isModalOverlay: false }), false);
  assert.equal(isSafeInlinePanel({ position: 'relative', role: '', ariaModal: '', isModalOverlay: true }), false);
  assert.equal(isSafeInlinePanel(null), false);
});

test('content scripts clásicos mantienen sincronizadas las reglas de sticky y exclusión de footer', () => {
  const captureHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const expanderHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');

  assert.ok(captureHelperSrc.includes('top: auto !important'));
  assert.ok(captureHelperSrc.includes('bottom: auto !important'));
  assert.ok(captureHelperSrc.includes('neutralizeStickyElement'));
  assert.ok(captureHelperSrc.includes('blurFocusedElement'));

  assert.ok(expanderHelperSrc.includes(EXCLUDED_REGION_SELECTOR));
  assert.ok(expanderHelperSrc.includes('isSafeInlinePanel'));
  assert.ok(expanderHelperSrc.includes('blurFocusedElement'));
  assert.ok(expanderHelperSrc.includes('isExpandSectionActionText'));
  assert.ok(expanderHelperSrc.includes('expand-section-action'));
  assert.ok(expanderHelperSrc.includes('isCheckedCheckboxLabel'));
});

test('isExpandSectionActionText acepta frases de Mercado Libre (EN/ES/PT) y rechaza enlaces/acciones genéricas', () => {
  const accepted = [
    'See full description ⌄',
    'See full description',
    'See all features ⌄',
    'See all features',
    'Ver descripción completa',
    'Ver la descripción completa',
    'Ver toda la descripción',
    'Ver todas las características',
    'Ver más características',
    'Ver todas las especificaciones',
    'See all characteristics',
    'See all specifications',
    'See all product features',
    'Ver todas las características del producto',
    'Ver ficha técnica completa',
    'Ver descrição completa',
    'Ver todas as características',
  ];
  for (const phrase of accepted) {
    assert.equal(isExpandSectionActionText(phrase), true, `Esperaba true para "${phrase}"`);
  }

  const rejected = [
    'See features',
    'Ver características',
    'Ver especificaciones',
    'More details',
    'See available coupons',
    'See all products',
    'Ver todos los productos',
    'See all payment methods',
    'See all reviews',
    '',
  ];
  for (const phrase of rejected) {
    assert.equal(isExpandSectionActionText(phrase), false, `Esperaba false para "${phrase}"`);
  }
});

test('isSafeAccordionCandidate despliega disparadores tipo Mercado Libre y bloquea variantes peligrosas', () => {
  const mlBase = {
    tagName: 'BUTTON',
    type: 'button',
    href: '',
    role: '',
    ariaExpanded: '',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    hasModalHint: false,
    hasRightArrowOnly: false,
    inHeading: false,
    hasAccordionHint: true,
    hasChevronIcon: true,
    chevronPointingUp: false,
    isClickableCard: false,
    panelCollapsed: false,
    text: 'See all features ⌄',
    width: 180,
    height: 36,
    visible: true,
  };

  // 1. <button class="ui-pdp-collapsable__action"> con chevron
  assert.deepEqual(isSafeAccordionCandidate(mlBase), {
    expand: true,
    reason: 'expand-section-action',
  });

  // 2. <label> asociado a checkbox CSS ("See full description")
  assert.deepEqual(
    isSafeAccordionCandidate({
      ...mlBase,
      tagName: 'LABEL',
      type: '',
      hasAccordionHint: false,
      hasChevronIcon: false,
      text: 'See full description',
    }),
    { expand: true, reason: 'expand-section-action' },
  );

  // 3. <a href="#"> con chevron
  assert.deepEqual(
    isSafeAccordionCandidate({
      ...mlBase,
      tagName: 'A',
      type: '',
      href: '#',
      hasAccordionHint: false,
      text: 'Ver descripción completa ⌄',
    }),
    { expand: true, reason: 'expand-section-action' },
  );

  // 4. <span class="ui-pdp-collapsable__action"> con chevron
  assert.deepEqual(
    isSafeAccordionCandidate({
      ...mlBase,
      tagName: 'SPAN',
      type: '',
      text: 'Ver todas las características ⌄',
    }),
    { expand: true, reason: 'expand-section-action' },
  );

  // Rechaza variantes peligrosas o ambiguas
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlBase, tagName: 'A', href: '/specs' }),
    { expand: false, reason: 'navigable-link' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlBase, hasModalHint: true }),
    { expand: false, reason: 'modal-trigger' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlBase, hasRightArrowOnly: true }),
    { expand: false, reason: 'right-arrow-trigger' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlBase, chevronPointingUp: true }),
    { expand: false, reason: 'already-open' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      ...mlBase,
      hasChevronIcon: false,
      hasAccordionHint: false,
      panelCollapsed: false,
      text: 'Show full specifications',
    }),
    { expand: false, reason: 'not-accordion' },
  );
});

test('compatibilidad Chrome y macOS: URLs chrome-untrusted, Retina 2x con zoom y WebRTC 1x', () => {
  assert.equal(isRestrictedUrl('chrome-untrusted://print'), true);
  assert.equal(isRestrictedUrl('chrome://settings'), true);
  assert.equal(isRestrictedUrl('https://chromewebstore.google.com/detail/test'), true);

  // MacBook Pro 14" Retina 2x (notch top=38) + zoom 80 %
  const macRetinaZoom80 = estimateViewportRect({
    screenW: 3024,
    screenH: 1964,
    viewportW: 1890, // 1512 / 0.8
    viewportH: 965,  // 772 / 0.8
    tileW: 3024,
    tileH: 1544,
    tabZoom: 0.8,
    win: { left: 0, top: 38, width: 1512, height: 860, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: 1512, height: 982 } },
    metrics: { screenX: 0, screenY: 38, outerWidth: 1512, outerHeight: 860, devicePixelRatio: 1.6 },
  });
  assert.equal(macRetinaZoom80.scaleX, 2);
  assert.equal(macRetinaZoom80.scaleY, 2);
  assert.equal(macRetinaZoom80.width, 3024);
  assert.equal(macRetinaZoom80.height, 1544);
  assert.equal(macRetinaZoom80.x, 0);
  assert.equal(macRetinaZoom80.y, 252); // (38 + (860 - 772)) * 2 = 252

  // Mismo MacBook Pro cuando getDisplayMedia entrega captura 1x (1512x982)
  const macWebRtc1x = estimateViewportRect({
    screenW: 1512,
    screenH: 982,
    viewportW: 1890,
    viewportH: 965,
    tileW: 3024,
    tileH: 1544,
    tabZoom: 0.8,
    win: { left: 0, top: 38, width: 1512, height: 860, state: 'normal' },
    display: { bounds: { left: 0, top: 0, width: 1512, height: 982 } },
    metrics: { screenX: 0, screenY: 38, outerWidth: 1512, outerHeight: 860, devicePixelRatio: 1.6 },
  });
  assert.equal(macWebRtc1x.scaleX, 1);
  assert.equal(macWebRtc1x.width, 1512);
  assert.equal(macWebRtc1x.height, 772);
  assert.equal(macWebRtc1x.x, 0);
  assert.equal(macWebRtc1x.y, 126);
});

test('findViewportInScreen detecta borde horizontal escalado a 2x Retina en página en blanco (74px)', () => {
  const w = 1600;
  const h = 1000;
  const vpW = 1400;
  const vpH = 720;
  const estX = 100;
  const estY = 180;
  const trueY = estY + 74; // 37 DIPs * 2x > radio antiguo fijo de 50px

  const blankScreen = makeRgba(w, h, (_x, y) => (y < trueY ? [46, 50, 62] : y < 940 ? [255, 255, 255] : [30, 35, 45]));
  const blankVp = makeRgba(vpW, vpH, () => [255, 255, 255]);

  const res = findViewportInScreen({
    screenRgba: blankScreen,
    screenW: w,
    screenH: h,
    vpRgba: blankVp,
    vpW,
    vpH,
    estimate: {
      x: estX,
      y: estY,
      width: vpW,
      height: vpH,
      scaleX: 2,
      scaleY: 2,
      searchBounds: { minX: estX, maxX: estX, minY: 120, maxY: 320 },
    },
  });

  assert.equal(res.method, 'boundary');
  assert.equal(res.y, trueY);
});

test('manifest.json y popup soportan API estándar de Chrome y atajo nativo macOS', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');
  const serviceWorkerSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');

  const edgeOnlyPerm = (manifest.permissions || []).some((p) => /^ms_|^edge/i.test(p));
  assert.equal(edgeOnlyPerm, false);
  assert.equal(manifest.commands['capture-full-desk'].suggested_key.mac, 'Alt+Shift+S');

  assert.ok(popupHtml.includes('id="shortcutBadge"'));
  assert.ok(popupJs.includes('chrome.commands?.getAll'));
  assert.ok(serviceWorkerSrc.includes("originalWin.state === 'fullscreen'"));
});

test('translateStringsWithFetcher respeta receptor globalThis en fetch (evita Illegal invocation) y alterna POST->GET tras HTTP 429', async () => {
  const origFetch = globalThis.fetch;
  try {
    // Simular WorkerGlobalScope.fetch estricto: lanza TypeError si this !== globalThis
    globalThis.fetch = function strictWorkerFetch(_url, opts) {
      if (this !== globalThis) {
        return Promise.reject(new TypeError("Failed to execute 'fetch' on 'WorkerGlobalScope': Illegal invocation"));
      }
      const q = new URLSearchParams(opts.body).get('q') || '';
      return Promise.resolve({
        status: 200,
        ok: true,
        json: async () => [[[q === 'Hola' ? 'Hello' : q, q]], null, 'es'],
      });
    };

    // Caso 1: omitiendo fetchImpl (default)
    const rDefault = await translateStringsWithFetcher(['Hola'], 'en');
    assert.deepEqual(rDefault.translations, ['Hello']);

    // Caso 2: pasando globalThis.fetch explícitamente como referencia sin bind
    const rExplicit = await translateStringsWithFetcher(['Hola'], 'en', globalThis.fetch);
    assert.deepEqual(rExplicit.translations, ['Hello']);
  } finally {
    globalThis.fetch = origFetch;
  }

  // Caso 3: 429 en POST -> reintentos con GET hasta resolver HTTP 200
  const seenMethods = [];
  const res429 = await translateStringsWithFetcher(
    ['Oferta especial'],
    'en',
    async (url, opts) => {
      seenMethods.push(opts.method);
      if (opts.method === 'POST' || seenMethods.length < 3) {
        return { status: 429, ok: false, json: async () => ({}) };
      }
      const parsed = new URL(url);
      const q = parsed.searchParams.get('q') || '';
      return {
        status: 200,
        ok: true,
        json: async () => [[[q === 'Oferta especial' ? 'Special offer' : q, q]], null, 'es'],
      };
    },
    { retryDelayMs: 1 },
  );
  assert.equal(seenMethods[0], 'POST');
  assert.equal(seenMethods[1], 'GET');
  assert.equal(seenMethods[2], 'GET');
  assert.deepEqual(res429.translations, ['Special offer']);
});

test('verificación estática Chrome: fetch ligado, ACK síncrono en START_CAPTURE, puente 720x560 y hardening de vídeo', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');
  const captureHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'bridge', 'capture-bridge.js'), 'utf8');

  assert.equal(/,\s*globalThis\.fetch\s*,/.test(swSrc), false);
  assert.ok(swSrc.includes('(...args) => globalThis.fetch(...args)'));
  assert.ok(swSrc.includes('accepted: true'));
  assert.ok(swSrc.includes('const popupW = 720;'));
  assert.ok(swSrc.includes('const popupH = 560;'));
  assert.ok(swSrc.includes('lastCaptureError'));

  assert.ok(popupHtml.includes('id="captureError"'));
  assert.ok(popupJs.includes('const res = await chrome.runtime.sendMessage'));

  assert.ok(captureHelperSrc.includes('getDesktopMediaStream'));
  assert.ok(captureHelperSrc.includes('loadeddata'));
  assert.ok(bridgeSrc.includes('getDesktopMediaStream'));
  assert.ok(bridgeSrc.includes('loadeddata'));
});

test('opción de traducción con Alt+Shift+S activa inglés por defecto, permite cambiar idioma e integra popup y worker', () => {
  assert.equal(DEFAULTS.translateOnShortcut, true);
  assert.equal(DEFAULTS.shortcutTranslateLang, 'en');

  // Con atajo activo: traduce a inglés por defecto al usar Alt+Shift+S
  assert.deepEqual(resolvePreCaptureTranslation(DEFAULTS, { triggeredByShortcut: true }), {
    enabled: true,
    targetLang: 'en',
    source: 'shortcut',
  });

  // Con atajo activo y otro idioma elegido (p. ej. 'fr' o 'es')
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, shortcutTranslateLang: 'fr' },
      { triggeredByShortcut: true },
    ),
    { enabled: true, targetLang: 'fr', source: 'shortcut' },
  );
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, shortcutTranslateLang: 'es' },
      { triggeredByShortcut: true },
    ),
    { enabled: true, targetLang: 'es', source: 'shortcut' },
  );

  // Si se desactiva la opción de atajo: usa autoTranslateBeforeCapture si está activo o deshabilita
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, translateOnShortcut: false, autoTranslateBeforeCapture: false },
      { triggeredByShortcut: true },
    ),
    { enabled: false, targetLang: null, source: null },
  );
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, translateOnShortcut: false, autoTranslateBeforeCapture: true, translateTargetLang: 'de' },
      { triggeredByShortcut: true },
    ),
    { enabled: true, targetLang: 'de', source: 'capture' },
  );

  // Captura normal desde el popup (triggeredByShortcut: false): no activa translateOnShortcut
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, translateOnShortcut: true, autoTranslateBeforeCapture: false },
      { triggeredByShortcut: false },
    ),
    { enabled: false, targetLang: null, source: null },
  );
  assert.deepEqual(
    resolvePreCaptureTranslation(
      { ...DEFAULTS, translateOnShortcut: true, autoTranslateBeforeCapture: true, translateTargetLang: 'es' },
      { triggeredByShortcut: false },
    ),
    { enabled: true, targetLang: 'es', source: 'capture' },
  );

  // Verificación estática de cableado en popup.html, popup.js y service-worker.js
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');

  assert.ok(popupHtml.includes('id="optTranslateOnShortcut"'));
  assert.ok(popupHtml.includes('id="optShortcutTranslateLang"'));
  assert.ok(popupJs.includes('optTranslateOnShortcut'));
  assert.ok(popupJs.includes('optShortcutTranslateLang'));
  assert.ok(swSrc.includes('triggeredByShortcut: true'));
});

test('parseGoogleTranslateResponse, parseMyMemoryResponse y parseYandexResponse validan todos los formatos', () => {
  assert.deepEqual(
    parseGoogleTranslateResponse([
      [
        ['Hola ', 'Hello ', null, null, 1],
        ['mundo', 'world', null, null, 1],
      ],
      null,
      'en',
    ]),
    { translatedText: 'Hola mundo', detectedLang: 'en' },
  );

  assert.deepEqual(parseGoogleTranslateResponse([['Good morning', 'es']]), {
    translatedText: 'Good morning',
    detectedLang: 'es',
  });

  assert.deepEqual(parseGoogleTranslateResponse(['Texto directo']), {
    translatedText: 'Texto directo',
    detectedLang: null,
  });

  assert.throws(() => parseGoogleTranslateResponse([]), /Formato de respuesta de traducción inesperado/);
  assert.throws(() => parseGoogleTranslateResponse({}), /Formato de respuesta de traducción inesperado/);

  assert.deepEqual(
    parseMyMemoryResponse({
      responseStatus: 200,
      quotaFinished: false,
      responseData: { translatedText: 'Free shipping', detectedLanguage: 'es-MX' },
    }),
    { translatedText: 'Free shipping', detectedLang: 'es' },
  );

  assert.throws(
    () =>
      parseMyMemoryResponse({
        responseStatus: 429,
        quotaFinished: true,
        responseData: { translatedText: '' },
      }),
    /respaldo/,
  );
  assert.throws(
    () =>
      parseMyMemoryResponse({
        responseStatus: 403,
        quotaFinished: false,
        responseData: {},
      }),
    /respaldo/,
  );

  assert.deepEqual(
    parseYandexResponse({ code: 200, lang: 'es-en', text: ['Hello', 'World'] }, 2),
    { lines: ['Hello', 'World'], detectedLang: 'es' },
  );
  assert.throws(() => parseYandexResponse({ code: 200, lang: 'es-en', text: ['Only one'] }, 2), /respaldo/);
  assert.throws(() => parseYandexResponse({ code: 429, text: [] }), /respaldo/);
});

test('translateStringsWithFetcher rota endpoints tras HTTP 429 (gtx POST -> gtx GET -> tw-ob GET -> clients5 GET)', async () => {
  const attempts = [];
  const mockFetch = async (url, opts) => {
    attempts.push({ url, method: opts?.method || 'GET' });
    if (attempts.length <= 3) {
      return { status: 429, ok: false, json: async () => ({}) };
    }
    return {
      status: 200,
      ok: true,
      json: async () => [['Good morning\nFree shipping', 'es']],
    };
  };

  const result = await translateStringsWithFetcher(
    ['Buenos días', 'Envío gratis'],
    'en',
    mockFetch,
    { retryDelayMs: 1 },
  );

  assert.deepEqual(result.translations, ['Good morning', 'Free shipping']);
  assert.equal(result.detectedLang, 'es');
  assert.equal(attempts.length, 4);

  assert.equal(attempts[0].method, 'POST');
  assert.ok(attempts[0].url.includes('translate.googleapis.com/translate_a/single'));
  assert.ok(attempts[0].url.includes('client=gtx'));

  assert.equal(attempts[1].method, 'GET');
  assert.ok(attempts[1].url.includes('translate.googleapis.com/translate_a/single'));
  assert.ok(attempts[1].url.includes('client=gtx'));

  assert.equal(attempts[2].method, 'GET');
  assert.ok(attempts[2].url.includes('translate.googleapis.com/translate_a/single'));
  assert.ok(attempts[2].url.includes('client=tw-ob'));

  assert.equal(attempts[3].method, 'GET');
  assert.ok(attempts[3].url.includes('clients5.google.com/translate_a/t'));
  assert.ok(attempts[3].url.includes('client=dict-chrome-ex'));
});

test('translateStringsWithFetcher cae a Yandex POST multi-text tras 4x HTTP 429 en Google y respeta cooldown', async () => {
  const calls = [];
  const cooldownState = { googleUntil: 0 };

  const mockFetch = async (url, opts) => {
    calls.push({ url, method: opts?.method || 'GET', body: opts?.body || '' });
    if (url.includes('translate.yandex.net/api/v1/tr.json/translate')) {
      const parsedUrl = new URL(url);
      assert.equal(parsedUrl.searchParams.get('lang'), 'es-en');
      const params = new URLSearchParams(opts.body);
      const texts = params.getAll('text');
      const out = texts.map((t) =>
        t === 'Envío gratis' ? 'Free shipping' : t === 'Productos relacionados' ? 'Related products' : t,
      );
      return {
        status: 200,
        ok: true,
        json: async () => ({ code: 200, lang: 'es-en', text: out }),
      };
    }
    return { status: 429, ok: false, json: async () => ({}) };
  };

  const first = await translateStringsWithFetcher(
    ['Envío gratis', 'Productos relacionados'],
    'en',
    mockFetch,
    { retryDelayMs: 1, sourceLang: 'es-MX', cooldownState },
  );
  assert.deepEqual(first.translations, ['Free shipping', 'Related products']);
  assert.equal(first.detectedLang, 'es');
  assert.equal(calls.length, 5); // 4 intentos Google + 1 Yandex
  assert.equal(calls[4].method, 'POST');
  assert.ok(calls[4].url.includes('translate.yandex.net/api/v1/tr.json/translate'));
  assert.ok(cooldownState.googleUntil > Date.now());

  const callsBeforeSecond = calls.length;
  const second = await translateStringsWithFetcher(
    ['Envío gratis'],
    'en',
    mockFetch,
    { retryDelayMs: 1, sourceLang: 'es', cooldownState },
  );
  assert.deepEqual(second.translations, ['Free shipping']);
  assert.equal(calls.length - callsBeforeSecond, 1);
  assert.ok(calls[callsBeforeSecond].url.includes('translate.yandex.net/api/v1/tr.json/translate'));
});

test('translateStringsWithFetcher cae a MyMemory tras 4x HTTP 429 en Google y fallo en Yandex y respeta cooldown', async () => {
  const calls = [];
  const cooldownState = { googleUntil: 0 };

  const mockFetch = async (url, opts) => {
    calls.push({ url, method: opts?.method || 'GET' });
    if (url.includes('api.mymemory.translated.net/get')) {
      const parsedUrl = new URL(url);
      assert.equal(parsedUrl.searchParams.get('langpair'), 'es|en');
      const q = parsedUrl.searchParams.get('q') || '';
      const translated = q
        .split('\n')
        .map((line) => (line === 'Envío gratis' ? 'Free shipping' : line === 'Garantía' ? 'Warranty' : line))
        .join('\n');
      return {
        status: 200,
        ok: true,
        json: async () => ({
          responseStatus: 200,
          quotaFinished: false,
          responseData: { translatedText: translated, detectedLanguage: 'es' },
        }),
      };
    }
    return { status: 429, ok: false, json: async () => ({}) };
  };

  const first = await translateStringsWithFetcher(
    ['Envío gratis', 'Garantía'],
    'en',
    mockFetch,
    { retryDelayMs: 1, sourceLang: 'es-MX', cooldownState },
  );
  assert.deepEqual(first.translations, ['Free shipping', 'Warranty']);
  assert.equal(calls.length, 6); // 4 intentos Google + 1 Yandex (429) + 1 MyMemory
  assert.ok(calls[4].url.includes('translate.yandex.net/api/v1/tr.json/translate'));
  assert.ok(calls[5].url.includes('api.mymemory.translated.net/get'));
  assert.ok(cooldownState.googleUntil > Date.now());

  // Segunda llamada dentro del cooldown va directo a Yandex -> MyMemory sin reintentar Google
  const callsBeforeSecond = calls.length;
  const second = await translateStringsWithFetcher(
    ['Envío gratis'],
    'en',
    mockFetch,
    { retryDelayMs: 1, sourceLang: 'es', cooldownState },
  );
  assert.deepEqual(second.translations, ['Free shipping']);
  assert.equal(calls.length - callsBeforeSecond, 2);
  assert.ok(calls[callsBeforeSecond].url.includes('translate.yandex.net/api/v1/tr.json/translate'));
  assert.ok(calls[callsBeforeSecond + 1].url.includes('api.mymemory.translated.net/get'));
});

test('expander excluye nav-footer de Mercado Libre y bloquea botones Más opciones', () => {
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="nav-footer"]'));
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="site-footer"]'));
  assert.equal(isDangerousButtonText('Más opciones'), true);
  assert.equal(isDangerousButtonText('More options'), true);
  assert.equal(isModalHintText('ui-review__options-button'), true);

  assert.equal(
    isSafeAccordionCandidate({
      visible: true,
      inExcludedRegion: false,
      hasModalHint: false,
      tagName: 'BUTTON',
      text: 'Más opciones',
      width: 32,
      height: 32,
      hasAccordionHint: false,
      panelCollapsed: false,
    }).expand,
    false,
  );

  assert.equal(
    isSafeAccordionCandidate({
      visible: true,
      inExcludedRegion: false,
      hasModalHint: isModalHintText('andes-button ui-review__options-button'),
      tagName: 'BUTTON',
      ariaExpanded: 'false',
      text: 'Opciones',
      width: 32,
      height: 32,
    }).expand,
    false,
  );

  const sharedExp = fs.readFileSync(path.join(ROOT, 'shared', 'expander.js'), 'utf8');
  const helperExp = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  assert.ok(sharedExp.includes('[class*="nav-footer"]'));
  assert.ok(helperExp.includes('[class*="nav-footer"]'));
  assert.ok(helperExp.includes("'más opciones'"));
  assert.ok(helperExp.includes('options-button'));
});

test('capture-helper, translator-helper y service-worker incluyen protecciones anti-deriva y timeouts', () => {
  const capSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const trSrc = fs.readFileSync(path.join(ROOT, 'content', 'translator-helper.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');

  assert.ok(capSrc.includes('overflow-anchor: none !important'));
  assert.ok(capSrc.includes('Math.abs(getCurrentScrollY() - desiredY) > 2'));

  assert.ok(trSrc.includes('function isElementHiddenForTranslation('));
  assert.ok(trSrc.includes('function applyChunkToDom('));
  assert.ok(trSrc.includes('CHUNK_UNIQUE_LIMIT = 200'));
  assert.ok(trSrc.includes('sourceLang:'));

  assert.ok(swSrc.includes('function withTimeout('));
  assert.ok(swSrc.includes('withTimeout(expandTabSections(tab.id), 8000'));
  assert.ok(swSrc.includes("30000,\n            'traducción previa'") || swSrc.includes('30000'));
  assert.ok(swSrc.includes("'pausa traducción'"));
  assert.ok(swSrc.includes('actualY > prevCoveredBottom + 2'));
  assert.ok(swSrc.includes('providerCooldownState'));
  assert.ok(swSrc.includes('allowBuiltInTranslator: true'));
});

test('expander bloquea popups informativos, íconos (i), paneles flotantes y detecta overlays absolutos', () => {
  for (const trig of [
    'i',
    '?',
    'ⓘ',
    'Info',
    'What makes a Featured Seller?',
    'More information',
    'Learn more',
    'Más información',
    'Ayuda',
  ]) {
    assert.equal(isInfoTriggerText(trig), true, `Debió bloquear texto informativo: ${trig}`);
  }

  for (const legit of [
    'Product specifications',
    'Características',
    'Descripción',
    'Información nutricional',
    'Ver todas las características',
    'See full description',
  ]) {
    assert.equal(isInfoTriggerText(legit), false, `No debió bloquear sección legítima: ${legit}`);
  }

  for (const hint of ['info-icon', 'info-button', 'callout-trigger', 'flyout-btn', 'tooltip-trigger']) {
    assert.equal(isModalHintText(hint), true, `Debió detectar modal/info hint: ${hint}`);
  }

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 24,
      height: 24,
      text: 'i',
      ariaExpanded: 'false',
    }),
    { expand: false, reason: 'info-trigger' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 22,
      height: 22,
      text: '',
      ariaExpanded: 'false',
    }),
    { expand: false, reason: 'compact-icon-trigger' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 24,
      height: 24,
      text: '',
      ariaLabel: 'What makes a Featured Seller?',
      ariaExpanded: 'false',
    }),
    { expand: false, reason: 'info-trigger' },
  );

  assert.equal(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 140,
      height: 36,
      text: 'Seller badge',
      hasInfoHint: true,
      ariaExpanded: 'false',
    }).expand,
    false,
  );

  assert.equal(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 180,
      height: 36,
      text: 'Seller badge',
      hasUnsafePanel: true,
      ariaExpanded: 'false',
    }).expand,
    false,
  );

  // Acordeones legítimos siguen habilitados (incluyendo ícono compacto dentro de encabezado)
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 320,
      height: 44,
      text: 'Specifications',
      ariaExpanded: 'false',
    }),
    { expand: true, reason: 'aria-expanded' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 220,
      height: 32,
      text: 'Ver todas las características',
      hasChevronIcon: true,
    }),
    { expand: true, reason: 'expand-section-action' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 180,
      height: 30,
      text: 'See full description',
      hasChevronIcon: true,
    }),
    { expand: true, reason: 'expand-section-action' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 120,
      height: 32,
      text: 'Show more',
    }),
    { expand: true, reason: 'show-more' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 24,
      height: 24,
      text: '+',
      inHeading: true,
      ariaExpanded: 'false',
    }),
    { expand: true, reason: 'aria-expanded' },
  );

  // Layer 2: detecta popover flotante absoluto y botones Close / Got it / OK
  assert.equal(
    isModalOverlayCandidate({
      visible: true,
      position: 'absolute',
      zIndex: 20,
      width: 320,
      height: 220,
      viewportW: 1280,
      viewportH: 800,
      hasCloseButton: true,
    }),
    true,
  );

  for (const label of ['Close', 'Cerrar', 'Got it', 'OK']) {
    assert.equal(
      isCloseButtonDescriptor({
        visible: true,
        tagName: 'BUTTON',
        width: 72,
        height: 34,
        text: label,
      }),
      true,
      `Debió reconocer botón de cierre: ${label}`,
    );
  }

  const helperSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  assert.ok(helperSrc.includes('function isInfoTriggerText('));
  assert.ok(helperSrc.includes('compact-icon-trigger'));
  assert.ok(helperSrc.includes('hasUnsafePanel'));
  assert.ok(helperSrc.includes('popovertarget'));
  assert.ok(helperSrc.includes('callout'));
});

test('TRANSLATE_PROVIDERS y fastTranslateSkipFooter están configurados en constantes', () => {
  assert.equal(DEFAULTS.translateProvider, 'auto');
  assert.equal(DEFAULTS.fastTranslateSkipFooter, true);
  assert.deepEqual(
    TRANSLATE_PROVIDERS.map((p) => p.code),
    ['auto', 'yandex', 'local', 'google'],
  );
});

test('preferredProvider="yandex" usa lotes amplios (45+5) y ejecuta concurrencia en paralelo sin tocar Google', async () => {
  const inputs = Array.from({ length: 50 }, (_, i) => `Etiqueta ${i + 1}`);
  const urls = [];
  const batchSizes = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const mockFetch = async (url, opts) => {
    urls.push(String(url));
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const params = new URLSearchParams(opts?.body || '');
      const texts = params.getAll('text');
      batchSizes.push(texts.length);
      return {
        status: 200,
        ok: true,
        json: async () => ({
          code: 200,
          lang: 'es-en',
          text: texts.map((t) => `TR:${t}`),
        }),
      };
    } finally {
      inFlight--;
    }
  };

  const res = await translateStringsWithFetcher(inputs, 'en', mockFetch, {
    preferredProvider: 'yandex',
    sourceLang: 'es',
  });

  assert.equal(res.providerUsed, 'yandex');
  assert.equal(res.detectedLang, 'es');
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.includes('translate.yandex.net/api/v1/tr.json/translate')));
  assert.deepEqual(batchSizes.sort((a, b) => b - a), [45, 5]);
  assert.ok(maxInFlight >= 2, `Se esperaba paralelismo >= 2, fue ${maxInFlight}`);
  assert.equal(res.translations[0], 'TR:Etiqueta 1');
  assert.equal(res.translations[49], 'TR:Etiqueta 50');
});

test('vía local Translator de Chrome reutiliza instancia cacheada sin llamadas HTTP', async () => {
  const origTranslator = globalThis.Translator;
  let createCalls = 0;
  let translateCalls = 0;
  let httpCalls = 0;

  globalThis.Translator = {
    async availability() {
      return 'available';
    },
    async create() {
      createCalls++;
      return {
        async translate(text) {
          translateCalls++;
          return `EN:${text}`;
        },
      };
    },
  };

  const spyFetch = async () => {
    httpCalls++;
    throw new Error('No debía hacer fetch HTTP cuando Translator local está disponible');
  };

  try {
    const r1 = await translateStringsWithFetcher(['Envío gratis', 'Garantía'], 'en', spyFetch, {
      sourceLang: 'es',
      allowBuiltInTranslator: true,
      preferredProvider: 'auto',
    });
    assert.deepEqual(r1.translations, ['EN:Envío gratis', 'EN:Garantía']);
    assert.equal(r1.providerUsed, 'local');
    assert.equal(r1.detectedLang, 'es');

    const r2 = await translateStringsWithFetcher(['Nuevo producto'], 'en', spyFetch, {
      sourceLang: 'es',
      allowBuiltInTranslator: true,
      preferredProvider: 'local',
    });
    assert.deepEqual(r2.translations, ['EN:Nuevo producto']);
    assert.equal(r2.providerUsed, 'local');

    assert.equal(createCalls, 1);
    assert.equal(translateCalls, 3);
    assert.equal(httpCalls, 0);
  } finally {
    if (origTranslator === undefined) {
      delete globalThis.Translator;
    } else {
      globalThis.Translator = origTranslator;
    }
  }
});

test('optimizaciones de velocidad integradas en worker, content-helper y popup', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const trHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'translator-helper.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');

  assert.ok(swSrc.includes('translatorGoogleCooldownUntil'));
  assert.ok(swSrc.includes('fastTranslateSkipFooter'));
  assert.ok(swSrc.includes('translateProvider'));

  assert.ok(trHelperSrc.includes('FAST_CAPTURE_SKIP_SELECTOR'));
  assert.ok(trHelperSrc.includes('CHUNK_UNIQUE_LIMIT = 200'));

  assert.ok(popupHtml.includes('id="optTranslateProvider"'));
  assert.ok(popupHtml.includes('id="btnWarmLocalTranslator"'));
  assert.ok(popupHtml.includes('id="optFastTranslateCapture"'));
  assert.ok(popupJs.includes('optTranslateProvider'));
  assert.ok(popupJs.includes('btnWarmLocalTranslator'));
  assert.ok(popupJs.includes('optFastTranslateCapture'));
});

test('clasificación y formato amigable de errores de canal cerrado y cierre de pestaña (shared/messaging)', () => {
  const edgeChannelErr = new Error(
    'A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received',
  );
  const bfcacheErr = new Error(
    'The page keeping the extension port is moved into back/forward cache, so the message channel is closed.',
  );
  const receivingErr = new Error('Could not establish connection. Receiving end does not exist.');
  const noTabErr = new Error('No tab with id: 12345.');
  const noWinErr = new Error('No window with id: 999.');
  const otherErr = new Error('Quota excedida');

  assert.equal(isMessageChannelClosedError(edgeChannelErr), true);
  assert.equal(isMessageChannelClosedError(bfcacheErr), true);
  assert.equal(isMessageChannelClosedError(receivingErr), true);
  assert.equal(isMessageChannelClosedError(noTabErr), false);

  assert.equal(isTabOrWindowGoneError(noTabErr), true);
  assert.equal(isTabOrWindowGoneError(noWinErr), true);
  assert.equal(isTabOrWindowGoneError(otherErr), false);

  const cancelledErr = createCancelledError('Cancelada');
  assert.equal(cancelledErr.cancelled, true);
  assert.equal(isExpectedCaptureInterruption(cancelledErr), true);
  assert.equal(isExpectedCaptureInterruption(edgeChannelErr), true);
  assert.equal(isExpectedCaptureInterruption(noTabErr), true);
  assert.equal(isExpectedCaptureInterruption(otherErr), false);

  assert.equal(
    formatCaptureError(edgeChannelErr),
    'La pestaña se recargó, navegó o cerró durante la captura. Inténtalo de nuevo sin recargar la página.',
  );
  assert.equal(
    formatCaptureError(noWinErr),
    'La pestaña o ventana se cerró antes de terminar la captura.',
  );
  assert.equal(formatCaptureError(otherErr), 'Quota excedida');
});

test('endurecimiento de listeners async, rAF con timeout y manejo limpio de canales en Edge/Chrome', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const capSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'bridge', 'capture-bridge.js'), 'utf8');
  const expSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  const trSrc = fs.readFileSync(path.join(ROOT, 'content', 'translator-helper.js'), 'utf8');

  // rAF con respaldo por setTimeout y grabFrame con timeout en captura primaria y puente
  for (const src of [capSrc, bridgeSrc]) {
    assert.ok(src.includes('function nextFrame(maxWaitMs'));
    assert.ok(src.includes('setTimeout(finish, maxWaitMs)'));
    assert.ok(src.includes('grabFrameWithTimeout'));
  }

  // Todos los listeners onMessage de extensión protegen sendResponse con reply de un solo disparo
  for (const src of [capSrc, bridgeSrc, expSrc, trSrc, swSrc]) {
    assert.ok(src.includes('const reply = (payload) =>'));
    assert.ok(src.includes('sendResponse(payload)'));
  }

  // Service worker usa mensajería resiliente sin ensuciar chrome/edge://extensions con console.error
  assert.ok(swSrc.includes('sendCaptureHelperMessage'));
  assert.ok(swSrc.includes('waitForTabComplete'));
  assert.ok(swSrc.includes('bridgeWinClosed'));
  assert.ok(swSrc.includes('formatCaptureError'));
  assert.equal(swSrc.includes("console.error('[FullCap] Error durante la captura:'"), false);
});

test('menús colapsables de Mercado Libre: enlaces inline con href http(s), frases View y rechazo a wrappers DIV grandes', () => {
  assert.equal(isExpandSectionActionText('View full description ⌄'), true);
  assert.equal(isExpandSectionActionText('View full description'), true);
  assert.equal(isExpandSectionActionText('View all features ⌄'), true);
  assert.equal(isExpandSectionActionText('View whole description'), true);

  const mlAnchorBase = {
    tagName: 'A',
    type: '',
    href: 'https://www.mercadolibre.com.mx/description',
    role: '',
    ariaExpanded: '',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    hasModalHint: false,
    hasInfoHint: false,
    hasUnsafePanel: false,
    hasInlineCollapsedTarget: true,
    hasRightArrowOnly: false,
    inHeading: false,
    hasAccordionHint: true,
    hasChevronIcon: true,
    chevronPointingUp: false,
    isClickableCard: false,
    panelCollapsed: true,
    text: 'Ver descripción completa',
    width: 192,
    height: 35,
    visible: true,
  };

  // 1. <a href="https://.../description"> dentro de .ui-pdp-collapsable--is-collapsed (ES e EN)
  assert.deepEqual(isSafeAccordionCandidate(mlAnchorBase), {
    expand: true,
    reason: 'expand-section-action',
  });
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlAnchorBase, text: 'View full description ⌄' }),
    { expand: true, reason: 'expand-section-action' },
  );

  // 2. Mismo href SIN hasInlineCollapsedTarget debe seguir rechazándose como enlace navegable
  assert.deepEqual(
    isSafeAccordionCandidate({ ...mlAnchorBase, hasInlineCollapsedTarget: false }),
    { expand: false, reason: 'navigable-link' },
  );

  // 3. Contenedor grande <div class="ui-pdp-collapsable"> no interactivo NO debe marcarse como disparador
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'DIV',
      type: '',
      href: '',
      role: '',
      ariaExpanded: '',
      ariaHaspopup: '',
      ariaControls: '',
      dataState: '',
      dataExpanded: '',
      dataToggle: '',
      inExcludedRegion: false,
      hasModalHint: false,
      hasInfoHint: false,
      hasUnsafePanel: false,
      hasInlineCollapsedTarget: false,
      hasRightArrowOnly: false,
      inHeading: false,
      hasAccordionHint: true,
      hasChevronIcon: false,
      chevronPointingUp: false,
      isClickableCard: false,
      panelCollapsed: true,
      text: 'Descripción '.repeat(20),
      width: 803,
      height: 621,
      visible: true,
    }),
    { expand: false, reason: 'not-accordion' },
  );
});

test('expander-helper.js sincroniza hidratación perezosa, paneles recortados y prevención de navegación en enlaces inline', () => {
  const expSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  assert.ok(expSrc.includes('hasInlineCollapsedTarget'));
  assert.ok(expSrc.includes('isNonInteractiveContainer'));
  assert.ok(expSrc.includes('isClampedOverflowPanel'));
  assert.ok(expSrc.includes('hydrateLazyCollapsables'));
  assert.ok(expSrc.includes('ev.preventDefault()'));
  assert.ok(expSrc.includes('full|complete|entire|whole'));
});

test('acordeones compactos de Walmart (Detalles del artículo, Características clave, Garantía) y bloqueo de filter-chip/modales', () => {
  for (const title of [
    'Article details',
    'Key features',
    'Detalles del artículo',
    'Características clave',
    'Article information',
  ]) {
    assert.equal(isKnownSectionTitle(title), true, `Debió reconocer título de sección Walmart: ${title}`);
  }

  assert.equal(isModalHintText('filter-chip-hover-state'), true);

  // Botón chevron compacto 24x32 dentro de expand-collapse-section (sin texto visible, etiqueta en aria-label)
  const walmartChevronBase = {
    tagName: 'BUTTON',
    type: 'button',
    href: '',
    role: '',
    ariaLabel: 'Detalles del artículo',
    title: '',
    ariaExpanded: 'false',
    ariaHaspopup: '',
    ariaControls: '',
    dataState: '',
    dataExpanded: '',
    dataToggle: '',
    inExcludedRegion: false,
    hasModalHint: false,
    hasInfoHint: false,
    hasUnsafePanel: false,
    hasInlineCollapsedTarget: false,
    hasRightArrowOnly: false,
    inHeading: false,
    hasAccordionHint: true,
    hasChevronIcon: true,
    chevronPointingUp: false,
    isClickableCard: false,
    panelCollapsed: false,
    text: '',
    width: 24,
    height: 32,
    visible: true,
  };

  assert.deepEqual(isSafeAccordionCandidate(walmartChevronBase), {
    expand: true,
    reason: 'aria-expanded',
  });
  assert.deepEqual(
    isSafeAccordionCandidate({ ...walmartChevronBase, ariaLabel: 'Article details' }),
    { expand: true, reason: 'aria-expanded' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({ ...walmartChevronBase, ariaLabel: 'Key features' }),
    { expand: true, reason: 'aria-expanded' },
  );

  // Rechaza botones compactos sin hint de acordeón/chevron, íconos (i), filter-chip y botones de modal dentro del cuerpo
  assert.deepEqual(
    isSafeAccordionCandidate({
      ...walmartChevronBase,
      width: 22,
      height: 22,
      hasAccordionHint: false,
      hasChevronIcon: false,
    }),
    { expand: false, reason: 'compact-icon-trigger' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 24,
      height: 24,
      text: 'i',
      ariaExpanded: 'false',
    }),
    { expand: false, reason: 'info-trigger' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 151,
      height: 26,
      text: 'Más importantes',
      hasModalHint: true,
      ariaExpanded: 'false',
    }),
    { expand: false, reason: 'modal-trigger' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      width: 210,
      height: 20,
      text: 'Ver todas las características',
      hasAccordionHint: false,
      hasChevronIcon: false,
      panelCollapsed: false,
    }),
    { expand: false, reason: 'not-accordion' },
  );

  const expSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  assert.ok(expSrc.includes('isAccordionHeaderChevron'));
  assert.ok(expSrc.includes('insideAccordionContent'));
  assert.ok(expSrc.includes('filter-chip'));
  assert.ok(expSrc.includes('article details'));
  assert.ok(expSrc.includes('key features'));
});

test('manifest declara comando Alt+Shift+C para comentarios Spark y constantes alineadas', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const cmd = manifest.commands['insert-standard-comment'];
  assert.ok(cmd);
  assert.equal(cmd.suggested_key.default, 'Alt+Shift+C');
  assert.equal(cmd.suggested_key.mac, 'Alt+Shift+C');
  assert.ok(cmd.description.length > 0);
  assert.equal(MSG.OPEN_COMMENT_PANEL, 'OPEN_COMMENT_PANEL');
  assert.equal(MSG.TOGGLE_COMMENT_PANEL, 'TOGGLE_COMMENT_PANEL');
  assert.equal(DEFAULTS.commentWorkflow, 'normal');
  assert.equal(DEFAULTS.commentStyle, 'single');
});

test('catálogo Spark incluye los 4 flujos y las 19 palabras clave oficiales de Note', () => {
  assert.deepEqual(SPARK_WORKFLOWS.map((w) => w.id), ['normal', 'sparkcv', 'nem', 'cosmo']);
  assert.equal(SPARK_NOTE_KEYWORDS.length, 19);
  assert.ok(SPARK_NOTE_KEYWORDS.includes('Color'));
  assert.ok(SPARK_NOTE_KEYWORDS.includes('Product type'));
  assert.ok(SPARK_NOTE_KEYWORDS.includes('Hours'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Dimension'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Platform'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Version'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Bundle'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Grade'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('Mint mark'));
  assert.ok(SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS.includes('UPC'));
  assert.equal(SPARK_QUICK_RULES.length, 7);
  assert.equal(SPARK_QUICK_RULES[0].title, 'NEW CV + Availability, Price Point y Brand Check (págs. 10–13)');
  assert.ok(SPARK_QUICK_RULES.some((r) => r.title === 'Capturas (§12.7 · pág. 14), Google Lens y Reglas Operativas'));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Google Lens')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Solo Pantalla Visible')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Deccan')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('al menos 1 SS clara del competidor')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('1 SS de búsqueda en Google + 1 SS adicional')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Reason Code: Blank')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('español o inglés')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Generic brands')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Compr error 403')));
  assert.ok(
    SPARK_QUICK_RULES.some((r) => r.text.includes('Color faltante')),
    'Debe preservar prioridad de color faltante',
  );
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Reconditioned')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('timestamp')));
  assert.ok(SPARK_QUICK_RULES.some((r) => r.text.includes('Google.com')));

  for (const wf of SPARK_WORKFLOWS) {
    const items = getTemplatesForWorkflow(wf.id);
    assert.ok(items.length >= 6, `El flujo ${wf.id} debe tener múltiples plantillas`);
    for (const item of items) {
      assert.equal(getTemplateById(item.id)?.id, item.id);
    }
  }
});

test('buildSparkComment y buildSparkNote generan formato estándar 1 línea, multilínea y flujos Spark', () => {
  assert.equal(
    buildSparkComment({ templateId: 'normal_exact' }),
    'Product and its attributes are matching',
  );
  assert.equal(buildSparkNote({ templateId: 'normal_exact', attributes: [{ attr: 'Color', wm: 'A', oc: 'B' }] }), 'N/A');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_exact' }), 'N/A');
  assert.equal(buildSparkNote({ templateId: 'nem_exact' }), 'N/A');

  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'single',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
    }),
    'Product attributes are different (WM: Size is M, OC: Size is XL)',
  );

  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'single',
      attributes: [
        { attr: 'Size', wm: 'M', oc: 'XL' },
        { attr: 'Color', wm: 'Black', oc: 'White' },
      ],
    }),
    'Product attributes are different (WM: Size is M | Color is Black, OC: Size is XL | Color is White)',
  );

  assert.equal(
    buildSparkNote({
      templateId: 'normal_diff_attrs',
      attributes: [
        { attr: 'Size', wm: 'M', oc: 'XL' },
        { attr: 'Color', wm: 'Black', oc: 'White' },
        { attr: 'size', wm: 'M', oc: 'XL' },
      ],
    }),
    'Size|Color',
  );

  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'multi',
      attributes: [
        { attr: 'Volume', wm: '2 ml', oc: '1.2 ml' },
        { attr: 'Color', wm: 'Blackest Black', oc: 'Blue' },
      ],
    }),
    'WM: Volume is 2 ml, Color is Blackest Black.\nOC: Volume is 1.2 ml, Color is Blue.\nProduct attributes are different.',
  );

  // Págs. 3–4: En Exact Match, Out of stock NO va en Comment ni en Note (va en Availability/Explanation)
  assert.equal(
    buildSparkComment({
      templateId: 'normal_exact',
      outOfStock: true,
      extraDetail: 'Out of stock. Exclusive brand',
    }),
    'Product and its attributes are matching',
  );

  // Out of stock por lado (WM, OC o ambos) con atributos en Incorrect Match sí conserva Out of stock en atributos
  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'single',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
      outOfStockWm: true,
    }),
    'Product attributes are different (WM: Size is M | Out of stock, OC: Size is XL)',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'single',
      attributes: [
        { attr: 'Size', wm: 'M', oc: 'XL' },
        { attr: 'Color', wm: 'Black', oc: 'White' },
      ],
      outOfStockOc: true,
    }),
    'Product attributes are different (WM: Size is M | Color is Black, OC: Size is XL | Color is White | Out of stock)',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'single',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
      outOfStockWm: true,
      outOfStockOc: true,
    }),
    'Product attributes are different (WM: Size is M | Out of stock, OC: Size is XL | Out of stock)',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_attrs',
      style: 'multi',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
      outOfStockWm: true,
      outOfStockOc: true,
    }),
    'WM: Size is M, Out of stock.\nOC: Size is XL, Out of stock.\nProduct attributes are different.',
  );
  // Págs. 3–4 (QC): Exact Match, 404 y 403 mantienen texto exacto sin OOS ni extraDetail en Comment/Note
  assert.equal(
    buildSparkComment({
      templateId: 'normal_exact',
      extraDetail: 'No agregar esto',
    }),
    'Product and its attributes are matching',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_exact',
      outOfStockWm: true,
      extraDetail: 'No agregar esto',
    }),
    'Product and its attributes are matching',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_exact',
      outOfStockOc: true,
    }),
    'Product and its attributes are matching',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'sparkcv_exact',
      outOfStockWm: true,
      outOfStockOc: true,
      extraDetail: 'Extra prohibido',
    }),
    'Product and its attributes are matching',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'normal_diff_products',
      style: 'multi',
      outOfStockWm: true,
      outOfStockOc: true,
    }),
    'WM: Out of stock.\nOC: Out of stock.\nProducts are Different.',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'cosmo_exp_match',
      attributes: [{ attr: 'Brand', wm: 'Sony' }],
      outOfStockOc: true,
    }),
    'Checked Brand (Sony) — all match Walmart listing (OC: Out of stock)',
  );

  assert.equal(
    buildSparkComment({ templateId: 'normal_comp_404', outOfStockOc: true, extraDetail: 'Extra' }),
    'Competitor 404 error',
  );
  assert.equal(buildSparkNote({ templateId: 'normal_comp_404' }), 'Comp 404');
  assert.equal(
    buildSparkComment({ templateId: 'normal_wm_404', outOfStockWm: true, extraDetail: 'Extra' }),
    'Walmart 404 error',
  );
  assert.equal(buildSparkNote({ templateId: 'normal_wm_404' }), 'WM 404');

  assert.equal(
    buildSparkComment({ templateId: 'sparkcv_search_model', searchKeyword: 'KL-N50' }),
    'Based on Model Number: KL-N50',
  );
  assert.equal(
    buildSparkComment({ templateId: 'sparkcv_search_title' }),
    'Based on Title',
  );
  assert.equal(buildSparkComment({ templateId: 'normal_not_found' }), 'Not found. Item Not Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'normal_not_found' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'normal_not_found_only' }), 'Not found');
  assert.equal(buildSparkNote({ templateId: 'normal_not_found_only' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'normal_comp_403', outOfStockOc: true }), 'Compr error 403');
  assert.equal(buildSparkNote({ templateId: 'normal_comp_403' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_not_available' }), 'Not found. Item Not Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_not_available' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_not_found_only' }), 'Not found');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_not_found_only' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_comp_403' }), 'Compr error 403');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_comp_403' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'nem_comp_403' }), 'Compr error 403');
  assert.equal(buildSparkNote({ templateId: 'nem_comp_403' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_diff_model' }), 'Different Model Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_diff_model' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_diff_size' }), 'Different Size Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_diff_size' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_diff_color_count' }), 'Different Color & Count Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_diff_color_count' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'cosmo_not_found' }), 'Not found. Item Not Available On Competitor');
  assert.equal(buildSparkNote({ templateId: 'cosmo_not_found' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'cosmo_not_found_only' }), 'Not found');
  assert.equal(buildSparkNote({ templateId: 'cosmo_not_found_only' }), 'N/A');
  assert.equal(buildSparkComment({ templateId: 'cosmo_comp_403' }), 'Compr error 403');
  assert.equal(buildSparkNote({ templateId: 'cosmo_comp_403' }), 'N/A');

  assert.equal(
    buildSparkComment({
      templateId: 'nem_variant_ladder',
      attributes: [
        { attr: 'Color', wm: 'Blue', oc: 'Black' },
        { attr: 'Pack', wm: '1 piece', oc: '2 pieces' },
      ],
    }),
    'Variant Ladder Match (WM: Color is Blue | Pack is 1 piece, OC: Color is Black | Pack is 2 pieces)',
  );

  assert.equal(buildSparkNote({ templateId: 'cosmo_exact' }), 'N/A');
  assert.equal(
    buildSparkComment({
      templateId: 'cosmo_exp_match',
      attributes: [
        { attr: 'Brand', wm: 'Sony' },
        { attr: 'Model', wm: 'WH-1000XM5' },
        { attr: 'Color', wm: 'Black' },
        { attr: 'Condition', wm: 'New' },
      ],
    }),
    'Checked Brand (Sony), Model (WH-1000XM5), Color (Black), Condition (New) — all match Walmart listing',
  );
  assert.equal(
    buildSparkComment({
      templateId: 'cosmo_exp_mismatch',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
    }),
    'Checked Size (WM: M vs OC: XL) — attributes do not match Walmart listing',
  );
});

test('content/comment-helper.js está aislado en Shadow DOM, es IIFE válido y coincide con shared/comments.js', () => {
  const helperSrc = fs.readFileSync(path.join(ROOT, 'content', 'comment-helper.js'), 'utf8');
  assert.ok(!/^\s*(?:import|export)\b/m.test(helperSrc), 'El content script no debe usar sintaxis ES module');
  assert.ok(helperSrc.includes('__FULLCAP_COMMENT_HELPER_INSTALLED__'));
  assert.ok(helperSrc.includes('__fullcap_spark_comment_host__'));
  assert.ok(helperSrc.includes('notranslate'));
  assert.ok(helperSrc.includes("setAttribute('role', 'dialog')"));
  assert.ok(helperSrc.includes('Project Spark Comments'));
  assert.ok(helperSrc.includes('Object.getOwnPropertyDescriptor'));
  assert.ok(helperSrc.includes("execCommand('insertText'"));
  assert.ok(helperSrc.includes('composedPath'));

  for (const tpl of SPARK_COMMENT_TEMPLATES) {
    assert.ok(helperSrc.includes(`'${tpl.id}'`), `Falta plantilla ${tpl.id} en comment-helper.js`);
    assert.ok(helperSrc.includes(`'${tpl.baseText}'`), `Falta baseText de ${tpl.id} en comment-helper.js`);
  }
  for (const kw of SPARK_NOTE_KEYWORDS) {
    assert.ok(helperSrc.includes(`'${kw}'`), `Falta keyword Note ${kw} en comment-helper.js`);
  }
  for (const attr of SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS) {
    assert.ok(helperSrc.includes(`'${attr}'`), `Falta sugerencia de atributo ${attr} en comment-helper.js`);
  }
  assert.ok(helperSrc.includes('fc-quick-guide'));
  assert.ok(helperSrc.includes('fc-newcv-box'));
  assert.ok(helperSrc.includes('getNewCvChecklist'));
  assert.ok(helperSrc.includes('buildSparkExplanation'));
  assert.ok(helperSrc.includes('fc-explanation-wrap'));
  assert.ok(helperSrc.includes('fc-explanation-preview'));
  assert.ok(helperSrc.includes('fc-paste-explanation'));
  assert.ok(helperSrc.includes('NEW CV + Availability, Price Point y Brand Check'));
  assert.ok(helperSrc.includes('no validar precio de variante'));
  assert.ok(helperSrc.includes('N/A sin Exact o solo variante'));
  assert.ok(helperSrc.includes('Reconditioned'));
  assert.ok(helperSrc.includes('timestamp'));
  assert.ok(helperSrc.includes('Google.com'));
  assert.ok(helperSrc.includes('Seller/Publisher'));
  assert.ok(helperSrc.includes('fc-opt-oos-wm'));
  assert.ok(helperSrc.includes('fc-opt-oos-oc'));
  assert.ok(helperSrc.includes('Capturas (§12.7 · pág. 14), Google Lens y Reglas Operativas'));
  assert.ok(helperSrc.includes('Google Lens'));
  assert.ok(helperSrc.includes('Solo Pantalla Visible'));
  assert.ok(helperSrc.includes('Deccan'));
  assert.ok(helperSrc.includes('1 SS de búsqueda en Google + 1 SS adicional'));
  assert.ok(helperSrc.includes('Reason Code: Blank'));
  assert.ok(helperSrc.includes('español o inglés · §12.4.8'));
  assert.ok(helperSrc.includes('assembled dimensions'));
  assert.ok(helperSrc.includes('Generic brands'));
  assert.ok(helperSrc.includes('Compr error 403'));
  assert.ok(helperSrc.includes('Not found. Item Not Available On Competitor'));
  assert.ok(helperSrc.includes('Different Model Available On Competitor'));
  assert.ok(!helperSrc.includes('client exclusive brand'));
  assert.ok(helperSrc.includes('.body > * { flex-shrink: 0; }'));
  assert.ok(helperSrc.includes('min-height: 0;'));
  assert.ok(helperSrc.includes('button, input, textarea { font-family: inherit; }'));
  assert.ok(!helperSrc.includes('max-height: 170px;'));
});

test('getNewCvChecklist refleja los criterios NEW CV para Availability, Price Point y Brand Check', () => {
  assert.deepEqual(
    {
      availability: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: false })?.availability,
      pricePoint: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: false })?.pricePoint,
      brandCheck: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: false })?.brandCheck,
      sellerPublisher: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: false })?.sellerPublisher,
    },
    { availability: 'YES', pricePoint: 'YES / NO', brandCheck: 'YES', sellerPublisher: 'Brand / Seller' },
  );
  assert.deepEqual(
    {
      availability: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: true })?.availability,
      pricePoint: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: true })?.pricePoint,
      brandCheck: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: true })?.brandCheck,
      sellerPublisher: getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: true })?.sellerPublisher,
    },
    { availability: 'NO', pricePoint: 'YES / NO', brandCheck: 'YES', sellerPublisher: 'Brand / Seller' },
  );

  assert.equal(getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: false })?.reasonCode, 'Blank');
  assert.equal(getNewCvChecklist({ templateId: 'cosmo_exact', outOfStock: true })?.reasonCode, 'Blank');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: false })?.availability, 'YES');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: false })?.reasonCode, 'Blank');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: true })?.reasonCode, 'Blank');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: false })?.sellerPublisher, 'Brand / Seller');
  assert.ok(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: false })?.note.includes('al menos 1 captura clara'));
  assert.ok(getNewCvChecklist({ templateId: 'sparkcv_variant_available' })?.note.includes('1 captura de búsqueda en Google + 1 captura adicional'));
  assert.ok(getNewCvChecklist({ templateId: 'sparkcv_not_available' })?.note.includes('1 captura de búsqueda en Google + 1 captura adicional'));
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_not_available' })?.reasonCode, 'Item Not Available');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_not_found_only' })?.reasonCode, 'Item Not Available');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_diff_model' })?.reasonCode, 'Item Not Available');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_diff_size' })?.reasonCode, 'Variant Available');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_diff_color_count' })?.reasonCode, 'Variant Available');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_variant_available' })?.reasonCode, 'Variant Available');
  assert.equal(isDangerousButtonText('Sign up'), true);
  assert.equal(isDangerousButtonText('Create account'), true);
  assert.equal(isDangerousButtonText('Crear cuenta'), true);
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStock: true })?.availability, 'NO');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStockWm: true, outOfStockOc: false })?.availability, 'YES');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStockWm: false, outOfStockOc: true })?.availability, 'NO');
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_exact', outOfStockWm: true, outOfStockOc: true })?.availability, 'NO');

  for (const noExactId of ['sparkcv_not_available', 'sparkcv_not_found_only', 'sparkcv_diff_model', 'sparkcv_diff_size', 'sparkcv_diff_color_count', 'sparkcv_variant_available', 'cosmo_not_found', 'cosmo_not_found_only', 'cosmo_no_match_variant']) {
    const info = getNewCvChecklist({ templateId: noExactId });
    assert.equal(info?.availability, 'N/A');
    assert.equal(info?.pricePoint, 'N/A');
    assert.equal(info?.brandCheck, 'YES / NO');
    assert.equal(info?.sellerPublisher, 'N/A');
  }

  for (const errId of ['cosmo_ref_404', 'sparkcv_wm_404', 'cosmo_comp_404', 'cosmo_comp_403', 'sparkcv_comp_404', 'sparkcv_comp_403']) {
    const info = getNewCvChecklist({ templateId: errId });
    assert.equal(info?.availability, 'N/A');
    assert.equal(info?.pricePoint, 'N/A');
    assert.equal(info?.brandCheck, 'N/A');
    assert.equal(info?.sellerPublisher, 'N/A');
    assert.equal(info?.reasonCode, 'N/A');
  }

  assert.equal(buildSparkComment({ templateId: 'cosmo_comp_404' }), 'Competitor 404 error');
  assert.equal(buildSparkNote({ templateId: 'cosmo_comp_404' }), 'Comp 404');

  assert.equal(getNewCvChecklist({ templateId: 'normal_exact' }), null);
  assert.equal(getNewCvChecklist({ templateId: 'sparkcv_search_model' }), null);
});

test('SparkCV incluye todas las opciones de la rúbrica Normal con criterios NEW CV activos', () => {
  const normalTexts = getTemplatesForWorkflow('normal').map((t) => t.baseText);
  const sparkcvTemplates = getTemplatesForWorkflow('sparkcv');
  const sparkcvTexts = new Set(sparkcvTemplates.map((t) => t.baseText));

  for (const text of normalTexts) {
    assert.ok(sparkcvTexts.has(text), `Falta opción de Normal en SparkCV: ${text}`);
  }

  assert.equal(
    buildSparkComment({
      templateId: 'sparkcv_diff_attrs',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'XL' }],
    }),
    'Product attributes are different (WM: Size is M, OC: Size is XL)',
  );
  const diffChecklist = getNewCvChecklist({ templateId: 'sparkcv_diff_attrs' });
  assert.equal(diffChecklist?.availability, 'N/A');
  assert.equal(diffChecklist?.pricePoint, 'N/A');
  assert.equal(diffChecklist?.brandCheck, 'YES / NO');

  assert.equal(buildSparkComment({ templateId: 'sparkcv_diff_products' }), 'Products are Different');
  assert.equal(buildSparkComment({ templateId: 'sparkcv_comp_404' }), 'Competitor 404 error');
  assert.equal(buildSparkNote({ templateId: 'sparkcv_comp_404' }), 'Comp 404');
});

test('buildSparkExplanation genera Explanation / supporting comments automático para SparkCV y Cosmo', () => {
  assert.equal(
    buildSparkExplanation({ templateId: 'sparkcv_exact' }),
    'Checked Brand, Model, Color, Size, and Condition — all key attributes match the Walmart listing.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'sparkcv_exact', outOfStockOc: true }),
    'Checked Brand, Model, Color, Size, and Condition — all key attributes match the Walmart listing. Competitor listing is out of stock.',
  );
  assert.equal(
    buildSparkExplanation({
      templateId: 'sparkcv_diff_attrs',
      attributes: [{ attr: 'Condition', wm: 'New', oc: 'Open box' }],
      outOfStockWm: true,
    }),
    'Checked Condition (WM: New vs OC: Open box) — attributes do not match Walmart listing. Walmart listing is out of stock.',
  );
  assert.equal(
    buildSparkExplanation({
      templateId: 'sparkcv_not_available',
      extraDetail: 'Only open box listing found',
    }),
    'Searched competitor site and Google — exact Walmart product was not found on competitor. Only open box listing found.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'sparkcv_diff_model' }),
    'Searched competitor site and Google — exact Walmart product was not found; only a different model is available on competitor.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'sparkcv_diff_size' }),
    'Searched competitor site and Google — exact Walmart product was not found; only a different size is available on competitor.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'sparkcv_diff_color_count' }),
    'Searched competitor site and Google — exact Walmart product was not found; only a different color/count is available on competitor.',
  );
  assert.equal(
    buildSparkExplanation({
      templateId: 'sparkcv_variant_available',
      attributes: [{ attr: 'Size', wm: 'M', oc: 'L' }],
    }),
    'Searched competitor site — exact Walmart product was not found; only a different variant is available: Size (WM: M vs OC: L).',
  );
  assert.ok(buildSparkExplanation({ templateId: 'sparkcv_ns_comp' }).includes('insufficient to confirm a match'));
  assert.ok(buildSparkExplanation({ templateId: 'sparkcv_comp_404' }).includes('404 error'));
  assert.ok(buildSparkExplanation({ templateId: 'sparkcv_comp_403' }).includes('403 error'));
  assert.ok(buildSparkExplanation({ templateId: 'sparkcv_wm_404' }).includes('Walmart reference page returned a 404'));
  assert.equal(
    buildSparkExplanation({ templateId: 'cosmo_exact' }),
    'Checked Brand, Model, Color, Size, and Condition — all key attributes match the Walmart listing.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'cosmo_not_found' }),
    'Searched competitor site and Google — exact Walmart product was not found on competitor.',
  );
  assert.equal(
    buildSparkExplanation({ templateId: 'cosmo_not_found_only' }),
    'Searched competitor site and Google — exact Walmart product was not found anywhere on competitor.',
  );
  assert.ok(buildSparkExplanation({ templateId: 'cosmo_comp_403' }).includes('403 error'));
  assert.equal(
    buildSparkExplanation({
      templateId: 'cosmo_no_match',
      attributes: [{ attr: 'Pack', wm: '1', oc: '2' }],
    }),
    'Checked Pack (WM: 1 vs OC: 2) — attributes do not match Walmart listing.',
  );

  assert.equal(buildSparkExplanation({ templateId: 'normal_exact' }), '');
  assert.equal(buildSparkExplanation({ templateId: 'nem_exact' }), '');
  assert.equal(buildSparkExplanation({ templateId: 'sparkcv_search_model' }), '');
  assert.equal(buildSparkExplanation({ templateId: 'cosmo_exp_match' }), '');
});

test('isObstructivePopupCandidate detecta pop-ups de cookies, ZIP y promos sin ocultar contenido principal', () => {
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'DIV',
      id: 'onetrust-banner-sdk',
      position: 'fixed',
      rect: { width: 1200, height: 140 },
      viewportW: 1280,
      viewportH: 720,
    }),
    true,
  );
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'DIV',
      role: 'dialog',
      ariaModal: true,
      textSnippet: 'Ingresa tu código postal (ZIP code) para ver disponibilidad en tu tienda',
      position: 'fixed',
      rect: { width: 420, height: 260 },
      viewportW: 1280,
      viewportH: 720,
    }),
    true,
  );
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'DIV',
      position: 'fixed',
      textSnippet: 'Usamos cookies para mejorar tu experiencia. Aceptar todas · Configurar privacidad',
      rect: { width: 1280, height: 90 },
      viewportW: 1280,
      viewportH: 720,
    }),
    true,
  );
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'DIV',
      id: '__fullcap_spark_comment_host__',
      position: 'fixed',
      rect: { width: 1280, height: 720 },
      viewportW: 1280,
      viewportH: 720,
    }),
    true,
  );
  // No debe ocultar contenido principal ni headers/navs
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'DIV',
      id: 'cookie-wrapper-accidental',
      containsMainContent: true,
      position: 'fixed',
      rect: { width: 1280, height: 720 },
      viewportW: 1280,
      viewportH: 720,
    }),
    false,
  );
  assert.equal(
    isObstructivePopupCandidate({
      tagName: 'HEADER',
      className: 'location-banner',
      position: 'fixed',
      rect: { width: 1280, height: 64 },
      viewportW: 1280,
      viewportH: 720,
    }),
    false,
  );
  const capSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  assert.ok(capSrc.includes('isObstructivePopupCandidate'));
  assert.ok(capSrc.includes('hideObstructivePopups'));
});

test('service-worker y popup conectan correctamente el comando insert-standard-comment', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');

  assert.ok(swSrc.includes('insert-standard-comment'));
  assert.ok(swSrc.includes('ensureCommentHelperInjected'));
  assert.ok(swSrc.includes('content/comment-helper.js'));
  assert.ok(swSrc.includes('MSG.OPEN_COMMENT_PANEL'));
  assert.ok(swSrc.includes('MSG.TOGGLE_COMMENT_PANEL'));

  assert.ok(popupHtml.includes('id="btnOpenCommentPanel"'));
  assert.ok(popupHtml.includes('id="commentShortcutBadge"'));
  assert.ok(popupJs.includes('btnOpenCommentPanel'));
  assert.ok(popupJs.includes('MSG.OPEN_COMMENT_PANEL'));
});

test('isSearchEngineUrl identifica Google, Bing, DuckDuckGo y Yahoo sin bloquear tiendas ni Docs', () => {
  assert.equal(isSearchEngineUrl('https://www.google.com/search?q=sony'), true);
  assert.equal(isSearchEngineUrl('https://www.google.com.mx/search?q=walmart'), true);
  assert.equal(isSearchEngineUrl('https://google.com.mx/search?q=tv&udm=28'), true);
  assert.equal(isSearchEngineUrl('https://shopping.google.com/product/123'), true);
  assert.equal(isSearchEngineUrl('https://www.bing.com/search?q=test'), true);
  assert.equal(isSearchEngineUrl('https://duckduckgo.com/?q=test'), true);
  assert.equal(isSearchEngineUrl('https://es.search.yahoo.com/search?p=tv'), true);

  assert.equal(isSearchEngineUrl('https://www.walmart.com.mx/ip/123'), false);
  assert.equal(isSearchEngineUrl('https://articulo.mercadolibre.com.mx/MLM-123'), false);
  assert.equal(isSearchEngineUrl('https://docs.google.com/document/d/123'), false);
  assert.equal(isSearchEngineUrl(''), false);
});

test('expander bloquea disparadores dentro o envolviendo enlaces navegables (estilo Google Shopping)', () => {
  const innerSpanInAnchor = isSafeAccordionCandidate({
    tagName: 'SPAN',
    role: 'button',
    text: 'Ver más',
    visible: true,
    hasNavigableAnchorAncestor: true,
    hasChevronIcon: true,
    width: 140,
    height: 36,
  });
  assert.equal(innerSpanInAnchor.expand, false);
  assert.equal(innerSpanInAnchor.reason, 'navigable-link');

  const divWrappingAnchor = isSafeAccordionCandidate({
    tagName: 'DIV',
    role: 'button',
    text: 'Ver todo',
    visible: true,
    hasNavigableAnchorDescendant: true,
    isClickableCard: true,
    width: 180,
    height: 40,
  });
  assert.equal(divWrappingAnchor.expand, false);
  assert.equal(divWrappingAnchor.reason, 'navigable-link');

  const tabWithAnchor = isSafeContentTab({
    tagName: 'DIV',
    role: 'tab',
    text: 'Shopping',
    visible: true,
    hasPanel: true,
    hasNavigableAnchorAncestor: true,
  });
  assert.equal(tabWithAnchor.expand, false);
  assert.equal(tabWithAnchor.reason, 'navigable-link');

  const expSrc = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  assert.ok(expSrc.includes('isSearchEngineUrl'));
  assert.ok(expSrc.includes('hasNavigableAnchorAncestor'));
  assert.ok(expSrc.includes('hasNavigableAnchorDescendant'));
  assert.ok(swSrc.includes('isSearchEngineUrl'));
});

test('opción de descarga automática tras capturar está desactivada por defecto y conectada en popup y preview', () => {
  assert.equal(DEFAULTS.autoDownloadAfterCapture, false);

  const popupHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'popup', 'popup.js'), 'utf8');
  const previewJs = fs.readFileSync(path.join(ROOT, 'preview', 'preview.js'), 'utf8');

  assert.ok(popupHtml.includes('id="optAutoDownloadCapture"'));
  assert.ok(!popupHtml.includes('id="optAutoDownloadCapture" type="checkbox" checked'));
  assert.ok(popupHtml.includes('<option value="pdf">'));
  assert.ok(popupJs.includes('optAutoDownloadCapture'));
  assert.ok(popupJs.includes('autoDownloadAfterCapture'));
  assert.ok(previewJs.includes('autoDownloadAfterCapture'));
  assert.ok(previewJs.includes('fullcap_autodl_'));
});

test('openCommentPanelInTab reinyecta comment-helper cuando otro helper devuelve undefined y comment-helper captura errores', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const commentHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'comment-helper.js'), 'utf8');

  const openFnMatch = swSrc.match(/async function openCommentPanelInTab\(tab\)\s*\{[\s\S]*?\n\}/);
  assert.ok(openFnMatch, 'Debe existir openCommentPanelInTab en service-worker.js');
  const openFn = openFnMatch[0];
  assert.ok(openFn.includes('{ frameId: 0 }'));
  assert.ok(openFn.includes('if (!res)'));
  assert.ok(openFn.includes('await ensureCommentHelperInjected(tab.id)'));
  assert.ok(openFn.includes('if (!res?.ok)'));

  const trFnMatch = swSrc.match(/async function getTabTranslationState\(tabId\)\s*\{[\s\S]*?\n\}/);
  assert.ok(trFnMatch, 'Debe existir getTabTranslationState en service-worker.js');
  assert.ok(trFnMatch[0].includes('if (!helperState && !detectedLang)'));

  const listenerIdx = commentHelperSrc.lastIndexOf('chrome.runtime.onMessage.addListener');
  assert.ok(listenerIdx >= 0);
  const listenerTail = commentHelperSrc.slice(listenerIdx);
  assert.ok(listenerTail.includes('try {') && listenerTail.includes('catch (err)'));
  assert.ok(listenerTail.includes('sendResponse({ ok: false, error: err?.message || String(err) })'));
});

test('expander protege filtros, refinamientos y facetas de tiendas (Soriana SFRA) sin romper acordeones de producto', () => {
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="refinement" i]'));
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="facet" i]'));
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="filter-bar" i]'));
  assert.ok(EXCLUDED_REGION_SELECTOR.includes('[class*="filtro" i]'));

  for (const label of [
    'Category',
    'Brand',
    'Price',
    'Filters',
    'Remove Filters',
    'Categoría',
    'Marca',
    'Precio',
    'Filtros',
    'Quitar filtros',
    'Sort by',
    'Ordenar por',
    'Brand (12)',
  ]) {
    assert.equal(isFilterTriggerText(label), true, `Debió detectar etiqueta de filtro: ${label}`);
  }

  for (const legit of [
    'Specifications',
    'Product details',
    'Article details',
    'Key features',
    'Description',
    'Características',
    'Garantía',
    'Shipping',
  ]) {
    assert.equal(isFilterTriggerText(legit), false, `No debió bloquear sección de producto: ${legit}`);
  }

  for (const hint of ['refinement-brand', 'filter-sidebar', 'facet-list', 'applied-filters', 'remove-filter']) {
    assert.equal(isFilterHintText(hint), true, `Debió detectar hint de filtro: ${hint}`);
  }
  for (const nonFilter of ['backdrop-filter', 'expand-collapse-section', 'product-details']) {
    assert.equal(isFilterHintText(nonFilter), false, `No debió marcar como filtro: ${nonFilter}`);
  }

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'Brand',
      ariaExpanded: 'false',
      width: 220,
      height: 40,
    }),
    { expand: false, reason: 'filter-control' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'AXE',
      hasDataHref: true,
      width: 140,
      height: 32,
    }),
    { expand: false, reason: 'filter-control' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'Opciones',
      ariaExpanded: 'false',
      hasFilterPanel: true,
      width: 200,
      height: 36,
    }),
    { expand: false, reason: 'filter-control' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'More',
      inFilterContainer: true,
      width: 120,
      height: 32,
    }),
    { expand: false, reason: 'filter-control' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'Más',
      hasFilterHint: isFilterHintText('refinement-brand'),
      width: 120,
      height: 32,
    }),
    { expand: false, reason: 'filter-control' },
  );

  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'LABEL',
      visible: true,
      text: 'AXE',
      isFormInputLabel: true,
      width: 160,
      height: 28,
    }),
    { expand: false, reason: 'filter-control' },
  );

  // Acordeones legítimos de producto y etiquetas CSS checkbox-hack "Show more" siguen expandiéndose
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'BUTTON',
      visible: true,
      text: 'Specifications',
      ariaExpanded: 'false',
      width: 280,
      height: 42,
    }),
    { expand: true, reason: 'aria-expanded' },
  );
  assert.deepEqual(
    isSafeAccordionCandidate({
      tagName: 'LABEL',
      visible: true,
      text: 'Show more',
      isFormInputLabel: true,
      width: 120,
      height: 30,
    }),
    { expand: true, reason: 'show-more' },
  );

  const sharedExp = fs.readFileSync(path.join(ROOT, 'shared', 'expander.js'), 'utf8');
  const helperExp = fs.readFileSync(path.join(ROOT, 'content', 'expander-helper.js'), 'utf8');
  for (const sym of ['isFilterTriggerText', 'isFilterHintText', 'hasDataHref']) {
    assert.ok(sharedExp.includes(sym), `shared/expander.js debe incluir ${sym}`);
    assert.ok(helperExp.includes(sym), `content/expander-helper.js debe incluir ${sym}`);
  }
  assert.ok(helperExp.includes('isInFilterContainer'));
  assert.ok(helperExp.includes('isFilterPanelElement'));
});

test('traductor usa sl=es cuando sourceLang está disponible, reintenta textos en español sin traducir y protege caché y DOM dinámico', async () => {
  const seenUrls = [];
  const cache = new Map();

  // Caso 1: Google recibe sl=es en vez de sl=auto y si devuelve frases españolas sin traducir, reintenta vía respaldo (Yandex)
  const resRetry = await translateStringsWithFetcher(
    ['Departments', 'Seguros y Servicios', 'Crédito Coppel', 'Tiendas', 'Pedidos y devoluciones'],
    'en',
    async (url, opts) => {
      seenUrls.push(String(url));
      if (String(url).includes('translate.googleapis.com')) {
        assert.ok(String(url).includes('sl=es'), `Debió enviar sl=es en Google URL: ${url}`);
        // Simular lote mixto donde Google traduce Departments pero devuelve el resto en español
        return {
          status: 200,
          ok: true,
          json: async () => [[
            ['Departments\nSeguros y Servicios\nCrédito Coppel\nTiendas\nPedidos y devoluciones', ''],
          ], null, 'es'],
        };
      }
      if (String(url).includes('translate.yandex.net')) {
        const params = new URLSearchParams(opts?.body || '');
        const texts = params.getAll('text');
        const map = {
          'Seguros y Servicios': 'Insurance and Services',
          'Crédito Coppel': 'Coppel Credit',
          Tiendas: 'Stores',
          'Pedidos y devoluciones': 'Orders and returns',
        };
        return {
          status: 200,
          ok: true,
          json: async () => ({
            code: 200,
            lang: 'es-en',
            text: texts.map((t) => map[t] || t),
          }),
        };
      }
      return { status: 500, ok: false, json: async () => ({}) };
    },
    { sourceLang: 'es-MX', cache, retryDelayMs: 1 },
  );

  assert.ok(seenUrls.some((u) => u.includes('translate.googleapis.com') && u.includes('sl=es')));
  assert.deepEqual(resRetry.translations, [
    'Departments',
    'Insurance and Services',
    'Coppel Credit',
    'Stores',
    'Orders and returns',
  ]);
  assert.equal(cache.get('en\u0000Seguros y Servicios'), 'Insurance and Services');

  // Caso 2: si ningún proveedor pudo traducir frases claramente españolas, NO envenena cache
  const unpoisonedCache = new Map();
  const resUnchanged = await translateStringsWithFetcher(
    ['Crédito Coppel', 'Tiendas'],
    'en',
    async (url, opts) => {
      if (String(url).includes('translate.googleapis.com')) {
        return {
          status: 200,
          ok: true,
          json: async () => [[['Crédito Coppel\nTiendas', '']], null, 'es'],
        };
      }
      return { status: 503, ok: false, json: async () => ({}) };
    },
    { sourceLang: 'es', cache: unpoisonedCache, retryDelayMs: 1 },
  );
  assert.deepEqual(resUnchanged.translations, ['Crédito Coppel', 'Tiendas']);
  assert.equal(unpoisonedCache.has('en\u0000Crédito Coppel'), false);
  assert.equal(unpoisonedCache.has('en\u0000Tiendas'), false);

  // Verificación estática en translator-helper.js y service-worker.js
  const trHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'translator-helper.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const hiddenFnMatch = trHelperSrc.match(/function isElementHiddenForTranslation[\s\S]*?\n  \}/);
  assert.ok(hiddenFnMatch, 'Debe existir isElementHiddenForTranslation');
  assert.equal(hiddenFnMatch[0].includes('aria-hidden'), false, 'No debe omitir aria-hidden visualmente visible');
  assert.ok(trHelperSrc.includes('shadowRoot'), 'Debe recorrer Shadow DOM abierto');
  assert.ok(trHelperSrc.includes('characterData: true'), 'Debe observar mutaciones characterData');
  assert.ok(trHelperSrc.includes('attemptedTargetLang'), 'Debe rastrear attemptedTargetLang separado de lastTranslated');
  assert.ok(trHelperSrc.includes('for (let i = 0; i < failedChunk.length; i += 50)'), 'Debe reintentar lotes fallidos en sub-lotes de 50');
  assert.ok(swSrc.includes('preDetectedLang'), 'translateTab debe enviar sourceLang pre-detectado');
});

test('plantillas Not Found estándar y dinámicas funcionan en Cosmo, Normal y SparkCV con Note N/A y paridad en comment-helper.js', () => {
  for (const [id, expected] of [
    ['cosmo_diff_model', 'Different Model Available On Competitor'],
    ['cosmo_diff_size', 'Different Size Available On Competitor'],
    ['cosmo_diff_color_count', 'Different Color & Count Available On Competitor'],
    ['normal_diff_model', 'Different Model Available On Competitor'],
    ['normal_diff_size', 'Different Size Available On Competitor'],
    ['normal_diff_color_count', 'Different Color & Count Available On Competitor'],
  ]) {
    assert.equal(buildSparkComment({ templateId: id }), expected);
    assert.equal(buildSparkNote({ templateId: id }), 'N/A');
  }

  for (const customId of ['cosmo_diff_custom', 'normal_diff_custom', 'sparkcv_diff_custom']) {
    assert.equal(
      buildSparkComment({
        templateId: customId,
        attributes: [
          { attr: 'Color', wm: '', oc: '' },
          { attr: 'Pack', wm: '', oc: '' },
        ],
      }),
      'Different Color & Pack Available On Competitor',
    );
    assert.equal(
      buildSparkComment({
        templateId: customId,
        attributes: [{ attr: 'Pack', wm: '1-pack', oc: '2-pack' }],
      }),
      'Different Pack Available On Competitor (WM: Pack is 1-pack, OC: Pack is 2-pack)',
    );
    assert.equal(buildSparkNote({ templateId: customId, attributes: [{ attr: 'Pack', wm: '1', oc: '2' }] }), 'N/A');
  }

  assert.match(buildSparkExplanation({ templateId: 'cosmo_diff_model' }), /only a different model is available/i);
  assert.match(buildSparkExplanation({ templateId: 'cosmo_diff_size' }), /only a different size is available/i);
  assert.match(buildSparkExplanation({ templateId: 'cosmo_diff_color_count' }), /only a different color\/count is available/i);
  assert.match(
    buildSparkExplanation({
      templateId: 'cosmo_diff_custom',
      attributes: [{ attr: 'Flavor', wm: '', oc: '' }],
    }),
    /only a different Flavor is available/i,
  );

  const helperSrc = fs.readFileSync(path.join(ROOT, 'content', 'comment-helper.js'), 'utf8');
  for (const id of [
    'normal_diff_model',
    'normal_diff_size',
    'normal_diff_color_count',
    'normal_diff_custom',
    'sparkcv_diff_custom',
    'cosmo_diff_model',
    'cosmo_diff_size',
    'cosmo_diff_color_count',
    'cosmo_diff_custom',
  ]) {
    assert.ok(helperSrc.includes(id), `content/comment-helper.js debe incluir ${id}`);
  }
  assert.ok(helperSrc.includes('notFoundDiffTemplate'));
});

test('computeTileContentBounds excluye scrollbar horizontal y vertical en DPR 1x, 1.25x y 2x sin invadir el cosido', () => {
  // Sin scrollbars
  const none = computeTileContentBounds({
    bitmapWidth: 1280,
    bitmapHeight: 800,
    viewportWidth: 1280,
    viewportHeight: 800,
    scrollbarCssWidth: 0,
    scrollbarCssHeight: 0,
  });
  assert.equal(none.scrollbarPx, 0);
  assert.equal(none.hScrollbarPx, 0);
  assert.equal(none.contentWidthPx, 1280);
  assert.equal(none.contentHeightPx, 800);
  assert.equal(none.contentViewportHeightCss, 800);

  // Solo vertical (17px) a 1x
  const vOnly = computeTileContentBounds({
    bitmapWidth: 1280,
    bitmapHeight: 800,
    viewportWidth: 1280,
    viewportHeight: 800,
    scrollbarCssWidth: 17,
    scrollbarCssHeight: 0,
  });
  assert.equal(vOnly.scrollbarPx, 17);
  assert.equal(vOnly.hScrollbarPx, 0);
  assert.equal(vOnly.contentWidthPx, 1263);
  assert.equal(vOnly.contentHeightPx, 800);

  // Solo horizontal (17px) a 1.25x DPR
  const hOnly = computeTileContentBounds({
    bitmapWidth: 1600,
    bitmapHeight: 1000,
    viewportWidth: 1280,
    viewportHeight: 800,
    scrollbarCssWidth: 0,
    scrollbarCssHeight: 17,
  });
  assert.equal(hOnly.scrollbarPx, 0);
  assert.equal(hOnly.hScrollbarPx, 21);
  assert.equal(hOnly.contentHeightPx, 979);
  assert.equal(hOnly.contentViewportHeightCss, 783);

  // Ambas scrollbars (17px vertical y 17px horizontal) a 2x DPR
  const both2x = computeTileContentBounds({
    bitmapWidth: 2560,
    bitmapHeight: 1600,
    viewportWidth: 1280,
    viewportHeight: 800,
    scrollbarCssWidth: 17,
    scrollbarCssHeight: 17,
  });
  assert.equal(both2x.scrollbarPx, 34);
  assert.equal(both2x.hScrollbarPx, 34);
  assert.equal(both2x.contentWidthPx, 2526);
  assert.equal(both2x.contentHeightPx, 1566);
  assert.equal(both2x.contentViewportWidthCss, 1263);
  assert.equal(both2x.contentViewportHeightCss, 783);

  // Simulación multi-tile con scrollbar horizontal residual de 17px (DPR 1x):
  // Cada paso de scroll usa contentViewportHeightCss (783) y ningún tile dibuja más allá de contentHeightPx (783).
  const b = computeTileContentBounds({
    bitmapWidth: 1280,
    bitmapHeight: 800,
    viewportWidth: 1280,
    viewportHeight: 800,
    scrollbarCssWidth: 17,
    scrollbarCssHeight: 17,
  });
  const tiles = [{ actualY: 0 }, { actualY: 783 }, { actualY: 1200 }];
  let prevCovered = 0;
  let totalRawH = b.contentHeightPx;
  for (const t of tiles) {
    const plan = computeTileDrawRect({
      actualY: t.actualY,
      prevCoveredBottom: prevCovered,
      viewportHeight: b.contentViewportHeightCss,
      tilePixelHeight: b.contentHeightPx,
      tileScaleY: b.tileScaleY,
    });
    assert.ok(
      plan.srcY + plan.srcH <= b.contentHeightPx,
      `Tile at ${t.actualY} excede contentHeightPx (${plan.srcY + plan.srcH} > ${b.contentHeightPx})`,
    );
    prevCovered = plan.newCoveredBottom;
    totalRawH = Math.max(totalRawH, plan.dstY + plan.srcH);
  }
  assert.equal(totalRawH, 1200 + 783);

  // Verificación estática de supresión y limpieza en capture-helper.js y preview.js
  const capHelperSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const previewSrc = fs.readFileSync(path.join(ROOT, 'preview', 'preview.js'), 'utf8');
  assert.ok(capHelperSrc.includes('html, body { overflow-x: clip !important; }'));
  assert.ok(capHelperSrc.includes('scrollbarCssHeight'));
  assert.ok(capHelperSrc.includes('savedDocOverflowX'));
  assert.ok(capHelperSrc.includes('savedBodyOverflowX'));
  assert.ok(previewSrc.includes('computeTileContentBounds'));
});

test('sampleMarginBackgroundColor identifica fondo oscuro de panel Google Lens ignorando tarjetas brillantes centrales', () => {
  const w = 120;
  const h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inCenterCard = x >= 15 && x < 105 && y >= 10 && y < 85;
      if (inCenterCard) {
        rgba[i] = 250;
        rgba[i + 1] = 80;
        rgba[i + 2] = 60;
      } else {
        rgba[i] = 31;
        rgba[i + 1] = 31;
        rgba[i + 2] = 31;
      }
      rgba[i + 3] = 255;
    }
  }
  const res = sampleMarginBackgroundColor(rgba, w, h);
  assert.equal(res.r, 31);
  assert.equal(res.g, 31);
  assert.equal(res.b, 31);
  assert.equal(res.css, 'rgb(31, 31, 31)');
});

test('findSplitViewPartnerTab filtra pestañas sin vista dividida y URLs restringidas', () => {
  assert.equal(findSplitViewPartnerTab({ id: 1, splitViewId: -1 }, [{ id: 2, splitViewId: -1, url: 'https://example.com' }]), null);
  assert.equal(findSplitViewPartnerTab({ id: 1 }, [{ id: 2, splitViewId: 5, url: 'https://example.com' }]), null);

  // Ignora partner chrome-untrusted:// o chrome://
  assert.equal(
    findSplitViewPartnerTab(
      { id: 1, splitViewId: 42, url: 'https://walmart.com' },
      [
        { id: 1, splitViewId: 42, url: 'https://walmart.com' },
        { id: 2, splitViewId: 42, url: 'chrome-untrusted://lens-overlay/' },
      ],
    ),
    null,
  );

  // Devuelve pestaña web válida emparejada en Split View
  const partner = findSplitViewPartnerTab(
    { id: 1, splitViewId: 42, url: 'https://walmart.com' },
    [
      { id: 1, splitViewId: 42, url: 'https://walmart.com' },
      { id: 3, splitViewId: 42, url: 'https://www.google.com/search?udm=26' },
      { id: 4, splitViewId: -1, url: 'https://other.com' },
    ],
  );
  assert.equal(partner?.id, 3);
});

test('computeSplitCompositeLayout compone ambos paneles sin traslapes, rellena el más corto y soporta cropToWindow y límites', () => {
  const layout = computeSplitCompositeLayout({
    screenW: 1920,
    screenH: 1080,
    primary: { vpRect: { x: 964, y: 120, width: 948, height: 912 }, pageH: 5400, scrollbarPx: 17 },
    partner: { vpRect: { x: 8, y: 120, width: 948, height: 912 }, pageH: 2200, scrollbarPx: 17 },
    includeHudbar: true,
    includeTaskbar: true,
    cropToWindow: false,
  });
  assert.ok(layout);
  assert.equal(layout.hudHeight, 120);
  assert.equal(layout.taskbarHeight, 48);
  assert.equal(layout.compositeMiddleH, 5400);
  assert.equal(layout.partner.bottomFillH, 3200);
  assert.equal(layout.primary.bottomFillH, 0);
  assert.equal(layout.outW, 1920);
  assert.equal(layout.outH, 120 + 5400 + 48);
  // Tiras no traslapadas: margen izquierdo (0..8), separador central (956..964), margen derecho (1912..1920)
  assert.deepEqual(
    layout.marginStrips.map((s) => [s.srcX, s.width, s.borderSide]),
    [
      [0, 8, 'right'],
      [956, 8, 'both'],
      [1912, 8, 'left'],
    ],
  );

  // cropToWindow recorta exactamente a la unión [8..1912]
  const cropped = computeSplitCompositeLayout({
    screenW: 1920,
    screenH: 1080,
    primary: { vpRect: { x: 964, y: 120, width: 948, height: 912 }, pageH: 5400, scrollbarPx: 0 },
    partner: { vpRect: { x: 8, y: 120, width: 948, height: 912 }, pageH: 2200, scrollbarPx: 0 },
    cropToWindow: true,
  });
  assert.equal(cropped.outW, 1904);
  assert.equal(cropped.cropX, 8);
  assert.equal(cropped.partner.drawX, 0);
  assert.equal(cropped.primary.drawX, 956);
  assert.deepEqual(cropped.marginStrips.map((s) => [s.srcX, s.drawX, s.width]), [[956, 948, 8]]);

  // Si hay traslape horizontal >= 8px devuelve null para caer seguro a modo 1 panel
  assert.equal(
    computeSplitCompositeLayout({
      screenW: 1920,
      screenH: 1080,
      primary: { vpRect: { x: 500, y: 120, width: 800, height: 800 }, pageH: 2000 },
      partner: { vpRect: { x: 100, y: 120, width: 500, height: 800 }, pageH: 2000 },
    }),
    null,
  );

  // Respeta maxHeight reescalando uniformemente
  const scaled = computeSplitCompositeLayout({
    screenW: 1920,
    screenH: 1080,
    primary: { vpRect: { x: 964, y: 120, width: 948, height: 912 }, pageH: 40000 },
    partner: { vpRect: { x: 8, y: 120, width: 948, height: 912 }, pageH: 3000 },
    maxHeight: 32000,
  });
  assert.equal(scaled.wasDownscaled, true);
  assert.ok(scaled.outH <= 32000);

  // Verificación estática en preview.js: drawVerticalMargin no estira el panel medio y usa nuevos helpers
  const previewSrc = fs.readFileSync(path.join(ROOT, 'preview', 'preview.js'), 'utf8');
  const marginFnMatch = previewSrc.match(/function drawVerticalMargin[\s\S]*?\n\}/);
  assert.ok(marginFnMatch, 'Debe existir drawVerticalMargin');
  assert.equal(marginFnMatch[0].includes('midSrcH'), false);
  assert.equal(marginFnMatch[0].includes('midDstH'), false);
  assert.ok(marginFnMatch[0].includes('sampleCanvasRegionBackground'));
  assert.ok(previewSrc.includes('sampleMarginBackgroundColor'));
  assert.ok(previewSrc.includes('computeSplitCompositeLayout'));
});

test('modo semimanual (Alt+Shift+L): manifest, constantes, detectSidePanelScrollDelta y wiring completo', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.commands['capture-semi-manual-side']?.suggested_key?.default, 'Alt+Shift+L');
  assert.equal(CAPTURE_MODES.SEMI_MANUAL_SIDE, 'semi_manual_side');
  assert.equal(MSG.SEMI_MANUAL_START_SESSION, 'SEMI_MANUAL_START_SESSION');
  assert.equal(MSG.SEMI_MANUAL_SNAP, 'SEMI_MANUAL_SNAP');
  assert.equal(MSG.SEMI_MANUAL_FINISH, 'SEMI_MANUAL_FINISH');
  assert.equal(MSG.SEMI_MANUAL_CANCEL, 'SEMI_MANUAL_CANCEL');
  assert.equal(MSG.SEMI_MANUAL_STATUS, 'SEMI_MANUAL_STATUS');
  assert.equal(MSG.SEMI_MANUAL_UPDATE_HUD, 'SEMI_MANUAL_UPDATE_HUD');
  assert.equal(MSG.BRIDGE_STOP_STREAM, 'BRIDGE_STOP_STREAM');

  // Construir buffer sintético de Google Lens 400x700 (70px header fijo, 65px footer fijo, tarjetas texturizadas)
  const W = 400;
  const H = 700;
  const topH = 70;
  const botH = 65;

  const paintLensFrame = (scrollOffset, sbPos) => {
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let r = 31;
        let g = 31;
        let b = 31;

        if (y < topH) {
          r = 43;
          g = 43;
          b = 43;
          if (y >= 20 && y <= 45 && x >= 24 && x <= 140) {
            r = 220;
            g = 220;
            b = 220;
          }
        } else if (y >= H - botH) {
          r = 24;
          g = 24;
          b = 27;
          if (y >= H - 44 && y <= H - 16 && x >= 20 && x <= 320) {
            r = 56;
            g = 189;
            b = 248;
          }
        } else if (x >= W - 14) {
          // Barra scrollbar móvil a la derecha (debe ignorarse en detección)
          const inThumb = y >= sbPos && y < sbPos + 90;
          r = inThumb ? 140 : 40;
          g = inThumb ? 140 : 40;
          b = inThumb ? 140 : 40;
        } else {
          // Contenido desplazable: tarjetas únicas dependientes de contentY
          const cy = y - topH + scrollOffset;
          const cardIdx = Math.floor(cy / 120);
          const localY = cy % 120;
          if (localY >= 12 && localY < 104 && x >= 20 && x < 360) {
            const seed = (cardIdx * 73 + Math.floor(x / 18) * 19 + Math.floor(localY / 10) * 11) & 255;
            r = (80 + seed * 3 + cardIdx * 41) % 245;
            g = (40 + ((cy * 5) % 170) + x % 50) % 245;
            b = (190 - ((cardIdx * 29 + seed) % 160)) % 245;
          }
        }
        rgba[i] = r;
        rgba[i + 1] = g;
        rgba[i + 2] = b;
        rgba[i + 3] = 255;
      }
    }
    return rgba;
  };

  const frame0 = paintLensFrame(0, 80);
  const frameIdentical = paintLensFrame(0, 80);
  const resIdentical = detectSidePanelScrollDelta(frame0, frameIdentical, W, H);
  assert.equal(resIdentical.status, 'identical');
  assert.equal(resIdentical.deltaY, 0);
  assert.equal(resIdentical.newSliceH, 0);

  // Scroll de 260px con scrollbar móvil
  const frame1 = paintLensFrame(260, 220);
  const resMatched = detectSidePanelScrollDelta(frame0, frame1, W, H);
  assert.equal(resMatched.status, 'matched');
  assert.equal(resMatched.staticTopH, topH);
  assert.equal(resMatched.staticBotH, botH);
  assert.ok(Math.abs(resMatched.deltaY - 260) <= 1, `deltaY esperado ~260, got ${resMatched.deltaY}`);
  assert.equal(resMatched.newSliceH, resMatched.deltaY);

  // Salto sin traslape (> scrollH)
  const frameJump = paintLensFrame(1200, 480);
  const resJump = detectSidePanelScrollDelta(frame0, frameJump, W, H);
  assert.equal(resJump.status, 'no_overlap');
  assert.equal(resJump.newSliceH, H - resJump.staticTopH - resJump.staticBotH);
  assert.ok(resJump.newSliceH >= H - topH - botH - 20);

  // Verificación estática de integración en popup, service-worker, capture-helper, db y preview
  const swSrc = fs.readFileSync(path.join(ROOT, 'background', 'service-worker.js'), 'utf8');
  const capSrc = fs.readFileSync(path.join(ROOT, 'content', 'capture-helper.js'), 'utf8');
  const prevSrc = fs.readFileSync(path.join(ROOT, 'preview', 'preview.js'), 'utf8');
  const popHtml = fs.readFileSync(path.join(ROOT, 'popup', 'popup.html'), 'utf8');
  assert.ok(swSrc.includes('capture-semi-manual-side'));
  assert.ok(swSrc.includes('startSemiManualSession'));
  assert.ok(capSrc.includes('__fullcap_semimanual_hud__'));
  assert.ok(prevSrc.includes('stitchSideFramesToCanvas'));
  assert.ok(popHtml.includes('id="btnSemiManualSide"'));
  assert.ok(popHtml.includes('id="semiManualActiveBox"'));
});
