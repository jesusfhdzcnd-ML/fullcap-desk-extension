/**
 * Utilidades geométricas puras (sin dependencias de DOM ni APIs de navegador) para:
 * - Clasificación de URLs restringidas / seguras
 * - Emparejamiento ventana <-> monitor
 * - Cálculo de recorte de tiles al hacer scroll
 * - Alineación en 3 etapas (estimación geométrica, búsqueda por gradiente, respaldo por borde)
 * - Cálculo de composición final (hudbar + página completa + márgenes + barra de tareas)
 */

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-untrusted://',
  'edge://',
  'chrome-extension://',
  'extension://',
  'about:',
  'view-source:',
  'devtools://',
  'chrome-search://',
];

const RESTRICTED_HOSTS = [
  'chrome.google.com/webstore',
  'chromewebstore.google.com',
  'microsoftedge.microsoft.com/addons',
];

/**
 * Determina si una URL es interna o restringida por Chrome/Edge (no permite scripting ni scroll DOM).
 * @param {string | undefined | null} url
 * @returns {boolean}
 */
export function isRestrictedUrl(url) {
  if (!url || typeof url !== 'string') return true;
  const lower = url.toLowerCase();
  if (RESTRICTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }
  return RESTRICTED_HOSTS.some((host) => lower.includes(host));
}

/**
 * Determina si el contexto de la pestaña soporta getUserMedia() en content script sin ventana puente.
 * @param {string | undefined | null} url
 * @returns {boolean}
 */
export function isSecureForContentCapture(url) {
  if (!url || typeof url !== 'string' || isRestrictedUrl(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      return (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]'
      );
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Encuentra el monitor físico (`chrome.system.display`) donde reside la ventana del navegador.
 * @param {{ left?: number, top?: number, width?: number, height?: number } | null} win
 * @param {Array<{ id?: string, isPrimary?: boolean, bounds: { left: number, top: number, width: number, height: number } }>} displays
 */
export function findDisplayForWindow(win, displays) {
  if (!Array.isArray(displays) || displays.length === 0) return null;
  if (!win || typeof win.left !== 'number' || typeof win.top !== 'number') {
    return displays.find((d) => d.isPrimary) || displays[0];
  }

  const w = Math.max(1, win.width || 800);
  const h = Math.max(1, win.height || 600);
  const cx = win.left + w / 2;
  const cy = win.top + h / 2;

  for (const d of displays) {
    const b = d.bounds;
    if (cx >= b.left && cx < b.left + b.width && cy >= b.top && cy < b.top + b.height) {
      return d;
    }
  }

  let bestDisplay = null;
  let bestArea = -1;
  for (const d of displays) {
    const b = d.bounds;
    const ix = Math.max(0, Math.min(win.left + w, b.left + b.width) - Math.max(win.left, b.left));
    const iy = Math.max(0, Math.min(win.top + h, b.top + b.height) - Math.max(win.top, b.top));
    const area = ix * iy;
    if (area > bestArea) {
      bestArea = area;
      bestDisplay = d;
    }
  }
  if (bestArea > 0 && bestDisplay) return bestDisplay;

  return displays.find((d) => d.isPrimary) || displays[0];
}

/**
 * Calcula las coordenadas exactas de origen y destino al pegar un tile en el lienzo de página completa,
 * evitando duplicar solapamientos en el último scroll.
 * @param {object} params
 * @param {number} params.actualY - Posición Y CSS real después del scroll.
 * @param {number} params.prevCoveredBottom - Y CSS máxima ya cubierta por tiles anteriores.
 * @param {number} params.viewportHeight - Altura CSS del área visible desplazable.
 * @param {number} params.tilePixelHeight - Altura en píxeles reales del tile capturado.
 * @param {number} params.tileScaleY - Factor real píxeles / CSS vertical del tile.
 */
export function computeTileDrawRect({
  actualY,
  prevCoveredBottom,
  viewportHeight,
  tilePixelHeight,
  tileScaleY,
}) {
  if (prevCoveredBottom <= 0) {
    return {
      srcY: 0,
      srcH: tilePixelHeight,
      dstY: 0,
      newCoveredBottom: actualY + viewportHeight,
      overlapCss: 0,
    };
  }

  const overlapCss = Math.max(0, prevCoveredBottom - actualY);
  if (overlapCss >= viewportHeight) {
    return {
      srcY: tilePixelHeight,
      srcH: 0,
      dstY: Math.round(prevCoveredBottom * tileScaleY),
      newCoveredBottom: prevCoveredBottom,
      overlapCss,
    };
  }

  const srcY = Math.min(tilePixelHeight, Math.max(0, Math.round(overlapCss * tileScaleY)));
  const srcH = Math.max(0, tilePixelHeight - srcY);
  const dstY =
    actualY <= prevCoveredBottom
      ? Math.round(prevCoveredBottom * tileScaleY)
      : Math.round(actualY * tileScaleY);

  return {
    srcY,
    srcH,
    dstY,
    newCoveredBottom: actualY + viewportHeight,
    overlapCss,
  };
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Etapa 1: Estimación geométrica inicial del rectángulo del viewport dentro de `screenFrame`.
 * @param {object} params
 */
export function estimateViewportRect({
  screenW,
  screenH,
  viewportW,
  viewportH,
  tileW = 0,
  tileH = 0,
  tabZoom = 0,
  win,
  display,
  metrics,
}) {
  const dispBounds = display?.bounds || {
    left: 0,
    top: 0,
    width: screenW / (metrics?.devicePixelRatio || 1),
    height: screenH / (metrics?.devicePixelRatio || 1),
  };

  const scaleX = dispBounds.width > 0 ? screenW / dispBounds.width : metrics?.devicePixelRatio || 1;
  const scaleY = dispBounds.height > 0 ? screenH / dispBounds.height : scaleX;

  let zoom = 1;
  if (Number.isFinite(tabZoom) && tabZoom > 0.1 && tabZoom <= 5) {
    zoom = tabZoom;
  } else if (metrics?.devicePixelRatio > 0 && scaleX > 0) {
    zoom = metrics.devicePixelRatio / scaleX;
  } else if (tileW > 0 && viewportW > 0 && scaleX > 0) {
    zoom = tileW / (viewportW * scaleX);
  }
  if (!Number.isFinite(zoom) || zoom <= 0.1 || zoom > 5) {
    zoom = 1;
  }

  // window.innerWidth/innerHeight están en CSS px escalados por el zoom del navegador;
  // chrome.windows.get y chrome.system.display reportan DIPs del SO (sin zoom de página).
  const viewportWDip = viewportW * zoom;
  const viewportHDip = viewportH * zoom;

  const vpW = Math.min(screenW, Math.max(1, Math.round(viewportWDip * scaleX)));
  const vpH = Math.min(screenH, Math.max(1, Math.round(viewportHDip * scaleY)));

  const winLeftDip = win?.left ?? metrics?.screenX ?? dispBounds.left;
  const winTopDip = win?.top ?? metrics?.screenY ?? dispBounds.top;
  const winOuterWDip = win?.width ?? metrics?.outerWidth ?? viewportWDip;
  const winOuterHDip = win?.height ?? metrics?.outerHeight ?? viewportHDip + 96;

  const winLeftRel = winLeftDip - dispBounds.left;
  const winTopRel = winTopDip - dispBounds.top;

  const isMaximized =
    win?.state === 'maximized' ||
    win?.state === 'fullscreen' ||
    (winLeftRel < -2 && winOuterWDip > dispBounds.width + 4);

  const horizDiffDip = Math.max(0, winOuterWDip - viewportWDip);
  const leftChromeDip = horizDiffDip <= 24 ? horizDiffDip / 2 : 0;

  // En Windows maximizado, el borde invisible DWM (~8 DIPs) empuja top y suma altura abajo
  const bottomBorderDip = isMaximized && winTopRel < 0 ? Math.abs(winTopRel) : 0;
  const topChromeDip = Math.max(0, winOuterHDip - viewportHDip - bottomBorderDip);

  const estX = clamp(Math.round((winLeftRel + leftChromeDip) * scaleX), 0, Math.max(0, screenW - vpW));
  const estY = clamp(Math.round((winTopRel + topChromeDip) * scaleY), 0, Math.max(0, screenH - vpH));

  // Región de búsqueda plausible: cubre toda la ventana del navegador (+ margen) para soportar
  // Edge Vertical Tabs, Edge Sidebar, barra de marcadores o notificaciones superiores.
  const marginX = Math.round(24 * scaleX);
  const marginY = Math.round(32 * scaleY);
  const winLeftPx = Math.round(winLeftRel * scaleX);
  const winTopPx = Math.round(winTopRel * scaleY);
  const winRightPx = Math.round((winLeftRel + winOuterWDip) * scaleX);
  const winBottomPx = Math.round((winTopRel + winOuterHDip) * scaleY);

  const minX = clamp(Math.min(estX - marginX, winLeftPx - marginX), 0, Math.max(0, screenW - vpW));
  const maxX = clamp(Math.max(estX + marginX, winRightPx - vpW + marginX), minX, Math.max(0, screenW - vpW));
  const minY = clamp(Math.min(estY - marginY, winTopPx), 0, Math.max(0, screenH - vpH));
  const maxY = clamp(
    Math.max(estY + marginY, winBottomPx - vpH + marginY, winTopPx + Math.round(320 * scaleY)),
    minY,
    Math.max(0, screenH - vpH),
  );

  return {
    x: estX,
    y: estY,
    width: vpW,
    height: vpH,
    scaleX,
    scaleY,
    zoom,
    searchBounds: { minX, maxX, minY, maxY },
  };
}

/**
 * Calcula estadísticas de luminancia de `vpRgba` excluyendo la banda inferior central donde
 * Chromium dibuja la barra flotante "está compartiendo la pantalla".
 */
function computeViewportStats(vpRgba, vpW, vpH) {
  const stepX = Math.max(1, Math.floor(vpW / 40));
  const stepY = Math.max(1, Math.floor(vpH / 40));
  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 0; y < vpH; y += stepY) {
    const inBottomBand = vpH >= 80 && y >= vpH * 0.78;
    for (let x = 0; x < vpW; x += stepX) {
      if (inBottomBand && x >= vpW * 0.22 && x <= vpW * 0.78) continue;
      const idx = (y * vpW + x) * 4;
      const lum = 0.299 * vpRgba[idx] + 0.587 * vpRgba[idx + 1] + 0.114 * vpRgba[idx + 2];
      sum += lum;
      sumSq += lum * lum;
      count++;
    }
  }

  if (count === 0) return { mean: 0, stdDev: 0 };
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return { mean, stdDev: Math.sqrt(variance) };
}

/**
 * Selecciona hasta 8 parches espacialmente distribuidos con alto gradiente de bordes,
 * evitando estrictamente la zona inferior central de la barra flotante de Chromium.
 */
function selectHighGradientPatches(vpRgba, vpW, vpH) {
  const patchSize = Math.min(32, Math.floor(vpW / 4), Math.floor(vpH / 4));
  if (patchSize < 8) return [];

  const gridCols = 4;
  const gridRows = 3;
  const maxSafeY = vpH - patchSize;
  const maxSafeX = vpW - patchSize;
  const cellW = Math.max(patchSize, Math.floor(vpW / gridCols));
  const cellH = Math.max(patchSize, Math.floor(vpH / gridRows));

  const rowBuckets = Array.from({ length: gridRows }, () => []);

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const startX = Math.min(maxSafeX, gx * cellW);
      const startY = Math.min(maxSafeY, gy * cellH);
      const endX = Math.min(maxSafeX, (gx + 1) * cellW - patchSize);
      const endY = Math.min(maxSafeY, (gy + 1) * cellH - patchSize);
      const step = Math.max(4, Math.floor(patchSize / 2));

      let bestLocal = null;

      for (let py = startY; py <= endY; py += step) {
        for (let px = startX; px <= endX; px += step) {
          // Excluir banda inferior central ("está compartiendo su pantalla")
          if (
            vpH >= 80 &&
            px + patchSize > vpW * 0.20 &&
            px < vpW * 0.80 &&
            py + patchSize > vpH * 0.76
          ) {
            continue;
          }

          let energy = 0;
          for (let dy = 1; dy < patchSize - 1; dy += 2) {
            const rowOffset = (py + dy) * vpW;
            const nextRowOffset = (py + dy + 1) * vpW;
            for (let dx = 1; dx < patchSize - 1; dx += 2) {
              const i0 = (rowOffset + px + dx) * 4;
              const ir = i0 + 4;
              const id = (nextRowOffset + px + dx) * 4;
              energy +=
                Math.abs(vpRgba[i0] - vpRgba[ir]) +
                Math.abs(vpRgba[i0 + 1] - vpRgba[ir + 1]) +
                Math.abs(vpRgba[i0 + 2] - vpRgba[ir + 2]) +
                Math.abs(vpRgba[i0] - vpRgba[id]) +
                Math.abs(vpRgba[i0 + 1] - vpRgba[id + 1]) +
                Math.abs(vpRgba[i0 + 2] - vpRgba[id + 2]);
            }
          }

          if (!bestLocal || energy > bestLocal.energy) {
            bestLocal = { px, py, size: patchSize, energy };
          }
        }
      }

      if (bestLocal && bestLocal.energy > patchSize * patchSize * 2) {
        rowBuckets[gy].push(bestLocal);
      }
    }
    rowBuckets[gy].sort((a, b) => b.energy - a.energy);
  }

  // Distribuir parches por filas (centro -> abajo -> arriba) para que un banner animado superior
  // de alto contraste no acapare la mitad de los parches.
  const selected = [];
  const rowOrder = [1, 2, 0];
  let round = 0;
  while (selected.length < 8) {
    let addedInRound = false;
    for (const gy of rowOrder) {
      if (selected.length >= 8) break;
      const cand = rowBuckets[gy]?.[round];
      if (cand) {
        selected.push(cand);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return selected;
}

/**
 * Evalúa la media recortada (trimmed MAD) del mejor 60 % de parches RGB en una posición candidata (ox, oy).
 * Tolera banners animados, carruseles o píldoras flotantes que cambien entre screenFrame y tile0.
 */
function scorePatchesAt(screenRgba, screenW, vpRgba, vpW, patches, ox, oy, stride) {
  const patchMads = [];

  for (let p = 0; p < patches.length; p++) {
    const { px, py, size } = patches[p];
    const sxBase = ox + px;
    const syBase = oy + py;
    let pErr = 0;
    let pChannels = 0;

    for (let dy = 0; dy < size; dy += stride) {
      const vpRow = (py + dy) * vpW;
      const scRow = (syBase + dy) * screenW;
      for (let dx = 0; dx < size; dx += stride) {
        const vi = (vpRow + px + dx) * 4;
        const si = (scRow + sxBase + dx) * 4;
        pErr +=
          Math.abs(screenRgba[si] - vpRgba[vi]) +
          Math.abs(screenRgba[si + 1] - vpRgba[vi + 1]) +
          Math.abs(screenRgba[si + 2] - vpRgba[vi + 2]);
        pChannels += 3;
      }
    }

    if (pChannels > 0) {
      patchMads.push(pErr / pChannels);
    }
  }

  if (patchMads.length === 0) {
    return { mad: Infinity, channels: 0 };
  }

  patchMads.sort((a, b) => a - b);
  const keep = Math.max(1, Math.ceil(patchMads.length * 0.6));
  let sum = 0;
  for (let i = 0; i < keep; i++) {
    sum += patchMads[i];
  }
  return { mad: sum / keep, channels: keep };
}

/**
 * Etapa 3: Refinamiento por detección de borde horizontal barra-de-navegación -> página
 * cuando la página es uniforme / en blanco.
 */
function detectHorizontalBoundaryY(screenRgba, screenW, screenH, vpRgba, vpW, estX, estY, scaleY = 1) {
  const effScaleY = Math.max(1, scaleY || 1);
  const searchRadius = Math.round(50 * effScaleY);
  const minY = clamp(estY - searchRadius, 1, screenH - 2);
  const maxY = clamp(estY + searchRadius, minY, screenH - 2);
  const cols = 7;
  const colPositions = [];
  for (let c = 1; c <= cols; c++) {
    const relX = Math.floor((vpW * c) / (cols + 1));
    const sx = clamp(estX + relX, 0, screenW - 1);
    colPositions.push({ relX, sx });
  }

  let bestY = estY;
  let bestScore = -Infinity;

  for (let y = minY; y <= maxY; y++) {
    let edgeStrength = 0;
    let vpMatchError = 0;

    for (let c = 0; c < colPositions.length; c++) {
      const { relX, sx } = colPositions[c];
      const iCurr = (y * screenW + sx) * 4;
      const iPrev = ((y - 1) * screenW + sx) * 4;
      const iVp = relX * 4;

      edgeStrength +=
        Math.abs(screenRgba[iCurr] - screenRgba[iPrev]) +
        Math.abs(screenRgba[iCurr + 1] - screenRgba[iPrev + 1]) +
        Math.abs(screenRgba[iCurr + 2] - screenRgba[iPrev + 2]);

      vpMatchError +=
        Math.abs(screenRgba[iCurr] - vpRgba[iVp]) +
        Math.abs(screenRgba[iCurr + 1] - vpRgba[iVp + 1]) +
        Math.abs(screenRgba[iCurr + 2] - vpRgba[iVp + 2]);
    }

    const avgEdge = edgeStrength / (colPositions.length * 3);
    const avgVpDiff = vpMatchError / (colPositions.length * 3);
    const distPenalty = (Math.abs(y - estY) / effScaleY) * 0.15;
    const score = avgEdge - 0.8 * avgVpDiff - distPenalty;

    if (score > bestScore && avgEdge >= 6 && avgVpDiff <= 25) {
      bestScore = score;
      bestY = y;
    }
  }

  return bestY;
}

/**
 * Etapas 2 y 3: Localiza con precisión de 1px el viewport de la página dentro de `screenFrame`.
 * @param {object} params
 */
export function findViewportInScreen({
  screenRgba,
  screenW,
  screenH,
  vpRgba,
  vpW,
  vpH,
  estimate,
  searchBounds,
}) {
  const estX = clamp(estimate?.x ?? 0, 0, Math.max(0, screenW - vpW));
  const estY = clamp(estimate?.y ?? 0, 0, Math.max(0, screenH - vpH));

  if (screenW < vpW || screenH < vpH || vpW < 16 || vpH < 16) {
    return {
      x: estX,
      y: estY,
      width: Math.min(vpW, screenW),
      height: Math.min(vpH, screenH),
      method: 'estimate',
      confidence: 0.4,
      mad: 0,
      status: 'fallback',
    };
  }

  const bounds = searchBounds || estimate?.searchBounds || {
    minX: 0,
    maxX: Math.max(0, screenW - vpW),
    minY: 0,
    maxY: Math.max(0, screenH - vpH),
  };

  const minX = clamp(bounds.minX, 0, Math.max(0, screenW - vpW));
  const maxX = clamp(bounds.maxX, minX, Math.max(0, screenW - vpW));
  const minY = clamp(bounds.minY, 0, Math.max(0, screenH - vpH));
  const maxY = clamp(bounds.maxY, minY, Math.max(0, screenH - vpH));

  const { stdDev } = computeViewportStats(vpRgba, vpW, vpH);
  const patches = stdDev > 4 ? selectHighGradientPatches(vpRgba, vpW, vpH) : [];

  if (patches.length === 0) {
    const boundaryY = detectHorizontalBoundaryY(
    screenRgba,
    screenW,
    screenH,
    vpRgba,
    vpW,
    estX,
    estY,
    estimate?.scaleY || 1,
  );
    return {
      x: estX,
      y: clamp(boundaryY, 0, Math.max(0, screenH - vpH)),
      width: vpW,
      height: vpH,
      method: 'boundary',
      confidence: 0.65,
      mad: 0,
      status: 'fallback',
    };
  }

  // Búsqueda gruesa (paso 4px)
  const coarseStep = 4;
  const topCandidates = [];

  for (let y = minY; y <= maxY; y += coarseStep) {
    for (let x = minX; x <= maxX; x += coarseStep) {
      const res = scorePatchesAt(screenRgba, screenW, vpRgba, vpW, patches, x, y, 2);
      if (res.channels === 0) continue;
      const mad = res.mad;
      if (topCandidates.length < 4 || mad < topCandidates[topCandidates.length - 1].mad) {
        topCandidates.push({ x, y, mad });
        topCandidates.sort((a, b) => a.mad - b.mad);
        if (topCandidates.length > 4) {
          topCandidates.length = 4;
        }
      }
    }
  }

  // Asegurar que la estimación geométrica siempre entre en refinamiento fino
  topCandidates.push({ x: estX, y: estY, mad: Infinity });

  // Búsqueda fina (paso 1px) alrededor de los mejores candidatos
  let bestX = estX;
  let bestY = estY;
  let bestMAD = Infinity;
  const visited = new Set();

  for (const cand of topCandidates) {
    const fMinX = clamp(cand.x - 5, minX, maxX);
    const fMaxX = clamp(cand.x + 5, minX, maxX);
    const fMinY = clamp(cand.y - 5, minY, maxY);
    const fMaxY = clamp(cand.y + 5, minY, maxY);

    for (let y = fMinY; y <= fMaxY; y++) {
      for (let x = fMinX; x <= fMaxX; x++) {
        const key = y * 65536 + x;
        if (visited.has(key)) continue;
        visited.add(key);

        const res = scorePatchesAt(screenRgba, screenW, vpRgba, vpW, patches, x, y, 1);
        if (res.channels > 0 && res.mad < bestMAD) {
          bestMAD = res.mad;
          bestX = x;
          bestY = y;
        }
      }
    }
  }

  if (bestMAD < 14) {
    return {
      x: bestX,
      y: bestY,
      width: vpW,
      height: vpH,
      method: 'template',
      confidence: Number(Math.max(0.5, 1 - bestMAD / 20).toFixed(3)),
      mad: Number(bestMAD.toFixed(2)),
      status: 'matched',
    };
  }

  if (bestMAD > 35) {
    return {
      x: estX,
      y: estY,
      width: vpW,
      height: vpH,
      method: 'mismatch-fallback',
      confidence: 0,
      mad: Number(bestMAD.toFixed(2)),
      status: 'mismatch',
    };
  }

  const estScore = scorePatchesAt(screenRgba, screenW, vpRgba, vpW, patches, estX, estY, 1);
  const estMAD = estScore.channels > 0 ? estScore.mad : Infinity;

  if (bestMAD < estMAD * 0.85 && bestMAD <= 26) {
    return {
      x: bestX,
      y: bestY,
      width: vpW,
      height: vpH,
      method: 'template-soft',
      confidence: Number(Math.max(0.3, 1 - bestMAD / 30).toFixed(3)),
      mad: Number(bestMAD.toFixed(2)),
      status: 'matched',
    };
  }

  const boundaryY = detectHorizontalBoundaryY(
    screenRgba,
    screenW,
    screenH,
    vpRgba,
    vpW,
    estX,
    estY,
    estimate?.scaleY || 1,
  );
  return {
    x: estX,
    y: clamp(boundaryY, 0, Math.max(0, screenH - vpH)),
    width: vpW,
    height: vpH,
    method: 'boundary',
    confidence: 0.6,
    mad: Number(bestMAD.toFixed(2)),
    status: 'fallback',
  };
}

/**
 * Calcula los planos exactos de composición para combinar:
 * - Tira superior (hudbar / menú macOS)
 * - Página web completa desplazable (con barra de desplazamiento limpia)
 * - Márgenes laterales no distorsionados (Edge vertical tabs, sidebar, escritorio)
 * - Tira inferior (barra de tareas Windows / Dock macOS)
 */
export function computeCompositeLayout({
  screenW,
  screenH,
  vpRect,
  pageW,
  pageH,
  scrollbarPx = 0,
  includeHudbar = true,
  includeTaskbar = true,
  cropToWindow = false,
  topAdjustPx = 0,
  bottomAdjustPx = 0,
  maxHeight = 32000,
  maxPixels = 200_000_000,
}) {
  const effVpX = clamp(vpRect.x, 0, Math.max(0, screenW - 1));
  const effVpW = clamp(vpRect.width || pageW, 1, screenW - effVpX);
  const effVpY = clamp(vpRect.y + topAdjustPx, 0, screenH);
  const effBottomStartY = clamp(vpRect.y + vpRect.height + bottomAdjustPx, effVpY, screenH);

  const hudHeight = includeHudbar ? effVpY : 0;
  const taskbarHeight = includeTaskbar ? Math.max(0, screenH - effBottomStartY) : 0;

  const cropX = cropToWindow ? effVpX : 0;
  const outRawW = cropToWindow ? effVpW : screenW;
  const outRawH = Math.max(1, hudHeight + pageH + taskbarHeight);

  const scaleH = outRawH > maxHeight ? maxHeight / outRawH : 1;
  const scaleP = outRawW * outRawH > maxPixels ? Math.sqrt(maxPixels / (outRawW * outRawH)) : 1;
  const outputScale = Math.min(1, scaleH, scaleP);

  const outW = outputScale < 1 ? Math.max(1, Math.floor(outRawW * outputScale)) : outRawW;
  let outH = outputScale < 1 ? Math.max(1, Math.floor(outRawH * outputScale)) : outRawH;
  if (outW * outH > maxPixels) {
    outH = Math.max(1, Math.floor(maxPixels / outW));
  }

  const middleSrcH = Math.max(0, effBottomStartY - effVpY);
  const leftWidth = cropToWindow ? 0 : effVpX;
  const rightX = effVpX + effVpW;
  const rightWidth = cropToWindow ? 0 : Math.max(0, screenW - rightX);

  return {
    effVpX,
    effVpY,
    effVpW,
    effBottomStartY,
    middleSrcH,
    hudHeight,
    taskbarHeight,
    cropX,
    pageDrawX: cropToWindow ? 0 : effVpX,
    pageDrawY: hudHeight,
    pageDrawW: effVpW,
    pageDrawH: pageH,
    scrollbarPx: clamp(scrollbarPx, 0, Math.max(0, effVpW - 1)),
    leftMargin: { x: 0, width: leftWidth },
    rightMargin: { x: rightX, width: rightWidth },
    taskbarDrawY: hudHeight + pageH,
    outRawW,
    outRawH,
    outW,
    outH,
    outputScale,
    wasDownscaled: outputScale < 1,
  };
}

/**
 * Calcula las dimensiones útiles de cada tile excluyendo barras de desplazamiento vertical y horizontal.
 */
export function computeTileContentBounds({
  bitmapWidth,
  bitmapHeight,
  viewportWidth,
  viewportHeight,
  scrollbarCssWidth = 0,
  scrollbarCssHeight = 0,
}) {
  const safeBmpW = Math.max(1, Math.round(bitmapWidth || 1));
  const safeBmpH = Math.max(1, Math.round(bitmapHeight || 1));
  const safeVpW = Math.max(1, viewportWidth || safeBmpW);
  const safeVpH = Math.max(1, viewportHeight || safeBmpH);
  const tileScaleX = safeBmpW / safeVpW;
  const tileScaleY = safeBmpH / safeVpH;

  const safeCssW = Math.max(0, Number(scrollbarCssWidth) || 0);
  const safeCssH = Math.max(0, Number(scrollbarCssHeight) || 0);

  const scrollbarPx = Math.min(
    safeBmpW - 1,
    Math.max(0, Math.round(safeCssW * tileScaleX)),
  );
  const hScrollbarPx = Math.min(
    safeBmpH - 1,
    Math.max(0, Math.round(safeCssH * tileScaleY)),
  );

  return {
    tileScaleX,
    tileScaleY,
    scrollbarPx,
    hScrollbarPx,
    contentWidthPx: Math.max(1, safeBmpW - scrollbarPx),
    contentHeightPx: Math.max(1, safeBmpH - hScrollbarPx),
    contentViewportWidthCss: Math.max(1, safeVpW - safeCssW),
    contentViewportHeightCss: Math.max(1, safeVpH - safeCssH),
  };
}

/**
 * Muestrea el color de fondo dominante (moda cuantizada) de un margen o panel lateral
 * priorizando bordes y parte inferior para no contaminarse con tarjetas o imágenes centrales.
 */
export function sampleMarginBackgroundColor(rgba, imgW, imgH, { x = 0, y = 0, w = imgW, h = imgH } = {}) {
  const fallback = { r: 31, g: 31, b: 31, css: 'rgb(31, 31, 31)' };
  if (!rgba || !rgba.length || imgW <= 0 || imgH <= 0) return fallback;

  const sx = clamp(Math.floor(x || 0), 0, imgW - 1);
  const sy = clamp(Math.floor(y || 0), 0, imgH - 1);
  const sw = clamp(Math.floor(w ?? imgW), 0, imgW - sx);
  const sh = clamp(Math.floor(h ?? imgH), 0, imgH - sy);
  if (sw <= 0 || sh <= 0) return fallback;

  const edgePx = Math.min(6, Math.max(1, Math.floor(sw * 0.15)));
  const bottomStart = Math.max(0, sh - 8);
  const stepX = Math.max(1, Math.floor(sw / 48));
  const stepY = Math.max(1, Math.floor(sh / 64));

  const buckets = new Map();
  const recordPixel = (px, py) => {
    const idx = (py * imgW + px) * 4;
    if (idx + 3 >= rgba.length || rgba[idx + 3] < 20) return;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let entry = buckets.get(key);
    if (!entry) {
      entry = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
      buckets.set(key, entry);
    }
    entry.count++;
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
  };

  for (let dy = 0; dy < sh; dy += stepY) {
    const py = sy + dy;
    for (let dx = 0; dx < sw; dx++) {
      if (dx < edgePx || dx >= sw - edgePx || dy >= bottomStart) {
        recordPixel(sx + dx, py);
      } else if (dx === edgePx) {
        dx = Math.max(edgePx, sw - edgePx - 1);
      }
    }
  }

  // Asegurar muestreo fino de las últimas 8 filas horizontales completas
  for (let dy = bottomStart; dy < sh; dy += 2) {
    const py = sy + dy;
    for (let dx = 0; dx < sw; dx += stepX) {
      recordPixel(sx + dx, py);
    }
  }

  let best = null;
  for (const entry of buckets.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }
  if (!best || best.count === 0) return fallback;

  const r = clamp(Math.round(best.rSum / best.count), 0, 255);
  const g = clamp(Math.round(best.gSum / best.count), 0, 255);
  const b = clamp(Math.round(best.bSum / best.count), 0, 255);
  return { r, g, b, css: `rgb(${r}, ${g}, ${b})` };
}

/**
 * Encuentra la pestaña compañera en Chrome Vista Dividida (Split View) si es capturable.
 */
export function findSplitViewPartnerTab(activeTab, windowTabs, splitViewIdNone = -1) {
  if (
    !activeTab ||
    typeof activeTab.splitViewId !== 'number' ||
    activeTab.splitViewId === splitViewIdNone ||
    activeTab.splitViewId < 0
  ) {
    return null;
  }
  if (!Array.isArray(windowTabs)) return null;

  for (const t of windowTabs) {
    if (!t || t.id === activeTab.id) continue;
    if (t.splitViewId !== activeTab.splitViewId) continue;
    if (isRestrictedUrl(t.url)) continue;
    return t;
  }
  return null;
}

/**
 * Calcula la geometría de composición para capturar simultáneamente 2 paneles en Vista Dividida.
 * Devuelve null si los rectángulos se traslapan o no son válidos.
 */
export function computeSplitCompositeLayout({
  screenW,
  screenH,
  primary,
  partner,
  includeHudbar = true,
  includeTaskbar = true,
  cropToWindow = false,
  topAdjustPx = 0,
  bottomAdjustPx = 0,
  maxHeight = 32000,
  maxPixels = 200_000_000,
}) {
  if (!primary?.vpRect || !partner?.vpRect) return null;
  const r1 = primary.vpRect;
  const r2 = partner.vpRect;
  if (r1.width < 40 || r1.height < 40 || r2.width < 40 || r2.height < 40) return null;

  const clampRect = (r) => {
    const x = clamp(Math.round(r.x), 0, Math.max(0, screenW - 1));
    const y = clamp(Math.round(r.y), 0, Math.max(0, screenH - 1));
    const width = clamp(Math.round(r.width), 1, Math.max(1, screenW - x));
    const height = clamp(Math.round(r.height), 1, Math.max(1, screenH - y));
    return { x, y, width, height };
  };

  const p1 = clampRect(r1);
  const p2 = clampRect(r2);
  if (p1.width < 40 || p1.height < 40 || p2.width < 40 || p2.height < 40) return null;

  const overlapX = Math.min(p1.x + p1.width, p2.x + p2.width) - Math.max(p1.x, p2.x);
  if (overlapX >= 8) return null;

  const effVpY = clamp(Math.min(p1.y, p2.y) + topAdjustPx, 0, screenH);
  const effBottomStartY = clamp(
    Math.max(p1.y + p1.height, p2.y + p2.height) + bottomAdjustPx,
    effVpY,
    screenH,
  );
  const middleSrcH = Math.max(0, effBottomStartY - effVpY);

  const primaryPageH = Math.max(1, Math.round(primary.pageH || p1.height));
  const partnerPageH = Math.max(1, Math.round(partner.pageH || p2.height));
  const primaryTopPad = Math.max(0, p1.y - effVpY);
  const partnerTopPad = Math.max(0, p2.y - effVpY);
  const compositeMiddleH = Math.max(
    1,
    primaryTopPad + primaryPageH,
    partnerTopPad + partnerPageH,
  );

  const hudHeight = includeHudbar ? effVpY : 0;
  const taskbarHeight = includeTaskbar ? Math.max(0, screenH - effBottomStartY) : 0;

  const unionLeft = Math.min(p1.x, p2.x);
  const unionRight = Math.max(p1.x + p1.width, p2.x + p2.width);
  const cropX = cropToWindow ? unionLeft : 0;
  const cropRight = cropToWindow ? unionRight : screenW;
  const outRawW = Math.max(1, cropRight - cropX);
  const outRawH = Math.max(1, hudHeight + compositeMiddleH + taskbarHeight);

  const scaleH = outRawH > maxHeight ? maxHeight / outRawH : 1;
  const scaleP = outRawW * outRawH > maxPixels ? Math.sqrt(maxPixels / (outRawW * outRawH)) : 1;
  const outputScale = Math.min(1, scaleH, scaleP);

  const outW = outputScale < 1 ? Math.max(1, Math.floor(outRawW * outputScale)) : outRawW;
  let outH = outputScale < 1 ? Math.max(1, Math.floor(outRawH * outputScale)) : outRawH;
  if (outW * outH > maxPixels) {
    outH = Math.max(1, Math.floor(maxPixels / outW));
  }

  const ordered = [p1, p2].sort((a, b) => a.x - b.x);
  const leftPaneRect = ordered[0];
  const rightPaneRect = ordered[1];
  const rawStrips = [
    { srcX: 0, width: leftPaneRect.x, borderSide: 'right' },
    {
      srcX: leftPaneRect.x + leftPaneRect.width,
      width: Math.max(0, rightPaneRect.x - (leftPaneRect.x + leftPaneRect.width)),
      borderSide: 'both',
    },
    {
      srcX: rightPaneRect.x + rightPaneRect.width,
      width: Math.max(0, screenW - (rightPaneRect.x + rightPaneRect.width)),
      borderSide: 'left',
    },
  ];

  const marginStrips = [];
  for (const s of rawStrips) {
    const start = Math.max(cropX, s.srcX);
    const end = Math.min(cropRight, s.srcX + s.width);
    const w = end - start;
    if (w > 0) {
      marginStrips.push({
        srcX: start,
        drawX: start - cropX,
        width: w,
        borderSide: s.borderSide,
      });
    }
  }

  const buildPaneLayout = (vpRect, topPad, pageH, scrollbarPx) => ({
    vpRect,
    topPad,
    drawX: vpRect.x - cropX,
    drawY: hudHeight + topPad,
    drawW: vpRect.width,
    drawH: pageH,
    bottomFillY: hudHeight + topPad + pageH,
    bottomFillH: Math.max(0, compositeMiddleH - (topPad + pageH)),
    scrollbarPx: clamp(scrollbarPx || 0, 0, Math.max(0, vpRect.width - 1)),
  });

  return {
    effVpY,
    effBottomStartY,
    middleSrcH,
    hudHeight,
    taskbarHeight,
    cropX,
    compositeMiddleH,
    taskbarDrawY: hudHeight + compositeMiddleH,
    marginStrips,
    primary: buildPaneLayout(p1, primaryTopPad, primaryPageH, primary.scrollbarPx),
    partner: buildPaneLayout(p2, partnerTopPad, partnerPageH, partner.scrollbarPx),
    outRawW,
    outRawH,
    outW,
    outH,
    outputScale,
    wasDownscaled: outputScale < 1,
  };
}

/**
 * Detecta la cabecera fija, barra inferior fija y desplazamiento vertical (deltaY) entre dos tramos
 * consecutivos de un panel lateral desplazado semimanualmente (p. ej. Google Lens Side Panel).
 */
export function detectSidePanelScrollDelta(prevRgba, currRgba, width, height) {
  const safeW = Math.max(0, Math.floor(width || 0));
  const safeH = Math.max(0, Math.floor(height || 0));
  if (!prevRgba || !currRgba || safeW < 8 || safeH < 64) {
    return { status: 'identical', staticTopH: 0, staticBotH: 0, deltaY: 0, srcStartY: safeH, newSliceH: 0, mad: 0 };
  }

  const xStart = safeW > 24 ? 4 : 0;
  const xEnd = safeW > 60 ? safeW - 22 : safeW;
  const colStep = Math.max(1, Math.min(2, Math.floor((xEnd - xStart) / 32) || 1));

  const rowMad = (yA, yB) => {
    let diffSum = 0;
    let count = 0;
    const offA = yA * safeW;
    const offB = yB * safeW;
    for (let x = xStart; x < xEnd; x += colStep) {
      const ia = (offA + x) * 4;
      const ib = (offB + x) * 4;
      diffSum +=
        Math.abs(prevRgba[ia] - currRgba[ib]) +
        Math.abs(prevRgba[ia + 1] - currRgba[ib + 1]) +
        Math.abs(prevRgba[ia + 2] - currRgba[ib + 2]);
      count += 3;
    }
    return count > 0 ? diffSum / count : 0;
  };

  // Fase 1: detectar barra superior fija y barra inferior fija
  const maxTop = Math.floor(safeH * 0.35);
  const maxBot = Math.floor(safeH * 0.25);

  let staticTopH = 0;
  while (staticTopH < maxTop && rowMad(staticTopH, staticTopH) <= 3.0) {
    staticTopH++;
  }

  let staticBotH = 0;
  while (staticBotH < maxBot && rowMad(safeH - 1 - staticBotH, safeH - 1 - staticBotH) <= 3.0) {
    staticBotH++;
  }

  const scrollEndY = safeH - staticBotH;
  const scrollH = scrollEndY - staticTopH;
  if (scrollH < 48) {
    return {
      status: 'identical',
      staticTopH,
      staticBotH,
      deltaY: 0,
      srcStartY: scrollEndY,
      newSliceH: 0,
      mad: 0,
    };
  }

  // Comprobar si la región desplazable prácticamente no cambió
  let sameMadSum = 0;
  const sampleRows = 16;
  for (let i = 0; i < sampleRows; i++) {
    const sy = Math.min(scrollEndY - 1, staticTopH + Math.floor((i * (scrollH - 1)) / Math.max(1, sampleRows - 1)));
    sameMadSum += rowMad(sy, sy);
  }
  const sameAvgMad = sameMadSum / sampleRows;
  if (sameAvgMad <= 2.5) {
    return {
      status: 'identical',
      staticTopH,
      staticBotH,
      deltaY: 0,
      srcStartY: scrollEndY,
      newSliceH: 0,
      mad: sameAvgMad,
    };
  }

  // Fase 2: elegir banda con mayor gradiente en la mitad inferior de la región desplazable de prevRgba
  const bandH = clamp(Math.floor(scrollH * 0.22), 28, Math.min(110, Math.max(28, scrollH - 10)));
  const anchorMinY = staticTopH + Math.floor(scrollH * 0.35);
  const anchorMaxY = scrollEndY - bandH;

  let prevAnchorY = Math.max(staticTopH, anchorMinY);
  let bestEnergy = -1;

  for (let y = anchorMinY; y <= anchorMaxY; y += 4) {
    let energy = 0;
    for (let dy = 0; dy < bandH - 2; dy += 3) {
      const rOff = (y + dy) * safeW;
      const nOff = (y + dy + 2) * safeW;
      for (let x = xStart; x < xEnd - 2; x += 3) {
        const i0 = (rOff + x) * 4;
        const ir = i0 + 8;
        const id = (nOff + x) * 4;
        energy +=
          Math.abs(prevRgba[i0] - prevRgba[ir]) +
          Math.abs(prevRgba[i0 + 1] - prevRgba[ir + 1]) +
          Math.abs(prevRgba[i0 + 2] - prevRgba[ir + 2]) +
          Math.abs(prevRgba[i0] - prevRgba[id]) +
          Math.abs(prevRgba[i0 + 1] - prevRgba[id + 1]) +
          Math.abs(prevRgba[i0 + 2] - prevRgba[id + 2]);
      }
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      prevAnchorY = y;
    }
  }

  const maxCurrY = prevAnchorY - 4;
  if (maxCurrY < staticTopH) {
    return {
      status: 'no_overlap',
      staticTopH,
      staticBotH,
      deltaY: scrollH,
      srcStartY: staticTopH,
      newSliceH: scrollH,
      mad: 255,
    };
  }

  const bandMad = (currY, rowStep, cStep) => {
    let diffSum = 0;
    let count = 0;
    for (let dy = 0; dy < bandH; dy += rowStep) {
      const offA = (prevAnchorY + dy) * safeW;
      const offB = (currY + dy) * safeW;
      for (let x = xStart; x < xEnd; x += cStep) {
        const ia = (offA + x) * 4;
        const ib = (offB + x) * 4;
        diffSum +=
          Math.abs(prevRgba[ia] - currRgba[ib]) +
          Math.abs(prevRgba[ia + 1] - currRgba[ib + 1]) +
          Math.abs(prevRgba[ia + 2] - currRgba[ib + 2]);
        count += 3;
      }
    }
    return count > 0 ? diffSum / count : 255;
  };

  let bestCoarseY = staticTopH;
  let bestCoarseMad = Infinity;
  for (let cy = staticTopH; cy <= maxCurrY; cy += 2) {
    const m = bandMad(cy, 2, 2);
    if (m < bestCoarseMad) {
      bestCoarseMad = m;
      bestCoarseY = cy;
    }
  }

  const fineMin = Math.max(staticTopH, bestCoarseY - 3);
  const fineMax = Math.min(maxCurrY, bestCoarseY + 3);
  let bestY = bestCoarseY;
  let bestMAD = Infinity;
  for (let cy = fineMin; cy <= fineMax; cy++) {
    const m = bandMad(cy, 1, colStep);
    if (m < bestMAD) {
      bestMAD = m;
      bestY = cy;
    }
  }

  if (bestMAD <= 18) {
    const deltaY = clamp(prevAnchorY - bestY, 1, scrollH);
    const srcStartY = clamp(scrollEndY - deltaY, staticTopH, scrollEndY);
    const newSliceH = Math.max(0, scrollEndY - srcStartY);
    return {
      status: 'matched',
      staticTopH,
      staticBotH,
      deltaY,
      srcStartY,
      newSliceH,
      mad: Math.round(bestMAD * 100) / 100,
    };
  }

  return {
    status: 'no_overlap',
    staticTopH,
    staticBotH,
    deltaY: scrollH,
    srcStartY: staticTopH,
    newSliceH: scrollH,
    mad: Math.round(bestMAD * 100) / 100,
  };
}
