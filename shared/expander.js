/**
 * Reglas puras de clasificación y seguridad para detectar y desplegar acordeones,
 * paneles colapsables y botones "Ver más" sin tocar menús de navegación ni acciones peligrosas.
 */

export const EXCLUDED_REGION_SELECTOR =
  'header, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"], [role="menubar"], [role="menu"], [role="dialog"], [role="alertdialog"], form[role="search"], [class*="nav-footer"], [class*="site-footer"], [class*="page-footer"], [id="nav-footer"], [id="site-footer"], [class*="refinement" i], [id*="refinement" i], [class*="facet" i], [id*="facet" i], [class*="filter-bar" i], [class*="filter-panel" i], [class*="filter-sidebar" i], [class*="filter-group" i], [class*="filter-list" i], [class*="filter-container" i], [class*="filter-section" i], [class*="filter-wrapper" i], [class*="filter-card" i], [class*="filter-accordion" i], [class*="filter-menu" i], [class*="filter-box" i], [class*="filter-body" i], [class*="filter-item" i], [class*="filter-option" i], [class*="filter-value" i], [class*="applied-filter" i], [class*="active-filter" i], [class*="selected-filter" i], [class*="search-filter" i], [class*="plp-filter" i], [class*="sidebar-filter" i], [class*="product-filter" i], [class*="filters-" i], [class*="-filters" i], .filters, [class*="filtro" i], [id*="filtro" i], [id="filters" i], [id="filter-bar" i], [id="search-filters" i], [data-testid*="filter" i], [data-testid*="facet" i], [data-testid*="refinement" i], [aria-label*="filter" i], [aria-label*="filtro" i], aside[class*="filter" i]';

const UNSAFE_PANEL_ROLES = new Set(['dialog', 'alertdialog', 'tooltip', 'menu', 'listbox']);

const DANGEROUS_PHRASES = [
  'add to cart',
  'add to bag',
  'buy now',
  'checkout',
  'proceed to checkout',
  'sign in',
  'log in',
  'log out',
  'sign out',
  'delete',
  'remove',
  'unsubscribe',
  'accept all',
  'reject all',
  'cookie settings',
  'añadir al carrito',
  'agregar al carrito',
  'comprar ahora',
  'pagar',
  'iniciar sesión',
  'cerrar sesión',
  'eliminar',
  'aceptar todo',
  'rechazar todo',
  'more options',
  'más opciones',
  'mas opciones',
  'report comment',
  'reportar comentario',
  'denunciar comentario',
  'remove filter',
  'clear filter',
  'reset filter',
  'apply filter',
  'quitar filtro',
  'limpiar filtro',
  'borrar filtro',
  'aplicar filtro',
  'sort by',
  'ordenar por',
  'sign up',
  'create account',
  'register',
  'registrarse',
  'crear cuenta',
];

const SHOW_MORE_PHRASES = new Set([
  'show more',
  'see more',
  'read more',
  'view more',
  'load more',
  'show all',
  'see all',
  'expand all',
  'ver más',
  'mostrar más',
  'leer más',
  'ver todo',
  'mostrar todo',
  'expandir todo',
]);

const EXPAND_SECTION_PHRASE_RE =
  /^(?:see|show|view|read|expand|ver|mostrar|leer|expandir)\s+(?:(?:(?:the\s+)?(?:full|complete|entire|whole|all(?:\s+the)?|more|toda\s+la|todas\s+las|todos\s+los|más|mas|mais|todas\s+as|toda\s+a)\s+(?:product\s+)?(?:description|descripción|descripcion|descrição|features|characteristics|características|caracteristicas|specifications|specs|especificaciones|details|detalles|ficha\s+técnica|ficha\s+tecnica)(?:\s+(?:of\s+(?:the\s+)?product|del\s+producto|do\s+produto))?)|(?:(?:the\s+|la\s+|las\s+|los\s+|a\s+|as\s+)?(?:product\s+)?(?:description|descripción|descripcion|descrição|features|characteristics|características|caracteristicas|specifications|specs|especificaciones|details|detalles|ficha\s+técnica|ficha\s+tecnica)(?:\s+(?:of\s+(?:the\s+)?product|del\s+producto|do\s+produto))?\s+(?:full|complete|completa|completas|completo|completos)(?:\s+(?:of\s+(?:the\s+)?product|del\s+producto|do\s+produto))?))$/;

const MODAL_HINT_RE =
  /(?:^|[-_\s])(modal|dialog|popup|popover|drawer|sheet|lightbox|tooltip|overlay|callout|flyout|bubble|tippy|balloon|infobox|info-box|info-icon|info-btn|info-button|info-trigger|info-tip|help-icon|help-btn|help-button|help-trigger|more-info|options-button|options-menu|context-menu|more-options|filter-chip)(?:$|[-_\s])/i;

const FILTER_HINT_RE =
  /(?:^|[-_\s])(filter|filters|filtro|filtros|refinement|refinements|facet|facets|filter-chip|remove-filter|reset-filter|clear-filter|applied-filter|active-filter|selected-filter|sort-by|swatch)(?:$|[-_\s])/i;

const FILTER_TRIGGER_TITLES = new Set([
  'filter',
  'filters',
  'filter by',
  'refine',
  'refine by',
  'sort',
  'sort by',
  'category',
  'categories',
  'subcategory',
  'subcategories',
  'department',
  'departments',
  'brand',
  'brands',
  'price',
  'prices',
  'price range',
  'discount',
  'discounts',
  'promotion',
  'promotions',
  'availability',
  'seller',
  'sellers',
  'store',
  'stores',
  'rating',
  'ratings',
  'customer rating',
  'remove filters',
  'clear filters',
  'clear all',
  'reset filters',
  'apply filters',
  'filtro',
  'filtros',
  'filtrar',
  'filtrar por',
  'refinar',
  'ordenar',
  'ordenar por',
  'categoría',
  'categoria',
  'categorías',
  'categorias',
  'subcategoría',
  'subcategoria',
  'departamento',
  'departamentos',
  'marca',
  'marcas',
  'precio',
  'precios',
  'rango de precio',
  'descuento',
  'descuentos',
  'promoción',
  'promocion',
  'promociones',
  'disponibilidad',
  'vendedor',
  'vendedores',
  'tienda',
  'tiendas',
  'calificación',
  'calificacion',
  'quitar filtros',
  'limpiar filtros',
  'borrar filtros',
  'aplicar filtros',
]);

const INFO_SINGLE_KEYWORD_RE =
  /^(?:[iℹⓘ?？!]|info|information|informaci[oó]n|help|ayuda|hint|tip|tooltip|popover)$/i;

const INFO_TRIGGER_LEADIN_RE =
  /^(?:learn\s+more|more\s+info(?:rmation)?|m[aá]s\s+info(?:rmaci[oó]n)?|saber\s+m[aá]s|conoce\s+m[aá]s|what\s+(?:is|are|makes)\b|qu[eé]\s+(?:es|son|significa)\b|c[oó]mo\s+funciona\b|how\s+(?:does|do|it\s+works)\b|about\s+(?:featured\s+seller|this\s+seller|seller|shipping|delivery|returns|protection|guarantee|warranty|price|pricing|rating|badge)\b|featured\s+seller\b|info(?:rmation|rmaci[oó]n)?\s+(?:about|on|for|sobre|acerca)\b|help\s+(?:with|about|con|sobre)\b|ayuda\s+(?:con|sobre)\b)/i;

const EXCLUDED_ROLES = new Set([
  'combobox',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'switch',
  'tab',
]);

const EXCLUDED_HASPOPUP = new Set(['menu', 'listbox', 'dialog', 'grid', 'tree', 'true']);

const EXCLUDED_DATA_TOGGLE = new Set(['dropdown', 'modal', 'tooltip', 'popover', 'pill', 'tab']);

const KNOWN_SECTION_TITLES = new Set([
  'specifications',
  'specs',
  'technical specifications',
  'product details',
  'article details',
  'item details',
  'details of the article',
  'details',
  'description',
  'characteristics',
  'features',
  'key features',
  'main features',
  'about this item',
  'article information',
  'item information',
  'product information',
  'dimensions',
  'warranty',
  'guarantee',
  'ingredients',
  'nutrition',
  'nutrition facts',
  'directions',
  'warnings',
  'shipping',
  'returns',
  'reviews',
  'faq',
  'frequently asked questions',
  'overview',
  'highlights',
  "what's in the box",
  'compatibility',
  'especificaciones',
  'características',
  'caracteristicas',
  'características clave',
  'caracteristicas clave',
  'características principales',
  'caracteristicas principales',
  'características principales del artículo',
  'detalles',
  'detalles del producto',
  'detalles del artículo',
  'detalles del articulo',
  'información del artículo',
  'informacion del articulo',
  'descripción',
  'descripcion',
  'ficha técnica',
  'ficha tecnica',
  'dimensiones',
  'garantía',
  'garantia',
  'ingredientes',
  'información nutricional',
  'informacion nutricional',
  'modo de uso',
  'advertencias',
  'envío',
  'envio',
  'devoluciones',
  'reseñas',
  'preguntas frecuentes',
  'contenido de la caja',
  'compatibilidad',
]);

function normalizeText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Indica si el texto corresponde a un título estándar de sección de producto o información desplegable.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isKnownSectionTitle(text) {
  if (typeof text !== 'string') return false;
  const cleaned = text
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[.+…:›»⌄▾▼▸+\s]+$/g, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();
  if (!cleaned || cleaned.length > 60) return false;
  return KNOWN_SECTION_TITLES.has(cleaned);
}

/**
 * Indica si el texto del control corresponde a una acción destructiva, de compra, sesión o cookies.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isDangerousButtonText(text) {
  const norm = normalizeText(text);
  if (!norm) return false;
  return DANGEROUS_PHRASES.some((phrase) => norm === phrase || norm.includes(phrase));
}

/**
 * Indica si el texto corto de un botón corresponde a expandir contenido en línea ("Show more" / "Ver más").
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isShowMoreText(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > 45) return false;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/^[+•·\-–—\s]+/, '')
    .replace(/[.+…:›»⌄∨˅▾▼↓+\s]+$/g, '');
  if (!cleaned) return false;
  if (SHOW_MORE_PHRASES.has(cleaned)) return true;
  // Permitir sufijos numéricos breves como "show all (12)" o "ver más (5)"
  const withoutCount = cleaned.replace(/\s*\(\d+\)\s*$/, '').trim();
  return SHOW_MORE_PHRASES.has(withoutCount);
}

/**
 * Indica si un disparador corto corresponde a ampliar en línea una descripción, ficha técnica
 * o características de producto (p. ej. "See full description ⌄" o "Ver todas las características").
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isExpandSectionActionText(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > 60) return false;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/^[+•·\-–—\s]+/, '')
    .replace(/[.+…:›»⌄∨˅▾▼↓+\s]+$/g, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();
  if (!cleaned) return false;
  return EXPAND_SECTION_PHRASE_RE.test(cleaned);
}

/**
 * Determina si el texto, aria-label o title corresponde a un disparador de ayuda/información
 * o tooltip/popover (p. ej. "(i)", "What makes a Featured Seller?", "Learn more", "Más información").
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isInfoTriggerText(text) {
  if (typeof text !== 'string') return false;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 90) return false;
  if (INFO_SINGLE_KEYWORD_RE.test(cleaned)) return true;
  return INFO_TRIGGER_LEADIN_RE.test(cleaned);
}

/**
 * Indica si atributos, clases o IDs corresponden a filtros, facetas o refinamientos de búsqueda.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isFilterHintText(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return FILTER_HINT_RE.test(text) && !/\bbackdrop-filter\b/i.test(text);
}

/**
 * Indica si el texto de un disparador corresponde a un grupo o botón de filtros/ordenamiento.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isFilterTriggerText(text) {
  if (typeof text !== 'string') return false;
  const cleaned = text
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[.+…:›»⌄∨˅▾▼▸×✕✖✗+\s]+$/g, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();
  if (!cleaned || cleaned.length > 60) return false;
  return FILTER_TRIGGER_TITLES.has(cleaned);
}

/**
 * Determina si un `href` de enlace `<a>` apunta a otra página o ruta real (no `#` ni `javascript:`).
 * @param {string | null | undefined} href
 * @returns {boolean}
 */
export function isNavigableHref(href) {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return false;
  return true;
}

/**
 * Indica si una URL pertenece a un buscador web (Google, Bing, DuckDuckGo, Yahoo Search),
 * donde el auto-despliegue previo a la captura no debe hacer clic en carruseles o enlaces de Shopping.
 * @param {string | null | undefined} url
 * @returns {boolean}
 */
export function isSearchEngineUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  if (/^(?:www\.|m\.|shopping\.)?google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) {
    return true;
  }
  if (/(?:^|\.)bing\.com$/.test(host)) {
    const pathname = parsed.pathname.toLowerCase();
    return pathname === '/' || /^\/(?:search|shop|images|videos)\b/.test(pathname);
  }
  if (/(?:^|\.)duckduckgo\.com$/.test(host)) {
    return true;
  }
  if (/^(?:[a-z]{2}\.)?search\.yahoo\.com$/.test(host)) {
    return true;
  }
  return false;
}

/**
 * Evalúa si un elemento candidato es un acordeón/sección desplegable segura para expandir.
 * @param {object} desc
 * @returns {{ expand: boolean, reason: string }}
 */
export function isSafeAccordionCandidate(desc) {
  if (!desc || !desc.visible) {
    return { expand: false, reason: 'hidden' };
  }
  if (desc.inExcludedRegion) {
    return { expand: false, reason: 'excluded-region' };
  }
  if (desc.hasModalHint) {
    return { expand: false, reason: 'modal-trigger' };
  }
  if (desc.hasUnsafePanel) {
    return { expand: false, reason: 'unsafe-panel' };
  }
  if (
    desc.hasInfoHint ||
    isInfoTriggerText(desc.text) ||
    isInfoTriggerText(desc.ariaLabel) ||
    isInfoTriggerText(desc.title)
  ) {
    return { expand: false, reason: 'info-trigger' };
  }
  if (
    desc.hasFilterHint ||
    desc.hasFilterPanel ||
    desc.inFilterContainer ||
    desc.hasDataHref ||
    isFilterTriggerText(desc.text) ||
    isFilterTriggerText(desc.ariaLabel)
  ) {
    return { expand: false, reason: 'filter-control' };
  }

  const tagLower = (desc.tagName || '').toLowerCase();
  const typeLower = (desc.type || '').toLowerCase();
  const roleLower = (desc.role || '').toLowerCase();
  const haspopupLower = (desc.ariaHaspopup || '').toLowerCase();
  const dataToggleLower = (desc.dataToggle || '').toLowerCase();
  const dataStateLower = (desc.dataState || '').toLowerCase();
  const ariaExpandedLower = (desc.ariaExpanded || '').toLowerCase();
  const dataExpandedLower = (desc.dataExpanded || '').toLowerCase();
  const w = Number(desc.width) || 0;
  const h = Number(desc.height) || 0;
  const trimmedText = (desc.text || '').replace(/\s+/g, ' ').trim();
  const isInlineCollapsibleLink =
    tagLower === 'a' &&
    Boolean(desc.hasInlineCollapsedTarget) &&
    (isExpandSectionActionText(desc.text) || isShowMoreText(desc.text));

  if (
    tagLower === 'label' &&
    desc.isFormInputLabel &&
    !isShowMoreText(desc.text) &&
    !isExpandSectionActionText(desc.text)
  ) {
    return { expand: false, reason: 'filter-control' };
  }

  if (typeLower === 'submit') {
    return { expand: false, reason: 'submit' };
  }
  if (EXCLUDED_ROLES.has(roleLower)) {
    return { expand: false, reason: 'excluded-role' };
  }
  if (EXCLUDED_HASPOPUP.has(haspopupLower)) {
    return { expand: false, reason: 'popup-trigger' };
  }
  if (EXCLUDED_DATA_TOGGLE.has(dataToggleLower)) {
    return { expand: false, reason: 'non-accordion-toggle' };
  }
  if (
    Boolean(desc.hasNavigableAnchorAncestor || desc.hasNavigableAnchorDescendant) ||
    (tagLower === 'a' && isNavigableHref(desc.href) && !isInlineCollapsibleLink)
  ) {
    return { expand: false, reason: 'navigable-link' };
  }
  if (isDangerousButtonText(desc.text)) {
    return { expand: false, reason: 'dangerous-action' };
  }

  if (ariaExpandedLower === 'true' || dataStateLower === 'open' || dataExpandedLower === 'true') {
    return { expand: false, reason: 'already-open' };
  }

  if (desc.hasRightArrowOnly && ariaExpandedLower !== 'false' && !desc.panelCollapsed) {
    return { expand: false, reason: 'right-arrow-trigger' };
  }

  const isCompactIconButton = w > 0 && h > 0 && w <= 44 && h <= 44 && trimmedText.length <= 2;
  const isAccordionHeaderChevron =
    Boolean(desc.hasAccordionHint) &&
    Boolean(desc.hasChevronIcon) &&
    !desc.chevronPointingUp &&
    !desc.hasRightArrowOnly &&
    (ariaExpandedLower === 'false' || dataStateLower === 'closed' || dataExpandedLower === 'false');
  if (
    isCompactIconButton &&
    !desc.inHeading &&
    !(desc.hasAccordionHint && desc.panelCollapsed) &&
    !isAccordionHeaderChevron
  ) {
    return { expand: false, reason: 'compact-icon-trigger' };
  }

  if (ariaExpandedLower === 'false') {
    return { expand: true, reason: 'aria-expanded' };
  }

  if (
    (dataStateLower === 'closed' || dataExpandedLower === 'false') &&
    (desc.hasAccordionHint || desc.inHeading || desc.panelCollapsed || (w >= 160 && h >= 24 && h <= 120))
  ) {
    return { expand: true, reason: 'data-state' };
  }

  if (desc.chevronPointingUp) {
    return { expand: false, reason: 'already-open' };
  }

  if (dataToggleLower === 'collapse' && desc.panelCollapsed) {
    return { expand: true, reason: 'data-collapse' };
  }

  const isNonInteractiveContainer =
    tagLower !== 'button' &&
    roleLower !== 'button' &&
    tagLower !== 'a' &&
    tagLower !== 'label' &&
    !desc.isClickableCard &&
    (h > 140 || trimmedText.length > 120);

  if (
    !isNonInteractiveContainer &&
    !(tagLower === 'a' && isNavigableHref(desc.href)) &&
    (desc.hasAccordionHint || (desc.inHeading && desc.hasChevronIcon)) &&
    desc.panelCollapsed
  ) {
    return { expand: true, reason: 'heuristic-panel' };
  }

  const isInteractiveTrigger =
    tagLower === 'button' ||
    roleLower === 'button' ||
    tagLower === 'label' ||
    (tagLower === 'a' && (!isNavigableHref(desc.href) || isInlineCollapsibleLink)) ||
    Boolean(desc.isClickableCard) ||
    (Boolean(desc.hasAccordionHint) && (h <= 140 || h === 0) && trimmedText.length <= 120);

  if (isInteractiveTrigger && isShowMoreText(desc.text)) {
    return { expand: true, reason: 'show-more' };
  }

  if (
    isInteractiveTrigger &&
    isExpandSectionActionText(desc.text) &&
    (desc.hasChevronIcon ||
      desc.hasAccordionHint ||
      desc.panelCollapsed ||
      desc.hasInlineCollapsedTarget ||
      tagLower === 'label')
  ) {
    return { expand: true, reason: 'expand-section-action' };
  }

  if (
    (tagLower === 'button' || roleLower === 'button' || desc.isClickableCard) &&
    w >= 180 &&
    h >= 24 &&
    h <= 130 &&
    desc.hasChevronIcon &&
    (isKnownSectionTitle(desc.text) || desc.panelCollapsed || desc.hasAccordionHint)
  ) {
    return { expand: true, reason: 'chevron-section-card' };
  }

  return { expand: false, reason: 'not-accordion' };
}

/**
 * Evalúa si una pestaña de contenido (como "Characteristics" junto a "Description") es segura
 * para revelar su panel debajo sin salir de la página ni tocar barras de navegación.
 * @param {object} desc
 * @returns {{ expand: boolean, reason: string }}
 */
export function isSafeContentTab(desc) {
  if (!desc || !desc.visible) {
    return { expand: false, reason: 'hidden' };
  }
  if (desc.inExcludedRegion) {
    return { expand: false, reason: 'excluded-region' };
  }
  if (desc.hasFilterHint || desc.inFilterContainer || desc.hasDataHref || isFilterTriggerText(desc.text)) {
    return { expand: false, reason: 'filter-control' };
  }
  if (isDangerousButtonText(desc.text)) {
    return { expand: false, reason: 'dangerous-action' };
  }
  const tagLower = (desc.tagName || '').toLowerCase();
  if (
    Boolean(desc.hasNavigableAnchorAncestor || desc.hasNavigableAnchorDescendant) ||
    (tagLower === 'a' && isNavigableHref(desc.href))
  ) {
    return { expand: false, reason: 'navigable-link' };
  }
  const ariaSelectedLower = (desc.ariaSelected || '').toLowerCase();
  if (ariaSelectedLower === 'true' || desc.isActiveTab) {
    return { expand: false, reason: 'already-active-tab' };
  }
  if (!desc.hasPanel) {
    return { expand: false, reason: 'no-panel' };
  }
  const roleLower = (desc.role || '').toLowerCase();
  const dataToggleLower = (desc.dataToggle || '').toLowerCase();
  if (roleLower === 'tab' || dataToggleLower === 'tab' || dataToggleLower === 'pill') {
    return { expand: true, reason: 'content-tab' };
  }
  return { expand: false, reason: 'not-content-tab' };
}


/**
 * Indica si los atributos/clases/etiquetas de un elemento sugieren que abre un modal, diálogo, drawer o popover.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isModalHintText(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return MODAL_HINT_RE.test(text);
}

/**
 * Determina si un elemento visible en pantalla corresponde a un diálogo modal, drawer, backdrop o popover flotante.
 * @param {object} desc
 * @returns {boolean}
 */
export function isModalOverlayCandidate(desc) {
  if (!desc || !desc.visible) return false;
  const roleLower = (desc.role || '').toLowerCase();
  const ariaModalLower = (desc.ariaModal || '').toLowerCase();
  const tagUpper = (desc.tagName || '').toUpperCase();

  if (
    roleLower === 'dialog' ||
    roleLower === 'alertdialog' ||
    ariaModalLower === 'true' ||
    (tagUpper === 'DIALOG' && Boolean(desc.isOpenDialog))
  ) {
    return true;
  }

  const z = Number(desc.zIndex) || 0;
  const w = Number(desc.width) || 0;
  const h = Number(desc.height) || 0;
  const vw = Number(desc.viewportW) || 1280;
  const vh = Number(desc.viewportH) || 720;

  if (
    roleLower === 'tooltip' ||
    (Boolean(desc.hasPopoverClass) &&
      (Boolean(desc.hasCloseButton) ||
        ((desc.position === 'fixed' || desc.position === 'absolute') && w >= 120 && h >= 40)))
  ) {
    return true;
  }

  if (desc.position === 'fixed' && z >= 50) {
    if (w >= vw * 0.7 && h >= vh * 0.7) {
      return true;
    }
    if (w >= 260 && h >= 160 && (Boolean(desc.hasModalClass) || Boolean(desc.hasCloseButton))) {
      return true;
    }
  }

  if (
    desc.position === 'absolute' &&
    z >= 10 &&
    w >= 160 &&
    h >= 80 &&
    (Boolean(desc.hasPopoverClass) || Boolean(desc.hasModalClass) || Boolean(desc.hasCloseButton))
  ) {
    return true;
  }

  return false;
}

/**
 * Determina si un botón dentro de un overlay corresponde al botón de cerrar ("×", Close, Cerrar, Dismiss).
 * @param {object} desc
 * @returns {boolean}
 */
export function isCloseButtonDescriptor(desc) {
  if (!desc || !desc.visible) return false;
  const tagUpper = (desc.tagName || '').toUpperCase();
  const roleLower = (desc.role || '').toLowerCase();
  if (tagUpper !== 'BUTTON' && roleLower !== 'button') return false;

  const w = Number(desc.width) || 0;
  const h = Number(desc.height) || 0;
  if (w <= 0 || h <= 0 || w > 120 || h > 80) return false;

  const meta = [desc.ariaLabel, desc.title, desc.testId, desc.className].filter(Boolean).join(' ');
  if (/close|cerrar|dismiss/i.test(meta)) {
    return true;
  }

  const trimmed = typeof desc.text === 'string' ? desc.text.trim() : '';
  return /^(?:[×✕✖✗x]|close|cerrar|dismiss|got it|entendido|ok|aceptar)$/i.test(trimmed);
}

/**
 * Determina si un panel asociado a un botón o pestaña pertenece al flujo del documento
 * (evita forzar visibles tooltips, popovers o modales absolutos/fijos).
 * @param {object | null | undefined} desc
 * @returns {boolean}
 */
export function isSafeInlinePanel(desc) {
  if (!desc) return false;
  const pos = String(desc.position || '').toLowerCase();
  if (pos === 'fixed' || pos === 'absolute') return false;
  const role = String(desc.role || '').toLowerCase();
  if (UNSAFE_PANEL_ROLES.has(role)) return false;
  if (String(desc.ariaModal || '').toLowerCase() === 'true') return false;
  if (desc.isModalOverlay) return false;
  return true;
}
