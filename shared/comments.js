/**
 * @fileoverview Catálogo y constructores de comentarios estandarizados y Notes para Project Spark.
 * Cubre los 4 flujos del Project Spark Training Guide: Normal, SparkCV, NEM y Cosmo.
 */

export const SPARK_NOTE_KEYWORDS = Object.freeze([
  'Color',
  'Color Code',
  'Product type',
  'Size',
  'Model',
  'Count',
  'Pack',
  'Sets',
  'Ounce',
  'Gram',
  'ML',
  'LBs',
  'Scent',
  'Flavor',
  'Design',
  'Gender',
  'Edition',
  'Condition',
  'Hours',
]);

export const SPARK_EXTRA_ATTRIBUTE_SUGGESTIONS = Object.freeze([
  'Brand',
  'Volume',
  'Capacity',
  'Weight',
  'Material',
  'Finish',
  'Pattern',
  'Format',
  'Shade',
  'Dimension',
  'Platform',
  'Version',
  'Bundle',
  'Polarization',
  'Width',
  'Load index',
  'Tire speed',
  'Grade',
  'Mint mark',
  'UPC',
  'ISBN',
  'No. of stones',
  'Screen size',
  'BTU',
]);

export const SPARK_QUICK_RULES = Object.freeze([
  {
    title: 'NEW CV + Blank vs Item Not Available (prioridad)',
    text: 'Exact Match (disponible O agotado / Out of stock) → Reason Code: Blank (NO usar Item Not Available). Item Not Available → SOLO si NO existe el producto exacto en OC. Availability: YES = Exact disponible · NO = Exact agotado · N/A = sin Exact. Price Point: YES/NO en Exact · N/A sin Exact o solo variante (no usar precio de variante). Brand Check: YES si marca vende en OC · NO si no · N/A solo si error en Ref.',
  },
  {
    title: 'QC · Reasignación vs Rechazo y Texto Exacto (NUEVO)',
    text: 'Reasignación sin revisar rúbricas: screenshot en español, sin timestamp o con pop-ups/banners (código postal/ZIP, cookies, ubicación, promos); al reasignar, revisar TODOS los atributos y notas de QC. Rechazo directo por QC: error en rúbricas o formato de comentario. Puntos 5–7 (NO seguir 12.2): Exact Match → "Product and its attributes are matching" / N/A; Comp 404 → "Competitor 404 error" / Comp 404; WM 404 → "Walmart 404 error" / WM 404 (texto exacto, SIN comentarios extra).',
  },
  {
    title: 'Operational Guidelines (MUST) y Capturas (pág. 14)',
    text: '1) Competidores: NO registrarse, crear cuenta ni iniciar sesión. 2) Exact Match: NO usar LLMs para buscar y adjuntar solo 1 screenshot del competidor. 3) Not Found / Not Sure: adjuntar 2 SS de búsqueda en Google + 1 SS adicional del competidor (Site: Google.com, limpiar pop-ups). 4) Google Lens: solo último recurso para confirmar Exact Match. 5) Correo Deccan: solo comunicaciones oficiales. Search keyword siempre en inglés (§12.4).',
  },
  {
    title: 'Tolerancias de tamaño',
    text: '<5 in caso por caso · 5–10 in ≤ 0.5 in · 10–50 in ≤ 1 in · ≥50 in ≤ 2.5 in. Dimensiones extra en un solo lado → Not Sure.',
  },
  {
    title: 'Condición (WM ↔ Amazon · pág. 9)',
    text: 'New ↔ New, Refurbished ↔ Refurbished, Reconditioned ↔ Reconditioned, Restored Premium ↔ Renewed Premium, Restored ↔ Renewed, Pre-Owned ↔ Used = Exact; New ↔ Refurbished/Reconditioned y Restored ↔ Used = Incorrect. Sin condición = New.',
  },
  {
    title: 'DVD / Monedas',
    text: 'DVD/Blu-ray con mismo UPC = Exact. Monedas: Graded ≠ ungraded, numérico ≠ descriptivo, PCGS vs NGC OK, sin grado = Gem Mint (descriptivo), Mint mark faltante en 1 lado = Not Sure.',
  },
  {
    title: 'Prioridad guía reciente',
    text: '≥1 atributo distinto = Incorrect (mantener formato §3: WM:/OC:); >1 faltante o Color faltante = Not Sure; Not Found/Unavailable = formato estándar (Item Not Available / Different Model/Size/Color & Count Available On Competitor) · Note: N/A; ignorar dimensiones/peso ensamblados (pág. 6); Open box vs New = Incorrect (pág. 7); Exact Match = Note N/A en todos los flujos; NO marcar marca exclusiva (pág. 4).',
  },
]);

export const SPARK_WORKFLOWS = Object.freeze([
  { id: 'normal', label: 'Normal', badge: 'SparkVal · Normal' },
  { id: 'sparkcv', label: 'SparkCV', badge: 'NEW CV · Buscar competidor' },
  { id: 'nem', label: 'NEM', badge: 'Not Exact Match' },
  { id: 'cosmo', label: 'Cosmo', badge: 'Cosmo · NEW CV (Sec. 12)' },
]);

export const SPARK_COMMENT_TEMPLATES = Object.freeze([
  // --- NORMAL ---
  {
    id: 'normal_exact',
    workflow: 'normal',
    category: 'Match',
    label: 'Exact Match (Note: N/A)',
    hint: 'Producto y atributos coinciden · texto exacto obligatorio (puntos 5–7 · QC, sin comentarios extra)',
    baseText: 'Product and its attributes are matching',
    exactWordingOnly: true,
    allowOutOfStock: true,
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'normal_diff_attrs',
    workflow: 'normal',
    category: 'Incorrect Match',
    label: 'Incorrect Match — Atributos diferentes',
    hint: 'Uno o más atributos difieren entre Walmart (WM) y Competidor (OC)',
    baseText: 'Product attributes are different',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Size', wm: '', oc: '' }],
  },
  {
    id: 'normal_diff_products',
    workflow: 'normal',
    category: 'Incorrect Match',
    label: 'Incorrect Match — Productos diferentes',
    hint: 'Los productos son artículos distintos',
    baseText: 'Products are Different',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_not_found',
    workflow: 'normal',
    category: 'Not Found',
    label: 'Unavailable, not found — Item Not Available (Note: N/A)',
    hint: 'Producto no disponible / no encontrado · formato estándar pág. 2 · Note: N/A',
    baseText: 'Item Not Available On Competitor',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'normal_diff_model',
    workflow: 'normal',
    category: 'Not Found',
    label: 'Not Found — Modelo diferente (Note: N/A)',
    hint: 'Solo otro modelo en OC · formato estándar pág. 2 · Note: N/A',
    baseText: 'Different Model Available On Competitor',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_diff_size',
    workflow: 'normal',
    category: 'Not Found',
    label: 'Not Found — Talla / Tamaño diferente (Note: N/A)',
    hint: 'Solo otra talla/tamaño en OC · formato estándar pág. 2 · Note: N/A',
    baseText: 'Different Size Available On Competitor',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_diff_color_count',
    workflow: 'normal',
    category: 'Not Found',
    label: 'Not Found — Color y Count diferentes (Note: N/A)',
    hint: 'Solo otro color/cantidad en OC · formato estándar pág. 2 · Note: N/A',
    baseText: 'Different Color & Count Available On Competitor',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_diff_custom',
    workflow: 'normal',
    category: 'Not Found',
    label: 'Not Found — Otro atributo diferente (Note: N/A)',
    hint: 'Constructor dinámico: "Different [Atributo(s)] Available On Competitor" · Note: N/A',
    baseText: 'Different Attribute Available On Competitor',
    notFoundDiffTemplate: true,
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Color', wm: '', oc: '' }],
  },
  {
    id: 'normal_ns_comp',
    workflow: 'normal',
    category: 'Not Sure',
    label: 'Not Sure — Info insuficiente (Competidor)',
    hint: 'La página del competidor no tiene información suficiente para decidir',
    baseText: 'Info not sufficient on competitor page',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_ns_ref',
    workflow: 'normal',
    category: 'Not Sure',
    label: 'Not Sure — Info insuficiente (Walmart)',
    hint: 'La página de referencia de Walmart no tiene información suficiente',
    baseText: 'Info not sufficient in reference page',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_ns_desc',
    workflow: 'normal',
    category: 'Not Sure',
    label: 'Not Sure — Sin descripción (Competidor)',
    hint: 'El competidor no muestra descripción o imagen comparable',
    baseText: 'No Description available on Competitor page',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_ns_variants',
    workflow: 'normal',
    category: 'Not Sure',
    label: 'Not Sure — Múltiples variantes',
    hint: 'El competidor lista múltiples variantes sin indicar cuál está vinculada',
    baseText: 'Multiple product variants info available on competitor',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'normal_comp_404',
    workflow: 'normal',
    category: 'Page Problem',
    label: 'Competitor Page Problem (404)',
    hint: '404, redirección a inicio o resultados · texto exacto obligatorio (punto 6 · sin comentarios extra)',
    baseText: 'Competitor 404 error',
    exactWordingOnly: true,
    fixedNote: 'Comp 404',
    defaultNote: 'Comp 404',
    supportsAttributes: false,
  },
  {
    id: 'normal_wm_404',
    workflow: 'normal',
    category: 'Page Problem',
    label: 'Reference Page Problem (WM 404)',
    hint: '404, redirección a inicio o resultados en Walmart · texto exacto obligatorio (punto 7 · sin comentarios extra)',
    baseText: 'Walmart 404 error',
    exactWordingOnly: true,
    fixedNote: 'WM 404',
    defaultNote: 'WM 404',
    supportsAttributes: false,
  },

  // --- SPARKCV ---
  {
    id: 'sparkcv_exact',
    workflow: 'sparkcv',
    category: 'Match',
    label: 'Exact Match (Note: N/A)',
    hint: 'Producto exacto (disponible o Out of stock) · Reason Code: Blank · solo 1 SS · texto exacto obligatorio (punto 5)',
    baseText: 'Product and its attributes are matching',
    exactWordingOnly: true,
    allowOutOfStock: true,
    cvOutcome: 'exact',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'sparkcv_diff_attrs',
    workflow: 'sparkcv',
    category: 'Incorrect Match',
    label: 'Incorrect Match — Atributos diferentes',
    hint: 'Uno o más atributos difieren entre Walmart (WM) y Competidor (OC)',
    baseText: 'Product attributes are different',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available / Variant',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Size', wm: '', oc: '' }],
  },
  {
    id: 'sparkcv_diff_products',
    workflow: 'sparkcv',
    category: 'Incorrect Match',
    label: 'Incorrect Match — Productos diferentes',
    hint: 'Los productos son artículos distintos',
    baseText: 'Products are Different',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_not_available',
    workflow: 'sparkcv',
    category: 'Not Found',
    label: 'Not Found — Item Not Available (Note: N/A)',
    hint: 'Producto exacto no encontrado · Note: N/A · Reason Code: Item Not Available · Site: google.com · 2 SS Google + 1 SS competidor (págs. 10, 14)',
    baseText: 'Item Not Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'sparkcv_diff_model',
    workflow: 'sparkcv',
    category: 'Not Found',
    label: 'Not Found — Modelo diferente (Note: N/A)',
    hint: 'Solo otro modelo en OC · Note: N/A · Reason Code: Item Not Available · Site: google.com · 2 SS Google + 1 SS competidor',
    baseText: 'Different Model Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_diff_size',
    workflow: 'sparkcv',
    category: 'Not Found',
    label: 'Not Found — Talla / Tamaño diferente (Note: N/A)',
    hint: 'Solo otra talla/tamaño en OC · Note: N/A · Reason Code: Variant Available · Site: google.com · 2 SS Google + 1 SS competidor',
    baseText: 'Different Size Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_diff_color_count',
    workflow: 'sparkcv',
    category: 'Not Found',
    label: 'Not Found — Color y Count diferentes (Note: N/A)',
    hint: 'Solo otro color/cantidad en OC · Note: N/A · Reason Code: Variant Available · Site: google.com · 2 SS Google + 1 SS competidor',
    baseText: 'Different Color & Count Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_diff_custom',
    workflow: 'sparkcv',
    category: 'Not Found',
    label: 'Not Found — Otro atributo diferente (Note: N/A)',
    hint: 'Constructor dinámico: "Different [Atributo(s)] Available On Competitor" · Note: N/A',
    baseText: 'Different Attribute Available On Competitor',
    notFoundDiffTemplate: true,
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available / Variant',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Color', wm: '', oc: '' }],
  },
  {
    id: 'sparkcv_variant_available',
    workflow: 'sparkcv',
    category: 'Variant',
    label: 'Variant Available',
    hint: 'Existe una variante del producto (size, color, flavour, scent, count u ounce)',
    baseText: 'Variant Available',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_ns_comp',
    workflow: 'sparkcv',
    category: 'Not Sure',
    label: 'Not Sure — Info insuficiente (Competidor)',
    hint: 'La página del competidor no tiene información suficiente · 2 SS Google + 1 SS competidor',
    baseText: 'Info not sufficient on competitor page',
    cvOutcome: 'no_exact',
    cvReasonCode: 'N/A',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_ns_ref',
    workflow: 'sparkcv',
    category: 'Not Sure',
    label: 'Not Sure — Info insuficiente (Walmart)',
    hint: 'La página de referencia de Walmart no tiene información suficiente · 2 SS Google + 1 SS competidor',
    baseText: 'Info not sufficient in reference page',
    cvOutcome: 'no_exact',
    cvReasonCode: 'N/A',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_ns_desc',
    workflow: 'sparkcv',
    category: 'Not Sure',
    label: 'Not Sure — Sin descripción (Competidor)',
    hint: 'El competidor no muestra descripción o imagen comparable · 2 SS Google + 1 SS competidor',
    baseText: 'No Description available on Competitor page',
    cvOutcome: 'no_exact',
    cvReasonCode: 'N/A',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_ns_variants',
    workflow: 'sparkcv',
    category: 'Not Sure',
    label: 'Not Sure — Múltiples variantes',
    hint: 'El competidor lista múltiples variantes sin indicar cuál está vinculada · 2 SS Google + 1 SS competidor',
    baseText: 'Multiple product variants info available on competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'N/A',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'sparkcv_search_model',
    workflow: 'sparkcv',
    category: 'Search',
    label: 'Búsqueda — Based on Model Number',
    hint: 'Texto estándar de búsqueda para Explanation en SparkCV (escribir keyword en inglés · §12.4)',
    baseText: 'Based on Model Number',
    searchPrefix: 'Based on Model Number',
    fixedNote: '',
    defaultNote: '',
    supportsAttributes: false,
  },
  {
    id: 'sparkcv_search_title',
    workflow: 'sparkcv',
    category: 'Search',
    label: 'Búsqueda — Based on Title',
    hint: 'Texto estándar de búsqueda por título cuando no hay modelo (escribir keyword en inglés · §12.4)',
    baseText: 'Based on Title',
    searchPrefix: 'Based on Title',
    fixedNote: '',
    defaultNote: '',
    supportsAttributes: false,
  },
  {
    id: 'sparkcv_comp_404',
    workflow: 'sparkcv',
    category: 'Page Problem',
    label: 'Competitor Page Problem (404)',
    hint: '404, redirección a inicio o resultados · texto exacto obligatorio (punto 6 · sin comentarios extra)',
    baseText: 'Competitor 404 error',
    exactWordingOnly: true,
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'Comp 404',
    defaultNote: 'Comp 404',
    supportsAttributes: false,
  },
  {
    id: 'sparkcv_wm_404',
    workflow: 'sparkcv',
    category: 'Page Problem',
    label: 'Reference Page Problem (WM 404)',
    hint: '404 o enlace roto en Walmart · texto exacto obligatorio (punto 7 · sin comentarios extra)',
    baseText: 'Walmart 404 error',
    exactWordingOnly: true,
    cvOutcome: 'ref_error',
    cvReasonCode: 'N/A',
    fixedNote: 'WM 404',
    defaultNote: 'WM 404',
    supportsAttributes: false,
  },

  // --- NEM ---
  {
    id: 'nem_exact',
    workflow: 'nem',
    category: 'Match',
    label: 'Exact Match (Note: N/A)',
    hint: 'Producto y atributos coinciden · texto exacto obligatorio (punto 5 · sin comentarios extra)',
    baseText: 'Product and its attributes are matching',
    exactWordingOnly: true,
    allowOutOfStock: true,
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'nem_line_variant',
    workflow: 'nem',
    category: 'NEM Match',
    label: 'Line / Variant Match',
    hint: 'Difiere solo en variante permitida: Color, Shade, Size, Scent o Flavor',
    baseText: 'Line / Variant Match',
    defaultNote: 'Color',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Color', wm: '', oc: '' }],
  },
  {
    id: 'nem_ladder',
    workflow: 'nem',
    category: 'NEM Match',
    label: 'Ladder Match',
    hint: 'Difiere solo en Pack, Volume o Capacity (pág. 12)',
    baseText: 'Ladder Match',
    defaultNote: 'Pack',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Pack', wm: '', oc: '' }],
  },
  {
    id: 'nem_variant_ladder',
    workflow: 'nem',
    category: 'NEM Match',
    label: 'Variant Ladder Match',
    hint: 'Diferencia Line + Ladder combinadas (ej. Color y Pack)',
    baseText: 'Variant Ladder Match',
    defaultNote: 'Color|Pack',
    supportsAttributes: true,
    defaultAttributes: [
      { attr: 'Color', wm: '', oc: '' },
      { attr: 'Pack', wm: '', oc: '' },
    ],
  },
  {
    id: 'nem_similar',
    workflow: 'nem',
    category: 'NEM Match',
    label: 'Similar Match',
    hint: 'Atributos coinciden y solo cambia el patrón o diseño (Pattern / Design)',
    baseText: 'Similar Match',
    defaultNote: 'Design',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Design', wm: '', oc: '' }],
  },
  {
    id: 'nem_incorrect',
    workflow: 'nem',
    category: 'Incorrect Match',
    label: 'Incorrect Match — Atributos diferentes',
    hint: 'Diferencia no permitida por NEM',
    baseText: 'Product attributes are different',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'nem_not_sure',
    workflow: 'nem',
    category: 'Not Sure',
    label: 'Not Sure — Info insuficiente',
    hint: 'Faltan atributos clave o título y descripción se contradicen',
    baseText: 'Info not sufficient on competitor page',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'nem_comp_404',
    workflow: 'nem',
    category: 'Page Problem',
    label: 'Competitor Page Problem (404)',
    hint: 'Competidor en 404 / redirección · texto exacto obligatorio (punto 6 · sin comentarios extra)',
    baseText: 'Competitor 404 error',
    exactWordingOnly: true,
    fixedNote: 'Comp 404',
    defaultNote: 'Comp 404',
    supportsAttributes: false,
  },
  {
    id: 'nem_wm_404',
    workflow: 'nem',
    category: 'Page Problem',
    label: 'Reference Page Problem (WM 404)',
    hint: 'Referencia Walmart en 404 · texto exacto obligatorio (punto 7 · sin comentarios extra)',
    baseText: 'Walmart 404 error',
    exactWordingOnly: true,
    fixedNote: 'WM 404',
    defaultNote: 'WM 404',
    supportsAttributes: false,
  },

  // --- COSMO ---
  {
    id: 'cosmo_exact',
    workflow: 'cosmo',
    category: 'Match type',
    label: 'Exact Match (Note: N/A)',
    hint: 'Exact Match (disponible o Out of stock) · Reason Code: Blank · solo 1 SS · texto exacto obligatorio (punto 5 · sin comentarios extra)',
    baseText: 'Product and its attributes are matching',
    exactWordingOnly: true,
    allowOutOfStock: true,
    cvOutcome: 'exact',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'cosmo_no_match',
    workflow: 'cosmo',
    category: 'Match type',
    label: 'No Match — Atributos diferentes',
    hint: 'El producto o sus atributos no coinciden con Walmart',
    baseText: 'Product attributes are different',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available / Variant',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Size', wm: '', oc: '' }],
  },
  {
    id: 'cosmo_no_match_variant',
    workflow: 'cosmo',
    category: 'Match type',
    label: 'No Match — Solo otra variante',
    hint: 'No existe el producto idéntico; competidor solo vende otra variante · Reason Code: Variant Available',
    baseText: 'No match: competitor only sells a different variant',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Pack', wm: '', oc: '' }],
  },
  {
    id: 'cosmo_not_found',
    workflow: 'cosmo',
    category: 'Match type',
    label: 'Unavailable / Not Found — Item Not Available (Note: N/A)',
    hint: 'Producto exacto no encontrado en competidor · Note: N/A · Reason Code: Item Not Available · Site: google.com',
    baseText: 'Item Not Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: false,
  },
  {
    id: 'cosmo_diff_model',
    workflow: 'cosmo',
    category: 'Not Found',
    label: 'Not Found — Modelo diferente (Note: N/A)',
    hint: 'Solo otro modelo en OC · Note: N/A · Reason Code: Item Not Available',
    baseText: 'Different Model Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'cosmo_diff_size',
    workflow: 'cosmo',
    category: 'Not Found',
    label: 'Not Found — Talla / Tamaño diferente (Note: N/A)',
    hint: 'Solo otra talla/tamaño en OC · Note: N/A · Reason Code: Variant Available',
    baseText: 'Different Size Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'cosmo_diff_color_count',
    workflow: 'cosmo',
    category: 'Not Found',
    label: 'Not Found — Color y Count diferentes (Note: N/A)',
    hint: 'Solo otro color/cantidad en OC · Note: N/A · Reason Code: Variant Available',
    baseText: 'Different Color & Count Available On Competitor',
    cvOutcome: 'no_exact',
    cvReasonCode: 'Variant Available',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'cosmo_diff_custom',
    workflow: 'cosmo',
    category: 'Not Found',
    label: 'Not Found — Otro atributo diferente (Note: N/A)',
    hint: 'Constructor dinámico: "Different [Atributo(s)] Available On Competitor" · Note: N/A',
    baseText: 'Different Attribute Available On Competitor',
    notFoundDiffTemplate: true,
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available / Variant',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Color', wm: '', oc: '' }],
  },
  {
    id: 'cosmo_not_sure',
    workflow: 'cosmo',
    category: 'Match type',
    label: 'Not Sure — Info insuficiente',
    hint: 'Detalles críticos faltantes o ambiguos en referencia o competidor · 2 SS Google + 1 SS competidor',
    baseText: 'Info not sufficient on competitor page',
    cvOutcome: 'no_exact',
    cvReasonCode: 'N/A',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [],
  },
  {
    id: 'cosmo_comp_404',
    workflow: 'cosmo',
    category: 'Page Problem',
    label: 'Competitor Page Problem (404)',
    hint: '404, redirección a inicio o resultados en competidor · texto exacto obligatorio (punto 6 · sin comentarios extra)',
    baseText: 'Competitor 404 error',
    exactWordingOnly: true,
    cvOutcome: 'no_exact',
    cvReasonCode: 'Item Not Available',
    fixedNote: 'Comp 404',
    defaultNote: 'Comp 404',
    supportsAttributes: false,
  },
  {
    id: 'cosmo_ref_404',
    workflow: 'cosmo',
    category: 'Page Problem',
    label: 'Reference Page Problem (WM 404)',
    hint: 'Enlace de Walmart roto, 404 o sin info · Note: WM 404 · texto exacto obligatorio (punto 7 · sin comentarios extra)',
    baseText: 'Walmart 404 error',
    exactWordingOnly: true,
    cvOutcome: 'ref_error',
    cvReasonCode: 'N/A',
    fixedNote: 'WM 404',
    defaultNote: 'WM 404',
    supportsAttributes: false,
  },
  {
    id: 'cosmo_exp_match',
    workflow: 'cosmo',
    category: 'Explanation',
    label: 'Explanation — Exact Match (Sec. 12.6)',
    hint: 'Comparación atributo por atributo: Checked Brand (...), Model (...), Condition (New)...',
    baseText: 'Checked all key attributes — all match Walmart listing',
    cvOutcome: 'exact',
    explanationMode: 'match',
    fixedNote: 'N/A',
    defaultNote: 'N/A',
    supportsAttributes: true,
    defaultAttributes: [
      { attr: 'Brand', wm: '', oc: '' },
      { attr: 'Model', wm: '', oc: '' },
      { attr: 'Color', wm: '', oc: '' },
      { attr: 'Condition', wm: 'New', oc: '' },
    ],
  },
  {
    id: 'cosmo_exp_mismatch',
    workflow: 'cosmo',
    category: 'Explanation',
    label: 'Explanation — No Match / Variant (Sec. 12.6)',
    hint: 'Justificación de discrepancia atributo por atributo para campo Explanation',
    baseText: 'Checked key attributes — attributes do not match Walmart listing',
    cvOutcome: 'no_exact',
    explanationMode: 'mismatch',
    defaultNote: '',
    supportsAttributes: true,
    defaultAttributes: [{ attr: 'Size', wm: '', oc: '' }],
  },
]);

/**
 * Busca una plantilla por su identificador.
 * @param {string} templateId
 */
export function getTemplateById(templateId) {
  return SPARK_COMMENT_TEMPLATES.find((item) => item.id === templateId) || null;
}

/**
 * Devuelve las plantillas pertenecientes a un flujo (`normal`, `sparkcv`, `nem`, `cosmo`).
 * @param {string} workflowId
 */
export function getTemplatesForWorkflow(workflowId) {
  return SPARK_COMMENT_TEMPLATES.filter((item) => item.workflow === workflowId);
}

/**
 * Normaliza filas de atributos eliminando entradas completamente vacías.
 * @param {Array<{attr?: string, wm?: string, oc?: string}>} attributes
 */
function normalizeAttributeRows(attributes) {
  if (!Array.isArray(attributes)) return [];
  return attributes
    .map((row) => ({
      attr: String(row?.attr || '').trim(),
      wm: String(row?.wm || '').trim(),
      oc: String(row?.oc || '').trim(),
    }))
    .filter((row) => row.attr || row.wm || row.oc);
}

/**
 * Agrega sufijos opcionales ("Out of stock" y detalle extra) sin duplicar puntos finales.
 * @param {string} base
 * @param {boolean} outOfStock
 * @param {string} extraDetail
 * @param {boolean} [joinWithNewline=false]
 */
function appendCommentSuffixes(base, outOfStock, extraDetail, joinWithNewline = false) {
  const extras = [];
  const extraTrimmed = String(extraDetail || '').trim();
  const hasOutOfStockText = /\bout\s+of\s+stock\b/i.test(extraTrimmed);

  if (outOfStock && !hasOutOfStockText) {
    extras.push('Out of stock');
  }
  if (extraTrimmed) {
    extras.push(extraTrimmed);
  }
  if (!extras.length) return base;

  const suffix = extras.join('. ');
  if (joinWithNewline) {
    return `${base}\n${suffix}`;
  }
  const cleanBase = base.replace(/\.\s*$/, '');
  return `${cleanBase}. ${suffix}`;
}

/**
 * Construye el texto de Note estandarizado (palabras clave separadas por `|`, o valor fijo).
 * @param {{ templateId?: string, attributes?: Array<{attr?: string, wm?: string, oc?: string}>, defaultNote?: string }} [options]
 */
export function buildSparkNote(options = {}) {
  const { templateId = 'normal_exact', attributes = [], defaultNote = '' } = options;
  const template = getTemplateById(templateId);

  if (template && Object.prototype.hasOwnProperty.call(template, 'fixedNote') && template.fixedNote !== undefined) {
    return template.fixedNote;
  }

  const rows = normalizeAttributeRows(attributes);
  const seen = new Set();
  const names = [];
  for (const row of rows) {
    if (!row.attr) continue;
    const key = row.attr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(row.attr);
  }

  if (names.length > 0) {
    return names.join('|');
  }

  return template?.defaultNote ?? defaultNote ?? '';
}

function formatStandaloneOos(base, wmOos, ocOos) {
  if (!wmOos && !ocOos) return base;
  const oosSides = [];
  if (wmOos) oosSides.push('WM: Out of stock');
  if (ocOos) oosSides.push('OC: Out of stock');
  const cleanBase = base.replace(/\.\s*$/, '');
  return `${cleanBase} (${oosSides.join(', ')})`;
}

/**
 * Construye el cuerpo del comentario estandarizado en inglés según el Project Spark Training Guide.
 * @param {{
 *   templateId?: string,
 *   style?: 'single' | 'multi',
 *   attributes?: Array<{attr?: string, wm?: string, oc?: string}>,
 *   outOfStock?: boolean,
 *   outOfStockWm?: boolean,
 *   outOfStockOc?: boolean,
 *   extraDetail?: string,
 *   searchKeyword?: string,
 * }} [options]
 */
export function buildSparkComment(options = {}) {
  const {
    templateId = 'normal_exact',
    style = 'single',
    attributes = [],
    outOfStock = false,
    outOfStockWm = false,
    outOfStockOc = false,
    extraDetail = '',
    searchKeyword = '',
  } = options;

  const wmOos = Boolean(outOfStockWm);
  const ocOos = Boolean(outOfStockOc);
  const legacyOos = Boolean(outOfStock && !wmOos && !ocOos);

  const template = getTemplateById(templateId) || getTemplateById('normal_exact');
  if (!template) return '';

  // Puntos 5–7 (QC): Exact Match, Comp 404 y WM 404 no admiten texto extra; en Exact Match se permite indicar Out of stock (WM/OC).
  if (template.exactWordingOnly) {
    if (template.allowOutOfStock) {
      const baseWithOos = formatStandaloneOos(template.baseText, wmOos, ocOos);
      return appendCommentSuffixes(baseWithOos, legacyOos, '', false);
    }
    return template.baseText;
  }

  const rows = template.supportsAttributes ? normalizeAttributeRows(attributes) : [];

  if (template.searchPrefix) {
    const keyword = String(searchKeyword || '').trim();
    const rawBase = keyword ? `${template.searchPrefix}: ${keyword}` : template.searchPrefix;
    const base = formatStandaloneOos(rawBase, wmOos, ocOos);
    return appendCommentSuffixes(base, legacyOos, extraDetail, false);
  }

  if (template.explanationMode === 'match') {
    const parts = rows
      .filter((r) => r.attr && (r.wm || r.oc))
      .map((r) => `${r.attr} (${r.wm || r.oc})`);
    const rawBase = parts.length
      ? `Checked ${parts.join(', ')} — all match Walmart listing`
      : template.baseText;
    const base = formatStandaloneOos(rawBase, wmOos, ocOos);
    return appendCommentSuffixes(base, legacyOos, extraDetail, false);
  }

  if (template.explanationMode === 'mismatch') {
    const parts = rows
      .filter((r) => r.attr && (r.wm || r.oc))
      .map((r) => `${r.attr} (WM: ${r.wm || 'not mentioned'} vs OC: ${r.oc || 'not mentioned'})`);
    const rawBase = parts.length
      ? `Checked ${parts.join(', ')} — attributes do not match Walmart listing`
      : template.baseText;
    const base = formatStandaloneOos(rawBase, wmOos, ocOos);
    return appendCommentSuffixes(base, legacyOos, extraDetail, false);
  }

  let resolvedBase = template.baseText;
  if (template.notFoundDiffTemplate) {
    const seenAttr = new Set();
    const attrNames = [];
    for (const r of rows) {
      if (!r.attr) continue;
      const key = r.attr.toLowerCase();
      if (seenAttr.has(key)) continue;
      seenAttr.add(key);
      attrNames.push(r.attr);
    }
    if (attrNames.length > 0) {
      resolvedBase = `Different ${attrNames.join(' & ')} Available On Competitor`;
    }
  }

  const comparableRows = rows.filter((r) => r.wm || r.oc);
  if (!comparableRows.length) {
    if ((wmOos || ocOos) && style === 'multi' && template.supportsAttributes) {
      const baseTextWithPeriod = resolvedBase.endsWith('.')
        ? resolvedBase
        : `${resolvedBase}.`;
      const lines = [];
      if (wmOos) lines.push('WM: Out of stock.');
      if (ocOos) lines.push('OC: Out of stock.');
      lines.push(baseTextWithPeriod);
      return appendCommentSuffixes(lines.join('\n'), false, extraDetail, true);
    }
    const baseWithOos = formatStandaloneOos(resolvedBase, wmOos, ocOos);
    return appendCommentSuffixes(baseWithOos, legacyOos, extraDetail, false);
  }

  const wmPairs = comparableRows.map((r) => `${r.attr || 'Attribute'} is ${r.wm || 'not mentioned'}`);
  const ocPairs = comparableRows.map((r) => `${r.attr || 'Attribute'} is ${r.oc || 'not mentioned'}`);
  if (wmOos) wmPairs.push('Out of stock');
  if (ocOos) ocPairs.push('Out of stock');

  if (style === 'multi') {
    const baseTextWithPeriod = resolvedBase.endsWith('.')
      ? resolvedBase
      : `${resolvedBase}.`;
    const body = `WM: ${wmPairs.join(', ')}.\nOC: ${ocPairs.join(', ')}.\n${baseTextWithPeriod}`;
    return appendCommentSuffixes(body, legacyOos, extraDetail, true);
  }

  const body = `${resolvedBase} (WM: ${wmPairs.join(' | ')}, OC: ${ocPairs.join(' | ')})`;
  return appendCommentSuffixes(body, legacyOos, extraDetail, false);
}

/**
 * Devuelve los criterios NEW CV (Availability, Price Point, Brand Check) para plantillas CV/Cosmo.
 * @param {{ templateId?: string, outOfStock?: boolean, outOfStockWm?: boolean, outOfStockOc?: boolean }} [options]
 */
export function getNewCvChecklist({
  templateId,
  outOfStock = false,
  outOfStockWm = false,
  outOfStockOc = false,
} = {}) {
  const template = getTemplateById(templateId);
  if (!template?.cvOutcome) return null;

  const wmOos = Boolean(outOfStockWm);
  const ocOos = Boolean(outOfStockOc || (!wmOos && outOfStock));

  if (template.cvOutcome === 'exact') {
    let note;
    if (ocOos) {
      note =
        'Exact Match agotado en OC: Reason Code = Blank (NO usar Item Not Available); Availability = NO; Price Point según si aparece precio; confirmar marca en OC; Seller/Publisher = Brand o Seller. SS: solo 1 captura del competidor (sin pop-ups/banners).';
    } else if (wmOos) {
      note =
        'Exact Match disponible en OC (WM agotado): Reason Code = Blank (NO usar Item Not Available); Availability = YES; Price Point según si aparece precio; confirmar marca en OC; Seller/Publisher = Brand o Seller. SS: solo 1 captura del competidor (sin pop-ups/banners).';
    } else {
      note =
        'Exact Match disponible: Reason Code = Blank (NO usar Item Not Available); Availability = YES; Price Point según si aparece precio; confirmar marca en OC; Seller/Publisher = Brand o Seller. SS: solo 1 captura del competidor (sin pop-ups/banners).';
    }
    return {
      availability: ocOos ? 'NO' : 'YES',
      pricePoint: 'YES / NO',
      brandCheck: 'YES',
      sellerPublisher: 'Brand / Seller',
      reasonCode: 'Blank',
      note,
    };
  }

  if (template.cvOutcome === 'no_exact') {
    const reasonCode = template.cvReasonCode || 'Item Not Available';
    return {
      availability: 'N/A',
      pricePoint: 'N/A',
      brandCheck: 'YES / NO',
      sellerPublisher: 'N/A',
      reasonCode,
      note: `Sin Exact Match (o solo variante): Reason Code = ${reasonCode}; Availability y Price Point = N/A (no validar precio de variante); Brand Check = YES si la marca se vende en OC, NO si no está. SS: 2 capturas de búsqueda en Google + 1 captura adicional en competidor (sin pop-ups/banners).`,
    };
  }

  if (template.cvOutcome === 'ref_error') {
    return {
      availability: 'N/A',
      pricePoint: 'N/A',
      brandCheck: 'N/A',
      sellerPublisher: 'N/A',
      reasonCode: 'N/A',
      note: 'Error en la página de referencia (Ref): Availability, Price Point y Brand Check = N/A.',
    };
  }

  return null;
}

/**
 * Construye el texto automático para el campo `Explanation / supporting comments` (§12.6)
 * en flujos SparkCV y Cosmo, a partir de la plantilla, atributos y banderas actuales.
 * @param {{
 *   templateId?: string,
 *   attributes?: Array<{attr?: string, wm?: string, oc?: string}>,
 *   outOfStock?: boolean,
 *   outOfStockWm?: boolean,
 *   outOfStockOc?: boolean,
 *   extraDetail?: string,
 * }} [options]
 */
export function buildSparkExplanation(options = {}) {
  const {
    templateId = 'sparkcv_exact',
    attributes = [],
    outOfStock = false,
    outOfStockWm = false,
    outOfStockOc = false,
    extraDetail = '',
  } = options;

  const template = getTemplateById(templateId);
  if (!template) return '';
  if (template.workflow !== 'sparkcv' && template.workflow !== 'cosmo') return '';
  if (template.searchPrefix || template.explanationMode) return '';

  const wmOos = Boolean(outOfStockWm);
  const ocOos = Boolean(outOfStockOc);
  const legacyOos = Boolean(outOfStock && !wmOos && !ocOos);
  const rows = template.supportsAttributes ? normalizeAttributeRows(attributes) : [];

  const comparableRows = rows.filter((r) => r.attr && (r.wm || r.oc));
  const mismatchList = comparableRows
    .map((r) => `${r.attr} (WM: ${r.wm || 'not mentioned'} vs OC: ${r.oc || 'not mentioned'})`)
    .join(', ');
  const namedOnly = rows.filter((r) => r.attr && !r.wm && !r.oc).map((r) => r.attr);

  let baseSentence = '';
  if (template.cvOutcome === 'exact') {
    baseSentence = 'Checked Brand, Model, Color, Size, and Condition — all key attributes match the Walmart listing.';
  } else if (template.id === 'sparkcv_diff_attrs' || template.id === 'cosmo_no_match') {
    if (mismatchList) {
      baseSentence = `Checked ${mismatchList} — attributes do not match Walmart listing.`;
    } else if (namedOnly.length) {
      baseSentence = `Checked ${namedOnly.join(', ')} — attributes do not match Walmart listing.`;
    } else {
      baseSentence = 'Checked key attributes — attributes do not match Walmart listing.';
    }
  } else if (template.id === 'sparkcv_diff_products') {
    baseSentence = mismatchList
      ? `Checked ${mismatchList} — competitor listing is a different product from the Walmart item.`
      : 'Checked key attributes — competitor listing is a different product from the Walmart item.';
  } else if (template.id === 'sparkcv_not_available' || template.id === 'cosmo_not_found') {
    baseSentence = 'Searched competitor site and Google — exact Walmart product was not found on competitor.';
  } else if (template.id === 'sparkcv_diff_model' || template.id === 'cosmo_diff_model') {
    baseSentence = mismatchList
      ? `Searched competitor site and Google — exact Walmart product was not found; only a different model is available (${mismatchList}).`
      : 'Searched competitor site and Google — exact Walmart product was not found; only a different model is available on competitor.';
  } else if (template.id === 'sparkcv_diff_size' || template.id === 'cosmo_diff_size') {
    baseSentence = mismatchList
      ? `Searched competitor site and Google — exact Walmart product was not found; only a different size is available (${mismatchList}).`
      : 'Searched competitor site and Google — exact Walmart product was not found; only a different size is available on competitor.';
  } else if (template.id === 'sparkcv_diff_color_count' || template.id === 'cosmo_diff_color_count') {
    baseSentence = mismatchList
      ? `Searched competitor site and Google — exact Walmart product was not found; only a different color/count is available (${mismatchList}).`
      : 'Searched competitor site and Google — exact Walmart product was not found; only a different color/count is available on competitor.';
  } else if (template.id === 'sparkcv_diff_custom' || template.id === 'cosmo_diff_custom') {
    const attrLabel = namedOnly.join(' & ') || rows.map((r) => r.attr).filter(Boolean).join(' & ') || 'attribute';
    baseSentence = mismatchList
      ? `Searched competitor site and Google — exact Walmart product was not found; only a different ${attrLabel} is available (${mismatchList}).`
      : `Searched competitor site and Google — exact Walmart product was not found; only a different ${attrLabel} is available on competitor.`;
  } else if (template.id === 'sparkcv_variant_available' || template.id === 'cosmo_no_match_variant') {
    if (mismatchList) {
      baseSentence = `Searched competitor site — exact Walmart product was not found; only a different variant is available: ${mismatchList}.`;
    } else if (namedOnly.length) {
      baseSentence = `Searched competitor site — exact Walmart product was not found; only a different variant is available (${namedOnly.join(', ')}).`;
    } else {
      baseSentence = 'Searched competitor site — exact Walmart product was not found; only a different variant is available on competitor.';
    }
  } else if (
    template.id === 'sparkcv_ns_comp' ||
    template.id === 'sparkcv_ns_ref' ||
    template.id === 'sparkcv_ns_desc' ||
    template.id === 'sparkcv_ns_variants' ||
    template.id === 'cosmo_not_sure'
  ) {
    let prefix = 'Checked competitor page — key product information is insufficient to confirm a match';
    if (template.id === 'sparkcv_ns_ref') {
      prefix = 'Checked reference page — key product information is insufficient on the Walmart listing to confirm a match';
    } else if (template.id === 'sparkcv_ns_desc') {
      prefix = 'Checked competitor page — no description or comparable product details are available to confirm a match';
    } else if (template.id === 'sparkcv_ns_variants') {
      prefix = 'Checked competitor page — multiple product variants are listed without indicating which variant is linked';
    }
    if (mismatchList) {
      baseSentence = `${prefix} (${mismatchList}).`;
    } else if (namedOnly.length) {
      baseSentence = `${prefix} (${namedOnly.join(', ')}).`;
    } else {
      baseSentence = `${prefix}.`;
    }
  } else if (template.id === 'sparkcv_comp_404' || template.id === 'cosmo_comp_404') {
    baseSentence = 'Competitor page returned a 404 error or redirected to homepage/search results; unable to verify product.';
  } else if (template.id === 'sparkcv_wm_404' || template.id === 'cosmo_ref_404') {
    baseSentence = 'Walmart reference page returned a 404 error or broken link; unable to verify product.';
  } else {
    return '';
  }

  const parts = [baseSentence];
  const extraTrimmed = String(extraDetail || '').trim();
  const hasOosInExtra = /\bout\s+of\s+stock\b/i.test(extraTrimmed);

  if (!hasOosInExtra) {
    if (wmOos && ocOos) {
      parts.push('Both Walmart and competitor listings are out of stock.');
    } else if (wmOos) {
      parts.push('Walmart listing is out of stock.');
    } else if (ocOos) {
      parts.push('Competitor listing is out of stock.');
    } else if (legacyOos) {
      parts.push('Listing is out of stock.');
    }
  }

  if (extraTrimmed) {
    const cleanExtra = /[.!?]$/.test(extraTrimmed) ? extraTrimmed : `${extraTrimmed}.`;
    parts.push(cleanExtra);
  }

  return parts.join(' ');
}
