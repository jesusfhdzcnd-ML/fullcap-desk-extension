/**
 * Script de contenido idempotente para desplegar acordeones, bloques <details>,
 * viñetas colapsables, botones "Ver más" y pestañas de contenido de producto,
 * con protección en 2 capas contra modales, popovers y diálogos emergentes
 * (script clásico, sin import/export).
 */
(() => {
  if (window.__FULLCAP_EXPANDER_INSTALLED__) {
    return;
  }
  window.__FULLCAP_EXPANDER_INSTALLED__ = true;

  const EXCLUDED_REGION_SELECTOR =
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

  const state = {
    openedDetails: [],
    clickedTriggers: [], // [{ trigger, panel }]
    forcedPanels: [], // [{ panel, savedHidden, savedAriaHidden, savedProps }]
    injectedHeadings: [],
    expandedTablists: [],
    revealedTabsCount: 0,
    clickedSet: new WeakSet(),
  };

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function normalizeText(text) {
    if (typeof text !== 'string') return '';
    return text.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isDangerousButtonText(text) {
    const norm = normalizeText(text);
    if (!norm) return false;
    return DANGEROUS_PHRASES.some((p) => norm === p || norm.includes(p));
  }

  function isShowMoreText(text) {
    if (typeof text !== 'string') return false;
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed || trimmed.length > 45) return false;
    const cleaned = trimmed
      .toLowerCase()
      .replace(/^[+•·\-–—\s]+/, '')
      .replace(/[.+…:›»⌄∨˅▾▼↓+\s]+$/g, '');
    if (!cleaned) return false;
    if (SHOW_MORE_PHRASES.has(cleaned)) return true;
    const withoutCount = cleaned.replace(/\s*\(\d+\)\s*$/, '').trim();
    return SHOW_MORE_PHRASES.has(withoutCount);
  }

  function isExpandSectionActionText(text) {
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

  function isKnownSectionTitle(text) {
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

  function isModalHintText(text) {
    if (typeof text !== 'string' || !text.trim()) return false;
    return MODAL_HINT_RE.test(text);
  }

  function isInfoTriggerText(text) {
    if (typeof text !== 'string') return false;
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length > 90) return false;
    if (INFO_SINGLE_KEYWORD_RE.test(cleaned)) return true;
    return INFO_TRIGGER_LEADIN_RE.test(cleaned);
  }

  function isFilterHintText(text) {
    if (typeof text !== 'string' || !text.trim()) return false;
    return FILTER_HINT_RE.test(text) && !/\bbackdrop-filter\b/i.test(text);
  }

  function isFilterTriggerText(text) {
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

  function isNavigableHref(href) {
    if (typeof href !== 'string') return false;
    const trimmed = href.trim().toLowerCase();
    if (!trimmed) return false;
    if (trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return false;
    return true;
  }

  function isSearchEngineUrl(url) {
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

  function hasNavigableAnchorAncestor(el) {
    const anc = el?.parentElement?.closest?.('a[href]');
    return Boolean(anc && isNavigableHref(anc.getAttribute('href') || ''));
  }

  function hasNavigableAnchorDescendant(el) {
    if (!el || el.tagName === 'A' || typeof el.querySelectorAll !== 'function') return false;
    const links = el.querySelectorAll('a[href]');
    for (let i = 0; i < links.length; i++) {
      if (isNavigableHref(links[i].getAttribute('href') || '')) {
        return true;
      }
    }
    return false;
  }

  function isSafeAccordionCandidate(desc) {
    if (!desc || !desc.visible) return { expand: false, reason: 'hidden' };
    if (desc.inExcludedRegion) return { expand: false, reason: 'excluded-region' };
    if (desc.hasModalHint) return { expand: false, reason: 'modal-trigger' };
    if (desc.hasUnsafePanel) return { expand: false, reason: 'unsafe-panel' };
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

    if (typeLower === 'submit') return { expand: false, reason: 'submit' };
    if (EXCLUDED_ROLES.has(roleLower)) return { expand: false, reason: 'excluded-role' };
    if (EXCLUDED_HASPOPUP.has(haspopupLower)) return { expand: false, reason: 'popup-trigger' };
    if (EXCLUDED_DATA_TOGGLE.has(dataToggleLower)) return { expand: false, reason: 'non-accordion-toggle' };
    if (
      Boolean(desc.hasNavigableAnchorAncestor || desc.hasNavigableAnchorDescendant) ||
      (tagLower === 'a' && isNavigableHref(desc.href) && !isInlineCollapsibleLink)
    ) {
      return { expand: false, reason: 'navigable-link' };
    }
    if (isDangerousButtonText(desc.text)) return { expand: false, reason: 'dangerous-action' };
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

    if (ariaExpandedLower === 'false') return { expand: true, reason: 'aria-expanded' };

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

  function isSafeContentTab(desc) {
    if (!desc || !desc.visible) return { expand: false, reason: 'hidden' };
    if (desc.inExcludedRegion) return { expand: false, reason: 'excluded-region' };
    if (desc.hasFilterHint || desc.inFilterContainer || desc.hasDataHref || isFilterTriggerText(desc.text)) {
      return { expand: false, reason: 'filter-control' };
    }
    if (isDangerousButtonText(desc.text)) return { expand: false, reason: 'dangerous-action' };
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

  function isModalOverlayCandidate(desc) {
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
    const vw = Number(desc.viewportW) || window.innerWidth || 1280;
    const vh = Number(desc.viewportH) || window.innerHeight || 720;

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

  function isCloseButtonDescriptor(desc) {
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

  function isSafeInlinePanel(desc) {
    if (!desc) return false;
    const pos = String(desc.position || '').toLowerCase();
    if (pos === 'fixed' || pos === 'absolute') return false;
    const role = String(desc.role || '').toLowerCase();
    if (UNSAFE_PANEL_ROLES.has(role)) return false;
    if (String(desc.ariaModal || '').toLowerCase() === 'true') return false;
    if (desc.isModalOverlay) return false;
    return true;
  }

  function blurFocusedElement() {
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      active !== document.documentElement &&
      typeof active.blur === 'function'
    ) {
      try {
        active.blur();
      } catch {
        // ignorar
      }
    }
  }

  function collectAllElements(root, out = []) {
    if (!root || !root.querySelectorAll) return out;
    const nodes = root.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      out.push(el);
      if (el.shadowRoot) {
        collectAllElements(el.shadowRoot, out);
      }
    }
    return out;
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.hidden) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  function getDocOrShadowRoot(el) {
    const root = el.getRootNode ? el.getRootNode() : document;
    return typeof root.getElementById === 'function' ? root : document;
  }

  function isHeaderWrapper(node) {
    if (!node || node === document.body || node === document.documentElement) return false;
    const tag = node.tagName;
    if (tag === 'MAIN' || tag === 'SECTION' || tag === 'ARTICLE') return false;
    if (/^H[1-6]$/.test(tag)) return true;
    const cls = String(node.className?.baseVal ?? node.className ?? '');
    if (/header|title|trigger|head|summary|label|row/i.test(cls)) return true;
    return node.children && node.children.length <= 2;
  }

  function findAssociatedPanel(el) {
    const rootDoc = getDocOrShadowRoot(el);
    const ariaControls = el.getAttribute('aria-controls');
    if (ariaControls) {
      const firstId = ariaControls.trim().split(/\s+/)[0];
      if (firstId) {
        const ctrl = rootDoc.getElementById(firstId);
        if (ctrl && ctrl !== el) return ctrl;
      }
    }

    const targetSel = el.getAttribute('data-bs-target') || el.getAttribute('data-target');
    if (targetSel && targetSel.trim()) {
      try {
        const targetEl = rootDoc.querySelector(targetSel.trim());
        if (targetEl && targetEl !== el) return targetEl;
      } catch {
        // selector inválido en la página
      }
    }

    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (href.startsWith('#') && href.length > 1) {
        const anchorTarget = rootDoc.getElementById(href.slice(1));
        if (anchorTarget && anchorTarget !== el) return anchorTarget;
      }
    }

    const collapsableBox = el.closest('[class*="collapsable" i], [class*="collapsible" i]');
    const elMeta = `${el.getAttribute('data-testid') || ''} ${String(el.className?.baseVal ?? el.className ?? '')}`;
    if (collapsableBox || /action-collaps(?:able|ible)-target|collaps(?:able|ible)__action/i.test(elMeta)) {
      const prev = el.previousElementSibling;
      if (prev && prev !== el && isClampedOverflowPanel(prev)) {
        return prev;
      }
      if (collapsableBox) {
        const cont = collapsableBox.querySelector(
          '[class*="collapsable__container" i], [class*="collapsible__container" i]',
        );
        if (cont && cont !== el && isClampedOverflowPanel(cont)) {
          return cont;
        }
      }
    }

    let curr = el;
    for (let depth = 0; depth < 3 && curr; depth++) {
      if (depth > 0 && !isHeaderWrapper(curr)) break;
      const sibling = curr.nextElementSibling;
      if (sibling && !sibling.matches('button, [role="button"], input, script, style')) {
        return sibling;
      }
      curr = curr.parentElement;
    }

    return null;
  }

  function isClampedOverflowPanel(panel) {
    if (!panel || !panel.isConnected) return false;
    const cs = getComputedStyle(panel);
    const maxH = parseFloat(cs.maxHeight);
    const overflowClipped =
      cs.overflow === 'hidden' ||
      cs.overflowY === 'hidden' ||
      cs.overflow === 'clip' ||
      cs.overflowY === 'clip';
    if (
      overflowClipped &&
      Number.isFinite(maxH) &&
      maxH > 0 &&
      panel.scrollHeight > panel.clientHeight + 20
    ) {
      return true;
    }
    const selfCls = String(panel.className?.baseVal ?? panel.className ?? '');
    const parentCls = String(panel.parentElement?.className?.baseVal ?? panel.parentElement?.className ?? '');
    if (
      /collaps(?:able|ible)--is-collapsed|is-collapsed/i.test(`${selfCls} ${parentCls}`) &&
      panel.scrollHeight > panel.clientHeight + 10
    ) {
      return true;
    }
    return false;
  }

  function isPanelCollapsed(panel) {
    if (!panel || !panel.isConnected) return false;
    if (panel.hasAttribute('hidden')) return true;
    if (panel.getAttribute('aria-hidden') === 'true') return true;
    const cs = getComputedStyle(panel);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    if (cs.maxHeight === '0px') return true;
    if (isClampedOverflowPanel(panel)) return true;
    const rect = panel.getBoundingClientRect();
    return rect.height <= 2;
  }

  function isChevronPointingUp(el, text) {
    if (/[⌃▴▲]$/.test(text)) return true;

    const icons = el.querySelectorAll(
      'svg, [class*="chevron" i], [class*="arrow" i], [class*="caret" i], [class*="icon" i]',
    );
    for (let i = 0; i < icons.length; i++) {
      const icon = icons[i];
      const cls = String(icon.className?.baseVal ?? icon.className ?? '');
      if (/(?:^|[-_\s])(rotate-180|up|open|expanded)(?:$|[-_\s])/i.test(cls)) {
        return true;
      }
      const tr = getComputedStyle(icon).transform;
      if (tr && tr !== 'none') {
        const m = tr.match(/matrix\(([^)]+)\)/);
        if (m) {
          const parts = m[1].split(',').map((v) => parseFloat(v.trim()));
          if (parts.length >= 4 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
            const deg = Math.abs((Math.atan2(parts[1], parts[0]) * 180) / Math.PI);
            if (Math.abs(deg - 180) <= 25 || parts[3] < -0.7) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  function detectRightArrowOnly(el, text) {
    const hasDownGlyph = /[⌄∨˅▾▼↓]$/.test(text);
    const hasRightGlyph = /[>›▸→]$/.test(text);
    let hasRightIconClass = false;
    let hasDownIconClass = false;

    const icons = el.querySelectorAll('svg, i, span');
    for (let i = 0; i < icons.length; i++) {
      const cls = String(icons[i].className?.baseVal ?? icons[i].className ?? '');
      if (!cls) continue;
      if (/chevron[-_]?right|arrow[-_]?right|caret[-_]?right/i.test(cls)) {
        hasRightIconClass = true;
      }
      if (/chevron[-_]?down|arrow[-_]?down|caret[-_]?down/i.test(cls)) {
        hasDownIconClass = true;
      }
    }

    return (hasRightGlyph || hasRightIconClass) && !hasDownGlyph && !hasDownIconClass;
  }

  function buildElementDescriptor(el, panel, isClickableCard = false) {
    const rect = el.getBoundingClientRect();
    const classStr = String(el.className?.baseVal ?? el.className ?? '');
    const idStr = el.id || '';
    const testId = el.getAttribute('data-testid') || '';
    const autoId = el.getAttribute('data-automation-id') || '';
    const ariaLabel = el.getAttribute('aria-label') || '';
    const titleAttr = el.getAttribute('title') || '';
    const ariaDescribedBy = el.getAttribute('aria-describedby') || '';
    const ariaControls = el.getAttribute('aria-controls') || '';
    const dataModal = el.getAttribute('data-modal') || '';
    const dataToggleAttr = el.getAttribute('data-bs-toggle') || el.getAttribute('data-toggle') || '';
    const hintText = `${classStr} ${idStr} ${testId}`;
    const insideAccordionContent = Boolean(
      el.closest(
        '.expand-collapse-content, .collapse, .accordion-collapse, .card-body, [class*="accordion-body" i], [class*="accordion-content" i], [class*="collapse-content" i]',
      ),
    );
    const hasAccordionHint =
      /accordion|collaps|expand|disclosure|faq|spec/i.test(hintText) ||
      (!insideAccordionContent &&
        Boolean(
          el.closest('[class*="accordion" i], [class*="collaps" i], [data-accordion]'),
        ));

    const modalMeta = [
      dataModal,
      dataToggleAttr,
      ariaLabel,
      titleAttr,
      ariaControls,
      testId,
      autoId,
      classStr,
      idStr,
    ]
      .filter(Boolean)
      .join(' ');
    const hasModalHint =
      el.getAttribute('aria-haspopup') === 'dialog' || isModalHintText(modalMeta);
    const hasInfoHint = Boolean(
      el.hasAttribute('popovertarget') ||
        el.hasAttribute('data-tooltip') ||
        el.hasAttribute('data-popover') ||
        el.hasAttribute('data-callout') ||
        el.hasAttribute('data-flyout') ||
        el.getAttribute('aria-haspopup') === 'tooltip' ||
        /tooltip|popover|callout|flyout|info|help/i.test(ariaDescribedBy),
    );

    let hasUnsafePanel = false;
    if (panel && panel.isConnected) {
      const pCs = getComputedStyle(panel);
      const pRole = panel.getAttribute('role') || '';
      const pModal = panel.getAttribute('aria-modal') || '';
      const pMeta = [
        panel.className?.baseVal ?? panel.className ?? '',
        panel.id || '',
        panel.getAttribute('data-testid') || '',
      ].join(' ');
      hasUnsafePanel = !isSafeInlinePanel({
        position: pCs.position,
        role: pRole,
        ariaModal: pModal,
        isModalOverlay: isModalHintText(pMeta),
      });
    }

    const inHeading = Boolean(
      el.closest('h1, h2, h3, h4, h5, h6') || el.querySelector('h1, h2, h3, h4, h5, h6'),
    );

    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const hasRightArrowOnly = detectRightArrowOnly(el, text);
    const hasChevronIcon =
      Boolean(
        el.querySelector(
          'svg, [class*="chevron" i], [class*="arrow" i], [class*="caret" i], [class*="plus" i], [class*="toggle" i]',
        ),
      ) || /[⌄∨˅▾▼↓›▸+⌃▴▲]$/.test(text);

    const isExplicitCollapsableTarget =
      /action-collaps(?:able|ible)-target|collaps(?:able|ible)[_-]?(?:action|toggle|trigger|btn|button)/i.test(
        `${testId} ${classStr} ${idStr}`,
      );
    const collapsedAncestor = el.closest(
      '[class*="collapsable--is-collapsed" i], [class*="collapsible--is-collapsed" i]',
    );
    const hasInlineCollapsedTarget = Boolean(
      collapsedAncestor ||
        (isExplicitCollapsableTarget &&
          (Boolean(panel && isPanelCollapsed(panel)) ||
            Boolean(el.closest('[class*="collapsable" i], [class*="collapsible" i]')))),
    );

    return {
      tagName: el.tagName,
      type: el.getAttribute('type') || '',
      href: el.getAttribute('href') || '',
      hasDataHref: isNavigableHref(el.getAttribute('data-href') || el.getAttribute('data-url') || ''),
      hasNavigableAnchorAncestor: hasNavigableAnchorAncestor(el),
      hasNavigableAnchorDescendant: hasNavigableAnchorDescendant(el),
      role: el.getAttribute('role') || '',
      ariaLabel,
      title: titleAttr,
      ariaExpanded: el.getAttribute('aria-expanded') || '',
      ariaHaspopup: el.getAttribute('aria-haspopup') || '',
      ariaControls,
      dataState: el.getAttribute('data-state') || '',
      dataExpanded: el.getAttribute('data-expanded') || '',
      dataToggle: dataToggleAttr,
      inExcludedRegion: Boolean(el.closest(EXCLUDED_REGION_SELECTOR)),
      hasModalHint,
      hasInfoHint,
      hasFilterHint: isFilterHintText(modalMeta),
      hasFilterPanel: isFilterPanelElement(panel),
      inFilterContainer: isInFilterContainer(el),
      isFormInputLabel: isCheckboxOrRadioLabel(el),
      hasUnsafePanel,
      hasInlineCollapsedTarget,
      hasRightArrowOnly,
      inHeading,
      hasAccordionHint,
      hasChevronIcon,
      chevronPointingUp: hasChevronIcon ? isChevronPointingUp(el, text) : false,
      isClickableCard,
      panelCollapsed: panel ? isPanelCollapsed(panel) : false,
      text,
      width: rect.width,
      height: rect.height,
      visible: isElementVisible(el),
    };
  }

  function isScrollLocked() {
    const bodyCs = document.body ? getComputedStyle(document.body) : null;
    const docCs = getComputedStyle(document.documentElement);
    return Boolean(
      (bodyCs &&
        (bodyCs.overflow === 'hidden' ||
          bodyCs.overflowY === 'hidden' ||
          bodyCs.position === 'fixed')) ||
        docCs.overflow === 'hidden' ||
        docCs.overflowY === 'hidden',
    );
  }

  function findCloseButtonInOverlay(overlay) {
    if (!overlay || !overlay.isConnected) return null;
    const allInOverlay = collectAllElements(overlay);
    const buttons = [];
    for (let i = 0; i < allInOverlay.length; i++) {
      const node = allInOverlay[i];
      if (node.tagName === 'BUTTON' || node.getAttribute('role') === 'button') {
        buttons.push(node);
      }
    }

    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const rect = btn.getBoundingClientRect();
      const desc = {
        tagName: btn.tagName,
        role: btn.getAttribute('role') || '',
        ariaLabel: btn.getAttribute('aria-label') || '',
        title: btn.getAttribute('title') || '',
        className: String(btn.className?.baseVal ?? btn.className ?? ''),
        testId: btn.getAttribute('data-testid') || btn.getAttribute('data-automation-id') || '',
        text: (btn.innerText || btn.textContent || '').trim(),
        width: rect.width,
        height: rect.height,
        visible: isElementVisible(btn),
      };
      if (isCloseButtonDescriptor(desc)) {
        return btn;
      }
    }

    // Respaldo: botón pequeño sin texto con icono SVG en la esquina superior derecha del overlay
    const ovRect = overlay.getBoundingClientRect();
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isElementVisible(btn)) continue;
      const rect = btn.getBoundingClientRect();
      const text = (btn.innerText || btn.textContent || '').trim();
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.width <= 52 &&
        rect.height <= 52 &&
        text === '' &&
        btn.querySelector('svg') &&
        rect.left >= ovRect.left + ovRect.width * 0.5 &&
        rect.top <= ovRect.top + ovRect.height * 0.45
      ) {
        return btn;
      }
    }

    return null;
  }

  function collectVisibleOverlays() {
    const result = new Set();
    const all = collectAllElements(document.documentElement);
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;

    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === document.documentElement || el === document.body) continue;
      const tag = el.tagName;
      if (
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'SVG' ||
        tag === 'PATH' ||
        tag === 'IMG' ||
        tag === 'INPUT' ||
        tag === 'LINK' ||
        tag === 'META'
      ) {
        continue;
      }
      if (el.hidden) continue;

      const role = el.getAttribute('role') || '';
      const ariaModal = el.getAttribute('aria-modal') || '';
      const cls = String(el.className?.baseVal ?? el.className ?? '');
      const idStr = el.id || '';
      const testId = el.getAttribute('data-testid') || '';
      const hasModalClass = /(?:^|[-_\s])(modal|dialog|drawer|backdrop|overlay|sheet|lightbox)(?:$|[-_\s])/i.test(
        `${cls} ${idStr} ${testId}`,
      );
      const hasPopoverClass =
        /(?:^|[-_\s])(popover|popup|tooltip|callout|flyout|bubble|tippy|balloon|infobox|info-box)(?:$|[-_\s])/i.test(
          `${cls} ${idStr} ${testId}`,
        );

      if (
        !role &&
        !ariaModal &&
        tag !== 'DIALOG' &&
        !hasModalClass &&
        !hasPopoverClass &&
        tag !== 'DIV' &&
        tag !== 'SECTION' &&
        tag !== 'ASIDE'
      ) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;

      const zIndex = parseInt(cs.zIndex, 10) || 0;
      const mayNeedClose =
        hasPopoverClass ||
        (cs.position === 'fixed' && zIndex >= 50 && rect.width >= 260 && rect.height >= 160) ||
        (cs.position === 'absolute' && zIndex >= 10 && rect.width >= 160 && rect.height >= 80);
      const hasCloseButton = mayNeedClose ? Boolean(findCloseButtonInOverlay(el)) : false;

      if (
        isModalOverlayCandidate({
          role,
          ariaModal,
          tagName: tag,
          isOpenDialog: el.hasAttribute('open'),
          position: cs.position,
          zIndex,
          width: rect.width,
          height: rect.height,
          viewportW: vw,
          viewportH: vh,
          hasCloseButton,
          hasModalClass,
          hasPopoverClass,
          visible: true,
        })
      ) {
        result.add(el);
      }
    }

    return result;
  }

  function snapshotOverlayState() {
    return {
      overlays: collectVisibleOverlays(),
      scrollLocked: isScrollLocked(),
    };
  }

  function findNewOverlays(beforeState) {
    const current = collectVisibleOverlays();
    const rawNew = [];
    for (const el of current) {
      if (!beforeState.overlays.has(el)) {
        rawNew.push(el);
      }
    }
    if (rawNew.length <= 1) return rawNew;

    // Conservar solo los overlays raíz (ignorar descendientes de otro overlay nuevo)
    const rawSet = new Set(rawNew);
    return rawNew.filter((el) => {
      let p = el.parentElement;
      while (p) {
        if (rawSet.has(p)) return false;
        p = p.parentElement;
      }
      return true;
    });
  }

  function dispatchEscapeKey() {
    const target = document.activeElement || document.body || document.documentElement;
    const opts = {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    };
    try {
      target.dispatchEvent(new KeyboardEvent('keydown', opts));
      target.dispatchEvent(new KeyboardEvent('keyup', opts));
      document.dispatchEvent(new KeyboardEvent('keydown', opts));
      document.dispatchEvent(new KeyboardEvent('keyup', opts));
    } catch {
      // ignorar
    }
  }

  async function dismissOverlays(newOverlays, beforeState) {
    for (let i = 0; i < newOverlays.length; i++) {
      const ov = newOverlays[i];
      if (!ov.isConnected || !isElementVisible(ov)) continue;
      const closeBtn = findCloseButtonInOverlay(ov);
      if (closeBtn) {
        try {
          closeBtn.click();
        } catch {
          // ignorar
        }
      }
    }

    await sleep(60);

    const anyStillVisible = newOverlays.some((ov) => ov.isConnected && isElementVisible(ov));
    const stillLocked = isScrollLocked() && !beforeState.scrollLocked;
    if (anyStillVisible || stillLocked) {
      dispatchEscapeKey();
      await sleep(60);
    }

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    for (let i = 0; i < newOverlays.length; i++) {
      const ov = newOverlays[i];
      if (!ov.isConnected || !isElementVisible(ov)) continue;
      const r = ov.getBoundingClientRect();
      if (r.width >= vw * 0.7 && r.height >= vh * 0.7) {
        try {
          ov.dispatchEvent(
            new MouseEvent('click', {
              clientX: 8,
              clientY: 8,
              bubbles: true,
              cancelable: true,
            }),
          );
        } catch {
          // ignorar
        }
      }
    }
  }

  function saveInlineProp(el, prop) {
    return {
      value: el.style.getPropertyValue(prop),
      priority: el.style.getPropertyPriority(prop),
    };
  }

  function restoreInlineProp(el, prop, saved) {
    if (saved.value) {
      el.style.setProperty(prop, saved.value, saved.priority || '');
    } else {
      el.style.removeProperty(prop);
    }
  }

  function saveAndForceRevealPanel(panel) {
    if (!panel || !panel.isConnected || !isPanelCollapsed(panel)) return;
    if (state.forcedPanels.some((entry) => entry.panel === panel)) return;

    const cs = getComputedStyle(panel);
    const role = panel.getAttribute('role') || '';
    const ariaModal = panel.getAttribute('aria-modal') || '';
    const rect = panel.getBoundingClientRect();
    const cls = String(panel.className?.baseVal ?? panel.className ?? '');
    const idStr = panel.id || '';
    const testId = panel.getAttribute('data-testid') || '';
    const meta = `${cls} ${idStr} ${testId}`;
    const hasModalClass = /(?:^|[-_\s])(modal|dialog|drawer|backdrop|overlay|sheet|lightbox)(?:$|[-_\s])/i.test(
      meta,
    );
    const hasPopoverClass = /(?:^|[-_\s])(popover|popup|tooltip)(?:$|[-_\s])/i.test(meta);
    const isModalOverlay = isModalOverlayCandidate({
      role,
      ariaModal,
      tagName: panel.tagName,
      isOpenDialog: panel.hasAttribute('open'),
      position: cs.position,
      zIndex: parseInt(cs.zIndex, 10) || 0,
      width: rect.width,
      height: rect.height,
      viewportW: window.innerWidth || 1280,
      viewportH: window.innerHeight || 720,
      hasCloseButton: false,
      hasModalClass,
      hasPopoverClass,
      visible: true,
    });

    if (
      !isSafeInlinePanel({
        position: cs.position,
        role,
        ariaModal,
        isModalOverlay,
      })
    ) {
      return;
    }

    const props = ['display', 'height', 'max-height', 'visibility', 'overflow', 'opacity'];
    const savedProps = {};
    for (const p of props) {
      savedProps[p] = saveInlineProp(panel, p);
    }

    const savedHidden = panel.hasAttribute('hidden');
    const savedAriaHidden = panel.getAttribute('aria-hidden');

    if (savedHidden) {
      panel.hidden = false;
      panel.removeAttribute('hidden');
    }
    if (savedAriaHidden === 'true') {
      panel.setAttribute('aria-hidden', 'false');
    }

    if (cs.display === 'none') {
      panel.style.setProperty('display', 'block', 'important');
    }
    panel.style.setProperty('height', 'auto', 'important');
    panel.style.setProperty('max-height', 'none', 'important');
    panel.style.setProperty('visibility', 'visible', 'important');
    panel.style.setProperty('overflow', 'visible', 'important');
    panel.style.setProperty('opacity', '1', 'important');

    state.forcedPanels.push({ panel, savedHidden, savedAriaHidden, savedProps });
  }

  function forceRevealCollapsedClickedPanels() {
    for (let i = 0; i < state.clickedTriggers.length; i++) {
      const { panel } = state.clickedTriggers[i];
      if (panel && panel.isConnected && isPanelCollapsed(panel)) {
        saveAndForceRevealPanel(panel);
      }
    }
  }

  function isLikelyClickableCard(el) {
    const tag = el.tagName;
    if (tag === 'BUTTON' || el.getAttribute('role') === 'button') return false;
    if (tag !== 'DIV' && tag !== 'H2' && tag !== 'H3' && tag !== 'H4' && tag !== 'SPAN') {
      return false;
    }
    if (el.getAttribute('tabindex') === '0') return true;
    const cs = getComputedStyle(el);
    return cs.cursor === 'pointer';
  }

  function isInFilterContainer(el) {
    let curr = el;
    for (let depth = 0; depth < 6 && curr; depth++) {
      if (
        curr === document.body ||
        curr === document.documentElement ||
        curr.tagName === 'MAIN'
      ) {
        break;
      }
      const cls = String(curr.className?.baseVal ?? curr.className ?? '');
      const idStr = curr.id || '';
      const testId = curr.getAttribute?.('data-testid') || '';
      const ariaLabel = curr.getAttribute?.('aria-label') || '';
      if (isFilterHintText(`${cls} ${idStr} ${testId} ${ariaLabel}`)) {
        return true;
      }
      if (depth >= 1) {
        const rect = curr.getBoundingClientRect?.();
        const isNarrowOrAside =
          curr.tagName === 'ASIDE' || (rect && rect.width > 0 && rect.width <= 480);
        if (isNarrowOrAside && typeof curr.querySelectorAll === 'function') {
          const headers = curr.querySelectorAll('h1, h2, h3, h4, h5, h6, button, a, span, div, label, legend');
          const limit = Math.min(headers.length, 40);
          for (let i = 0; i < limit; i++) {
            const nodeText = (headers[i].innerText || headers[i].textContent || '')
              .replace(/\s+/g, ' ')
              .trim();
            if (
              nodeText.length > 0 &&
              nodeText.length <= 40 &&
              (/^(?:filters?|filtros?|filtrar\s+por|filter\s+by|refin(?:e|ar))$/i.test(nodeText) ||
                /^(?:remove|clear|reset|quitar|limpiar|borrar)\s+(?:all\s+)?(?:filters?|filtros?)$/i.test(nodeText))
            ) {
              return true;
            }
          }
        }
      }
      curr = curr.parentElement;
    }
    return false;
  }

  function isFilterPanelElement(panel) {
    if (!panel || !panel.isConnected) return false;
    const cls = String(panel.className?.baseVal ?? panel.className ?? '');
    const idStr = panel.id || '';
    const testId = panel.getAttribute?.('data-testid') || '';
    if (isFilterHintText(`${cls} ${idStr} ${testId}`)) {
      return true;
    }
    return Boolean(
      panel.querySelector?.(
        'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [data-href], [data-url], [class*="refinement" i], [class*="facet" i], [class*="swatch" i]',
      ),
    );
  }

  function isCheckboxOrRadioLabel(el) {
    if (!el || el.tagName !== 'LABEL') return false;
    const forId = el.getAttribute('for');
    const ctrl =
      el.control ||
      (forId ? getDocOrShadowRoot(el).getElementById(forId) : null) ||
      el.querySelector?.('input[type="checkbox"], input[type="radio"]');
    return Boolean(ctrl && ctrl.tagName === 'INPUT' && (ctrl.type === 'checkbox' || ctrl.type === 'radio'));
  }

  function isCheckedCheckboxLabel(el) {
    if (!el || el.tagName !== 'LABEL') return false;
    const forId = el.getAttribute('for');
    const ctrl = el.control || (forId ? getDocOrShadowRoot(el).getElementById(forId) : null);
    return Boolean(ctrl && ctrl.tagName === 'INPUT' && ctrl.type === 'checkbox' && ctrl.checked);
  }

  async function runSinglePass() {
    let expandedInPass = 0;
    const all = collectAllElements(document.documentElement);

    // 1. Elementos <details> nativos cerrados (incluye Shadow DOM)
    for (let i = 0; i < all.length; i++) {
      const det = all[i];
      if (det.tagName !== 'DETAILS' || det.hasAttribute('open')) continue;
      if (det.closest(EXCLUDED_REGION_SELECTOR)) continue;
      if (
        isInFilterContainer(det) ||
        isFilterTriggerText(det.querySelector('summary')?.textContent || '') ||
        isFilterPanelElement(det)
      ) {
        continue;
      }
      if (!isElementVisible(det)) continue;
      det.open = true;
      if (!state.openedDetails.includes(det)) {
        state.openedDetails.push(det);
      }
      expandedInPass++;
    }

    // 2. Disparadores de acordeones, tarjetas clicables con flecha y botones "Ver más"
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (!el.isConnected) continue;
      const tag = el.tagName;
      if (
        tag === 'SUMMARY' ||
        tag === 'DETAILS' ||
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'SVG' ||
        tag === 'PATH' ||
        tag === 'IMG' ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'OPTION'
      ) {
        continue;
      }
      if (state.clickedSet.has(el)) continue;
      if (el.parentElement?.closest('[data-fullcap-clicked="1"]')) continue;
      if (isCheckedCheckboxLabel(el)) continue;

      const classNameStr = String(el.className?.baseVal ?? el.className ?? '');
      const testIdStr = el.getAttribute('data-testid') || el.getAttribute('data-automation-id') || '';
      const hasExplicitAttr =
        el.getAttribute('aria-expanded') === 'false' ||
        el.getAttribute('data-state') === 'closed' ||
        el.getAttribute('data-expanded') === 'false' ||
        el.hasAttribute('data-bs-toggle') ||
        el.hasAttribute('data-toggle') ||
        tag === 'BUTTON' ||
        tag === 'LABEL' ||
        (tag === 'A' &&
          (!isNavigableHref(el.getAttribute('href') || '') ||
            Boolean(
              el.closest(
                '[class*="collapsable--is-collapsed" i], [class*="collapsible--is-collapsed" i]',
              ),
            ))) ||
        el.getAttribute('role') === 'button' ||
        /accordion|collaps|expand/i.test(`${classNameStr} ${testIdStr}`);

      const clickableCard = !hasExplicitAttr && isLikelyClickableCard(el);
      if (!hasExplicitAttr && !clickableCard) continue;

      if (
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'LABEL' &&
        el.getAttribute('role') !== 'button' &&
        el.getAttribute('aria-expanded') !== 'false' &&
        el.querySelector('button, [role="button"], [aria-expanded], label, a')
      ) {
        continue;
      }

      const panel = findAssociatedPanel(el);
      const desc = buildElementDescriptor(el, panel, clickableCard);
      const decision = isSafeAccordionCandidate(desc);
      if (!decision.expand) continue;

      state.clickedSet.add(el);
      const before = snapshotOverlayState();
      const preventNavOnAnchor = tag === 'A' && isNavigableHref(el.getAttribute('href') || '');
      const preventNavHandler = preventNavOnAnchor
        ? (ev) => {
            if (ev.target === el || el.contains(ev.target)) {
              ev.preventDefault();
            }
          }
        : null;
      if (preventNavHandler) {
        document.addEventListener('click', preventNavHandler, false);
      }
      try {
        el.click();
      } catch {
        continue;
      } finally {
        if (preventNavHandler) {
          document.removeEventListener('click', preventNavHandler, false);
        }
      }
      blurFocusedElement();

      await sleep(65);

      const newlyOpened = findNewOverlays(before);
      const lockedNow = isScrollLocked() && !before.scrollLocked;
      if (newlyOpened.length > 0 || lockedNow) {
        await dismissOverlays(newlyOpened, before);
        if (newlyOpened.some((ov) => ov.isConnected && isElementVisible(ov))) {
          try {
            el.click();
            blurFocusedElement();
          } catch {
            // ignorar
          }
          await sleep(40);
        }
        el.removeAttribute('data-fullcap-clicked');
        continue;
      }

      el.setAttribute('data-fullcap-clicked', '1');
      state.clickedTriggers.push({ trigger: el, panel });
      expandedInPass++;
    }

    return expandedInPass;
  }

  function findTabPanelForTab(tabEl, tabIdx, tablist) {
    const rootDoc = getDocOrShadowRoot(tabEl);
    const ariaControls = tabEl.getAttribute('aria-controls');
    if (ariaControls) {
      const id = ariaControls.trim().split(/\s+/)[0];
      const p = id ? rootDoc.getElementById(id) : null;
      if (p) return p;
    }

    const bsTarget = tabEl.getAttribute('data-bs-target') || tabEl.getAttribute('data-target');
    if (bsTarget) {
      try {
        const p = rootDoc.querySelector(bsTarget.trim());
        if (p) return p;
      } catch {
        // selector inválido
      }
    }

    if (tabEl.tagName === 'A') {
      const href = tabEl.getAttribute('href') || '';
      if (href.startsWith('#') && href.length > 1) {
        const p = rootDoc.getElementById(href.slice(1));
        if (p) return p;
      }
    }

    let container = tablist.parentElement;
    for (let depth = 0; depth < 3 && container; depth++) {
      const panels = container.querySelectorAll(
        ':scope > .tab-content > .tab-pane, :scope > [role="tabpanel"], :scope > div > [role="tabpanel"]',
      );
      if (panels.length > tabIdx) {
        return panels[tabIdx];
      }
      container = container.parentElement;
    }
    return null;
  }

  async function expandContentTabs() {
    let revealedNow = 0;
    const all = collectAllElements(document.documentElement);
    const tablists = all.filter(
      (el) =>
        (el.getAttribute('role') === 'tablist' || el.classList?.contains('nav-tabs')) &&
        !el.closest(EXCLUDED_REGION_SELECTOR) &&
        el.dataset.fullcapTabsExpanded !== '1' &&
        isElementVisible(el),
    );

    for (let t = 0; t < tablists.length; t++) {
      const tablist = tablists[t];
      const tabs = Array.from(
        tablist.querySelectorAll(
          '[role="tab"], [data-bs-toggle="tab"], [data-toggle="tab"], [data-bs-toggle="pill"], [data-toggle="pill"], .nav-link, button, a',
        ),
      );
      if (tabs.length < 2) continue;

      let activeTab = null;
      for (const tabEl of tabs) {
        if (
          tabEl.getAttribute('aria-selected') === 'true' ||
          tabEl.classList?.contains('active') ||
          tabEl.classList?.contains('is-active') ||
          tabEl.getAttribute('data-state') === 'active'
        ) {
          activeTab = tabEl;
          break;
        }
      }

      const toReveal = [];
      let clickedLazy = false;

      for (let idx = 0; idx < tabs.length; idx++) {
        const tabEl = tabs[idx];
        const panel = findTabPanelForTab(tabEl, idx, tablist);
        const isActive = tabEl === activeTab;
        const tabDesc = {
          tagName: tabEl.tagName,
          href: tabEl.getAttribute('href') || '',
          hasNavigableAnchorAncestor: hasNavigableAnchorAncestor(tabEl),
          hasNavigableAnchorDescendant: hasNavigableAnchorDescendant(tabEl),
          role: tabEl.getAttribute('role') || (tablist.getAttribute('role') === 'tablist' ? 'tab' : ''),
          dataToggle:
            tabEl.getAttribute('data-bs-toggle') ||
            tabEl.getAttribute('data-toggle') ||
            (tablist.classList?.contains('nav-tabs') ? 'tab' : ''),
          ariaSelected: tabEl.getAttribute('aria-selected') || '',
          isActiveTab: isActive,
          inExcludedRegion: Boolean(tabEl.closest(EXCLUDED_REGION_SELECTOR)),
          hasPanel: Boolean(panel),
          text: (tabEl.innerText || tabEl.textContent || '').replace(/\s+/g, ' ').trim(),
          visible: isElementVisible(tabEl),
        };

        const check = isSafeContentTab(tabDesc);
        if (!check.expand || !panel) continue;

        const isEmptyPanel =
          (panel.innerText || '').trim().length === 0 &&
          panel.querySelectorAll('img, table, ul, dl, p, div').length === 0;
        if (isEmptyPanel) {
          const beforeTab = snapshotOverlayState();
          try {
            tabEl.click();
            blurFocusedElement();
            clickedLazy = true;
            await sleep(180);
            const newOv = findNewOverlays(beforeTab);
            if (newOv.length > 0) {
              await dismissOverlays(newOv, beforeTab);
            }
          } catch {
            // ignorar
          }
        }
        toReveal.push({ tabEl, panel, label: tabDesc.text });
      }

      if (clickedLazy && activeTab) {
        try {
          activeTab.click();
          blurFocusedElement();
          await sleep(80);
        } catch {
          // ignorar
        }
      }

      if (toReveal.length > 0) {
        tablist.dataset.fullcapTabsExpanded = '1';
        state.expandedTablists.push(tablist);

        for (const item of toReveal) {
          if (!item.panel.isConnected) continue;
          if (item.label && item.panel.parentNode) {
            const heading = document.createElement('div');
            heading.setAttribute('data-fullcap-tab-heading', '1');
            heading.textContent = item.label;
            heading.style.cssText =
              'margin: 18px 0 10px; padding: 6px 2px; font-weight: 700; font-size: 15px; border-bottom: 1px solid #cbd5e1; color: inherit;';
            item.panel.parentNode.insertBefore(heading, item.panel);
            state.injectedHeadings.push(heading);
          }
          saveAndForceRevealPanel(item.panel);
          revealedNow++;
          state.revealedTabsCount++;
        }
      }
    }

    return revealedNow;
  }

  async function sweepDelayedOverlays(baseline) {
    const delayed = findNewOverlays(baseline);
    if (delayed.length > 0 || (isScrollLocked() && !baseline.scrollLocked)) {
      await dismissOverlays(delayed, baseline);
    }
  }

  async function hydrateLazyCollapsables() {
    const skippedContentVis = Array.from(
      document.querySelectorAll(
        '[style*="content-visibility"] .expand-collapse-section, [style*="content-visibility"] [aria-expanded="false"]',
      ),
    ).filter((el) => {
      if (!el.isConnected || el.closest(EXCLUDED_REGION_SELECTOR)) return false;
      const r = el.getBoundingClientRect();
      return r.width <= 0 || r.height <= 0;
    });
    for (let i = 0; i < skippedContentVis.length; i++) {
      const el = skippedContentVis[i];
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        await sleep(60);
      }
    }

    const candidates = Array.from(
      document.querySelectorAll(
        '.ui-pdp-collapsable:not(.ui-pdp-collapsable--is-collapsed):not([data-fullcap-hydrated="1"])',
      ),
    ).filter((box) => {
      if (!box.isConnected || box.closest(EXCLUDED_REGION_SELECTOR)) return false;
      if (box.querySelector('[data-testid="action-collapsable-target"], .ui-pdp-collapsable__action')) {
        return false;
      }
      const cont = box.querySelector('.ui-pdp-collapsable__container') || box;
      return cont.scrollHeight > 410 && isElementVisible(box);
    });

    if (candidates.length === 0) return;

    let maxTargetBottom = 0;
    for (let i = 0; i < candidates.length; i++) {
      const r = candidates[i].getBoundingClientRect();
      const absBottom = window.scrollY + r.top + Math.min(r.height, 450);
      if (absBottom > maxTargetBottom) maxTargetBottom = absBottom;
    }

    const docMax = Math.max(0, (document.documentElement?.scrollHeight || 0) - window.innerHeight);
    const stopY = Math.min(docMax, Math.max(0, Math.round(maxTargetBottom - window.innerHeight * 0.4)));
    const step = Math.max(300, Math.round(window.innerHeight * 0.7));

    for (let y = window.scrollY; y <= stopY; y += step) {
      window.scrollTo({ left: window.scrollX, top: y, behavior: 'instant' });
      await sleep(80);
    }
    window.scrollTo({ left: window.scrollX, top: stopY, behavior: 'instant' });
    await sleep(100);

    const deadline = Date.now() + 3500;
    while (Date.now() < deadline) {
      let allDone = true;
      for (let i = 0; i < candidates.length; i++) {
        const box = candidates[i];
        if (!box.isConnected) continue;
        const hydrated =
          box.classList.contains('ui-pdp-collapsable--is-collapsed') ||
          Boolean(box.querySelector('[data-testid="action-collapsable-target"], .ui-pdp-collapsable__action'));
        if (!hydrated) {
          allDone = false;
          const br = box.getBoundingClientRect();
          if (br.top < 0 || br.top > window.innerHeight * 0.85) {
            box.scrollIntoView({ behavior: 'instant', block: 'center' });
          }
          break;
        }
      }
      if (allDone) break;
      await sleep(120);
    }

    for (let i = 0; i < candidates.length; i++) {
      const box = candidates[i];
      if (box.isConnected) {
        box.setAttribute('data-fullcap-hydrated', '1');
      }
    }
  }

  async function applyExpandSections() {
    if (isSearchEngineUrl(window.location?.href || '')) {
      return {
        ok: true,
        skipped: true,
        reason: 'search-engine',
        expandedNow: 0,
        totalExpanded: 0,
      };
    }
    const savedScrollX = window.scrollX;
    const savedScrollY = window.scrollY;
    await hydrateLazyCollapsables();
    const baseline = snapshotOverlayState();

    const pass1Count = await runSinglePass();
    let totalNow = pass1Count;

    if (pass1Count > 0) {
      await sleep(200);
      await sweepDelayedOverlays(baseline);
      forceRevealCollapsedClickedPanels();
      await sleep(60);

      const pass2Count = await runSinglePass();
      totalNow += pass2Count;
      if (pass2Count > 0) {
        await sleep(200);
        await sweepDelayedOverlays(baseline);
        forceRevealCollapsedClickedPanels();
      }
    }

    const tabsNow = await expandContentTabs();
    totalNow += tabsNow;

    await sleep(120);
    await sweepDelayedOverlays(baseline);

    blurFocusedElement();
    window.scrollTo({ left: savedScrollX, top: savedScrollY, behavior: 'instant' });

    return {
      ok: true,
      expandedNow: totalNow,
      totalExpanded:
        state.openedDetails.length + state.clickedTriggers.length + state.revealedTabsCount,
    };
  }

  function revertExpandSections() {
    for (let i = state.injectedHeadings.length - 1; i >= 0; i--) {
      const h = state.injectedHeadings[i];
      if (h && h.isConnected) h.remove();
    }

    for (let i = state.expandedTablists.length - 1; i >= 0; i--) {
      const tl = state.expandedTablists[i];
      if (tl && tl.isConnected) delete tl.dataset.fullcapTabsExpanded;
    }

    for (let i = state.forcedPanels.length - 1; i >= 0; i--) {
      const entry = state.forcedPanels[i];
      if (!entry.panel.isConnected) continue;
      for (const [prop, saved] of Object.entries(entry.savedProps)) {
        restoreInlineProp(entry.panel, prop, saved);
      }
      if (entry.savedHidden) {
        entry.panel.setAttribute('hidden', '');
      }
      if (entry.savedAriaHidden !== null) {
        entry.panel.setAttribute('aria-hidden', entry.savedAriaHidden);
      } else {
        entry.panel.removeAttribute('aria-hidden');
      }
    }

    for (let i = state.openedDetails.length - 1; i >= 0; i--) {
      const det = state.openedDetails[i];
      if (det.isConnected) {
        det.open = false;
      }
    }

    for (let i = state.clickedTriggers.length - 1; i >= 0; i--) {
      const { trigger } = state.clickedTriggers[i];
      if (!trigger.isConnected) continue;
      trigger.removeAttribute('data-fullcap-clicked');
      const isOpen =
        trigger.getAttribute('aria-expanded') === 'true' ||
        trigger.getAttribute('data-state') === 'open' ||
        trigger.getAttribute('data-expanded') === 'true' ||
        isCheckedCheckboxLabel(trigger);
      if (isOpen) {
        try {
          trigger.click();
        } catch {
          // ignorar
        }
      }
    }

    state.injectedHeadings = [];
    state.expandedTablists = [];
    state.revealedTabsCount = 0;
    state.forcedPanels = [];
    state.openedDetails = [];
    state.clickedTriggers = [];
    state.clickedSet = new WeakSet();

    return { ok: true, totalExpanded: 0 };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    let responded = false;
    const reply = (payload) => {
      if (responded) return;
      responded = true;
      try {
        sendResponse(payload);
      } catch {
        // el canal pudo haberse cerrado si la pestaña navegó o cerró
      }
    };

    if (message.type === 'APPLY_EXPAND_SECTIONS') {
      Promise.resolve()
        .then(() => applyExpandSections())
        .then((res) => reply(res))
        .catch((err) => reply({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    if (message.type === 'REVERT_EXPAND_SECTIONS') {
      try {
        reply(revertExpandSections());
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    if (message.type === 'GET_EXPANDER_STATE') {
      try {
        reply({
          ok: true,
          totalExpanded:
            state.openedDetails.length + state.clickedTriggers.length + state.revealedTabsCount,
        });
      } catch (err) {
        reply({ ok: false, error: err?.message || String(err) });
      }
      return false;
    }

    return false;
  });
})();
