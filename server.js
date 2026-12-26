const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const RAW_BASE_PATH = (process.env.BASE_PATH || '').trim().replace(/\/+$/, '');
const BASE_PATH = RAW_BASE_PATH && !RAW_BASE_PATH.startsWith('/') ? `/${RAW_BASE_PATH}` : RAW_BASE_PATH;

function withBase(routePath) {
  if (!routePath || /^https?:\/\//i.test(routePath)) return routePath;
  if (routePath.startsWith('#')) return routePath;
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${BASE_PATH}${normalized}`;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

function readJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), 'utf8'));
}

function loadConfig() {
  return readJson('affiliate-config.json');
}

function loadProducts() {
  return readJson('products.json');
}

function loadSeoData() {
  return readJson('seo-pages.json');
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildAmazonUrl(product, config) {
  const tag = (config.amazonPartnerTag || '').trim();
  if (product.directUrl && /^https?:\/\//i.test(product.directUrl)) {
    const parsed = new URL(product.directUrl);
    if (tag && parsed.hostname.includes('amazon.')) {
      parsed.searchParams.set('tag', tag);
    }
    return parsed.toString();
  }
  const url = new URL('https://www.amazon.de/s');
  url.searchParams.set('k', product.amazonSearchQuery || product.title);
  if (tag) {
    url.searchParams.set('tag', tag);
  }
  return url.toString();
}

function formatPriceRange(product) {
  return `ca. ${product.priceMin}–${product.priceMax} €`;
}

function getHeader(req, name) {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return val || '';
}

function getBaseUrl(req) {
  const forwardedProto = getHeader(req, 'x-forwarded-proto');
  const proto = forwardedProto ? forwardedProto.split(',')[0].trim() : 'http';
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host') || 'localhost:8080';
  return `${proto}://${host}${BASE_PATH}`;
}

function sendBuffer(req, res, contentType, buf, statusCode = 200, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    ...extraHeaders
  });
  if (req.method === 'HEAD') {
    return res.end();
  }
  return res.end(buf);
}

function sendHtml(req, res, html, statusCode = 200) {
  return sendBuffer(req, res, 'text/html; charset=utf-8', Buffer.from(html, 'utf8'), statusCode);
}

function sendJson(req, res, payload, statusCode = 200) {
  return sendBuffer(req, res, 'application/json; charset=utf-8', Buffer.from(JSON.stringify(payload), 'utf8'), statusCode);
}

function sendRedirect(res, location, statusCode = 302, extraHeaders = {}) {
  res.writeHead(statusCode, {
    Location: location,
    ...extraHeaders
  });
  res.end();
}

function tryServeStatic(req, reqPath, res) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(reqPath);
  } catch {
    return false;
  }
  const safeRel = path.normalize(decodedPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const absPath = path.resolve(PUBLIC_DIR, '.' + safeRel);
  if (!absPath.startsWith(PUBLIC_DIR + path.sep)) {
    return false;
  }
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) return false;
    const ext = path.extname(absPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=604800'
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(absPath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function filterProducts(products, filters = {}) {
  return products.filter((item) => {
    if (filters.age && filters.age !== 'all' && !item.ageGroups.includes(filters.age)) {
      return false;
    }
    if (filters.budget && filters.budget !== 'all' && item.budgetTier !== filters.budget) {
      return false;
    }
    if (filters.occasion && filters.occasion !== 'all' && !item.occasions.includes(filters.occasion)) {
      return false;
    }
    if (filters.quiet && !item.quiet) return false;
    if (filters.natural && !item.naturalMaterial) return false;
    if (filters.travel && !item.travelFriendly) return false;
    if (filters.longLasting && !item.longLasting) return false;
    if (filters.q) {
      const term = filters.q.toLowerCase();
      const haystack = `${item.title} ${item.subtitle} ${item.categoryBadge} ${item.whyKidsLoveIt} ${item.parentRealityCheck}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}

function renderPropertyPills(item) {
  const pills = [];
  if (item.quiet) pills.push('<span class="prop-pill">Leise</span>');
  if (item.naturalMaterial) pills.push('<span class="prop-pill prop-pill--sage">Holz &amp; Natur</span>');
  if (item.travelFriendly) pills.push('<span class="prop-pill prop-pill--warm">Auto &amp; Reise</span>');
  if (item.longLasting) pills.push('<span class="prop-pill">3+ Jahre</span>');
  return pills.join('');
}

function renderProductCard(item) {
  const priceText = formatPriceRange(item);
  const goHref = BASE_PATH ? `${BASE_PATH}/go/${encodeURIComponent(item.id)}/` : `/go/${encodeURIComponent(item.id)}`;
  return `
  <article class="product-card" data-product-id="${esc(item.id)}">
    <div class="product-card__media">
      <img src="${esc(withBase(item.image))}" alt="${esc(item.title)}" loading="lazy" width="640" height="480" />
      <span class="product-card__badge">${esc(item.categoryBadge)}</span>
      <span class="product-card__age">${esc(item.ageLabel)}</span>
    </div>
    <div class="product-card__body">
      <div class="product-card__header">
        <h3 class="product-card__title">${esc(item.title)}</h3>
        <span class="product-card__price">${esc(priceText)}</span>
      </div>
      <p class="product-card__subtitle">${esc(item.subtitle)}</p>
      <div class="product-card__pills">
        ${renderPropertyPills(item)}
      </div>
      <div class="product-card__notes">
        <p><strong>Warum Kinder es lieben:</strong> ${esc(item.whyKidsLoveIt)}</p>
        <p class="parent-check"><strong>Eltern-Check:</strong> ${esc(item.parentRealityCheck)}</p>
      </div>
      <div class="product-card__actions">
        <a
          href="${esc(goHref)}"
          class="btn btn--primary"
          target="_blank"
          rel="sponsored nofollow noopener"
          aria-label="${esc(item.title)} bei Amazon ansehen (Affiliate-Link)"
        >
          Bei Amazon ansehen*
        </a>
        <button
          type="button"
          class="btn btn--ghost js-toggle-wishlist"
          data-id="${esc(item.id)}"
          data-title="${esc(item.title)}"
          aria-pressed="false"
        >
          + Merken
        </button>
      </div>
    </div>
  </article>`;
}

function renderHeader(seoPages, activePath, config) {
  const navLinks = [
    { href: '/geschenke/1-jahr', label: '1. Geburtstag' },
    { href: '/geschenke/2-jahre', label: '2. Geburtstag' },
    { href: '/geschenke/3-jahre', label: 'Ab 3 Jahren' },
    { href: '/geschenke/auto-reise', label: 'Auto & Reise' },
    { href: '/geschenke/holz-montessori', label: 'Holz & Montessori' }
  ];

  const previewBanner = config.previewMode
    ? `<div class="preview-banner" role="status">Vorschau-Modus: Diese Seite ist noch im Aufbau und für Suchmaschinen gesperrt (noindex).</div>`
    : '';

  return `
  ${previewBanner}
  <header class="site-header">
    <div class="container site-header__inner">
      <a href="${esc(withBase('/'))}" class="brand" aria-label="${esc(config.siteName)} Startseite">
        <span class="brand__mark" aria-hidden="true"></span>
        <span class="brand__text">${esc(config.siteName)}</span>
      </a>
      <nav class="site-nav" aria-label="Hauptnavigation">
        ${navLinks
          .map(
            (link) =>
              `<a href="${esc(withBase(link.href))}" class="site-nav__link${activePath === link.href ? ' is-active' : ''}">${esc(link.label)}</a>`
          )
          .join('')}
      </nav>
      <div class="header-actions">
        <button type="button" class="wishlist-trigger js-open-wishlist" aria-label="Familien-Wunschzettel öffnen">
          <span>Wunschzettel</span>
          <span class="wishlist-trigger__count js-wishlist-count">0</span>
        </button>
        <button type="button" class="menu-toggle js-menu-toggle" aria-label="Menü umschalten" aria-expanded="false">
          <span></span><span></span><span></span>
        </button>
      </div>
    </div>
    <div class="mobile-nav js-mobile-nav" hidden>
      <a href="${esc(withBase('/'))}">Geschenkefinder (Alle)</a>
      ${seoPages
        .map((p) => `<a href="${esc(withBase(`/geschenke/${p.slug}`))}">${esc(p.navLabel)}</a>`)
        .join('')}
      <a href="${esc(withBase('/wunschzettel'))}">Familien-Wunschzettel</a>
    </div>
  </header>`;
}

function renderFooter(seoPages, config) {
  return `
  <footer class="site-footer">
    <div class="container site-footer__grid">
      <div class="footer-brand">
        <div class="brand">
          <span class="brand__mark" aria-hidden="true"></span>
          <span class="brand__text">${esc(config.siteName)}</span>
        </div>
        <p>Ruhige, durchdachte Spielzeug- und Geschenkideen für Babys und Kleinkinder von 0 bis 48 Monaten – sortiert nach Entwicklung, Budget und echtem Familienalltag.</p>
      </div>
      <div>
        <h4>Ratgeber &amp; Anlässe</h4>
        <ul class="footer-links">
          ${seoPages
            .map((p) => `<li><a href="${esc(withBase(`/geschenke/${p.slug}`))}">${esc(p.navLabel)}</a></li>`)
            .join('')}
        </ul>
      </div>
      <div>
        <h4>Praktisches &amp; Rechtliches</h4>
        <ul class="footer-links">
          <li><a href="${esc(withBase('/'))}#finder">Interaktiver Geschenkefinder</a></li>
          <li><a href="${esc(withBase('/wunschzettel'))}">Familien-Wunschzettel teilen</a></li>
          <li><a href="${esc(withBase('/impressum'))}">Impressum</a></li>
          <li><a href="${esc(withBase('/datenschutz'))}">Datenschutz</a></li>
        </ul>
      </div>
    </div>
    <div class="container site-footer__disclosure">
      <p>
        <strong>*Transparenz-Hinweis:</strong> Mit Sternchen (*) gekennzeichnete Links sind Werbe-/Affiliate-Links.
        Wenn du über einen dieser Links einkaufst, erhalten wir ggf. eine kleine Provision vom jeweiligen Shop –
        für dich ändert sich der Preis selbstverständlich nicht.
        Als Amazon-Partner verdienen wir an qualifizierten Verkäufen.
      </p>
      <p class="site-footer__copy">© ${new Date().getFullYear()} ${esc(config.siteName)} · Alle Preisangaben sind unverbindliche Richtwerte und können im Shop abweichen.</p>
    </div>
  </footer>

  <aside class="wishlist-drawer js-wishlist-drawer" id="wishlist-drawer" aria-hidden="true" aria-label="Familien-Wunschzettel">
    <div class="wishlist-drawer__backdrop js-close-wishlist"></div>
    <div class="wishlist-drawer__panel">
      <div class="wishlist-drawer__head">
        <div>
          <h3>Familien-Wunschzettel</h3>
          <p>Ohne Konto – einfach Link erstellen und an Oma, Opa &amp; Paten senden.</p>
        </div>
        <button type="button" class="icon-btn js-close-wishlist" aria-label="Schließen">×</button>
      </div>
      <div class="wishlist-drawer__field">
        <label for="wishlist-child-name">Vorname oder Anlass (optional)</label>
        <input id="wishlist-child-name" type="text" maxlength="40" placeholder="z. B. Lias 2. Geburtstag" class="input js-wishlist-name" />
      </div>
      <div class="wishlist-drawer__list js-wishlist-items"></div>
      <div class="wishlist-drawer__actions">
        <button type="button" class="btn btn--primary btn--full js-copy-wishlist-link">Wunschzettel-Link kopieren</button>
        <a href="${esc(withBase('/wunschzettel'))}" class="btn btn--secondary btn--full js-whatsapp-wishlist" target="_blank" rel="noopener">Per WhatsApp teilen</a>
        <a href="${esc(withBase('/wunschzettel'))}" class="btn btn--ghost btn--full js-open-wishlist-page">Als eigene Seite ansehen</a>
        <button type="button" class="text-link js-clear-wishlist">Liste leeren</button>
      </div>
      <p class="wishlist-feedback js-wishlist-feedback" role="status" aria-live="polite"></p>
    </div>
  </aside>`;
}

function renderDocument({
  title,
  description,
  canonicalUrl,
  ogImage,
  activePath,
  bodyHtml,
  jsonLd = [],
  seoPages,
  config,
  bootstrapData = null
}) {
  const schemaScripts = jsonLd
    .map((entry) => `<script type="application/ld+json">${JSON.stringify(entry).replace(/</g, '\\u003c')}</script>`)
    .join('\n  ');

  const finalBootstrap = bootstrapData ? { ...bootstrapData, basePath: BASE_PATH } : { basePath: BASE_PATH };
  const bootstrapScript = `<script id="catalog-bootstrap" type="application/json">${JSON.stringify(finalBootstrap).replace(/</g, '\\u003c')}</script>`;
  const robotsMeta = config.previewMode ? '\n  <meta name="robots" content="noindex, nofollow, noarchive" />' : '';

  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />${robotsMeta}
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <meta property="og:locale" content="de_DE" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:site_name" content="${esc(config.siteName)}" />
  <meta property="og:image" content="${esc(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(ogImage)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${esc(withBase('/styles.css'))}" />
  ${schemaScripts}
</head>
<body>
  ${renderHeader(seoPages, activePath, config)}
  <main>
    ${bodyHtml}
  </main>
  ${renderFooter(seoPages, config)}
  ${bootstrapScript}
  <script src="${esc(withBase('/app.js'))}" defer></script>
</body>
</html>`;
}

function renderFinderSection({ initialFilters, products, ageMilestones, sectionTitle, sectionLead }) {
  const filtered = filterProducts(products, initialFilters);
  const activeAge = initialFilters.age || 'all';
  const activeBudget = initialFilters.budget || 'all';
  const activeOccasion = initialFilters.occasion || 'all';
  const milestone = ageMilestones[activeAge] || ageMilestones.all;

  const ageOptions = [
    { value: 'all', label: 'Alle (0–48 Mo.)' },
    { value: '0-6', label: '0–6 Monate' },
    { value: '6-12', label: '6–12 Monate' },
    { value: '12-18', label: '12–18 Monate' },
    { value: '18-24', label: '18–24 Monate' },
    { value: '24-36', label: '24–36 Monate' },
    { value: '36-48', label: '36–48 Monate' }
  ];

  const budgetOptions = [
    { value: 'all', label: 'Jedes Budget' },
    { value: 'under25', label: 'Unter 25 €' },
    { value: '25to60', label: '25–60 €' },
    { value: '60to120', label: '60–120 €' },
    { value: 'over120', label: 'Ab 120 €' }
  ];

  const occasionOptions = [
    { value: 'all', label: 'Alle Anlässe' },
    { value: 'geburt', label: 'Zur Geburt' },
    { value: '1-geburtstag', label: '1. Geburtstag' },
    { value: '2-geburtstag', label: '2. Geburtstag' },
    { value: '3-geburtstag', label: '3. Geburtstag' },
    { value: 'auto-reise', label: 'Auto & Reise' },
    { value: 'grosseltern', label: 'Großeltern-Geschenk' }
  ];

  return `
  <section id="finder" class="finder-section">
    <div class="container">
      <div class="section-head">
        <h2>${esc(sectionTitle || 'Finde das passende Geschenk in Sekunden')}</h2>
        <p>${esc(sectionLead || 'Filtere nach Alter in Monaten, Budget und Alltagseigenschaften – jede Empfehlung mit ehrlichem Eltern-Check.')}</p>
      </div>

      <div class="finder-panel" role="region" aria-label="Filter für Spielzeugempfehlungen">
        <div class="finder-row">
          <div class="finder-group">
            <label for="filter-age">Alter des Kindes</label>
            <div class="chip-group" id="age-chips" role="group" aria-label="Alter wählen">
              ${ageOptions
                .map(
                  (opt) =>
                    `<button type="button" class="chip js-age-chip${activeAge === opt.value ? ' is-active' : ''}" data-value="${opt.value}">${esc(opt.label)}</button>`
                )
                .join('')}
            </div>
            <select id="filter-age" class="select sr-mobile-only" aria-label="Alter auswählen">
              ${ageOptions
                .map(
                  (opt) =>
                    `<option value="${opt.value}"${activeAge === opt.value ? ' selected' : ''}>${esc(opt.label)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="finder-row finder-row--controls">
          <div class="finder-group">
            <label for="filter-budget">Budget</label>
            <select id="filter-budget" class="select js-filter-control">
              ${budgetOptions
                .map(
                  (opt) =>
                    `<option value="${opt.value}"${activeBudget === opt.value ? ' selected' : ''}>${esc(opt.label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="finder-group">
            <label for="filter-occasion">Anlass</label>
            <select id="filter-occasion" class="select js-filter-control">
              ${occasionOptions
                .map(
                  (opt) =>
                    `<option value="${opt.value}"${activeOccasion === opt.value ? ' selected' : ''}>${esc(opt.label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="finder-group finder-group--search">
            <label for="filter-search">Stichwort</label>
            <input id="filter-search" type="search" class="input js-filter-control" placeholder="z. B. Holz, Laufrad, Kugelbahn..." value="${esc(initialFilters.q || '')}" />
          </div>
        </div>

        <div class="finder-row finder-row--toggles">
          <div class="toggle-list" role="group" aria-label="Eigenschaften">
            <label class="toggle-chip">
              <input type="checkbox" id="filter-quiet" class="js-filter-control"${initialFilters.quiet ? ' checked' : ''} />
              <span>Leise (ohne Gedudel)</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-natural" class="js-filter-control"${initialFilters.natural ? ' checked' : ''} />
              <span>Holz &amp; Naturmaterial</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-travel" class="js-filter-control"${initialFilters.travel ? ' checked' : ''} />
              <span>Auto &amp; Reise</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-long" class="js-filter-control"${initialFilters.longLasting ? ' checked' : ''} />
              <span>3+ Jahre nutzbar</span>
            </label>
          </div>
          <button type="button" class="text-link js-reset-filters">Filter zurücksetzen</button>
        </div>
      </div>

      <div class="milestone-box js-milestone-box" aria-live="polite">
        <span class="milestone-box__eyebrow js-milestone-label">${esc(milestone.label)}</span>
        <strong class="milestone-box__title js-milestone-title">${esc(milestone.title)}</strong>
        <p class="js-milestone-text">${esc(milestone.text)}</p>
      </div>

      <div class="results-meta">
        <p><strong class="js-results-count">${filtered.length}</strong> kuratierte ${filtered.length === 1 ? 'Empfehlung' : 'Empfehlungen'} · <span class="disclosure-inline">*Affiliate-Links (für dich ohne Aufpreis)</span></p>
      </div>

      <div class="product-grid js-product-grid">
        ${filtered.map((item) => renderProductCard(item)).join('')}
      </div>

      <div class="empty-state js-empty-state"${filtered.length === 0 ? '' : ' hidden'}>
        <h3>Keine exakte Übereinstimmung gefunden</h3>
        <p>Lockere einen der Filter oder das Budget, um weitere langlebige Empfehlungen zu sehen.</p>
        <button type="button" class="btn btn--primary js-reset-filters">Alle 20 Empfehlungen zeigen</button>
      </div>
    </div>
  </section>`;
}

function handleHome(req, res, searchParams) {
  const config = loadConfig();
  const products = loadProducts();
  const seoData = loadSeoData();
  const baseUrl = getBaseUrl(req);

  const initialFilters = {
    age: searchParams.get('age') || 'all',
    budget: searchParams.get('budget') || 'all',
    occasion: searchParams.get('occasion') || 'all',
    quiet: searchParams.get('quiet') === '1',
    natural: searchParams.get('natural') === '1',
    travel: searchParams.get('travel') === '1',
    longLasting: searchParams.get('long') === '1',
    q: (searchParams.get('q') || '').slice(0, 60)
  };

  const featuredGuides = [
    {
      href: '/geschenke/1-jahr',
      title: '1. Geburtstag (12 Monate)',
      desc: 'Sinnvolle Geschenke für die ersten Schritte, Stapeln & Staunen.',
      image: '/images/hero-wooden-toys.jpg'
    },
    {
      href: '/geschenke/auto-reise',
      title: 'Auto & Reise ohne Bildschirm',
      desc: 'Leise, sichere Beschäftigung für lange Fahrten, Zug & Restaurant.',
      image: '/images/cat-reise.jpg'
    },
    {
      href: '/geschenke/holz-montessori',
      title: 'Holz & Montessori',
      desc: 'Natürliche Materialien mit offenem Spielwert für ruhige Kinderzimmer.',
      image: '/images/cat-motorik.jpg'
    },
    {
      href: '/geschenke/2-jahre',
      title: '2. & 3. Geburtstag',
      desc: 'Laufrad, Holzeisenbahn & Spielküche – echte Langzeit-Lieblinge.',
      image: '/images/cat-rollenspiel.jpg'
    }
  ];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: config.siteName,
      url: baseUrl,
      inLanguage: 'de-DE',
      description: 'Interaktiver Spielzeug- und Geschenkefinder für Babys und Kleinkinder von 0 bis 4 Jahren.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Kuratierte Spielzeugempfehlungen 0–4 Jahre',
      numberOfItems: products.length,
      itemListElement: products.slice(0, 10).map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: p.title,
        description: p.subtitle
      }))
    }
  ];

  const bodyHtml = `
  <section class="hero">
    <div class="container hero__grid">
      <div class="hero__copy">
        <h1>Spielzeug finden, das wirklich lange begeistert.</h1>
        <p class="hero__lead">
          Handverlesene Spiel- und Geschenkideen von 0 bis 48 Monaten – filterbar nach Alter in Monaten, Budget und Alltagstauglichkeit. Ruhig, langlebig und ehrlich eingeordnet.
        </p>
        <div class="hero__cta-row">
          <a href="#finder" class="btn btn--primary btn--lg">Zum Geschenkefinder</a>
          <a href="${esc(withBase('/geschenke/auto-reise'))}" class="btn btn--secondary btn--lg">Reisespielzeug fürs Auto</a>
        </div>
        <div class="hero__quick-links" aria-label="Beliebte Altersstufen">
          <span>Schnellwahl:</span>
          <a href="${esc(withBase('/geschenke/1-jahr'))}">1 Jahr</a>
          <a href="${esc(withBase('/geschenke/18-monate'))}">18 Monate</a>
          <a href="${esc(withBase('/geschenke/2-jahre'))}">2 Jahre</a>
          <a href="${esc(withBase('/geschenke/3-jahre'))}">3 Jahre</a>
          <a href="${esc(withBase('/geschenke/ohne-geraeusche'))}">Ohne Gedudel</a>
        </div>
      </div>
      <div class="hero__media">
        <img src="${esc(withBase('/images/hero-wooden-toys.jpg'))}" alt="Natürliches Holzspielzeug auf heller Leinenmatte im Sonnenlicht" width="1280" height="720" />
      </div>
    </div>
  </section>

  <section class="guides-strip">
    <div class="container">
      <div class="section-head section-head--compact">
        <h2>Beliebte Themen &amp; Alters-Ratgeber</h2>
        <p>Direkt zur passenden Auswahl für Geburtstage, Großeltern-Geschenke oder entspannte Autofahrten.</p>
      </div>
      <div class="guides-grid">
        ${featuredGuides
          .map(
            (g) => `
        <a href="${esc(withBase(g.href))}" class="guide-card">
          <div class="guide-card__media">
            <img src="${esc(withBase(g.image))}" alt="${esc(g.title)}" loading="lazy" width="640" height="480" />
          </div>
          <div class="guide-card__body">
            <h3>${esc(g.title)}</h3>
            <p>${esc(g.desc)}</p>
          </div>
        </a>`
          )
          .join('')}
      </div>
    </div>
  </section>

  ${renderFinderSection({
    initialFilters,
    products,
    ageMilestones: seoData.ageMilestones
  })}

  <section class="wishlist-callout">
    <div class="container wishlist-callout__inner">
      <div>
        <h2>Doppelte Geschenke in der Familie vermeiden</h2>
        <p>Markiere deine Favoriten mit „+ Merken“, erstelle mit einem Klick einen teilbaren Wunschzettel-Link und schicke ihn direkt per WhatsApp an Oma, Opa &amp; Paten – komplett ohne Anmeldung.</p>
      </div>
      <button type="button" class="btn btn--primary btn--lg js-open-wishlist">Wunschzettel öffnen</button>
    </div>
  </section>`;

  const html = renderDocument({
    title: `${config.siteName} – Sinnvolle Geschenke & Spielzeug (0–4 Jahre)`,
    description:
      'Interaktiver Spielzeug- und Geschenkefinder für Babys und Kleinkinder (0–48 Monate). Nach Alter, Budget, Holz/Montessori, leise & Auto-Reise filtern.',
    canonicalUrl: `${baseUrl}/`,
    ogImage: `${baseUrl}/images/hero-wooden-toys.jpg`,
    activePath: '/',
    bodyHtml,
    jsonLd,
    seoPages: seoData.pages,
    config,
    bootstrapData: {
      products,
      ageMilestones: seoData.ageMilestones,
      initialFilters,
      syncUrl: true
    }
  });

  sendHtml(req, res, html);
}

function handleSeoPage(req, res, slug) {
  const config = loadConfig();
  const products = loadProducts();
  const seoData = loadSeoData();
  const page = seoData.pages.find((p) => p.slug === slug);
  if (!page) {
    return sendRedirect(res, withBase('/'), 302);
  }

  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/geschenke/${page.slug}`;
  const initialFilters = {
    age: page.filters.age || 'all',
    budget: page.filters.budget || 'all',
    occasion: page.filters.occasion || 'all',
    quiet: Boolean(page.filters.quiet),
    natural: Boolean(page.filters.natural),
    travel: Boolean(page.filters.travel),
    longLasting: Boolean(page.filters.longLasting),
    q: ''
  };
  const matchingProducts = filterProducts(products, initialFilters);

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: page.title,
      numberOfItems: matchingProducts.length,
      itemListElement: matchingProducts.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.title,
        description: item.subtitle
      }))
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: page.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.a
        }
      }))
    }
  ];

  const otherGuides = seoData.pages.filter((p) => p.slug !== page.slug);

  const bodyHtml = `
  <section class="page-hero">
    <div class="container page-hero__grid">
      <div>
        <nav class="breadcrumb" aria-label="Pfadnavigation">
          <a href="${esc(withBase('/'))}">Startseite</a> <span>/</span> <span>${esc(page.navLabel)}</span>
        </nav>
        <h1>${esc(page.h1)}</h1>
        <p class="hero__lead">${esc(page.lead)}</p>
        <div class="hero__cta-row">
          <a href="#finder" class="btn btn--primary">Zu den ${matchingProducts.length} Empfehlungen</a>
          <button type="button" class="btn btn--secondary js-open-wishlist">Wunschzettel ansehen</button>
        </div>
      </div>
      <div class="page-hero__media">
        <img src="${esc(withBase(page.heroImage))}" alt="${esc(page.h1)}" width="800" height="600" />
      </div>
    </div>
  </section>

  ${renderFinderSection({
    initialFilters,
    products,
    ageMilestones: seoData.ageMilestones,
    sectionTitle: `${page.navLabel}: Unsere Auswahl`,
    sectionLead: 'Die Filter sind bereits passend voreingestellt – du kannst sie jederzeit anpassen oder Favoriten auf deinen Wunschzettel legen.'
  })}

  <section class="editorial-section">
    <div class="container editorial-layout">
      <article class="editorial-card">
        <h2>${esc(page.guideTitle)}</h2>
        ${page.guideParagraphs.map((para) => `<p>${esc(para)}</p>`).join('')}
      </article>
      <div class="faq-card">
        <h2>Häufige Fragen</h2>
        <div class="faq-list">
          ${page.faqs
            .map(
              (faq) => `
          <details class="faq-item">
            <summary>${esc(faq.q)}</summary>
            <p>${esc(faq.a)}</p>
          </details>`
            )
            .join('')}
        </div>
      </div>
    </div>
  </section>

  <section class="more-guides">
    <div class="container">
      <h2>Weitere Ratgeber entdecken</h2>
      <div class="pill-nav">
        ${otherGuides
          .map((g) => `<a href="${esc(withBase(`/geschenke/${g.slug}`))}" class="pill-nav__item">${esc(g.navLabel)}</a>`)
          .join('')}
      </div>
    </div>
  </section>`;

  const html = renderDocument({
    title: page.metaTitle,
    description: page.metaDescription,
    canonicalUrl,
    ogImage: `${baseUrl}${page.heroImage}`,
    activePath: `/geschenke/${page.slug}`,
    bodyHtml,
    jsonLd,
    seoPages: seoData.pages,
    config,
    bootstrapData: {
      products,
      ageMilestones: seoData.ageMilestones,
      initialFilters,
      syncUrl: false
    }
  });

  sendHtml(req, res, html);
}

function handleWishlist(req, res, searchParams) {
  const config = loadConfig();
  const products = loadProducts();
  const seoData = loadSeoData();
  const baseUrl = getBaseUrl(req);

  const rawItems = searchParams.get('items') || '';
  const childName = (searchParams.get('name') || '').trim().slice(0, 40);
  const ids = rawItems
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const selectedProducts = products.filter((p) => ids.includes(p.id));
  const heading = childName ? `Wunschzettel: ${childName}` : 'Unser Familien-Wunschzettel';

  const bodyHtml = `
  <section class="page-hero page-hero--narrow">
    <div class="container">
      <nav class="breadcrumb" aria-label="Pfadnavigation">
        <a href="${esc(withBase('/'))}">Startseite</a> <span>/</span> <span>Wunschzettel</span>
      </nav>
      <h1 class="js-wishlist-page-title">${esc(heading)}</h1>
      <p class="hero__lead js-wishlist-page-lead">
        ${
          selectedProducts.length > 0
            ? `Hier sind ${selectedProducts.length} sorgfältig ausgesuchte Geschenkideen. Einfach direkt ansehen* oder gemeinsam in der Familie absprechen.`
            : 'Dieser Wunschzettel ist noch leer. Wähle im Geschenkefinder einfach mit „+ Merken“ die passenden Favoriten aus und teile den Link mit der Familie.'
        }
      </p>
      <div class="hero__cta-row">
        <a href="${esc(withBase('/'))}#finder" class="btn btn--primary">Weitere Ideen entdecken</a>
        <button type="button" class="btn btn--secondary js-copy-current-url"${selectedProducts.length > 0 ? '' : ' hidden'}>Diesen Link kopieren</button>
      </div>
    </div>
  </section>

  <section class="finder-section">
    <div class="container">
      <div class="product-grid js-wishlist-page-grid"${selectedProducts.length > 0 ? '' : ' hidden'}>
        ${selectedProducts.map((item) => renderProductCard(item)).join('')}
      </div>
      <div class="empty-state js-wishlist-page-empty"${selectedProducts.length > 0 ? ' hidden' : ''}>
        <h3>Noch keine Favoriten im Link</h3>
        <p>Stöbere durch die Empfehlungen für 0–4 Jahre und klicke bei jedem Favoriten auf „+ Merken“.</p>
        <a href="${esc(withBase('/'))}" class="btn btn--primary">Zum Geschenkefinder</a>
      </div>
      <p class="legal-note">*Hinweis: Bei den mit Sternchen (*) markierten Links handelt es sich um Affiliate-Links. Beim Kauf über diesen Link entsteht dir kein Aufpreis.</p>
    </div>
  </section>`;

  const html = renderDocument({
    title: `${heading} | ${config.siteName}`,
    description: 'Geteilter Familien-Wunschzettel mit sinnvollen Spielzeug- und Geschenkideen (0–4 Jahre).',
    canonicalUrl: `${baseUrl}/wunschzettel`,
    ogImage: `${baseUrl}/images/hero-wooden-toys.jpg`,
    activePath: '/wunschzettel',
    bodyHtml,
    seoPages: seoData.pages,
    config,
    bootstrapData: {
      products,
      ageMilestones: seoData.ageMilestones,
      initialFilters: { age: 'all' },
      syncUrl: false
    }
  });

  sendHtml(req, res, html);
}

function handleImpressum(req, res) {
  const config = loadConfig();
  const seoData = loadSeoData();
  const baseUrl = getBaseUrl(req);
  const legal = config.legal || {};

  const bodyHtml = `
  <section class="legal-section">
    <div class="container legal-card">
      <nav class="breadcrumb"><a href="${esc(withBase('/'))}">Startseite</a> <span>/</span> <span>Impressum</span></nav>
      <h1>Impressum</h1>
      <div class="setup-notice">
        <strong>Vorlage vor dem offiziellen Start ausfüllen:</strong> Ersetze die Platzhalter in <code>data/affiliate-config.json</code> mit deinen echten Kontaktdaten, bevor du die Website öffentlich bewirbst oder Einnahmen erzielst.
      </div>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        ${esc(legal.name)}<br />
        ${esc(legal.street)}<br />
        ${esc(legal.city)}<br />
        ${esc(legal.country || 'Deutschland')}
      </p>
      <h2>Kontakt</h2>
      <p>
        E-Mail: ${esc(legal.email)}<br />
        Telefon: ${esc(legal.phone || '[OPTIONAL]')}
      </p>
      <h2>Redaktionell verantwortlich (§ 18 Abs. 2 MStV)</h2>
      <p>
        ${esc(legal.name)}<br />
        ${esc(legal.street)}, ${esc(legal.city)}
      </p>
      <h2>Hinweis zu Affiliate-Links &amp; Werbung</h2>
      <p>
        Diese Website enthält sogenannte Affiliate-Links (mit * gekennzeichnet). Wenn du über einen solchen Link ein Produkt kaufst, erhalten wir vom jeweiligen Partner-Shop ggf. eine Provision. Für dich entsteht dadurch kein zusätzlicher Preis.
      </p>
      <p>
        Als Amazon-Partner verdienen wir an qualifizierten Verkäufen.
      </p>
      <h2>Haftungshinweis &amp; Urheberrecht</h2>
      <p>
        Die Inhalte dieser Seite wurden sorgfältig erstellt. Für Richtigkeit, Vollständigkeit, Preise und Verfügbarkeit in externen Online-Shops übernehmen wir keine Gewähr. Es gelten stets die Angaben beim jeweiligen Händler.
      </p>
    </div>
  </section>`;

  sendHtml(
    req,
    res,
    renderDocument({
      title: `Impressum | ${config.siteName}`,
      description: 'Impressum und Anbieterkennzeichnung.',
      canonicalUrl: `${baseUrl}/impressum`,
      ogImage: `${baseUrl}/images/hero-wooden-toys.jpg`,
      activePath: '/impressum',
      bodyHtml,
      seoPages: seoData.pages,
      config
    })
  );
}

function handleDatenschutz(req, res) {
  const config = loadConfig();
  const seoData = loadSeoData();
  const baseUrl = getBaseUrl(req);
  const legal = config.legal || {};

  const bodyHtml = `
  <section class="legal-section">
    <div class="container legal-card">
      <nav class="breadcrumb"><a href="${esc(withBase('/'))}">Startseite</a> <span>/</span> <span>Datenschutz</span></nav>
      <h1>Datenschutzerklärung</h1>
      <div class="setup-notice">
        <strong>Vorlage:</strong> Prüfe diese Datenschutzerklärung vor dem öffentlichen Start und passe sie ggf. an dein späteres Hosting, deine Domain und eingebundene Partnerprogramme (z. B. Amazon PartnerNet, Awin) an. Dies stellt keine Rechtsberatung dar.
      </div>
      <h2>1. Verantwortliche Stelle</h2>
      <p>
        ${esc(legal.name)}<br />
        ${esc(legal.street)}, ${esc(legal.city)}<br />
        E-Mail: ${esc(legal.email)}
      </p>
      <h2>2. Hosting &amp; Server-Logfiles</h2>
      <p>
        Beim Aufruf dieser Website werden durch den Hosting-Anbieter technisch notwendige Server-Logdaten (z. B. IP-Adresse in gekürzter/temporärer Form, Datum und Uhrzeit des Zugriffs, Browsertyp) verarbeitet, um den sicheren Betrieb der Website zu gewährleisten (Art. 6 Abs. 1 lit. f DSGVO).
      </p>
      <h2>3. Wunschzettel-Speicherung (LocalStorage)</h2>
      <p>
        Deine gemerkten Favoriten im Wunschzettel werden ausschließlich lokal im Speicher deines eigenen Browsers abgelegt und nicht an einen Server übertragen. Beim Teilen eines Wunschzettel-Links stehen die Produkt-IDs lediglich als Parameter in der URL.
      </p>
      <h2>4. Affiliate-Programme &amp; externe Links</h2>
      <p>
        Unsere Produktempfehlungen verlinken über Affiliate-Links (<code>/go/...</code>) auf externe Shops wie Amazon.de. Erst wenn du aktiv auf einen solchen Link klickst, verlässt du unsere Website und gelangst zum jeweiligen Anbieter. Dort können Cookies zur Zuordnung einer möglichen Provision gesetzt werden. Es gelten die Datenschutzbestimmungen des jeweiligen Ziel-Shops.
      </p>
      <h2>5. Google Fonts</h2>
      <p>
        Diese Website nutzt zur einheitlichen Darstellung Schriftarten von Google Fonts. Beim Laden der Schriftarten wird eine Verbindung zu Servern von Google aufgebaut. Alternativ können die Schriften vor dem öffentlichen Produktivbetrieb lokal eingebunden werden.
      </p>
      <h2>6. Deine Rechte</h2>
      <p>
        Du hast jederzeit das Recht auf Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung deiner personenbezogenen Daten sowie ein Beschwerderecht bei der zuständigen Datenschutz-Aufsichtsbehörde.
      </p>
    </div>
  </section>`;

  sendHtml(
    req,
    res,
    renderDocument({
      title: `Datenschutzerklärung | ${config.siteName}`,
      description: 'Datenschutzhinweise gemäß DSGVO.',
      canonicalUrl: `${baseUrl}/datenschutz`,
      ogImage: `${baseUrl}/images/hero-wooden-toys.jpg`,
      activePath: '/datenschutz',
      bodyHtml,
      seoPages: seoData.pages,
      config
    })
  );
}

function handleSitemap(req, res) {
  const baseUrl = getBaseUrl(req);
  const seoData = loadSeoData();
  const config = loadConfig();
  const lastmod = config.lastUpdated || new Date().toISOString().slice(0, 10);

  const urls = [
    { loc: `${baseUrl}/`, priority: '1.0' },
    ...seoData.pages.map((p) => ({ loc: `${baseUrl}/geschenke/${p.slug}`, priority: '0.9' })),
    { loc: `${baseUrl}/wunschzettel`, priority: '0.5' },
    { loc: `${baseUrl}/impressum`, priority: '0.2' },
    { loc: `${baseUrl}/datenschutz`, priority: '0.2' }
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${esc(u.loc)}</loc>
    <lastmod>${esc(lastmod)}</lastmod>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  return sendBuffer(req, res, 'application/xml; charset=utf-8', Buffer.from(xml, 'utf8'));
}

function handleRobots(req, res) {
  const config = loadConfig();
  const baseUrl = getBaseUrl(req);
  const txt = config.previewMode
    ? `User-agent: *\nDisallow: /\n`
    : `User-agent: *\nAllow: /\nDisallow: ${withBase('/go/')}\nSitemap: ${baseUrl}/sitemap.xml\n`;
  return sendBuffer(req, res, 'text/plain; charset=utf-8', Buffer.from(txt, 'utf8'));
}

function handleOutbound(res, productId) {
  const products = loadProducts();
  const config = loadConfig();
  const product = products.find((p) => p.id === productId);
  if (!product) {
    return sendRedirect(res, withBase('/'), 302);
  }
  const targetUrl = buildAmazonUrl(product, config);
  return sendRedirect(res, targetUrl, 302, {
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-store'
  });
}

const server = http.createServer((req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    let pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
    if (BASE_PATH && (pathname === BASE_PATH || pathname.startsWith(BASE_PATH + '/'))) {
      pathname = pathname.slice(BASE_PATH.length) || '/';
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Method Not Allowed');
    }

    if (pathname !== '/' && tryServeStatic(req, pathname, res)) {
      return;
    }

    if (pathname === '/') {
      return handleHome(req, res, parsedUrl.searchParams);
    }

    if (pathname === '/api/catalog') {
      const products = loadProducts();
      const seoData = loadSeoData();
      return sendJson(req, res, { products, ageMilestones: seoData.ageMilestones });
    }

    if (pathname.startsWith('/go/')) {
      const productId = decodeURIComponent(pathname.slice(4));
      return handleOutbound(res, productId);
    }

    if (pathname.startsWith('/geschenke/')) {
      const slug = decodeURIComponent(pathname.slice('/geschenke/'.length));
      return handleSeoPage(req, res, slug);
    }

    if (pathname === '/wunschzettel') {
      return handleWishlist(req, res, parsedUrl.searchParams);
    }

    if (pathname === '/impressum') {
      return handleImpressum(req, res);
    }

    if (pathname === '/datenschutz') {
      return handleDatenschutz(req, res);
    }

    if (pathname === '/sitemap.xml') {
      return handleSitemap(req, res);
    }

    if (pathname === '/robots.txt') {
      return handleRobots(req, res);
    }

    return sendRedirect(res, withBase('/'), 302);
  } catch (err) {
    console.error('Request error:', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Interner Serverfehler');
  }
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
server.listen(port, host, () => {
  console.log(`Server running at http://localhost:${port}${BASE_PATH}`);
});
