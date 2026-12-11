(() => {
  'use strict';

  if (window.__FULLCAP_COMMENT_HELPER_INSTALLED__) {
    return;
  }
  window.__FULLCAP_COMMENT_HELPER_INSTALLED__ = true;

  const HOST_ID = '__fullcap_spark_comment_host__';
  const MSG_TOGGLE_COMMENT_PANEL = 'TOGGLE_COMMENT_PANEL';

  const SPARK_NOTE_KEYWORDS = [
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
  ];

  const EXTRA_ATTRIBUTE_SUGGESTIONS = [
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
  ];

  const SPARK_QUICK_RULES = [
    {
      title: 'NEW CV + Availability, Price Point y Brand Check (págs. 10–13)',
      text: 'Exact Match (disponible o agotado) → Reason Code: Blank; en Exact Match Out of stock NO va en Comment ni en Note, usar Availability = NO (págs. 3–4). Price Point = YES/NO en Exact, N/A sin Exact o solo variante. Brand Check = buscar la marca en el competidor para confirmar presencia (YES/NO; N/A solo si error en Ref; en ABC CL elegir BRAND). Suggested URL = enlace de variante si existe (§12.4.7). Seller/Publisher = N/A en No Match, Ref Error o variante (§12.5.8).',
    },
    {
      title: 'QC · Reasignación, 404/403 y Texto Exacto (págs. 2–3, 25)',
      text: 'Reasignación sin revisar rúbricas: SS en español, sin timestamp o pop-ups que tapen vendedor/título/imagen/PDP (pop-ups pequeños que no tapen nada sí se aceptan). Texto exacto: Exact Match → "Product and its attributes are matching" / N/A; Comp 404 → "Competitor 404 error" / Comp 404; Comp 403 → "Compr error 403" / N/A (refrescar y dar tiempo primero); WM 404 → "Walmart 404 error" / WM 404. Error de Ref → SS del error + llenar tarea con N/A. Error de Comp → SS de Ref + SS del error + llenar con N/A + seleccionar Not Match. QC pág. 25: keywords en español son aceptables; Exact Match sin SS extra de búsquedas NO se rechaza; encontrar sin Google Lens también es válido.',
    },
    {
      title: 'Capturas (§12.7 · pág. 14), Google Lens y Reglas Operativas',
      text: 'Google Lens: NO tomar captura larga; usar "Solo Pantalla Visible" con fecha y hora (visible page only). Exact Match: al menos 1 SS clara del competidor (título e imagen; no hacen falta SS extra de búsquedas; NO usar LLMs para buscar). Not Found / Not Sure: adjuntar 1 SS de búsqueda en Google + 1 SS adicional del competidor (Google.com, limpiar pop-ups). Incluir advertencias del producto (warnings); garantía no requerida. NO registrarse ni iniciar sesión en competidores; correo Deccan solo para comunicaciones oficiales.',
    },
    {
      title: 'Tolerancias de tamaño y Dimensiones (págs. 6, 16–19)',
      text: 'Variaciones mínimas (ej. 0.01–0.03 in) → Exact Match (Reason Code: Size Tolerance / Measurement Difference). Diferencia grande (> 3 in en muebles) → Incorrect Match. Una página con dimensiones del producto y otra solo assembled dimensions, o dimensiones internas extra en un solo lado → Not Sure.',
    },
    {
      title: 'Marcas genéricas, Alcance MX y Condición (págs. 1, 9, 24)',
      text: 'Generic brands (pág. 24): si todo lo demás coincide → Exact Match (Normal y NEM). Condición: New ↔ New, Refurbished ↔ Refurbished, Reconditioned ↔ Reconditioned = compatible; New ↔ Refurbished/Reconditioned/Used/Open box = Incorrect; sin condición = New. Competidores MX: Mercado Libre, Amazon MX, Liverpool, Coppel, Bodega Aurrera, Chedraui, Sears, Soriana, La Comer, Super Aki, Farmacia San Pablo, Farmacias del Ahorro, Casa Ley, El Palacio de Hierro (US/CA/CN fuera de alcance).',
    },
    {
      title: 'Búsqueda y Atributos clave (págs. 4, 6–8, 13–15)',
      text: 'Search keyword: aceptado en español o inglés (§12.4.8); buscar primero con marca y título exactos (sin traducir) antes de términos relacionados. Unavailable (pausado/agotado) → "Not found. Item Not Available On Competitor" / N/A; Not Found (no existe) → "Not found" / N/A. Color faltante o >1 faltante → Not Sure; ≥1 distinto → Incorrect; NO marcar marca exclusiva (pág. 4).',
    },
    {
      title: 'Atributos obligatorios por categoría (pág. 8)',
      text: 'Joyería (incluso fantasía): todos los atributos deben coincidir; Muebles: marca, dimensión, acabado, set/count, material, diseño; Ropa/calzado/bolsos: marca, talla, color, género, edad, set/count; TVs: pantalla, resolución, tecnología, HDMI, modelo, streaming; Celulares: versión (locked/unlocked), modelo, capacidad, cámara, color; Llantas: load index, tamaño, speed rating.',
    },
  ];

  const SPARK_WORKFLOWS = [
    { id: 'normal', label: 'Normal', badge: 'SparkVal · Normal' },
    { id: 'sparkcv', label: 'SparkCV', badge: 'NEW CV · Buscar competidor' },
    { id: 'nem', label: 'NEM', badge: 'Not Exact Match' },
    { id: 'cosmo', label: 'Cosmo', badge: 'Cosmo · NEW CV (Sec. 12)' },
  ];

  const SPARK_COMMENT_TEMPLATES = [
    // --- NORMAL ---
    {
      id: 'normal_exact',
      workflow: 'normal',
      category: 'Match',
      label: 'Exact Match (Note: N/A)',
      hint: 'Producto exacto · Out of stock va en Availability (NO en Comment/Note · págs. 3–4) · al menos 1 SS clara del competidor',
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
      label: 'Unavailable — Not found. Item Not Available (Note: N/A)',
      hint: 'Presente en OC pero pausado/agotado o similar · pág. 2 · Note: N/A',
      baseText: 'Not found. Item Not Available On Competitor',
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'normal_not_found_only',
      workflow: 'normal',
      category: 'Not Found',
      label: 'Not Found — No encontrado (Note: N/A)',
      hint: 'Producto no encontrado en ningún lado · pág. 2 · Note: N/A',
      baseText: 'Not found',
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
      hint: '404, redirección a inicio o resultados · SS Ref + SS error + N/A + Not Match · pág. 2–3',
      baseText: 'Competitor 404 error',
      exactWordingOnly: true,
      fixedNote: 'Comp 404',
      defaultNote: 'Comp 404',
      supportsAttributes: false,
    },
    {
      id: 'normal_comp_403',
      workflow: 'normal',
      category: 'Page Problem',
      label: 'Competitor Page Problem (403)',
      hint: 'Error 403 en competidor (refrescar y dar tiempo primero; SS Ref + SS 403; N/A y Not Match · págs. 3 y 14)',
      baseText: 'Compr error 403',
      exactWordingOnly: true,
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'normal_wm_404',
      workflow: 'normal',
      category: 'Page Problem',
      label: 'Reference Page Problem (WM 404)',
      hint: '404, redirección a inicio o resultados en Walmart · SS error + llenar tarea con N/A · pág. 3',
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
      hint: 'Producto exacto · Reason Code: Blank · Out of stock va en Availability (NO en Comment/Note · págs. 3–4) · al menos 1 SS clara del competidor',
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
      label: 'Unavailable — Not found. Item Not Available (Note: N/A)',
      hint: 'Presente en OC pero pausado/agotado o similar · pág. 2 y 10 · Note: N/A · 1 SS Google + 1 SS competidor',
      baseText: 'Not found. Item Not Available On Competitor',
      cvOutcome: 'no_exact',
      cvReasonCode: 'Item Not Available',
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'sparkcv_not_found_only',
      workflow: 'sparkcv',
      category: 'Not Found',
      label: 'Not Found — No encontrado (Note: N/A)',
      hint: 'Producto no encontrado en ningún lado · pág. 2 y 10 · Note: N/A · Reason Code: Item Not Available · 1 SS Google + 1 SS competidor',
      baseText: 'Not found',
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
      hint: 'Solo otro modelo en OC · Note: N/A · Reason Code: Item Not Available · Site: google.com · 1 SS Google + 1 SS competidor',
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
      hint: 'Solo otra talla/tamaño en OC · Note: N/A · Reason Code: Variant Available · Site: google.com · 1 SS Google + 1 SS competidor',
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
      hint: 'Solo otro color/cantidad en OC · Note: N/A · Reason Code: Variant Available · Site: google.com · 1 SS Google + 1 SS competidor',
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
      hint: 'La página del competidor no tiene información suficiente · 1 SS Google + 1 SS competidor',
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
      hint: 'La página de referencia de Walmart no tiene información suficiente · 1 SS Google + 1 SS competidor',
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
      hint: 'El competidor no muestra descripción o imagen comparable · 1 SS Google + 1 SS competidor',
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
      hint: 'El competidor lista múltiples variantes sin indicar cuál está vinculada · 1 SS Google + 1 SS competidor',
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
      hint: 'Texto estándar de búsqueda para Explanation en SparkCV (keyword en español o inglés · §12.4.8, pág. 25)',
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
      hint: 'Texto estándar de búsqueda por título cuando no hay modelo (keyword en español o inglés · §12.4.8, pág. 25)',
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
      hint: '404, redirección a inicio o resultados · SS Ref + SS error + N/A + Not Match · pág. 3',
      baseText: 'Competitor 404 error',
      exactWordingOnly: true,
      cvOutcome: 'comp_error',
      cvReasonCode: 'N/A',
      fixedNote: 'Comp 404',
      defaultNote: 'Comp 404',
      supportsAttributes: false,
    },
    {
      id: 'sparkcv_comp_403',
      workflow: 'sparkcv',
      category: 'Page Problem',
      label: 'Competitor Page Problem (403)',
      hint: 'Error 403 en competidor (refrescar y dar tiempo primero; SS Ref + SS 403; N/A y Not Match · págs. 3 y 14)',
      baseText: 'Compr error 403',
      exactWordingOnly: true,
      cvOutcome: 'comp_error',
      cvReasonCode: 'N/A',
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'sparkcv_wm_404',
      workflow: 'sparkcv',
      category: 'Page Problem',
      label: 'Reference Page Problem (WM 404)',
      hint: '404 o enlace roto en Walmart · SS error + llenar tarea con N/A · pág. 3',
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
      hint: 'Producto exacto · Out of stock va en Availability (NO en Comment/Note · págs. 3–4) · al menos 1 SS clara del competidor',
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
      hint: 'Competidor en 404 / redirección · SS Ref + SS error + N/A + Not Match · pág. 3',
      baseText: 'Competitor 404 error',
      exactWordingOnly: true,
      fixedNote: 'Comp 404',
      defaultNote: 'Comp 404',
      supportsAttributes: false,
    },
    {
      id: 'nem_comp_403',
      workflow: 'nem',
      category: 'Page Problem',
      label: 'Competitor Page Problem (403)',
      hint: 'Error 403 en competidor (refrescar y dar tiempo primero; SS Ref + SS 403; N/A y Not Match · págs. 3 y 14)',
      baseText: 'Compr error 403',
      exactWordingOnly: true,
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'nem_wm_404',
      workflow: 'nem',
      category: 'Page Problem',
      label: 'Reference Page Problem (WM 404)',
      hint: 'Referencia Walmart en 404 · SS error + llenar tarea con N/A · pág. 3',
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
      hint: 'Exact Match · Reason Code: Blank · Out of stock va en Availability (NO en Comment/Note · págs. 3–4) · al menos 1 SS clara del competidor',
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
      label: 'Unavailable — Not found. Item Not Available (Note: N/A)',
      hint: 'Presente en OC pero pausado/agotado o similar · pág. 2 y 10 · Note: N/A · 1 SS Google + 1 SS competidor',
      baseText: 'Not found. Item Not Available On Competitor',
      cvOutcome: 'no_exact',
      cvReasonCode: 'Item Not Available',
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'cosmo_not_found_only',
      workflow: 'cosmo',
      category: 'Match type',
      label: 'Not Found — No encontrado (Note: N/A)',
      hint: 'Producto no encontrado en ningún lado · pág. 2 y 10 · Note: N/A · Reason Code: Item Not Available · 1 SS Google + 1 SS competidor',
      baseText: 'Not found',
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
      hint: 'Detalles críticos faltantes o ambiguos en referencia o competidor · 1 SS Google + 1 SS competidor',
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
      hint: '404, redirección a inicio o resultados en competidor · SS Ref + SS error + N/A + Not Match · pág. 3',
      baseText: 'Competitor 404 error',
      exactWordingOnly: true,
      cvOutcome: 'comp_error',
      cvReasonCode: 'N/A',
      fixedNote: 'Comp 404',
      defaultNote: 'Comp 404',
      supportsAttributes: false,
    },
    {
      id: 'cosmo_comp_403',
      workflow: 'cosmo',
      category: 'Page Problem',
      label: 'Competitor Page Problem (403)',
      hint: 'Error 403 en competidor (refrescar y dar tiempo primero; SS Ref + SS 403; N/A y Not Match · págs. 3 y 14)',
      baseText: 'Compr error 403',
      exactWordingOnly: true,
      cvOutcome: 'comp_error',
      cvReasonCode: 'N/A',
      fixedNote: 'N/A',
      defaultNote: 'N/A',
      supportsAttributes: false,
    },
    {
      id: 'cosmo_ref_404',
      workflow: 'cosmo',
      category: 'Page Problem',
      label: 'Reference Page Problem (WM 404)',
      hint: 'Enlace de Walmart roto, 404 o sin info · Note: WM 404 · SS error + llenar tarea con N/A · pág. 3',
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
  ];

  function getTemplateById(templateId) {
    return SPARK_COMMENT_TEMPLATES.find((item) => item.id === templateId) || null;
  }

  function getTemplatesForWorkflow(workflowId) {
    return SPARK_COMMENT_TEMPLATES.filter((item) => item.workflow === workflowId);
  }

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

  function buildSparkNote(options = {}) {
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

  function buildSparkComment(options = {}) {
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

    // Págs. 3–4: En Exact Match, 404 y 403 no se agrega Out of stock ni texto extra al Comment/Note (OOS solo actualiza Availability/Explanation).
    if (template.exactWordingOnly) {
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

  function getNewCvChecklist({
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
          'Exact Match agotado en OC: Reason Code = Blank (NO usar Item Not Available); Availability = NO (OOS no va en Comment/Note · págs. 3–4); Price Point según si aparece precio; buscar marca en OC para Brand Check; Seller/Publisher = Brand o Seller. SS: al menos 1 captura clara del competidor (con Google Lens usar "Solo Pantalla Visible").';
      } else if (wmOos) {
        note =
          'Exact Match disponible en OC (WM agotado): Reason Code = Blank (NO usar Item Not Available); Availability = YES (OOS no va en Comment/Note · págs. 3–4); Price Point según si aparece precio; buscar marca en OC para Brand Check; Seller/Publisher = Brand o Seller. SS: al menos 1 captura clara del competidor (con Google Lens usar "Solo Pantalla Visible").';
      } else {
        note =
          'Exact Match disponible: Reason Code = Blank (NO usar Item Not Available); Availability = YES; Price Point según si aparece precio; buscar marca en OC para Brand Check; Seller/Publisher = Brand o Seller. SS: al menos 1 captura clara del competidor (con Google Lens usar "Solo Pantalla Visible").';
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
        note: `Sin Exact Match (o solo variante): Reason Code = ${reasonCode}; Suggested URL si existe variante; Availability y Price Point = N/A (no validar precio de variante); Brand Check = buscar la marca en OC (YES si vende, NO si no está). SS: 1 captura de búsqueda en Google + 1 captura adicional en competidor (con Google Lens usar "Solo Pantalla Visible").`,
      };
    }

    if (template.cvOutcome === 'comp_error') {
      return {
        availability: 'N/A',
        pricePoint: 'N/A',
        brandCheck: 'N/A',
        sellerPublisher: 'N/A',
        reasonCode: 'N/A',
        note: 'Error en página del competidor (404/403): en 403 refrescar y dar tiempo primero; adjuntar SS de Referencia + SS del error en Competidor, llenar tarea con N/A y seleccionar "Not Match" (págs. 3 y 14).',
      };
    }

    if (template.cvOutcome === 'ref_error') {
      return {
        availability: 'N/A',
        pricePoint: 'N/A',
        brandCheck: 'N/A',
        sellerPublisher: 'N/A',
        reasonCode: 'N/A',
        note: 'Error en la página de referencia (Ref): adjuntar SS del error y llenar toda la tarea con N/A (Availability, Price Point, Brand Check y Seller = N/A · pág. 3).',
      };
    }

    return null;
  }

  function buildSparkExplanation(options = {}) {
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
    } else if (template.id === 'sparkcv_not_found_only' || template.id === 'cosmo_not_found_only') {
      baseSentence = 'Searched competitor site and Google — exact Walmart product was not found anywhere on competitor.';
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
    } else if (template.id === 'sparkcv_comp_403' || template.id === 'cosmo_comp_403') {
      baseSentence = 'Competitor page returned a 403 error even after refreshing and allowing time to load; unable to verify product.';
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

  // --- Estado e inserción en DOM ---
  let hostEl = null;
  let shadowRoot = null;
  let panelEl = null;
  let isVisible = false;
  let lastEditableTarget = null;

  const state = {
    workflow: 'normal',
    templateId: 'normal_exact',
    style: 'single',
    outOfStockWm: false,
    outOfStockOc: false,
    closeOnPaste: true,
    extraDetail: '',
    searchKeyword: '',
    attributes: [],
    commentEditedManually: false,
    noteEditedManually: false,
    explanationEditedManually: false,
  };

  let refs = {};
  let statusTimer = null;

  const EDITABLE_INPUT_TYPES = new Set(['', 'text', 'search', 'url', 'tel', 'email', 'number']);

  function isEditableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.id === HOST_ID) return false;
    if (hostEl && (el === hostEl || hostEl.contains(el) || el.getRootNode?.()?.host === hostEl)) {
      return false;
    }
    if (el.disabled || el.readOnly) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const inputType = String(el.type || 'text').toLowerCase();
      return EDITABLE_INPUT_TYPES.has(inputType);
    }
    if (el.isContentEditable) return true;
    return false;
  }

  function getDeepActiveElementExcludingHost() {
    let cur = document.activeElement;
    const visited = new Set();
    while (cur && !visited.has(cur)) {
      visited.add(cur);
      if (cur === hostEl) return null;
      if (cur.shadowRoot && cur.shadowRoot.activeElement) {
        cur = cur.shadowRoot.activeElement;
        continue;
      }
      if (cur.tagName === 'IFRAME') {
        try {
          if (cur.contentDocument && cur.contentDocument.activeElement) {
            cur = cur.contentDocument.activeElement;
            continue;
          }
        } catch {
          break;
        }
      }
      break;
    }
    return isEditableElement(cur) ? cur : null;
  }

  function describeTarget(el) {
    if (!el || !el.isConnected) return 'Ninguno (copiará al portapapeles)';
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const aria = el.getAttribute?.('aria-label') || el.getAttribute?.('placeholder') || el.name || '';
    const detail = aria ? ` (${aria.slice(0, 26)})` : '';
    return `<${tag}${id}>${detail}`;
  }

  async function copyTextToClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // continuar al respaldo con textarea temporal
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('translate', 'no');
      ta.className = 'notranslate';
      ta.style.cssText =
        'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      ta.remove();
      return copied;
    } catch {
      return false;
    }
  }

  function dispatchInputEvents(target, text) {
    try {
      target.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType: 'insertText',
          data: text,
        }),
      );
    } catch {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    target.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function insertTextIntoTarget(target, text) {
    if (!target || !target.isConnected || !isEditableElement(target)) {
      return { inserted: false, reason: 'no-target' };
    }

    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }

    const tag = target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      const proto = tag === 'TEXTAREA' ? window.HTMLTextAreaElement?.prototype : window.HTMLInputElement?.prototype;
      const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (descriptor && typeof descriptor.set === 'function') {
        descriptor.set.call(target, text);
      } else {
        target.value = text;
      }
      try {
        if (typeof target.setSelectionRange === 'function') {
          target.setSelectionRange(text.length, text.length);
        }
      } catch {
        // ciertos tipos de input no soportan setSelectionRange
      }
      dispatchInputEvents(target, text);
      return { inserted: true, method: 'value-setter' };
    }

    if (target.isContentEditable) {
      let usedExecCommand = false;
      try {
        const range = document.createRange();
        range.selectNodeContents(target);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
          usedExecCommand = document.execCommand('insertText', false, text);
        }
      } catch {
        usedExecCommand = false;
      }

      if (!usedExecCommand || target.textContent !== text) {
        target.textContent = text;
        try {
          const range = document.createRange();
          range.selectNodeContents(target);
          range.collapse(false);
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
        } catch {
          // ignorar
        }
        dispatchInputEvents(target, text);
      }
      return { inserted: true, method: 'contenteditable' };
    }

    return { inserted: false, reason: 'unsupported' };
  }

  function setStatus(message, isError = false) {
    if (!refs.statusEl) return;
    refs.statusEl.textContent = message;
    refs.statusEl.classList.toggle('is-error', isError);
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      if (refs.statusEl) {
        refs.statusEl.textContent = '';
        refs.statusEl.classList.remove('is-error');
      }
    }, 3200);
  }

  function updateTargetBadge() {
    if (!refs.targetBadgeEl) return;
    const validTarget = lastEditableTarget && lastEditableTarget.isConnected && isEditableElement(lastEditableTarget)
      ? lastEditableTarget
      : null;
    refs.targetBadgeEl.textContent = `Destino: ${describeTarget(validTarget)}`;
    refs.targetBadgeEl.classList.toggle('has-target', Boolean(validTarget));
  }

  function saveCommentPrefs() {
    try {
      chrome.storage?.local?.set({
        commentWorkflow: state.workflow,
        commentStyle: state.style,
      });
    } catch {
      // ignorar si storage no está disponible en este contexto
    }
  }

  function syncPreviews({ forceComment = true, forceNote = true, forceExplanation = true } = {}) {
    if (forceComment || !state.commentEditedManually) {
      state.commentEditedManually = false;
      if (refs.commentPreviewEl) {
        refs.commentPreviewEl.value = buildSparkComment({
          templateId: state.templateId,
          style: state.style,
          attributes: state.attributes,
          outOfStockWm: state.outOfStockWm,
          outOfStockOc: state.outOfStockOc,
          extraDetail: state.extraDetail,
          searchKeyword: state.searchKeyword,
        });
      }
    }

    if (forceNote || !state.noteEditedManually) {
      state.noteEditedManually = false;
      if (refs.notePreviewEl) {
        refs.notePreviewEl.value = buildSparkNote({
          templateId: state.templateId,
          attributes: state.attributes,
        });
      }
    }

    const autoExplanation = buildSparkExplanation({
      templateId: state.templateId,
      attributes: state.attributes,
      outOfStockWm: state.outOfStockWm,
      outOfStockOc: state.outOfStockOc,
      extraDetail: state.extraDetail,
    });
    if (refs.explanationWrapEl) {
      refs.explanationWrapEl.classList.toggle('hidden', !autoExplanation);
    }
    if (forceExplanation || !state.explanationEditedManually) {
      state.explanationEditedManually = false;
      if (refs.explanationPreviewEl) {
        refs.explanationPreviewEl.value = autoExplanation;
      }
    }
  }

  function renderWorkflowTabs() {
    if (!refs.tabsEl) return;
    refs.tabsEl.textContent = '';
    for (const wf of SPARK_WORKFLOWS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-btn${state.workflow === wf.id ? ' active' : ''}`;
      btn.textContent = wf.label;
      btn.title = wf.badge;
      btn.dataset.workflow = wf.id;
      btn.addEventListener('click', () => {
        if (state.workflow === wf.id) return;
        state.workflow = wf.id;
        const list = getTemplatesForWorkflow(wf.id);
        if (list.length) {
          selectTemplate(list[0].id);
        }
        saveCommentPrefs();
      });
      refs.tabsEl.appendChild(btn);
    }
  }

  function renderTemplateList() {
    if (!refs.templateGridEl) return;
    refs.templateGridEl.textContent = '';
    const templates = getTemplatesForWorkflow(state.workflow);

    for (const tpl of templates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tpl-btn${state.templateId === tpl.id ? ' active' : ''}`;
      btn.dataset.templateId = tpl.id;

      const catSpan = document.createElement('span');
      catSpan.className = 'tpl-cat';
      catSpan.textContent = tpl.category;

      const lblSpan = document.createElement('span');
      lblSpan.className = 'tpl-label';
      lblSpan.textContent = tpl.label;

      btn.appendChild(catSpan);
      btn.appendChild(lblSpan);
      btn.title = tpl.baseText;
      btn.addEventListener('click', () => selectTemplate(tpl.id));
      refs.templateGridEl.appendChild(btn);
    }

    const activeTpl = getTemplateById(state.templateId);
    if (refs.hintEl) {
      refs.hintEl.textContent = activeTpl?.hint || '';
    }
  }

  function renderDynamicInputs() {
    const tpl = getTemplateById(state.templateId);
    const showSearch = Boolean(tpl?.searchPrefix);
    const showAttrs = Boolean(tpl?.supportsAttributes);

    if (refs.searchWrapEl) {
      refs.searchWrapEl.classList.toggle('hidden', !showSearch);
    }
    if (refs.attrsWrapEl) {
      refs.attrsWrapEl.classList.toggle('hidden', !showAttrs);
    }
    if (refs.styleToggleLabelEl) {
      refs.styleToggleLabelEl.classList.toggle('hidden', !showAttrs || Boolean(tpl?.explanationMode));
    }
    if (refs.extraDetailEl) {
      const exactOnly = Boolean(tpl?.exactWordingOnly);
      refs.extraDetailEl.disabled = exactOnly;
      if (!exactOnly) {
        refs.extraDetailEl.placeholder = 'Detalle extra opcional (si aplica)';
      } else if (tpl?.allowOutOfStock) {
        refs.extraDetailEl.placeholder =
          'Exact Match: sin texto extra; Out of stock actualiza Availability/Explanation (págs. 3–4)';
      } else {
        refs.extraDetailEl.placeholder = 'Bloqueado en 404/403 (texto exacto obligatorio · QC)';
      }
    }
    const disableOos = Boolean(tpl?.exactWordingOnly && !tpl?.allowOutOfStock);
    if (refs.optOosWmEl) refs.optOosWmEl.disabled = disableOos;
    if (refs.optOosOcEl) refs.optOosOcEl.disabled = disableOos;

    if (!showAttrs || !refs.attrRowsEl) return;

    const isMatchExplanation = tpl?.explanationMode === 'match';
    if (refs.attrColOcHeaderEl) {
      refs.attrColOcHeaderEl.classList.toggle('hidden', isMatchExplanation);
    }
    if (refs.attrColWmHeaderEl) {
      refs.attrColWmHeaderEl.textContent = isMatchExplanation ? 'Valor verificado' : 'Walmart (WM)';
    }

    refs.attrRowsEl.textContent = '';
    state.attributes.forEach((row, index) => {
      const rowEl = document.createElement('div');
      rowEl.className = `attr-row${isMatchExplanation ? ' single-val' : ''}`;

      const attrInput = document.createElement('input');
      attrInput.type = 'text';
      attrInput.className = 'field-input attr-name';
      attrInput.placeholder = 'Atributo (Color, Size...)';
      attrInput.setAttribute('list', 'fullcap-spark-keywords');
      attrInput.value = row.attr || '';
      attrInput.addEventListener('input', (e) => {
        state.attributes[index].attr = e.target.value;
        syncPreviews({ forceComment: true, forceNote: true, forceExplanation: true });
      });

      const wmInput = document.createElement('input');
      wmInput.type = 'text';
      wmInput.className = 'field-input';
      wmInput.placeholder = isMatchExplanation ? 'Valor (ej. Sony)' : 'WM valor';
      wmInput.value = row.wm || '';
      wmInput.addEventListener('input', (e) => {
        state.attributes[index].wm = e.target.value;
        syncPreviews({ forceComment: true, forceNote: false, forceExplanation: true });
      });

      rowEl.appendChild(attrInput);
      rowEl.appendChild(wmInput);

      if (!isMatchExplanation) {
        const ocInput = document.createElement('input');
        ocInput.type = 'text';
        ocInput.className = 'field-input';
        ocInput.placeholder = 'OC valor';
        ocInput.value = row.oc || '';
        ocInput.addEventListener('input', (e) => {
          state.attributes[index].oc = e.target.value;
          syncPreviews({ forceComment: true, forceNote: false, forceExplanation: true });
        });
        rowEl.appendChild(ocInput);
      }

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'icon-btn';
      removeBtn.title = 'Quitar fila';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        state.attributes.splice(index, 1);
        renderDynamicInputs();
        syncPreviews({ forceComment: true, forceNote: true, forceExplanation: true });
      });
      rowEl.appendChild(removeBtn);

      refs.attrRowsEl.appendChild(rowEl);
    });
  }

  function getNewCvPillClass(value) {
    if (value === 'YES') return 'val-yes';
    if (value === 'NO') return 'val-no';
    if (value === 'N/A') return 'val-na';
    return 'val-either';
  }

  function renderNewCvChecklist() {
    if (!refs.newCvBoxEl || !refs.newCvPillsEl || !refs.newCvNoteEl) return;
    const info = getNewCvChecklist({
      templateId: state.templateId,
      outOfStockWm: state.outOfStockWm,
      outOfStockOc: state.outOfStockOc,
    });
    if (!info) {
      refs.newCvBoxEl.classList.add('hidden');
      refs.newCvPillsEl.textContent = '';
      refs.newCvNoteEl.textContent = '';
      return;
    }

    refs.newCvBoxEl.classList.remove('hidden');
    refs.newCvPillsEl.textContent = '';

    const entries = [
      ['Availability', info.availability],
      ['Price Point', info.pricePoint],
      ['Brand Check', info.brandCheck],
      ['Seller/Publisher', info.sellerPublisher],
      ['Reason Code', info.reasonCode],
    ];
    for (const [label, val] of entries) {
      if (!val) continue;
      const pill = document.createElement('span');
      pill.className = `newcv-pill ${getNewCvPillClass(val)}`;
      pill.textContent = `${label}: ${val}`;
      refs.newCvPillsEl.appendChild(pill);
    }
    refs.newCvNoteEl.textContent = info.note;
  }

  function selectTemplate(templateId) {
    const tpl = getTemplateById(templateId);
    if (!tpl) return;
    state.templateId = tpl.id;
    state.workflow = tpl.workflow;
    state.attributes = Array.isArray(tpl.defaultAttributes)
      ? tpl.defaultAttributes.map((r) => ({ attr: r.attr || '', wm: r.wm || '', oc: r.oc || '' }))
      : [];
    renderWorkflowTabs();
    renderTemplateList();
    renderNewCvChecklist();
    renderDynamicInputs();
    syncPreviews({ forceComment: true, forceNote: true, forceExplanation: true });
  }

  async function handlePasteOrCopy({ text, insertIntoField, label }) {
    const content = String(text || '');
    const target =
      insertIntoField && lastEditableTarget && lastEditableTarget.isConnected && isEditableElement(lastEditableTarget)
        ? lastEditableTarget
        : null;

    if (!content.trim()) {
      const copiedEmpty = await copyTextToClipboard('');
      if (target && target.isConnected) {
        insertTextIntoTarget(target, '');
      }
      setStatus(`${label}: vacío (${copiedEmpty ? 'limpiado' : 'listo'}).`);
      return;
    }

    const copied = await copyTextToClipboard(content);

    if (insertIntoField) {
      if (target && target.isConnected) {
        const result = insertTextIntoTarget(target, content);
        if (result.inserted) {
          setStatus(`✓ ${label} pegado${copied ? ' y copiado' : ''}.`);
          if (state.closeOnPaste && label === 'Comentario') {
            hidePanel(false);
          }
          return;
        }
      }
      setStatus(`✓ ${label} copiado al portapapeles (sin campo de texto activo).`);
      return;
    }

    setStatus(copied ? `✓ ${label} copiado al portapapeles.` : `No se pudo copiar ${label}.`, !copied);
  }

  function setupDragging(headerEl) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;

    headerEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = panelEl.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      panelEl.style.right = 'auto';
      panelEl.style.bottom = 'auto';
      panelEl.style.left = `${originLeft}px`;
      panelEl.style.top = `${originTop}px`;
      headerEl.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });

    headerEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxLeft = Math.max(8, window.innerWidth - panelEl.offsetWidth - 8);
      const maxTop = Math.max(8, window.innerHeight - panelEl.offsetHeight - 8);
      const nextLeft = Math.min(Math.max(8, originLeft + dx), maxLeft);
      const nextTop = Math.min(Math.max(8, originTop + dy), maxTop);
      panelEl.style.left = `${nextLeft}px`;
      panelEl.style.top = `${nextTop}px`;
    });

    const stopDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        headerEl.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignorar
      }
    };

    headerEl.addEventListener('pointerup', stopDrag);
    headerEl.addEventListener('pointercancel', stopDrag);
  }

  function buildPanelDom() {
    if (hostEl && shadowRoot) return;

    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.setAttribute('translate', 'no');
    hostEl.className = 'notranslate';
    hostEl.style.cssText =
      'all: initial; position: fixed; z-index: 2147483647; inset: 0; pointer-events: none;';

    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = `
      :host { all: initial; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
      *, *::before, *::after { box-sizing: border-box; }
      button, input, textarea { font-family: inherit; }
      .hidden { display: none !important; }
      .panel {
        pointer-events: auto;
        position: fixed;
        right: 18px;
        bottom: 18px;
        width: min(460px, calc(100vw - 24px));
        max-height: calc(100vh - 32px);
        display: flex;
        flex-direction: column;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 12px;
        box-shadow: 0 20px 50px rgba(2, 6, 23, 0.78);
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
        font-size: 12.5px;
        overflow: hidden;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        background: linear-gradient(135deg, #172554, #0f172a);
        border-bottom: 1px solid #334155;
        cursor: move;
        user-select: none;
        flex-shrink: 0;
      }
      .title-wrap { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .title-row { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; }
      .kbd {
        font-family: ui-monospace, monospace;
        font-size: 10px;
        padding: 1px 6px;
        border-radius: 4px;
        background: rgba(34, 211, 238, 0.14);
        border: 1px solid rgba(34, 211, 238, 0.35);
        color: #67e8f9;
      }
      .target-badge {
        font-size: 10.5px;
        color: #94a3b8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .target-badge.has-target { color: #a7f3d0; }
      .close-btn {
        background: rgba(30, 41, 59, 0.9);
        color: #cbd5e1;
        border: 1px solid #334155;
        border-radius: 7px;
        width: 26px;
        height: 26px;
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        flex-shrink: 0;
      }
      .close-btn:hover { background: #334155; color: #fff; }
      .body {
        padding: 10px 12px 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
      }
      .body > * { flex-shrink: 0; }
      .tabs {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 5px;
      }
      .tab-btn {
        background: #1e293b;
        color: #94a3b8;
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 6px 4px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.12s ease;
      }
      .tab-btn:hover { border-color: #475569; color: #e2e8f0; }
      .tab-btn.active {
        background: rgba(34, 211, 238, 0.16);
        border-color: #22d3ee;
        color: #cffafe;
      }
      .tpl-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 5px;
        flex-shrink: 0;
      }
      .tpl-btn {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: center;
        gap: 2px;
        min-height: 40px;
        text-align: left;
        background: #1e293b;
        color: #e2e8f0;
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 5px 8px;
        cursor: pointer;
      }
      .tpl-btn:hover { border-color: #38bdf8; background: #263449; }
      .tpl-btn.active {
        border-color: #22d3ee;
        background: rgba(14, 116, 144, 0.35);
      }
      .tpl-cat {
        font-size: 9.5px;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        color: #38bdf8;
        font-weight: 700;
      }
      .tpl-label { font-size: 11px; font-weight: 600; line-height: 1.25; }
      .hint {
        font-size: 11px;
        color: #94a3b8;
        background: rgba(15, 23, 42, 0.6);
        border-left: 2px solid #38bdf8;
        padding: 4px 8px;
        border-radius: 0 6px 6px 0;
      }
      .section-box {
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .attr-header {
        display: grid;
        grid-template-columns: 1.05fr 1fr 1fr 24px;
        gap: 5px;
        font-size: 10.5px;
        font-weight: 600;
        color: #94a3b8;
      }
      .attr-row {
        display: grid;
        grid-template-columns: 1.05fr 1fr 1fr 24px;
        gap: 5px;
        align-items: center;
      }
      .attr-row.single-val { grid-template-columns: 1.05fr 1.6fr 24px; }
      .field-input, .preview-area {
        width: 100%;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 5px 7px;
        font-size: 11.5px;
        font-family: inherit;
      }
      .field-input:focus, .preview-area:focus {
        outline: none;
        border-color: #22d3ee;
      }
      .preview-area { resize: vertical; min-height: 54px; line-height: 1.38; }
      .explanation-area { min-height: 44px; }
      .icon-btn {
        background: #0f172a;
        color: #94a3b8;
        border: 1px solid #334155;
        border-radius: 6px;
        height: 26px;
        cursor: pointer;
        font-size: 14px;
      }
      .icon-btn:hover { color: #fca5a5; border-color: #ef4444; }
      .add-attr-btn {
        align-self: flex-start;
        background: transparent;
        color: #67e8f9;
        border: 1px dashed rgba(34, 211, 238, 0.45);
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 11px;
        cursor: pointer;
      }
      .add-attr-btn:hover { background: rgba(34, 211, 238, 0.1); }
      .options-row {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        align-items: center;
      }
      .chk {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        color: #cbd5e1;
        cursor: pointer;
      }
      .chk input { accent-color: #22d3ee; }
      .preview-label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 600;
        color: #cbd5e1;
      }
      .mini-link {
        background: none;
        border: none;
        color: #38bdf8;
        font-size: 10.5px;
        cursor: pointer;
        padding: 0;
      }
      .mini-link:hover { text-decoration: underline; }
      .actions-grid {
        display: grid;
        grid-template-columns: 1.5fr 1fr;
        gap: 6px;
      }
      .note-actions-row {
        display: grid;
        grid-template-columns: 1fr auto auto;
        gap: 6px;
        align-items: center;
      }
      .btn {
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 7px 10px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        background: #1e293b;
        color: #f8fafc;
      }
      .btn:hover { border-color: #475569; background: #263449; }
      .btn-primary {
        background: linear-gradient(135deg, #06b6d4, #2563eb);
        border-color: transparent;
        color: #fff;
      }
      .btn-primary:hover { filter: brightness(1.08); }
      .btn-note {
        background: rgba(16, 185, 129, 0.16);
        border-color: rgba(16, 185, 129, 0.45);
        color: #a7f3d0;
      }
      .btn-note:hover { background: rgba(16, 185, 129, 0.28); }
      .btn-exp {
        background: rgba(139, 92, 246, 0.18);
        border-color: rgba(139, 92, 246, 0.45);
        color: #ddd6fe;
      }
      .btn-exp:hover { background: rgba(139, 92, 246, 0.3); }
      .status-bar {
        min-height: 15px;
        font-size: 11px;
        color: #6ee7b7;
      }
      .status-bar.is-error { color: #fca5a5; }
      .guide-details {
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 6px 8px;
      }
      .guide-summary {
        cursor: pointer;
        font-size: 11px;
        font-weight: 600;
        color: #93c5fd;
        user-select: none;
      }
      .guide-list {
        margin-top: 6px;
        max-height: 130px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 11px;
        line-height: 1.35;
        color: #cbd5e1;
      }
      .guide-item {
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 5px 7px;
      }
      .guide-item strong {
        color: #67e8f9;
        display: block;
        margin-bottom: 2px;
      }
      .newcv-box {
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 7px 8px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .newcv-title {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        color: #93c5fd;
      }
      .newcv-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }
      .newcv-pill {
        font-size: 10.5px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 999px;
        border: 1px solid #334155;
        background: #1e293b;
        color: #cbd5e1;
      }
      .newcv-pill.val-yes {
        background: rgba(16, 185, 129, 0.16);
        border-color: rgba(16, 185, 129, 0.45);
        color: #a7f3d0;
      }
      .newcv-pill.val-no {
        background: rgba(239, 68, 68, 0.16);
        border-color: rgba(239, 68, 68, 0.45);
        color: #fca5a5;
      }
      .newcv-pill.val-na {
        background: rgba(100, 116, 139, 0.22);
        border-color: rgba(100, 116, 139, 0.45);
        color: #cbd5e1;
      }
      .newcv-pill.val-either {
        background: rgba(56, 189, 248, 0.15);
        border-color: rgba(56, 189, 248, 0.45);
        color: #bae6fd;
      }
      .newcv-note {
        font-size: 10.5px;
        line-height: 1.35;
        color: #94a3b8;
      }
      .author-credit {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding-top: 6px;
        border-top: 1px solid #334155;
        font-size: 10.5px;
        color: #94a3b8;
      }
      .author-credit strong { color: #cbd5e1; font-weight: 600; }
      .author-link { color: #38bdf8; text-decoration: none; font-weight: 600; }
      .author-link:hover { text-decoration: underline; color: #7dd3fc; }
    `;

    panelEl = document.createElement('section');
    panelEl.className = 'panel notranslate';
    panelEl.setAttribute('role', 'dialog');
    panelEl.setAttribute('aria-modal', 'false');
    panelEl.setAttribute('aria-label', 'Project Spark Comments');
    panelEl.setAttribute('translate', 'no');

    panelEl.innerHTML = `
      <header class="header" data-drag-handle="1">
        <div class="title-wrap">
          <div class="title-row">
            <span>Project Spark · Comentarios</span>
            <span class="kbd">Alt+Shift+C</span>
          </div>
          <div class="target-badge" id="fc-target-badge">Destino: Ninguno</div>
        </div>
        <button type="button" class="close-btn" id="fc-close-btn" title="Cerrar (Esc)">×</button>
      </header>
      <div class="body">
        <div class="tabs" id="fc-tabs"></div>
        <div class="tpl-grid" id="fc-tpl-grid"></div>
        <div class="hint" id="fc-hint"></div>

        <div class="newcv-box hidden" id="fc-newcv-box">
          <div class="newcv-title">NEW CV · Criterios</div>
          <div class="newcv-pills" id="fc-newcv-pills"></div>
          <div class="newcv-note" id="fc-newcv-note"></div>
        </div>

        <div class="section-box hidden" id="fc-search-wrap">
          <div class="preview-label-row">
            <span>Palabra clave o Model Number buscado (en inglés · §12.4)</span>
          </div>
          <input type="text" class="field-input" id="fc-search-keyword" placeholder="Ej. KL-N50 or product title in English">
        </div>

        <div class="section-box hidden" id="fc-attrs-wrap">
          <div class="attr-header">
            <span>Atributo</span>
            <span id="fc-col-wm">Walmart (WM)</span>
            <span id="fc-col-oc">Competidor (OC)</span>
            <span></span>
          </div>
          <div id="fc-attr-rows"></div>
          <button type="button" class="add-attr-btn" id="fc-add-attr">+ Agregar atributo</button>
        </div>

        <div class="section-box">
          <div class="options-row">
            <label class="chk" title="Walmart (WM) agotado o sin precio">
              <input type="checkbox" id="fc-opt-oos-wm">
              <span>Out of stock: WM</span>
            </label>
            <label class="chk" title="Competidor (OC) agotado o sin precio">
              <input type="checkbox" id="fc-opt-oos-oc">
              <span>Out of stock: OC</span>
            </label>
            <label class="chk" id="fc-style-label">
              <input type="checkbox" id="fc-opt-single" checked>
              <span>Formato 1 línea</span>
            </label>
            <label class="chk">
              <input type="checkbox" id="fc-opt-close" checked>
              <span>Cerrar al pegar</span>
            </label>
          </div>
          <input type="text" class="field-input" id="fc-extra-detail" placeholder="Detalle extra opcional (si aplica)">
        </div>

        <div class="section-box">
          <div class="preview-label-row">
            <span>Vista previa — Comment (EN)</span>
            <button type="button" class="mini-link" id="fc-reset-comment">Regenerar</button>
          </div>
          <textarea class="preview-area" id="fc-comment-preview" rows="3"></textarea>
          <div class="actions-grid">
            <button type="button" class="btn btn-primary" id="fc-paste-comment">Pegar comentario (Ctrl+Enter)</button>
            <button type="button" class="btn" id="fc-copy-comment">Copiar comentario</button>
          </div>

          <div class="preview-label-row" style="margin-top: 4px;">
            <span>Note (palabras clave con |)</span>
            <button type="button" class="mini-link" id="fc-reset-note">Regenerar</button>
          </div>
          <div class="note-actions-row">
            <input type="text" class="field-input" id="fc-note-preview" placeholder="(N/A en Exact Match)">
            <button type="button" class="btn btn-note" id="fc-paste-note">Pegar Note</button>
            <button type="button" class="btn" id="fc-copy-note">Copiar</button>
          </div>
          <div class="hidden" id="fc-explanation-wrap" style="margin-top: 4px; display: flex; flex-direction: column; gap: 6px;">
            <div class="preview-label-row">
              <span>Explanation / supporting comments (EN)</span>
              <button type="button" class="mini-link" id="fc-reset-explanation">Regenerar</button>
            </div>
            <textarea class="preview-area explanation-area" id="fc-explanation-preview" rows="2"></textarea>
            <div class="actions-grid">
              <button type="button" class="btn btn-exp" id="fc-paste-explanation">Pegar Explanation</button>
              <button type="button" class="btn" id="fc-copy-explanation">Copiar Explanation</button>
            </div>
          </div>
        </div>

        <div class="status-bar" id="fc-status"></div>

        <details class="guide-details" id="fc-quick-guide">
          <summary class="guide-summary">Guía rápida (NEW CV · QC · Tolerancias · Condición · Monedas)</summary>
          <div class="guide-list" id="fc-guide-list"></div>
        </details>
        <div class="author-credit">
          <span>Hecho por <strong>Jesus Faustino Hernandez Conde</strong></span>
          <a href="https://github.com/jesusfhdzcnd-ML" target="_blank" rel="noopener noreferrer" class="author-link">GitHub · @jesusfhdzcnd-ML</a>
        </div>
      </div>

      <datalist id="fullcap-spark-keywords"></datalist>
    `;

    shadowRoot.appendChild(styleEl);
    shadowRoot.appendChild(panelEl);

    const datalist = shadowRoot.getElementById('fullcap-spark-keywords');
    for (const kw of [...SPARK_NOTE_KEYWORDS, ...EXTRA_ATTRIBUTE_SUGGESTIONS]) {
      const opt = document.createElement('option');
      opt.value = kw;
      datalist.appendChild(opt);
    }

    const guideListEl = shadowRoot.getElementById('fc-guide-list');
    if (guideListEl) {
      for (const rule of SPARK_QUICK_RULES) {
        const item = document.createElement('div');
        item.className = 'guide-item';
        const strong = document.createElement('strong');
        strong.textContent = rule.title;
        const text = document.createElement('span');
        text.textContent = rule.text;
        item.appendChild(strong);
        item.appendChild(text);
        guideListEl.appendChild(item);
      }
    }

    refs = {
      targetBadgeEl: shadowRoot.getElementById('fc-target-badge'),
      closeBtnEl: shadowRoot.getElementById('fc-close-btn'),
      tabsEl: shadowRoot.getElementById('fc-tabs'),
      templateGridEl: shadowRoot.getElementById('fc-tpl-grid'),
      hintEl: shadowRoot.getElementById('fc-hint'),
      newCvBoxEl: shadowRoot.getElementById('fc-newcv-box'),
      newCvPillsEl: shadowRoot.getElementById('fc-newcv-pills'),
      newCvNoteEl: shadowRoot.getElementById('fc-newcv-note'),
      searchWrapEl: shadowRoot.getElementById('fc-search-wrap'),
      searchKeywordEl: shadowRoot.getElementById('fc-search-keyword'),
      attrsWrapEl: shadowRoot.getElementById('fc-attrs-wrap'),
      attrColWmHeaderEl: shadowRoot.getElementById('fc-col-wm'),
      attrColOcHeaderEl: shadowRoot.getElementById('fc-col-oc'),
      attrRowsEl: shadowRoot.getElementById('fc-attr-rows'),
      addAttrBtnEl: shadowRoot.getElementById('fc-add-attr'),
      optOosWmEl: shadowRoot.getElementById('fc-opt-oos-wm'),
      optOosOcEl: shadowRoot.getElementById('fc-opt-oos-oc'),
      optSingleEl: shadowRoot.getElementById('fc-opt-single'),
      styleToggleLabelEl: shadowRoot.getElementById('fc-style-label'),
      optCloseEl: shadowRoot.getElementById('fc-opt-close'),
      extraDetailEl: shadowRoot.getElementById('fc-extra-detail'),
      commentPreviewEl: shadowRoot.getElementById('fc-comment-preview'),
      resetCommentBtnEl: shadowRoot.getElementById('fc-reset-comment'),
      pasteCommentBtnEl: shadowRoot.getElementById('fc-paste-comment'),
      copyCommentBtnEl: shadowRoot.getElementById('fc-copy-comment'),
      notePreviewEl: shadowRoot.getElementById('fc-note-preview'),
      resetNoteBtnEl: shadowRoot.getElementById('fc-reset-note'),
      pasteNoteBtnEl: shadowRoot.getElementById('fc-paste-note'),
      copyNoteBtnEl: shadowRoot.getElementById('fc-copy-note'),
      explanationWrapEl: shadowRoot.getElementById('fc-explanation-wrap'),
      explanationPreviewEl: shadowRoot.getElementById('fc-explanation-preview'),
      resetExplanationBtnEl: shadowRoot.getElementById('fc-reset-explanation'),
      pasteExplanationBtnEl: shadowRoot.getElementById('fc-paste-explanation'),
      copyExplanationBtnEl: shadowRoot.getElementById('fc-copy-explanation'),
      statusEl: shadowRoot.getElementById('fc-status'),
    };

    setupDragging(shadowRoot.querySelector('[data-drag-handle]'));

    refs.closeBtnEl.addEventListener('click', () => hidePanel(true));

    refs.searchKeywordEl.addEventListener('input', (e) => {
      state.searchKeyword = e.target.value;
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: false });
    });

    refs.addAttrBtnEl.addEventListener('click', () => {
      state.attributes.push({ attr: '', wm: '', oc: '' });
      renderDynamicInputs();
      syncPreviews({ forceComment: true, forceNote: true, forceExplanation: true });
    });

    refs.optOosWmEl.addEventListener('change', (e) => {
      state.outOfStockWm = Boolean(e.target.checked);
      renderNewCvChecklist();
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: true });
    });

    refs.optOosOcEl.addEventListener('change', (e) => {
      state.outOfStockOc = Boolean(e.target.checked);
      renderNewCvChecklist();
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: true });
    });

    refs.optSingleEl.addEventListener('change', (e) => {
      state.style = e.target.checked ? 'single' : 'multi';
      saveCommentPrefs();
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: false });
    });

    refs.optCloseEl.addEventListener('change', (e) => {
      state.closeOnPaste = Boolean(e.target.checked);
    });

    refs.extraDetailEl.addEventListener('input', (e) => {
      state.extraDetail = e.target.value;
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: true });
    });

    refs.commentPreviewEl.addEventListener('input', () => {
      state.commentEditedManually = true;
    });

    refs.notePreviewEl.addEventListener('input', () => {
      state.noteEditedManually = true;
    });

    refs.explanationPreviewEl.addEventListener('input', () => {
      state.explanationEditedManually = true;
    });

    refs.resetCommentBtnEl.addEventListener('click', () => {
      state.commentEditedManually = false;
      syncPreviews({ forceComment: true, forceNote: false, forceExplanation: false });
    });

    refs.resetNoteBtnEl.addEventListener('click', () => {
      state.noteEditedManually = false;
      syncPreviews({ forceComment: false, forceNote: true, forceExplanation: false });
    });

    refs.resetExplanationBtnEl.addEventListener('click', () => {
      state.explanationEditedManually = false;
      syncPreviews({ forceComment: false, forceNote: false, forceExplanation: true });
    });

    refs.pasteCommentBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.commentPreviewEl.value,
        insertIntoField: true,
        label: 'Comentario',
      });
    });

    refs.copyCommentBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.commentPreviewEl.value,
        insertIntoField: false,
        label: 'Comentario',
      });
    });

    refs.pasteNoteBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.notePreviewEl.value,
        insertIntoField: true,
        label: 'Note',
      });
    });

    refs.copyNoteBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.notePreviewEl.value,
        insertIntoField: false,
        label: 'Note',
      });
    });

    refs.pasteExplanationBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.explanationPreviewEl.value,
        insertIntoField: true,
        label: 'Explanation',
      });
    });

    refs.copyExplanationBtnEl.addEventListener('click', () => {
      handlePasteOrCopy({
        text: refs.explanationPreviewEl.value,
        insertIntoField: false,
        label: 'Explanation',
      });
    });

    panelEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hidePanel(true);
        return;
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        handlePasteOrCopy({
          text: refs.commentPreviewEl.value,
          insertIntoField: true,
          label: 'Comentario',
        });
        return;
      }
      e.stopPropagation();
    });

    panelEl.addEventListener('keyup', (e) => e.stopPropagation());
    panelEl.addEventListener('keypress', (e) => e.stopPropagation());
  }

  function showPanel(defaults = {}) {
    const activeTarget = getDeepActiveElementExcludingHost();
    if (activeTarget) {
      lastEditableTarget = activeTarget;
    }

    buildPanelDom();

    if (defaults.defaultWorkflow && SPARK_WORKFLOWS.some((w) => w.id === defaults.defaultWorkflow)) {
      if (state.workflow !== defaults.defaultWorkflow || !getTemplateById(state.templateId)) {
        const list = getTemplatesForWorkflow(defaults.defaultWorkflow);
        if (list.length) {
          state.workflow = defaults.defaultWorkflow;
          state.templateId = list[0].id;
          state.attributes = Array.isArray(list[0].defaultAttributes)
            ? list[0].defaultAttributes.map((r) => ({ attr: r.attr || '', wm: r.wm || '', oc: r.oc || '' }))
            : [];
        }
      }
    }

    if (defaults.defaultStyle === 'single' || defaults.defaultStyle === 'multi') {
      state.style = defaults.defaultStyle;
    }

    refs.optSingleEl.checked = state.style !== 'multi';
    refs.optOosWmEl.checked = state.outOfStockWm;
    refs.optOosOcEl.checked = state.outOfStockOc;
    refs.optCloseEl.checked = state.closeOnPaste;

    renderWorkflowTabs();
    renderTemplateList();
    renderNewCvChecklist();
    renderDynamicInputs();
    syncPreviews({ forceComment: true, forceNote: true, forceExplanation: true });
    updateTargetBadge();

    if (!hostEl.isConnected) {
      (document.body || document.documentElement).appendChild(hostEl);
    }
    panelEl.classList.remove('hidden');
    isVisible = true;

    try {
      refs.commentPreviewEl.focus({ preventScroll: true });
    } catch {
      // ignorar si el foco falla en contextos especiales
    }
  }

  function hidePanel(restoreFocus = false) {
    if (panelEl) {
      panelEl.classList.add('hidden');
    }
    isVisible = false;
    if (restoreFocus && lastEditableTarget && lastEditableTarget.isConnected) {
      try {
        lastEditableTarget.focus({ preventScroll: true });
      } catch {
        // ignorar
      }
    }
  }

  document.addEventListener(
    'focusin',
    (e) => {
      const target = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
      if (isEditableElement(target)) {
        lastEditableTarget = target;
        if (isVisible) {
          updateTargetBadge();
        }
      }
    },
    { capture: true, passive: true },
  );

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== MSG_TOGGLE_COMMENT_PANEL) return false;

    try {
      if (isVisible) {
        hidePanel(true);
        sendResponse({ ok: true, visible: false });
        return false;
      }

      showPanel({
        defaultWorkflow: message.defaultWorkflow,
        defaultStyle: message.defaultStyle,
      });
      sendResponse({
        ok: true,
        visible: true,
        hasTarget: Boolean(lastEditableTarget && lastEditableTarget.isConnected),
      });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
    return false;
  });
})();
