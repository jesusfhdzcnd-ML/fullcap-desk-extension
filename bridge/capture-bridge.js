/**
 * Lógica de la ventana puente auxiliar para capturar el monitor completo cuando
 * el origen de la pestaña web bloquea getUserMedia (http://, file://, Permissions-Policy o chrome://).
 */

import { MSG } from '../shared/constants.js';
import { getSideFramesCaptureId, saveTile, updateCaptureScreenFrame } from '../shared/db.js';

const params = new URLSearchParams(location.search);
const captureId = params.get('captureId') || '';

const statusBox = document.getElementById('statusBox');
const manualBtn = document.getElementById('manualBtn');

let activeStream = null;

function setStatus(text, isError = false) {
  statusBox.textContent = text;
  statusBox.classList.toggle('error', isError);
}

function stopActiveStream() {
  if (!activeStream) return;
  for (const track of activeStream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignorar
    }
  }
  activeStream = null;
}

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

function grabFrameWithTimeout(ic, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);
    Promise.resolve()
      .then(() => ic.grabFrame())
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

async function acquireStreamById(streamId) {
  stopActiveStream();
  activeStream = await getDesktopMediaStream(streamId);
  setStatus('Pantalla conectada. Trayendo la ventana original al frente...');
  return { ok: true };
}

async function grabFrameToDb(targetCaptureId, { keepStream = false, sideFrameIndex = null } = {}) {
  if (!activeStream) {
    throw new Error('No hay transmisión de pantalla activa en el puente');
  }

  try {
    const [videoTrack] = activeStream.getVideoTracks();
    if (!videoTrack) {
      throw new Error('No se encontró pista de vídeo en la transmisión');
    }

    await sleep(120);

    let canvas = null;
    if (typeof ImageCapture === 'function') {
      const ic = new ImageCapture(videoTrack);
      for (let grabTry = 0; grabTry < 2 && !canvas; grabTry++) {
        if (grabTry > 0) await sleep(100);
        try {
          const bitmap = await grabFrameWithTimeout(ic, 1500);
          if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
            canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas.getContext('2d').drawImage(bitmap, 0, 0);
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
      video.srcObject = activeStream;
      try {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Tiempo agotado leyendo fotograma de vídeo')), 4500);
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

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('No se pudo codificar PNG de pantalla'))),
        'image/png',
      );
    });

    const destCaptureId = targetCaptureId || captureId;
    if (typeof sideFrameIndex === 'number') {
      await saveTile(getSideFramesCaptureId(destCaptureId), sideFrameIndex, {
        blob,
        width: canvas.width,
        height: canvas.height,
      });
      if (sideFrameIndex === 0) {
        await updateCaptureScreenFrame(destCaptureId, blob, canvas.width, canvas.height);
      }
    } else {
      await updateCaptureScreenFrame(destCaptureId, blob, canvas.width, canvas.height);
    }
    setStatus('Captura guardada correctamente.');
    return { ok: true, width: canvas.width, height: canvas.height };
  } finally {
    if (!keepStream) {
      stopActiveStream();
    }
  }
}

manualBtn.addEventListener('click', async () => {
  manualBtn.disabled = true;
  setStatus('Elige "Toda la pantalla" en el selector...');
  try {
    stopActiveStream();
    activeStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        displaySurface: 'monitor',
        width: { ideal: 7680 },
        height: { ideal: 4320 },
      },
      audio: false,
    });
    setStatus('Pantalla seleccionada. Enfocando ventana original...');
    chrome.runtime
      .sendMessage({
        type: MSG.BRIDGE_MANUAL_CAPTURED,
        captureId,
      })
      .catch(() => {});
  } catch (err) {
    stopActiveStream();
    const msg = err?.message || 'Selección manual cancelada';
    setStatus(msg, true);
    manualBtn.disabled = false;
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.captureId !== captureId) return false;

  let responded = false;
  const reply = (payload) => {
    if (responded) return;
    responded = true;
    try {
      sendResponse(payload);
    } catch {
      // el canal pudo haberse cerrado si la ventana puente se cerró
    }
  };

  if (message.type === MSG.BRIDGE_START_WITH_STREAM_ID) {
    Promise.resolve()
      .then(() => acquireStreamById(message.streamId))
      .then((res) => reply(res))
      .catch((err) => {
        stopActiveStream();
        const errMsg = err?.message || String(err);
        setStatus(`No se pudo iniciar automáticamente (${errMsg}). Usa el botón inferior.`, true);
        reply({ ok: false, error: errMsg });
      });
    return true;
  }

  if (message.type === MSG.BRIDGE_SNAP_FRAME) {
    Promise.resolve()
      .then(() =>
        grabFrameToDb(message.captureId, {
          keepStream: Boolean(message.keepStream),
          sideFrameIndex:
            typeof message.sideFrameIndex === 'number' ? message.sideFrameIndex : null,
        }),
      )
      .then((res) => reply(res))
      .catch((err) => {
        const errMsg = err?.message || String(err);
        setStatus(errMsg, true);
        reply({ ok: false, error: errMsg });
      });
    return true;
  }

  if (message.type === MSG.BRIDGE_STOP_STREAM) {
    stopActiveStream();
    reply({ ok: true });
    return false;
  }

  return false;
});

window.addEventListener('pagehide', stopActiveStream);

// Notificar al Service Worker que la ventana puente está lista
chrome.runtime
  .sendMessage({
    type: MSG.BRIDGE_READY,
    captureId,
  })
  .catch(() => {});
