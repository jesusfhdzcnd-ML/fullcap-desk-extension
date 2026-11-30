/**
 * Lógica pura de detección de idioma, agrupación en lotes, caché y traducción de cadenas
 * (sin dependencias de DOM ni APIs de navegador).
 */

const CACHE_MAX_ENTRIES = 2000;
const GTX_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const TWOB_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const CLIENTS5_ENDPOINT = 'https://clients5.google.com/translate_a/t';
const YANDEX_ENDPOINT = 'https://translate.yandex.net/api/v1/tr.json/translate';
const MYMEMORY_ENDPOINT = 'https://api.mymemory.translated.net/get';
const defaultCooldownState = { googleUntil: 0 };
const localTranslatorCache = new Map();

function mapYandexLang(code) {
  const normalized = normalizeLangCode(code);
  if (normalized === 'zh-cn' || normalized === 'zh-tw') return 'zh';
  return normalized || (typeof code === 'string' && code.trim() ? code.trim().toLowerCase() : null);
}

/**
 * Normaliza códigos de idioma (BCP-47 / ISO 639-1).
 * Mantiene diferenciados `zh-cn` y `zh-tw`; para el resto extrae el código base en minúsculas.
 * @param {string | null | undefined} code
 * @returns {string | null}
 */
export function normalizeLangCode(code) {
  if (typeof code !== 'string') return null;
  const cleaned = code.trim().replace(/_/g, '-').toLowerCase();
  if (!cleaned || cleaned === 'und' || cleaned === 'unknown' || cleaned === 'auto') {
    return null;
  }
  if (cleaned === 'zh-cn' || cleaned === 'zh-hans' || cleaned.startsWith('zh-hans-') || cleaned === 'zh') {
    return 'zh-cn';
  }
  if (cleaned === 'zh-tw' || cleaned === 'zh-hant' || cleaned.startsWith('zh-hant-')) {
    return 'zh-tw';
  }
  const base = cleaned.split('-')[0];
  return base || null;
}

/**
 * Determina si conviene traducir automáticamente comparando idioma detectado (o lang del HTML) contra el destino.
 * @param {string | null | undefined} detectedLang
 * @param {string | null | undefined} targetLang
 * @param {string | null | undefined} [htmlLang=null]
 * @returns {boolean}
 */
export function shouldAutoTranslate(detectedLang, targetLang, htmlLang = null) {
  const src = normalizeLangCode(detectedLang) || normalizeLangCode(htmlLang);
  const dst = normalizeLangCode(targetLang);
  return Boolean(src && dst && src !== dst);
}

/**
 * Determina si debe traducirse la página antes de capturar y hacia qué idioma
 * según si la captura se lanzó mediante el atajo de teclado o desde el popup.
 * @param {object | null | undefined} settings
 * @param {{ triggeredByShortcut?: boolean }} [options]
 * @returns {{ enabled: boolean, targetLang: string | null, source: 'shortcut' | 'capture' | null }}
 */
export function resolvePreCaptureTranslation(settings, { triggeredByShortcut = false } = {}) {
  if (triggeredByShortcut && settings?.translateOnShortcut) {
    return {
      enabled: true,
      targetLang: settings.shortcutTranslateLang || 'en',
      source: 'shortcut',
    };
  }
  if (settings?.autoTranslateBeforeCapture) {
    return {
      enabled: true,
      targetLang: settings.translateTargetLang || 'es',
      source: 'capture',
    };
  }
  return {
    enabled: false,
    targetLang: null,
    source: null,
  };
}

/**
 * Verifica si una cadena contiene texto traducible (letras Unicode y no únicamente URL o correo).
 * @param {string} text
 * @returns {boolean}
 */
export function isTranslatableText(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (!/\p{L}/u.test(trimmed)) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  return true;
}

/**
 * Separa espacios en blanco externos preservándolos y colapsa saltos de línea internos en un espacio.
 * @param {string} raw
 * @returns {{ leading: string, core: string, trailing: string }}
 */
export function splitOuterWhitespace(raw) {
  if (typeof raw !== 'string' || !raw) {
    return { leading: '', core: '', trailing: '' };
  }
  const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) {
    return { leading: '', core: raw.replace(/\s*\r?\n\s*/g, ' '), trailing: '' };
  }
  const [, leading, middle, trailing] = match;
  if (!middle) {
    return { leading: raw, core: '', trailing: '' };
  }
  return {
    leading,
    core: middle.replace(/\s*\r?\n\s*/g, ' '),
    trailing,
  };
}

/**
 * Agrupa cadenas únicas en lotes respetando un máximo de elementos y caracteres por petición.
 * @param {string[]} uniqueTexts
 * @param {{ maxItems?: number, maxChars?: number }} [options]
 * @returns {string[][]}
 */
export function buildTranslationBatches(uniqueTexts, { maxItems = 25, maxChars = 900 } = {}) {
  const batches = [];
  let current = [];
  let currentChars = 0;

  for (const text of uniqueTexts) {
    if (typeof text !== 'string' || text.length === 0) continue;
    const sepCost = current.length > 0 ? 1 : 0;
    if (current.length > 0 && (current.length >= maxItems || currentChars + sepCost + text.length > maxChars)) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(text);
    currentChars += (current.length > 1 ? 1 : 0) + text.length;
    if (text.length > maxChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

/**
 * Extrae el texto traducido y el idioma detectado desde la respuesta JSON de translate_a/single?client=gtx&dt=t.
 * @param {unknown} json
 * @returns {{ translatedText: string, detectedLang: string | null }}
 */
export function parseGoogleGtxResponse(json) {
  if (!Array.isArray(json) || !Array.isArray(json[0])) {
    throw new Error('Formato de respuesta de traducción inesperado');
  }
  let translatedText = '';
  for (const segment of json[0]) {
    if (Array.isArray(segment) && typeof segment[0] === 'string') {
      translatedText += segment[0];
    }
  }
  const detectedLang = typeof json[2] === 'string' ? json[2] : null;
  return { translatedText, detectedLang };
}

/**
 * Extrae el texto traducido y el idioma detectado desde respuestas de endpoints
 * compatibles de Google Translate (`client=gtx`, `client=tw-ob` y `client=dict-chrome-ex`).
 * @param {unknown} json
 * @returns {{ translatedText: string, detectedLang: string | null }}
 */
export function parseGoogleTranslateResponse(json) {
  if (!Array.isArray(json) || json.length === 0) {
    throw new Error('Formato de respuesta de traducción inesperado');
  }

  // Formato `translate_a/single` (`client=gtx` / `client=tw-ob`)
  if (Array.isArray(json[0]) && (json[0].length === 0 || Array.isArray(json[0][0]))) {
    return parseGoogleGtxResponse(json);
  }

  // Formato `clients5.google.com/translate_a/t?client=dict-chrome-ex`: [[texto, lang], ...]
  if (Array.isArray(json[0]) && typeof json[0][0] === 'string') {
    let translatedText = '';
    let detectedLang = null;
    for (const entry of json) {
      if (Array.isArray(entry) && typeof entry[0] === 'string') {
        translatedText += entry[0];
        if (!detectedLang && typeof entry[1] === 'string') {
          detectedLang = entry[1];
        }
      }
    }
    return { translatedText, detectedLang };
  }

  // Formato simple de `translate_a/t`: ["texto", ...]
  if (typeof json[0] === 'string') {
    let translatedText = '';
    for (const entry of json) {
      if (typeof entry === 'string') {
        translatedText += entry;
      }
    }
    return { translatedText, detectedLang: null };
  }

  throw new Error('Formato de respuesta de traducción inesperado');
}

/**
 * Extrae el texto traducido desde la respuesta JSON de MyMemory (`api.mymemory.translated.net`).
 * @param {unknown} json
 * @returns {{ translatedText: string, detectedLang: string | null }}
 */
export function parseMyMemoryResponse(json) {
  if (
    !json ||
    typeof json !== 'object' ||
    json.quotaFinished ||
    Number(json.responseStatus) !== 200 ||
    typeof json.responseData?.translatedText !== 'string'
  ) {
    throw new Error('Error en respuesta de respaldo de traducción');
  }
  const detectedRaw =
    typeof json.responseData?.detectedLanguage === 'string'
      ? json.responseData.detectedLanguage
      : null;
  return {
    translatedText: json.responseData.translatedText,
    detectedLang: detectedRaw ? normalizeLangCode(detectedRaw) : null,
  };
}

/**
 * Extrae las líneas traducidas 1-a-1 desde la respuesta JSON de Yandex (`translate.yandex.net`).
 * @param {unknown} json
 * @param {number | null} [expectedLength=null]
 * @returns {{ lines: string[], detectedLang: string | null }}
 */
export function parseYandexResponse(json, expectedLength = null) {
  if (
    !json ||
    typeof json !== 'object' ||
    Number(json.code) !== 200 ||
    !Array.isArray(json.text) ||
    (expectedLength !== null && json.text.length !== expectedLength)
  ) {
    throw new Error('Error en respuesta de respaldo de traducción');
  }

  let detectedLang = null;
  if (typeof json.lang === 'string' && json.lang.includes('-')) {
    detectedLang = normalizeLangCode(json.lang.split('-')[0]);
  }

  return {
    lines: json.text.map((s) => (typeof s === 'string' ? s : '')),
    detectedLang,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setBoundedCache(cache, key, value) {
  if (!cache) return;
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function isLikelyUntranslatedSpanish(src, dst, targetLang) {
  if (normalizeLangCode(targetLang) !== 'en') return false;
  if (typeof src !== 'string' || typeof dst !== 'string') return false;
  if (dst.trim() !== src.trim()) return false;
  return (
    /[áéíóúñü¿¡]/i.test(src) ||
    /\b(?:seguros|servicios|crédito|credito|tiendas|pedidos|devoluciones|departamentos|categorías|categorias|especificaciones|características|caracteristicas|descripción|descripcion|garantía|garantia|envío|envio|comprar|iniciar\s+sesión|preguntas\s+frecuentes|vender\s+en|talla|tamaño|tamano|precio|marca|disponible|agotado|detalles|información|informacion)\b/i.test(
      src,
    )
  );
}

/**
 * Traduce un arreglo de cadenas deduplicando, consultando caché, ejecutando lotes
 * con IA local de Chrome, rotación de endpoints Google y respaldo Yandex/MyMemory,
 * y dividiendo por bisección si una respuesta devuelve distinto número de líneas.
 * @param {string[]} texts
 * @param {string} targetLang
 * @param {typeof fetch} [fetchImpl]
 * @param {{ cache?: Map<string, string>, concurrency?: number, retryDelayMs?: number, sourceLang?: string | null, cooldownState?: { googleUntil: number } | null, allowBuiltInTranslator?: boolean, preferredProvider?: 'auto' | 'yandex' | 'google' | 'local' }} [options]
 * @returns {Promise<{ translations: string[], detectedLang: string | null, providerUsed: string | null }>}
 */
export async function translateStringsWithFetcher(
  texts,
  targetLang,
  fetchImpl = undefined,
  {
    cache = null,
    concurrency = undefined,
    retryDelayMs = 150,
    sourceLang = null,
    cooldownState = null,
    allowBuiltInTranslator = undefined,
    preferredProvider = 'auto',
  } = {},
) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return { translations: [], detectedLang: null, providerUsed: null };
  }
  const useGlobalFetch = !fetchImpl || fetchImpl === globalThis.fetch;
  const canUseBuiltIn = allowBuiltInTranslator ?? useGlobalFetch;
  const provider = ['auto', 'yandex', 'google', 'local'].includes(preferredProvider)
    ? preferredProvider
    : 'auto';
  if (useGlobalFetch ? typeof globalThis.fetch !== 'function' : typeof fetchImpl !== 'function') {
    throw new Error('fetch no está disponible para traducir');
  }
  const invokeFetch = useGlobalFetch ? (...args) => globalThis.fetch(...args) : fetchImpl;

  const normalizedSource = normalizeLangCode(sourceLang);
  const normalizedTarget = normalizeLangCode(targetLang) || targetLang;
  const effectiveSource =
    normalizedSource && normalizedSource !== normalizedTarget ? normalizedSource : null;
  const encodedSl = encodeURIComponent(effectiveSource || 'auto');
  const encodedTl = encodeURIComponent(targetLang);
  const gtxUrl = `${GTX_ENDPOINT}?client=gtx&sl=${encodedSl}&tl=${encodedTl}&dt=t`;
  const twObUrl = `${TWOB_ENDPOINT}?client=tw-ob&sl=${encodedSl}&tl=${encodedTl}&dt=t`;
  const clients5Url = `${CLIENTS5_ENDPOINT}?client=dict-chrome-ex&sl=${encodedSl}&tl=${encodedTl}`;
  const translations = new Array(texts.length);
  const missingMap = new Map(); // coreText -> indices[]

  for (let i = 0; i < texts.length; i++) {
    const text = texts[i];
    if (typeof text !== 'string' || !text.trim()) {
      translations[i] = text;
      continue;
    }
    const cacheKey = `${targetLang}\u0000${text}`;
    if (cache && cache.has(cacheKey)) {
      translations[i] = cache.get(cacheKey);
      continue;
    }
    let idxs = missingMap.get(text);
    if (!idxs) {
      idxs = [];
      missingMap.set(text, idxs);
    }
    idxs.push(i);
  }

  const uniqueMisses = Array.from(missingMap.keys());
  if (uniqueMisses.length === 0) {
    return { translations, detectedLang: null, providerUsed: cache ? 'cache' : null };
  }

  const activeCooldown = cooldownState || (useGlobalFetch ? defaultCooldownState : { googleUntil: 0 });

  // Vía rápida local con la API integrada de Chrome si el paquete de idioma ya está disponible
  if (
    provider !== 'google' &&
    provider !== 'yandex' &&
    (provider === 'local' || canUseBuiltIn) &&
    normalizedSource &&
    normalizedTarget &&
    normalizedSource !== normalizedTarget &&
    typeof globalThis.Translator?.availability === 'function' &&
    typeof globalThis.Translator?.create === 'function'
  ) {
    const pairKey = `${normalizedSource}|${normalizedTarget}`;
    try {
      const avail = await globalThis.Translator.availability({
        sourceLanguage: normalizedSource,
        targetLanguage: normalizedTarget,
      });
      if (avail === 'available') {
        let localTranslator = localTranslatorCache.get(pairKey);
        if (!localTranslator) {
          localTranslator = await globalThis.Translator.create({
            sourceLanguage: normalizedSource,
            targetLanguage: normalizedTarget,
          });
          localTranslatorCache.set(pairKey, localTranslator);
        }

        let nextMissIdx = 0;
        const localWorkerCount = Math.max(1, Math.min(8, uniqueMisses.length));
        async function runLocalWorker() {
          while (nextMissIdx < uniqueMisses.length) {
            const srcText = uniqueMisses[nextMissIdx++];
            const out = await localTranslator.translate(srcText);
            const dstText = typeof out === 'string' && out.length > 0 ? out : srcText;
            setBoundedCache(cache, `${targetLang}\u0000${srcText}`, dstText);
            const indices = missingMap.get(srcText);
            if (indices) {
              for (const outPos of indices) {
                translations[outPos] = dstText;
              }
            }
          }
        }

        await Promise.all(Array.from({ length: localWorkerCount }, () => runLocalWorker()));
        return { translations, detectedLang: normalizedSource, providerUsed: 'local' };
      }
    } catch {
      localTranslatorCache.delete(pairKey);
      // Continuar con endpoints HTTP si el traductor integrado no está listo o falló
    }
  }

  let detectedLang = null;
  let providerUsed = null;

  async function requestMyMemory(batch) {
    const srcCode =
      normalizedSource && normalizedSource !== normalizedTarget ? normalizedSource : 'autodetect';
    const langpair = `${srcCode}|${targetLang}`;
    const subBatches = buildTranslationBatches(batch, { maxItems: 12, maxChars: 380 });
    const parts = [];
    let detected = normalizedSource;

    for (const sub of subBatches) {
      const joined = sub.join('\n');
      const queryText = joined.length > 480 ? joined.slice(0, 480) : joined;
      const url = `${MYMEMORY_ENDPOINT}?q=${encodeURIComponent(queryText)}&langpair=${encodeURIComponent(langpair)}`;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeoutId = controller
        ? setTimeout(() => controller.abort(new Error('Tiempo de espera agotado en traducción')), 15000)
        : null;

      try {
        const fetchOpts = { method: 'GET' };
        if (controller) {
          fetchOpts.signal = controller.signal;
        }
        const res = await invokeFetch(url, fetchOpts);
        if (!res.ok) {
          throw new Error(`Error HTTP ${res.status} del servicio de respaldo de traducción`);
        }
        const json = await res.json();
        const parsed = parseMyMemoryResponse(json);
        if (!detected && parsed.detectedLang) {
          detected = parsed.detectedLang;
        }
        parts.push(parsed.translatedText);
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }
    }

    return {
      translatedText: parts.join('\n'),
      detectedLang: detected || null,
    };
  }

  async function requestYandex(batch) {
    const yTarget = mapYandexLang(targetLang) || targetLang;
    const ySource = normalizedSource ? mapYandexLang(normalizedSource) : null;
    const langParam = ySource && ySource !== yTarget ? `${ySource}-${yTarget}` : yTarget;
    const params = new URLSearchParams();
    for (const item of batch) {
      params.append('text', item);
    }

    const url = `${YANDEX_ENDPOINT}?srv=browser_video_translation&lang=${encodeURIComponent(langParam)}`;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(new Error('Tiempo de espera agotado en traducción')), 15000)
      : null;

    try {
      const fetchOpts = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: params.toString(),
      };
      if (controller) {
        fetchOpts.signal = controller.signal;
      }
      const res = await invokeFetch(url, fetchOpts);
      if (!res.ok) {
        throw new Error(`Error HTTP ${res.status} del servicio de respaldo Yandex`);
      }
      const json = await res.json();
      const parsed = parseYandexResponse(json, batch.length);
      return {
        lines: parsed.lines,
        translatedText: parsed.lines.join('\n'),
        detectedLang: parsed.detectedLang,
      };
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  async function requestFallbackChain(batch) {
    try {
      const res = await requestYandex(batch);
      if (!providerUsed) providerUsed = 'yandex';
      return res;
    } catch {
      const res = await requestMyMemory(batch);
      if (!providerUsed) providerUsed = 'mymemory';
      return res;
    }
  }

  async function requestGtx(batch) {
    if (provider === 'yandex' || (provider !== 'google' && Date.now() < activeCooldown.googleUntil)) {
      return requestFallbackChain(batch);
    }

    const body = `q=${encodeURIComponent(batch.join('\n'))}`;
    let lastErr = null;
    let lastStatus = 0;
    let sawRateLimit = false;

    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0 && retryDelayMs > 0) {
        await sleep(retryDelayMs * attempt);
      }

      const useGet = attempt > 0 && lastStatus === 429 && body.length <= 1600;
      let requestUrl = gtxUrl;
      if (useGet) {
        if (attempt === 1) {
          requestUrl = `${gtxUrl}&${body}`;
        } else if (attempt === 2) {
          requestUrl = `${twObUrl}&${body}`;
        } else {
          requestUrl = `${clients5Url}&${body}`;
        }
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeoutId = controller
        ? setTimeout(() => controller.abort(new Error('Tiempo de espera agotado en traducción')), 15000)
        : null;

      try {
        const fetchOpts = useGet
          ? { method: 'GET' }
          : {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              },
              body,
            };
        if (controller) {
          fetchOpts.signal = controller.signal;
        }
        const res = await invokeFetch(requestUrl, fetchOpts);
        if (res.status === 429 || res.status >= 500) {
          if (res.status === 429) {
            sawRateLimit = true;
          }
          lastStatus = res.status;
          lastErr = new Error(`Error HTTP ${res.status} del servicio de traducción`);
          continue;
        }
        if (!res.ok) {
          const httpErr = new Error(`Error HTTP ${res.status} del servicio de traducción`);
          httpErr.noRetry = true;
          throw httpErr;
        }
        const json = await res.json();
        if (!providerUsed) providerUsed = 'google';
        return parseGoogleTranslateResponse(json);
      } catch (err) {
        lastErr = err;
        lastStatus = 0;
        if (err?.noRetry) throw err;
        if (attempt === 3 && !sawRateLimit) throw err;
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }
    }

    if (sawRateLimit) {
      activeCooldown.googleUntil = Date.now() + 300000;
      try {
        return await requestFallbackChain(batch);
      } catch (fallbackErr) {
        throw lastErr || fallbackErr;
      }
    }

    throw lastErr || new Error('Error al consultar el servicio de traducción');
  }

  async function translateOneBatch(batch) {
    const { translatedText, lines: directLines, detectedLang: lang } = await requestGtx(batch);
    if (!detectedLang && lang) {
      detectedLang = lang;
    }
    if (Array.isArray(directLines) && directLines.length === batch.length) {
      return directLines;
    }
    if (batch.length === 1) {
      return [translatedText];
    }
    const lines = translatedText.split(/\r?\n/);
    if (lines.length === batch.length) {
      return lines;
    }
    // División binaria para garantizar correspondencia 1-a-1 si el servicio fusionó o partió líneas
    const mid = Math.floor(batch.length / 2);
    const [left, right] = await Promise.all([
      translateOneBatch(batch.slice(0, mid)),
      translateOneBatch(batch.slice(mid)),
    ]);
    return [...left, ...right];
  }

  const inGoogleCooldown = Date.now() < activeCooldown.googleUntil;
  const useFastYandexDirect = provider === 'yandex' || (provider !== 'google' && inGoogleCooldown);
  const batches = useFastYandexDirect
    ? buildTranslationBatches(uniqueMisses, { maxItems: 45, maxChars: 2200 })
    : buildTranslationBatches(uniqueMisses);
  const effectiveConcurrency = concurrency ?? (useFastYandexDirect ? 4 : 1);
  const workerCount = Math.max(1, Math.min(effectiveConcurrency, batches.length));
  let nextBatchIdx = 0;

  const stubbornSet = new Set();

  async function runWorker() {
    while (nextBatchIdx < batches.length) {
      const idx = nextBatchIdx++;
      const batch = batches[idx];
      const outLines = await translateOneBatch(batch);
      for (let j = 0; j < batch.length; j++) {
        const srcText = batch[j];
        const dstText = outLines[j] ?? srcText;
        if (isLikelyUntranslatedSpanish(srcText, dstText, normalizedTarget)) {
          stubbornSet.add(srcText);
        } else {
          setBoundedCache(cache, `${targetLang}\u0000${srcText}`, dstText);
        }
        const indices = missingMap.get(srcText);
        if (indices) {
          for (const outPos of indices) {
            translations[outPos] = dstText;
          }
        }
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  const stubborn = Array.from(stubbornSet);
  if (stubborn.length > 0 && provider !== 'local') {
    try {
      let retryLines = null;
      if (!effectiveSource && providerUsed === 'google') {
        const esGtxUrl = `${GTX_ENDPOINT}?client=gtx&sl=es&tl=${encodedTl}&dt=t`;
        const body = `q=${encodeURIComponent(stubborn.join('\n'))}`;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeoutId = controller
          ? setTimeout(() => controller.abort(new Error('Tiempo de espera agotado en traducción')), 15000)
          : null;
        try {
          const fetchOpts = {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            },
            body,
          };
          if (controller) {
            fetchOpts.signal = controller.signal;
          }
          const res = await invokeFetch(esGtxUrl, fetchOpts);
          if (res.ok) {
            const parsed = parseGoogleTranslateResponse(await res.json());
            const splitLines = String(parsed.translatedText || '').split(/\r?\n/);
            if (splitLines.length === stubborn.length) {
              retryLines = splitLines;
            }
          }
        } finally {
          if (timeoutId !== null) {
            clearTimeout(timeoutId);
          }
        }
      }

      const stillStubborn = [];
      for (let k = 0; k < stubborn.length; k++) {
        const srcText = stubborn[k];
        const candidate = retryLines?.[k];
        if (typeof candidate === 'string' && candidate.trim() && !isLikelyUntranslatedSpanish(srcText, candidate, normalizedTarget)) {
          setBoundedCache(cache, `${targetLang}\u0000${srcText}`, candidate);
          const indices = missingMap.get(srcText);
          if (indices) {
            for (const outPos of indices) {
              translations[outPos] = candidate;
            }
          }
        } else {
          stillStubborn.push(srcText);
        }
      }

      if (stillStubborn.length > 0) {
        const fbRes = await requestFallbackChain(stillStubborn);
        const fbLines =
          Array.isArray(fbRes.lines) && fbRes.lines.length === stillStubborn.length
            ? fbRes.lines
            : String(fbRes.translatedText || '').split(/\r?\n/);
        if (fbLines.length === stillStubborn.length) {
          for (let k = 0; k < stillStubborn.length; k++) {
            const srcText = stillStubborn[k];
            const dstText = fbLines[k];
            if (
              typeof dstText === 'string' &&
              dstText.trim() &&
              !isLikelyUntranslatedSpanish(srcText, dstText, normalizedTarget)
            ) {
              setBoundedCache(cache, `${targetLang}\u0000${srcText}`, dstText);
              const indices = missingMap.get(srcText);
              if (indices) {
                for (const outPos of indices) {
                  translations[outPos] = dstText;
                }
              }
            }
          }
        }
      }
    } catch {
      // Conservar traducciones exitosas si falla el reintento puntual
    }
  }

  return { translations, detectedLang, providerUsed };
}
