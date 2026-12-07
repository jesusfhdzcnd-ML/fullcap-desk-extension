/**
 * Lógica de la vista previa interactiva:
 * - Lee los Blobs de IndexedDB
 * - Cose los tiles desplazables en un único lienzo de página completa (incluyendo contenedores SPA y scrollbar limpia)
 * - Ejecuta la alineación en 3 etapas sobre screenFrame
 * - Compone en vivo Hudbar + Página completa + Márgenes no distorsionados + Barra de tareas
 * - Exporta a PNG, JPG, WebP, PDF y portapapeles
 */

import { CAPTURE_MODES, DEFAULTS, LIMITS } from '../shared/constants.js';
import { getCapture } from '../shared/db.js';
import {
  computeCompositeLayout,
  computeTileContentBounds,
  computeTileDrawRect,
  estimateViewportRect,
  findViewportInScreen,
} from '../shared/geometry.js';
import { buildSinglePagePdfFromJpeg } from '../shared/pdf-exporter.js';

const params = new URLSearchParams(location.search);
const captureId = params.get('id') || '';

const pageTitleEl = document.getElementById('pageTitle');
const metaInfoEl = document.getElementById('metaInfo');
const bannerAreaEl = document.getElementById('bannerArea');
const loadingBoxEl = document.getElementById('loadingBox');
const canvasWrapEl = document.getElementById('canvasWrap');
const previewCanvas = document.getElementById('previewCanvas');
const stageEl = document.getElementById('stage');
const toastEl = document.getElementById('toast');

const layerControlsEl = document.getElementById('layerControls');
const seamControlsEl = document.getElementById('seamControls');
const chkHudbar = document.getElementById('chkHudbar');
const chkTaskbar = document.getElementById('chkTaskbar');
const chkCropWindow = document.getElementById('chkCropWindow');
const rngTopAdjust = document.getElementById('rngTopAdjust');
const rngBottomAdjust = document.getElementById('rngBottomAdjust');
const lblTopAdjust = document.getElementById('lblTopAdjust');
const lblBottomAdjust = document.getElementById('lblBottomAdjust');
const btnResetSeam = document.getElementById('btnResetSeam');

const btnZoomOut = document.getElementById('btnZoomOut');
const btnZoomIn = document.getElementById('btnZoomIn');
const btnZoomFit = document.getElementById('btnZoomFit');
const btnZoom100 = document.getElementById('btnZoom100');
const lblZoom = document.getElementById('lblZoom');

const btnDownloadPng = document.getElementById('btnDownloadPng');
const btnDownloadJpg = document.getElementById('btnDownloadJpg');
const btnDownloadWebp = document.getElementById('btnDownloadWebp');
const btnDownloadPdf = document.getElementById('btnDownloadPdf');
const btnCopy = document.getElementById('btnCopy');

const appState = {
  meta: null,
  screenBitmap: null,
  pageCanvas: null,
  vpRect: null,
  alignment: null,
  scrollbarPx: 0,
  wasPreScaled: false,
  zoomMode: 'fit',
  zoomScale: 1,
  lastLayout: null,
};

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
}

function addBanner(text, kind = 'info') {
  bannerAreaEl.classList.remove('hidden');
  const div = document.createElement('div');
  div.className = `banner ${kind}`;
  div.textContent = text;
  bannerAreaEl.appendChild(div);
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function getRgbaPixels(canvasOrBitmap, targetW, targetH) {
  const w = targetW || canvasOrBitmap.width;
  const h = targetH || canvasOrBitmap.height;
  const temp = createCanvas(w, h);
  const ctx = temp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvasOrBitmap, 0, 0, canvasOrBitmap.width, canvasOrBitmap.height, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/**
 * Sintetiza una pista de barra de desplazamiento limpia para evitar barras duplicadas en cada tile.
 */
function paintCleanScrollbarStrip(ctx, sourceImg, srcTrackX, srcTrackY, srcTrackW, srcTrackH, dstX, dstTotalH, scaleY) {
  if (srcTrackW <= 0 || srcTrackH <= 16 || dstTotalH <= 0) return;
  const arrowH = Math.min(Math.max(8, Math.round(17 * scaleY)), Math.floor(srcTrackH / 4), Math.floor(dstTotalH / 3));
  const bandH = Math.max(4, Math.min(12, srcTrackH - arrowH * 2));
  const cleanSampleY = Math.max(
    srcTrackY + arrowH,
    srcTrackY + srcTrackH - arrowH - bandH - Math.round(6 * scaleY),
  );

  ctx.imageSmoothingEnabled = false;
  // Flecha superior
  ctx.drawImage(sourceImg, srcTrackX, srcTrackY, srcTrackW, arrowH, dstX, 0, srcTrackW, arrowH);
  // Pista intermedia uniforme
  const midDstH = Math.max(0, dstTotalH - arrowH * 2);
  if (midDstH > 0) {
    ctx.drawImage(sourceImg, srcTrackX, cleanSampleY, srcTrackW, bandH, dstX, arrowH, srcTrackW, midDstH);
  }
  // Flecha inferior
  ctx.drawImage(
    sourceImg,
    srcTrackX,
    srcTrackY + srcTrackH - arrowH,
    srcTrackW,
    arrowH,
    dstX,
    dstTotalH - arrowH,
    srcTrackW,
    arrowH,
  );
  ctx.imageSmoothingEnabled = true;
}

/**
 * Cose los tiles capturados en un único lienzo de página completa, manejando tanto scroll de documento
 * como contenedores internos de aplicaciones SPA y recorte exacto del último bloque.
 */
async function stitchTilesToPageCanvas(tiles, pageInfo) {
  if (!tiles || tiles.length === 0) return null;

  const firstBitmap = await createImageBitmap(tiles[0].blob);
  const vp0Canvas = createCanvas(firstBitmap.width, firstBitmap.height);
  vp0Canvas.getContext('2d').drawImage(firstBitmap, 0, 0);

  const bounds = computeTileContentBounds({
    bitmapWidth: firstBitmap.width,
    bitmapHeight: firstBitmap.height,
    viewportWidth: pageInfo?.viewportWidth || firstBitmap.width,
    viewportHeight: pageInfo?.viewportHeight || firstBitmap.height,
    scrollbarCssWidth: pageInfo?.scrollbarCssWidth || 0,
    scrollbarCssHeight: pageInfo?.scrollbarCssHeight || 0,
  });
  const {
    tileScaleX,
    tileScaleY,
    scrollbarPx,
    contentWidthPx: contentW,
    contentHeightPx: contentTileH,
    contentViewportHeightCss: contentVpH,
  } = bounds;
  const vpW = pageInfo?.viewportWidth || firstBitmap.width;
  const vpH = pageInfo?.viewportHeight || firstBitmap.height;

  let pageCanvas = null;
  let preScale = 1;

  if (pageInfo?.isContainerScroll) {
    const cTopPx = Math.max(0, Math.round((pageInfo.containerTopCss || 0) * tileScaleY));
    const cHeightCss = Math.max(1, pageInfo.containerClientHeightCss || pageInfo.scrollViewportHeight || vpH);
    const cHeightPx = Math.max(1, Math.min(contentTileH - cTopPx, Math.round(cHeightCss * tileScaleY)));
    const cBottomPx = Math.min(contentTileH, cTopPx + cHeightPx);
    const cHScrollPx = Math.max(0, Math.round((pageInfo.containerHScrollbarCss || 0) * tileScaleY));
    const footerStartPx = Math.min(contentTileH, cBottomPx + cHScrollPx);
    const footerH = Math.max(0, contentTileH - footerStartPx);

    const hasSideMargins =
      (pageInfo.containerLeftCss || 0) > 2 ||
      (pageInfo.containerLeftCss || 0) + (pageInfo.containerWidthCss || vpW) < vpW - 2;
    const cLeftPx = hasSideMargins
      ? Math.max(0, Math.round((pageInfo.containerLeftCss || 0) * tileScaleX))
      : 0;
    const cRightPx = hasSideMargins
      ? Math.min(
          firstBitmap.width,
          cLeftPx + Math.max(1, Math.round((pageInfo.containerWidthCss || vpW) * tileScaleX)),
        )
      : firstBitmap.width;
    const cSliceW = Math.max(1, cRightPx - cLeftPx);

    const drawPlans = [];
    let prevCovered = 0;
    let stitchedContainerH = cHeightPx;

    for (let i = 0; i < tiles.length; i++) {
      const plan = computeTileDrawRect({
        actualY: tiles[i].actualY,
        prevCoveredBottom: prevCovered,
        viewportHeight: cHeightCss,
        tilePixelHeight: cHeightPx,
        tileScaleY,
      });
      drawPlans.push(plan);
      prevCovered = plan.newCoveredBottom;
      stitchedContainerH = Math.max(stitchedContainerH, plan.dstY + plan.srcH);
    }

    const totalRawH = cTopPx + stitchedContainerH + footerH;
    preScale = totalRawH > LIMITS.MAX_CANVAS_HEIGHT ? LIMITS.MAX_CANVAS_HEIGHT / totalRawH : 1;
    pageCanvas = createCanvas(firstBitmap.width * preScale, totalRawH * preScale);
    const pCtx = pageCanvas.getContext('2d');
    pCtx.save();
    pCtx.scale(preScale, preScale);

    // Cabecera estática superior del contenedor SPA
    if (cTopPx > 0) {
      pCtx.drawImage(firstBitmap, 0, 0, firstBitmap.width, cTopPx, 0, 0, firstBitmap.width, cTopPx);
    }

    // Barras laterales estáticas de SPA (si el contenedor no ocupa todo el ancho)
    if (cLeftPx > 0) {
      drawVerticalMargin(pCtx, firstBitmap, 0, cLeftPx, cTopPx, cHeightPx, 0, cTopPx, stitchedContainerH);
    }
    if (cRightPx < firstBitmap.width) {
      drawVerticalMargin(
        pCtx,
        firstBitmap,
        cRightPx,
        firstBitmap.width - cRightPx,
        cTopPx,
        cHeightPx,
        cRightPx,
        cTopPx,
        stitchedContainerH,
      );
    }

    let lastBitmap = firstBitmap;
    for (let i = 0; i < tiles.length; i++) {
      const bmp = i === 0 ? firstBitmap : await createImageBitmap(tiles[i].blob);
      const plan = drawPlans[i];
      if (plan.srcH > 0) {
        pCtx.drawImage(
          bmp,
          cLeftPx,
          cTopPx + plan.srcY,
          cSliceW,
          plan.srcH,
          cLeftPx,
          cTopPx + plan.dstY,
          cSliceW,
          plan.srcH,
        );
      }
      if (i > 0 && i < tiles.length - 1) {
        bmp.close();
      } else if (i > 0) {
        lastBitmap = bmp;
      }
    }

    if (footerH > 0) {
      pCtx.drawImage(
        lastBitmap,
        0,
        footerStartPx,
        lastBitmap.width,
        footerH,
        0,
        cTopPx + stitchedContainerH,
        lastBitmap.width,
        footerH,
      );
    }
    if (lastBitmap !== firstBitmap) lastBitmap.close();
    pCtx.restore();
  } else {
    const drawPlans = [];
    let prevCovered = 0;
    let totalRawH = contentTileH;

    for (let i = 0; i < tiles.length; i++) {
      const plan = computeTileDrawRect({
        actualY: tiles[i].actualY,
        prevCoveredBottom: prevCovered,
        viewportHeight: contentVpH,
        tilePixelHeight: contentTileH,
        tileScaleY,
      });
      drawPlans.push(plan);
      prevCovered = plan.newCoveredBottom;
      totalRawH = Math.max(totalRawH, plan.dstY + plan.srcH);
    }

    preScale = totalRawH > LIMITS.MAX_CANVAS_HEIGHT ? LIMITS.MAX_CANVAS_HEIGHT / totalRawH : 1;
    pageCanvas = createCanvas(firstBitmap.width * preScale, totalRawH * preScale);
    const pCtx = pageCanvas.getContext('2d');
    pCtx.save();
    pCtx.scale(preScale, preScale);

    for (let i = 0; i < tiles.length; i++) {
      const bmp = i === 0 ? firstBitmap : await createImageBitmap(tiles[i].blob);
      const plan = drawPlans[i];
      if (plan.srcH > 0) {
        pCtx.drawImage(
          bmp,
          0,
          plan.srcY,
          contentW,
          plan.srcH,
          0,
          plan.dstY,
          contentW,
          plan.srcH,
        );
      }
      if (i > 0) bmp.close();
    }

    if (scrollbarPx > 0) {
      paintCleanScrollbarStrip(
        pCtx,
        firstBitmap,
        contentW,
        0,
        scrollbarPx,
        contentTileH,
        contentW,
        totalRawH,
        tileScaleY,
      );
    }
    pCtx.restore();
  }

  firstBitmap.close();

  return {
    pageCanvas,
    vp0Canvas,
    tileScaleX,
    tileScaleY,
    scrollbarPx: Math.round(scrollbarPx * preScale),
    wasPreScaled: preScale < 1,
  };
}

function drawVerticalMargin(ctx, screenBitmap, srcX, srcW, srcVpY, middleSrcH, dstX, dstY, dstH) {
  if (srcW <= 0 || middleSrcH <= 0 || dstH <= 0) return;

  if (dstH <= middleSrcH) {
    ctx.drawImage(screenBitmap, srcX, srcVpY, srcW, dstH, dstX, dstY, srcW, dstH);
    return;
  }

  const topSliceH = Math.floor(middleSrcH * 0.45);
  const botSliceH = Math.floor(middleSrcH * 0.35);
  const midSrcH = Math.max(1, middleSrcH - topSliceH - botSliceH);
  const midDstH = Math.max(0, dstH - topSliceH - botSliceH);

  ctx.drawImage(screenBitmap, srcX, srcVpY, srcW, topSliceH, dstX, dstY, srcW, topSliceH);
  if (midDstH > 0) {
    ctx.drawImage(
      screenBitmap,
      srcX,
      srcVpY + topSliceH,
      srcW,
      midSrcH,
      dstX,
      dstY + topSliceH,
      srcW,
      midDstH,
    );
  }
  ctx.drawImage(
    screenBitmap,
    srcX,
    srcVpY + topSliceH + midSrcH,
    srcW,
    botSliceH,
    dstX,
    dstY + topSliceH + midDstH,
    srcW,
    botSliceH,
  );
}

function applyCanvasZoom() {
  if (!previewCanvas.width || !previewCanvas.height) return;

  if (appState.zoomMode === 'fit') {
    const availW = Math.max(240, stageEl.clientWidth - 48);
    appState.zoomScale = Math.min(1, availW / previewCanvas.width);
  }

  const dispW = Math.max(1, Math.round(previewCanvas.width * appState.zoomScale));
  const dispH = Math.max(1, Math.round(previewCanvas.height * appState.zoomScale));
  previewCanvas.style.width = `${dispW}px`;
  previewCanvas.style.height = `${dispH}px`;
  lblZoom.textContent = appState.zoomMode === 'fit' ? 'Ajustar' : `${Math.round(appState.zoomScale * 100)}%`;
}

function renderComposite() {
  const { meta, screenBitmap, pageCanvas, vpRect, scrollbarPx } = appState;
  if (!pageCanvas) return;

  const topAdjustPx = Number(rngTopAdjust.value) || 0;
  const bottomAdjustPx = Number(rngBottomAdjust.value) || 0;
  lblTopAdjust.textContent = `${topAdjustPx > 0 ? '+' : ''}${topAdjustPx} px`;
  lblBottomAdjust.textContent = `${bottomAdjustPx > 0 ? '+' : ''}${bottomAdjustPx} px`;

  const ctx = previewCanvas.getContext('2d');

  if (!screenBitmap || !vpRect) {
    // Modo solo página completa
    const rawW = pageCanvas.width;
    const rawH = pageCanvas.height;
    const scaleH = rawH > LIMITS.MAX_CANVAS_HEIGHT ? LIMITS.MAX_CANVAS_HEIGHT / rawH : 1;
    const scaleP = rawW * rawH > LIMITS.MAX_CANVAS_PIXELS ? Math.sqrt(LIMITS.MAX_CANVAS_PIXELS / (rawW * rawH)) : 1;
    const scale = Math.min(1, scaleH, scaleP);

    const outW = scale < 1 ? Math.max(1, Math.floor(rawW * scale)) : rawW;
    let outH = scale < 1 ? Math.max(1, Math.floor(rawH * scale)) : rawH;
    if (outW * outH > LIMITS.MAX_CANVAS_PIXELS) {
      outH = Math.max(1, Math.floor(LIMITS.MAX_CANVAS_PIXELS / outW));
    }
    previewCanvas.width = outW;
    previewCanvas.height = outH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pageCanvas, 0, 0, rawW, rawH, 0, 0, previewCanvas.width, previewCanvas.height);
    appState.lastLayout = {
      outW: previewCanvas.width,
      outH: previewCanvas.height,
      wasDownscaled: scale < 1 || appState.wasPreScaled,
    };
    updateMetaText();
    applyCanvasZoom();
    return;
  }

  const includeHudbar = Boolean(chkHudbar.checked);
  const includeTaskbar = Boolean(chkTaskbar.checked);
  const cropToWindow = Boolean(chkCropWindow.checked);

  // Escalar altura de página proporcionalmente si pageCanvas difiere en ancho respecto a vpRect.width
  const pageToScreenRatio = vpRect.width / Math.max(1, pageCanvas.width);
  const scaledPageH = Math.max(1, Math.round(pageCanvas.height * pageToScreenRatio));

  const layout = computeCompositeLayout({
    screenW: screenBitmap.width,
    screenH: screenBitmap.height,
    vpRect,
    pageW: vpRect.width,
    pageH: scaledPageH,
    scrollbarPx: Math.round(scrollbarPx * pageToScreenRatio),
    includeHudbar,
    includeTaskbar,
    cropToWindow,
    topAdjustPx,
    bottomAdjustPx,
    maxHeight: LIMITS.MAX_CANVAS_HEIGHT,
    maxPixels: LIMITS.MAX_CANVAS_PIXELS,
  });

  previewCanvas.width = layout.outW;
  previewCanvas.height = layout.outH;
  ctx.clearRect(0, 0, layout.outW, layout.outH);
  ctx.save();
  ctx.scale(layout.outputScale, layout.outputScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Tira superior (hudbar + menú macOS)
  if (includeHudbar && layout.hudHeight > 0) {
    ctx.drawImage(
      screenBitmap,
      layout.cropX,
      0,
      layout.outRawW,
      layout.hudHeight,
      0,
      0,
      layout.outRawW,
      layout.hudHeight,
    );
  }

  // 2. Márgenes laterales sin distorsión
  if (!cropToWindow) {
    drawVerticalMargin(
      ctx,
      screenBitmap,
      layout.leftMargin.x,
      layout.leftMargin.width,
      layout.effVpY,
      layout.middleSrcH,
      0,
      layout.pageDrawY,
      scaledPageH,
    );
    drawVerticalMargin(
      ctx,
      screenBitmap,
      layout.rightMargin.x,
      layout.rightMargin.width,
      layout.effVpY,
      layout.middleSrcH,
      layout.rightMargin.x,
      layout.pageDrawY,
      scaledPageH,
    );
  }

  // 3. Página web completa (con pista de barra de desplazamiento limpia si aplica)
  const sbW = scrollbarPx > 0 ? Math.max(1, Math.round(scrollbarPx * pageToScreenRatio)) : 0;
  const sbSrcX = layout.effVpX + layout.effVpW - sbW;
  const useScreenScrollbar =
    scrollbarPx > 0 &&
    meta.mode === CAPTURE_MODES.FULL_DESK &&
    sbSrcX >= 0 &&
    sbSrcX + sbW <= screenBitmap.width &&
    layout.middleSrcH > 16;

  if (useScreenScrollbar) {
    ctx.drawImage(
      pageCanvas,
      0,
      0,
      pageCanvas.width - scrollbarPx,
      pageCanvas.height,
      layout.pageDrawX,
      layout.pageDrawY,
      layout.pageDrawW - sbW,
      scaledPageH,
    );
    ctx.save();
    ctx.translate(0, layout.pageDrawY);
    paintCleanScrollbarStrip(
      ctx,
      screenBitmap,
      sbSrcX,
      layout.effVpY,
      sbW,
      layout.middleSrcH,
      layout.pageDrawX + layout.pageDrawW - sbW,
      scaledPageH,
      vpRect.width / Math.max(1, meta.pageInfo?.viewportWidth || vpRect.width),
    );
    ctx.restore();
  } else {
    ctx.drawImage(
      pageCanvas,
      0,
      0,
      pageCanvas.width,
      pageCanvas.height,
      layout.pageDrawX,
      layout.pageDrawY,
      layout.pageDrawW,
      scaledPageH,
    );
  }

  // 4. Barra de tareas inferior (Windows / Dock macOS)
  if (includeTaskbar && layout.taskbarHeight > 0) {
    ctx.drawImage(
      screenBitmap,
      layout.cropX,
      layout.effBottomStartY,
      layout.outRawW,
      layout.taskbarHeight,
      0,
      layout.taskbarDrawY,
      layout.outRawW,
      layout.taskbarHeight,
    );
  }

  ctx.restore();
  appState.lastLayout = layout;
  updateMetaText();
  applyCanvasZoom();
}

function updateMetaText() {
  const { meta, alignment, lastLayout, wasPreScaled } = appState;
  const dims = `${previewCanvas.width} × ${previewCanvas.height} px`;
  const tilesTxt = meta?.tileCount ? `${meta.tileCount} bloques` : 'vista única';
  let alignTxt = 'solo página';
  if (alignment) {
    alignTxt =
      alignment.status === 'matched'
        ? `alineación exacta (MAD ${alignment.mad})`
        : alignment.status === 'mismatch'
          ? 'monitor no coincidente'
          : 'estimación geométrica';
  }
  const scaleTxt = lastLayout?.wasDownscaled || wasPreScaled ? ' · reescalada al límite seguro' : '';
  metaInfoEl.textContent = `${dims} · ${tilesTxt} · ${alignTxt}${scaleTxt}`;
}

function sanitizeFilename(title, ext) {
  const clean = (title || 'captura')
    .toLowerCase()
    .replace(/[^a-z0-9áéíóúñü_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');
  return `${clean || 'captura'}-${stamp}.${ext}`;
}

function createOpaqueCanvasCopy(sourceCanvas) {
  const c = createCanvas(sourceCanvas.width, sourceCanvas.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(sourceCanvas, 0, 0);
  return c;
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`No se pudo generar ${mime}`))),
      mime,
      quality,
    );
  });
}

async function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  let managedCleanup = false;
  try {
    if (chrome.downloads?.download) {
      let downloadId = null;
      let cleaned = false;
      let fallbackTimer = null;
      const completedBeforeResolve = new Set();

      const finishCleanup = () => {
        if (cleaned) return;
        cleaned = true;
        chrome.downloads.onChanged?.removeListener(onChanged);
        clearTimeout(fallbackTimer);
        URL.revokeObjectURL(url);
      };

      const onChanged = (delta) => {
        if (!delta) return;
        const st = delta.state?.current;
        if (st !== 'complete' && st !== 'interrupted') return;
        if (downloadId === null) {
          completedBeforeResolve.add(delta.id);
          return;
        }
        if (delta.id === downloadId) {
          finishCleanup();
        }
      };

      chrome.downloads.onChanged?.addListener(onChanged);
      fallbackTimer = setTimeout(finishCleanup, 60000);
      managedCleanup = true;

      try {
        downloadId = await chrome.downloads.download({ url, filename, saveAs: false });
        if (typeof downloadId !== 'number' || completedBeforeResolve.has(downloadId)) {
          finishCleanup();
        }
      } catch (err) {
        finishCleanup();
        throw err;
      }
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    showToast(`Descargado: ${filename}`);
  } finally {
    if (!managedCleanup) {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
}

async function exportImage(format) {
  if (!previewCanvas.width) return;
  const quality = appState.meta?.settings?.jpegQuality ?? DEFAULTS.jpegQuality;
  const title = appState.meta?.title;

  if (format === 'png') {
    const blob = await canvasToBlob(previewCanvas, 'image/png');
    await downloadBlob(blob, sanitizeFilename(title, 'png'));
  } else if (format === 'jpeg') {
    const opaque = createOpaqueCanvasCopy(previewCanvas);
    const blob = await canvasToBlob(opaque, 'image/jpeg', quality);
    await downloadBlob(blob, sanitizeFilename(title, 'jpg'));
  } else if (format === 'webp') {
    const blob = await canvasToBlob(previewCanvas, 'image/webp', quality);
    await downloadBlob(blob, sanitizeFilename(title, 'webp'));
  } else if (format === 'pdf') {
    const opaque = createOpaqueCanvasCopy(previewCanvas);
    const jpegBlob = await canvasToBlob(opaque, 'image/jpeg', 0.9);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const pdfBytes = buildSinglePagePdfFromJpeg(jpegBytes, opaque.width, opaque.height);
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    await downloadBlob(pdfBlob, sanitizeFilename(title, 'pdf'));
  }
}

async function copyToClipboard() {
  if (!previewCanvas.width) return;
  try {
    const blob = await canvasToBlob(previewCanvas, 'image/png');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showToast('Imagen copiada al portapapeles');
  } catch (err) {
    console.error('[FullCap Preview] Error copiando:', err);
    showToast('No se pudo copiar al portapapeles en este navegador');
  }
}

async function init() {
  if (!captureId) {
    loadingBoxEl.textContent = 'No se especificó ningún identificador de captura.';
    return;
  }

  const record = await getCapture(captureId);
  if (!record) {
    loadingBoxEl.textContent = 'La captura solicitada no existe o fue limpiada del historial.';
    return;
  }

  const { meta, tiles } = record;
  appState.meta = meta;
  pageTitleEl.textContent = meta.title || meta.url || 'Captura';

  const preferredFmt = meta.settings?.format || DEFAULTS.format;
  chkHudbar.checked = meta.settings?.includeHudbar ?? DEFAULTS.includeHudbar;
  chkTaskbar.checked = meta.settings?.includeTaskbar ?? DEFAULTS.includeTaskbar;
  chkCropWindow.checked = meta.settings?.cropToWindow ?? DEFAULTS.cropToWindow;
  document.querySelectorAll('.btn-export').forEach((btn) => {
    btn.classList.toggle('preferred', btn.dataset.fmt === preferredFmt);
  });

  if (meta.screenFrameBlob) {
    appState.screenBitmap = await createImageBitmap(meta.screenFrameBlob);
  }

  if (tiles.length > 0) {
    const stitched = await stitchTilesToPageCanvas(tiles, meta.pageInfo);
    appState.pageCanvas = stitched.pageCanvas;
    appState.scrollbarPx = stitched.scrollbarPx;
    appState.wasPreScaled = stitched.wasPreScaled;

    if (appState.screenBitmap) {
      const estimate = estimateViewportRect({
        screenW: appState.screenBitmap.width,
        screenH: appState.screenBitmap.height,
        viewportW: meta.pageInfo?.viewportWidth || stitched.vp0Canvas.width,
        viewportH: meta.pageInfo?.viewportHeight || stitched.vp0Canvas.height,
        tileW: stitched.vp0Canvas.width,
        tileH: stitched.vp0Canvas.height,
        tabZoom: meta.pageInfo?.viewportWidth ? meta.tabZoom : 1,
        win: meta.windowInfo,
        display: meta.displayInfo,
        metrics: meta.pageInfo?.metrics,
      });

      const screenRgba = getRgbaPixels(appState.screenBitmap);
      const vpRgba = getRgbaPixels(stitched.vp0Canvas, estimate.width, estimate.height);

      const aligned = findViewportInScreen({
        screenRgba,
        screenW: appState.screenBitmap.width,
        screenH: appState.screenBitmap.height,
        vpRgba,
        vpW: estimate.width,
        vpH: estimate.height,
        estimate,
        searchBounds: estimate.searchBounds,
      });

      appState.vpRect = {
        x: aligned.x,
        y: aligned.y,
        width: aligned.width,
        height: aligned.height,
      };
      appState.alignment = aligned;
    }
  } else if (appState.screenBitmap) {
    // Modo solo visible / página interna restringida
    const estimate = estimateViewportRect({
      screenW: appState.screenBitmap.width,
      screenH: appState.screenBitmap.height,
      viewportW: meta.pageInfo?.viewportWidth || Math.max(200, (meta.windowInfo?.width || 1200) - 16),
      viewportH: meta.pageInfo?.viewportHeight || Math.max(200, (meta.windowInfo?.height || 800) - 96),
      tabZoom: meta.pageInfo?.viewportWidth ? meta.tabZoom : 1,
      win: meta.windowInfo,
      display: meta.displayInfo,
      metrics: meta.pageInfo?.metrics,
    });

    appState.vpRect = {
      x: estimate.x,
      y: estimate.y,
      width: estimate.width,
      height: estimate.height,
    };
    appState.alignment = { status: 'fallback', mad: 0, method: 'visible-only' };

    const cropCanvas = createCanvas(estimate.width, estimate.height);
    cropCanvas
      .getContext('2d')
      .drawImage(
        appState.screenBitmap,
        estimate.x,
        estimate.y,
        estimate.width,
        estimate.height,
        0,
        0,
        estimate.width,
        estimate.height,
      );
    appState.pageCanvas = cropCanvas;
  }

  if (!appState.screenBitmap) {
    layerControlsEl.classList.add('disabled');
    seamControlsEl.classList.add('disabled');
  }

  if (meta.restrictedNotice) {
    addBanner(
      'Página interna del navegador (chrome:// / edge://): se capturó la vista visible completa junto con hudbar y barra de tareas.',
      'info',
    );
  }
  if (appState.alignment?.status === 'mismatch') {
    addBanner(
      'Aviso: la pantalla compartida no parece coincidir con el monitor de la pestaña capturada (p. ej. elegiste otro monitor o falta permiso de Grabación de pantalla en macOS). Se aplicó estimación geométrica.',
      'warn',
    );
  }
  if (meta.hitTileLimit) {
    addBanner(
      `La página es extremadamente larga y alcanzó el máximo de ${LIMITS.MAX_TILES} bloques de desplazamiento.`,
      'warn',
    );
  }

  loadingBoxEl.classList.add('hidden');
  canvasWrapEl.classList.remove('hidden');
  renderComposite();

  if (appState.lastLayout?.wasDownscaled || appState.wasPreScaled) {
    addBanner(
      `La imagen final fue reescalada uniformemente a ${previewCanvas.width}×${previewCanvas.height} px para respetar los límites de memoria del lienzo.`,
      'info',
    );
  }

  if (meta.settings?.autoDownloadAfterCapture) {
    const autoKey = `fullcap_autodl_${captureId}`;
    let alreadyDownloaded = false;
    try {
      alreadyDownloaded = sessionStorage.getItem(autoKey) === '1';
      if (!alreadyDownloaded) {
        sessionStorage.setItem(autoKey, '1');
      }
    } catch {
      // sessionStorage puede fallar en contextos restringidos
    }
    if (!alreadyDownloaded) {
      try {
        await exportImage(preferredFmt);
      } catch (err) {
        console.warn('[FullCap Preview] Error en descarga automática:', err);
        showToast('No se pudo completar la descarga automática');
      }
    }
  }
}

chkHudbar.addEventListener('change', renderComposite);
chkTaskbar.addEventListener('change', renderComposite);
chkCropWindow.addEventListener('change', renderComposite);
rngTopAdjust.addEventListener('input', renderComposite);
rngBottomAdjust.addEventListener('input', renderComposite);

btnResetSeam.addEventListener('click', () => {
  rngTopAdjust.value = '0';
  rngBottomAdjust.value = '0';
  renderComposite();
});

btnZoomFit.addEventListener('click', () => {
  appState.zoomMode = 'fit';
  applyCanvasZoom();
});

btnZoom100.addEventListener('click', () => {
  appState.zoomMode = 'custom';
  appState.zoomScale = 1;
  applyCanvasZoom();
});

btnZoomIn.addEventListener('click', () => {
  appState.zoomMode = 'custom';
  appState.zoomScale = Math.min(3, appState.zoomScale * 1.25);
  applyCanvasZoom();
});

btnZoomOut.addEventListener('click', () => {
  appState.zoomMode = 'custom';
  appState.zoomScale = Math.max(0.1, appState.zoomScale / 1.25);
  applyCanvasZoom();
});

window.addEventListener('resize', () => {
  if (appState.zoomMode === 'fit') applyCanvasZoom();
});

btnDownloadPng.addEventListener('click', () => exportImage('png'));
btnDownloadJpg.addEventListener('click', () => exportImage('jpeg'));
btnDownloadWebp.addEventListener('click', () => exportImage('webp'));
btnDownloadPdf.addEventListener('click', () => exportImage('pdf'));
btnCopy.addEventListener('click', copyToClipboard);

init().catch((err) => {
  console.error('[FullCap Preview]', err);
  loadingBoxEl.textContent = `Error al procesar la captura: ${err?.message || err}`;
});
