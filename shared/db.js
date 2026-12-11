/**
 * Capa de persistencia en IndexedDB compartida entre service worker, ventana puente y vista previa.
 * Evita límites de cuota de chrome.storage y evita pasar imágenes gigantes por mensajería IPC.
 */

const DB_NAME = 'fullcap_db';
const DB_VERSION = 1;
const STORE_CAPTURES = 'captures';
const STORE_TILES = 'tiles';

export function getPartnerCaptureId(captureId) {
  return `${captureId}__partner`;
}

export function getSideFramesCaptureId(captureId) {
  return `${captureId}__side_frames`;
}

/**
 * Envuelve una IDBRequest en una Promesa.
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Error en IndexedDB request'));
  });
}

/**
 * Espera a que una IDBTransaction finalice.
 * @param {IDBTransaction} tx
 * @returns {Promise<void>}
 */
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Error en transacción IndexedDB'));
    tx.onabort = () => reject(tx.error || new Error('Transacción IndexedDB abortada'));
  });
}

/**
 * Abre (o inicializa) la base de datos IndexedDB `fullcap_db`.
 * @returns {Promise<IDBDatabase>}
 */
export function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
        const captures = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
        captures.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TILES)) {
        const tiles = db.createObjectStore(STORE_TILES, { keyPath: ['captureId', 'index'] });
        tiles.createIndex('captureId', 'captureId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir IndexedDB'));
  });
}

/**
 * Guarda o actualiza los metadatos de una captura preservando cualquier screenFrameBlob previo si no se sobrescribe.
 * @param {object} capture
 * @returns {Promise<void>}
 */
export async function saveCaptureMeta(capture) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    const store = tx.objectStore(STORE_CAPTURES);
    const existing = await reqToPromise(store.get(capture.id));
    const merged = existing ? { ...existing, ...capture } : { ...capture };
    if (existing?.screenFrameBlob && !capture.screenFrameBlob) {
      merged.screenFrameBlob = existing.screenFrameBlob;
      merged.screenFrameWidth = existing.screenFrameWidth;
      merged.screenFrameHeight = existing.screenFrameHeight;
    }
    store.put(merged);
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Guarda un fragmento (tile) de desplazamiento para una captura.
 * @param {string} captureId
 * @param {number} index
 * @param {object} tileObj
 * @returns {Promise<void>}
 */
export async function saveTile(captureId, index, tileObj) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_TILES, 'readwrite');
    tx.objectStore(STORE_TILES).put({
      ...tileObj,
      captureId,
      index,
    });
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Guarda el Blob de captura de pantalla completa (screenFrame) asociado a `captureId`.
 * @param {string} captureId
 * @param {Blob} blob
 * @param {number} width
 * @param {number} height
 * @returns {Promise<void>}
 */
export async function updateCaptureScreenFrame(captureId, blob, width, height) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    const store = tx.objectStore(STORE_CAPTURES);
    const existing = (await reqToPromise(store.get(captureId))) || {
      id: captureId,
      createdAt: Date.now(),
    };
    existing.screenFrameBlob = blob;
    existing.screenFrameWidth = width;
    existing.screenFrameHeight = height;
    store.put(existing);
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Obtiene los metadatos y todos los tiles ordenados de una captura.
 * @param {string} captureId
 * @returns {Promise<{ meta: object, tiles: object[] } | null>}
 */
export async function getCapture(captureId) {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_CAPTURES, STORE_TILES], 'readonly');
    const meta = await reqToPromise(tx.objectStore(STORE_CAPTURES).get(captureId));
    if (!meta) {
      await txDone(tx);
      return null;
    }
    const index = tx.objectStore(STORE_TILES).index('captureId');
    const tiles = await reqToPromise(index.getAll(IDBKeyRange.only(captureId)));
    const partnerTiles = meta.partnerPane
      ? await reqToPromise(index.getAll(IDBKeyRange.only(getPartnerCaptureId(captureId))))
      : [];
    const sideFrames =
      meta.semiManualSideCount > 0
        ? await reqToPromise(index.getAll(IDBKeyRange.only(getSideFramesCaptureId(captureId))))
        : [];
    await txDone(tx);
    tiles.sort((a, b) => a.index - b.index);
    partnerTiles.sort((a, b) => a.index - b.index);
    sideFrames.sort((a, b) => a.index - b.index);
    return { meta, tiles, partnerTiles, sideFrames };
  } finally {
    db.close();
  }
}

/**
 * Elimina una captura y todos sus tiles asociados.
 * @param {string} captureId
 * @returns {Promise<void>}
 */
export async function deleteCapture(captureId) {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_CAPTURES, STORE_TILES], 'readwrite');
    tx.objectStore(STORE_CAPTURES).delete(captureId);
    const tileStore = tx.objectStore(STORE_TILES);
    const keys = await reqToPromise(tileStore.index('captureId').getAllKeys(IDBKeyRange.only(captureId)));
    for (const key of keys) {
      tileStore.delete(key);
    }
    const partnerKeys = await reqToPromise(
      tileStore.index('captureId').getAllKeys(IDBKeyRange.only(getPartnerCaptureId(captureId))),
    );
    for (const key of partnerKeys) {
      tileStore.delete(key);
    }
    const sideKeys = await reqToPromise(
      tileStore.index('captureId').getAllKeys(IDBKeyRange.only(getSideFramesCaptureId(captureId))),
    );
    for (const key of sideKeys) {
      tileStore.delete(key);
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Conserva únicamente las `keepCount` capturas más recientes y elimina el resto.
 * @param {number} [keepCount=2]
 * @returns {Promise<number>} Cantidad de capturas eliminadas.
 */
export async function pruneOldCaptures(keepCount = 2) {
  const db = await openDb();
  let idsToDelete = [];
  try {
    const tx = db.transaction(STORE_CAPTURES, 'readonly');
    const all = await reqToPromise(tx.objectStore(STORE_CAPTURES).getAll());
    await txDone(tx);
    all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    idsToDelete = all.slice(Math.max(0, keepCount)).map((c) => c.id);
  } finally {
    db.close();
  }
  for (const id of idsToDelete) {
    await deleteCapture(id);
  }
  return idsToDelete.length;
}
