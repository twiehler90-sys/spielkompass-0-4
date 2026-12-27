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
      const haystack = `${item.title} ${item.subtitle} ${item.categoryBadge} ${item.materialLabel || ''} ${item.whyKidsLoveIt} ${item.parentRealityCheck}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}

function renderProductCard(item) {
  const priceText = formatPriceRange(item);
  const goHref = BASE_PATH ? `${BASE_PATH}/go/${encodeURIComponent(item.id)}/` : `/go/${encodeURIComponent(item.id)}`;
  const flags = [];
  if (item.naturalMaterial) flags.push('<span class="flag-tag flag-tag--sage">Holz / Natur</span>');
  if (item.travelFriendly) flags.push('<span class="flag-tag flag-tag--warm">Reisetauglich</span>');
  if (item.longLasting) flags.push('<span class="flag-tag">Lange nutzbar</span>');

  return `
  <article class="product-card" data-product-id="${esc(item.id)}">
    <div class="product-card__top">
      <span class="product-card__kicker">${esc(item.categoryBadge)}</span>
      <span class="product-card__age">${esc(item.ageLabel)}</span>
    </div>
    <div class="product-card__head">
      <h3 class="product-card__title">${esc(item.title)}</h3>
      <span class="product-card__price">${esc(priceText)}</span>
    </div>
    <p class="product-card__subtitle">${esc(item.subtitle)}</p>

    <dl class="spec-strip">
      <div class="spec-strip__cell">
        <dt>Material</dt>
        <dd>${esc(item.materialLabel || 'k. A.')}</dd>
      </div>
      <div class="spec-strip__cell">
        <dt>Geräusch</dt>
        <dd>${esc(item.noiseLabel || 'Ruhig')}</dd>
      </div>
      <div class="spec-strip__cell">
        <dt>Nutzung</dt>
        <dd>${esc(item.lifespanLabel || 'ca. 2–3 Jahre')}</dd>
      </div>
    </dl>

    <div class="product-card__notes">
      <p><strong>Im Alltag:</strong> ${esc(item.whyKidsLoveIt)}</p>
      <p class="parent-check"><strong>Worauf achten:</strong> ${esc(item.parentRealityCheck)}</p>
    </div>

    ${flags.length ? `<div class="product-card__flags">${flags.join('')}</div>` : ''}

    <div class="product-card__actions">
      <a
        href="${esc(goHref)}"
        class="btn btn--primary"
        target="_blank"
        rel="sponsored nofollow noopener"
        aria-label="${esc(item.title)} bei Amazon prüfen (Affiliate-Link)"
      >
        Bei Amazon prüfen*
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
    ? `<div class="preview-banner" role="status">Entwurfs-Ansicht · Noch nicht öffentlich bei Google gelistet</div>`
    : '';

  return `
  ${previewBanner}
  <header class="site-header">
    <div class="container site-header__inner">
      <a href="${esc(withBase('/'))}" class="brand" aria-label="${esc(config.siteName)} Startseite">
        <span class="brand__text">SpielKompass</span>
        <span class="brand__sub">0–4</span>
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
      <a href="${esc(withBase('/'))}">Alle Tipps (0–4 Jahre)</a>
      ${seoPages
        .map((p) => `<a href="${esc(withBase(`/geschenke/${p.slug}`))}">${esc(p.navLabel)}</a>`)
        .join('')}
      <a href="${esc(withBase('/wunschzettel'))}">Wunschzettel teilen</a>
    </div>
  </header>`;
}

function renderFooter(seoPages, config) {
  return `
  <footer class="site-footer">
    <div class="container site-footer__grid">
      <div class="footer-brand">
        <div class="brand">
          <span class="brand__text">SpielKompass</span>
          <span class="brand__sub">0–4</span>
        </div>
        <p>Eine übersichtliche Sammlung an Spiel- und Geschenkideen für Babys und Kleinkinder von 0 bis 48 Monaten. Ohne Batterie-Geblinke, dafür mit ehrlichen Alltagshinweisen.</p>
      </div>
      <div>
        <h4>Altersstufen &amp; Themen</h4>
        <ul class="footer-links">
          ${seoPages
            .map((p) => `<li><a href="${esc(withBase(`/geschenke/${p.slug}`))}">${esc(p.navLabel)}</a></li>`)
            .join('')}
        </ul>
      </div>
      <div>
        <h4>Seite &amp; Rechtliches</h4>
        <ul class="footer-links">
          <li><a href="${esc(withBase('/'))}#finder">Alle 20 Tipps filtern</a></li>
          <li><a href="${esc(withBase('/wunschzettel'))}">Wunschzettel teilen</a></li>
          <li><a href="${esc(withBase('/impressum'))}">Impressum</a></li>
          <li><a href="${esc(withBase('/datenschutz'))}">Datenschutz</a></li>
        </ul>
      </div>
    </div>
    <div class="container site-footer__disclosure">
      <p>
        <strong>*Hinweis zu Partnerlinks:</strong> Mit Sternchen (*) markierte Links sind Affiliate-Links.
        Wenn du darüber bestellst, bekommt diese Seite unter Umständen eine kleine Provision vom Shop.
        Für dich ändert sich am Preis nichts. Als Amazon-Partner verdiene ich an qualifizierten Verkäufen.
      </p>
      <p class="site-footer__copy">© ${new Date().getFullYear()} ${esc(config.siteName)} · Preisangaben sind grobe Richtwerte und können sich im Shop ändern.</p>
    </div>
  </footer>

  <aside class="wishlist-drawer js-wishlist-drawer" id="wishlist-drawer" aria-hidden="true" aria-label="Familien-Wunschzettel">
    <div class="wishlist-drawer__backdrop js-close-wishlist"></div>
    <div class="wishlist-drawer__panel">
      <div class="wishlist-drawer__head">
        <div>
          <h3>Wunschzettel</h3>
          <p>Ohne Konto. Einfach Link kopieren und in der Familiengruppe teilen.</p>
        </div>
        <button type="button" class="icon-btn js-close-wishlist" aria-label="Schließen">×</button>
      </div>
      <div class="wishlist-drawer__field">
        <label for="wishlist-child-name">Name oder Anlass (optional)</label>
        <input id="wishlist-child-name" type="text" maxlength="40" placeholder="z. B. Emmas 2. Geburtstag" class="input js-wishlist-name" />
      </div>
      <div class="wishlist-drawer__list js-wishlist-items"></div>
      <div class="wishlist-drawer__actions">
        <button type="button" class="btn btn--primary btn--full js-copy-wishlist-link">Wunschzettel-Link kopieren</button>
        <a href="${esc(withBase('/wunschzettel'))}" class="btn btn--secondary btn--full js-whatsapp-wishlist" target="_blank" rel="noopener">Per WhatsApp teilen</a>
        <a href="${esc(withBase('/wunschzettel'))}" class="btn btn--ghost btn--full js-open-wishlist-page">Als eigene Seite öffnen</a>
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
  <link rel="icon" type="image/svg+xml" href="${esc(withBase('/favicon.svg'))}" />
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
        <h2>${esc(sectionTitle || 'Alle 20 Tipps filtern')}</h2>
        <p>${esc(sectionLead || 'Nach Alter, Budget und Alltagseigenschaften sortieren. Zu jedem Produkt gibt es neben den Vorteilen auch den ehrlichen Haken.')}</p>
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
          <div class="finder-group">
            <label for="filter-sort">Sortierung</label>
            <select id="filter-sort" class="select js-filter-control">
              <option value="default">Empfohlene Reihenfolge</option>
              <option value="price-asc">Preis: günstigste zuerst</option>
              <option value="price-desc">Preis: teuerste zuerst</option>
              <option value="age-asc">Alter: jüngste zuerst</option>
            </select>
          </div>
          <div class="finder-group finder-group--search">
            <label for="filter-search">Stichwort</label>
            <input id="filter-search" type="search" class="input js-filter-control" placeholder="z. B. Buche, Laufrad, Kugel…" value="${esc(initialFilters.q || '')}" />
          </div>
        </div>

        <div class="finder-row finder-row--toggles">
          <div class="toggle-list" role="group" aria-label="Eigenschaften">
            <label class="toggle-chip">
              <input type="checkbox" id="filter-quiet" class="js-filter-control"${initialFilters.quiet ? ' checked' : ''} />
              <span>Leise</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-natural" class="js-filter-control"${initialFilters.natural ? ' checked' : ''} />
              <span>Holz / Natur</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-travel" class="js-filter-control"${initialFilters.travel ? ' checked' : ''} />
              <span>Auto &amp; Reise</span>
            </label>
            <label class="toggle-chip">
              <input type="checkbox" id="filter-long" class="js-filter-control"${initialFilters.longLasting ? ' checked' : ''} />
              <span>Lange nutzbar</span>
            </label>
          </div>
          <button type="button" class="text-link js-reset-filters">Alle Filter löschen</button>
        </div>
      </div>

      <div class="milestone-box js-milestone-box" aria-live="polite">
        <span class="milestone-box__eyebrow js-milestone-label">${esc(milestone.label)}</span>
        <strong class="milestone-box__title js-milestone-title">${esc(milestone.title)}</strong>
        <p class="js-milestone-text">${esc(milestone.text)}</p>
      </div>

      <div class="results-meta">
        <p><strong class="js-results-count">${filtered.length}</strong> ${filtered.length === 1 ? 'Tipp' : 'Tipps'} · <span class="disclosure-inline">*Partnerlinks (ohne Aufpreis für dich)</span></p>
      </div>

      <div class="product-grid js-product-grid">
        ${filtered.map((item) => renderProductCard(item)).join('')}
      </div>

      <div class="empty-state js-empty-state"${filtered.length === 0 ? '' : ' hidden'}>
        <h3>Mit diesen Filtern bleibt nichts übrig</h3>
        <p>Setze das Budget oder einen Haken zurück, dann tauchen wieder passende Ideen auf.</p>
        <button type="button" class="btn btn--primary js-reset-filters">Alle 20 Tipps anzeigen</button>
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
      desc: 'Sachen zum Ausprobieren, Schieben und Stapeln, die auch mit zwei noch genutzt werden.',
      image: '/images/cat-erstes-jahr.jpg'
    },
    {
      href: '/geschenke/auto-reise',
      title: 'Auto & Reise ohne Tablet',
      desc: 'Leicht, leise und sicher im Kindersitz für lange Fahrten und Restaurantbesuche.',
      image: '/images/cat-reise.jpg'
    },
    {
      href: '/geschenke/holz-montessori',
      title: 'Holz & Montessori',
      desc: 'Schlichte Materialien ohne Batterie-Blinken und worauf es beim Kauf wirklich ankommt.',
      image: '/images/cat-motorik.jpg'
    },
    {
      href: '/geschenke/2-jahre',
      title: '2. & 3. Geburtstag',
      desc: 'Laufrad, Holzeisenbahn und Spielküche: größere Anschaffungen ehrlich eingeordnet.',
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
      description: 'Bodenständiger Spielzeug- und Geschenkefinder für Babys und Kleinkinder von 0 bis 4 Jahren.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Ausgewählte Spielzeug-Tipps 0–4 Jahre',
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
        <h1>Gutes Spielzeug von 0&nbsp;bis&nbsp;4, ohne Fehlkäufe.</h1>
        <p class="hero__lead">
          Zwanzig erprobte Spielideen für die ersten vier Jahre. Sortiert nach Alter in Monaten, Budget und Alltagstauglichkeit, jeweils mit ehrlichem Hinweis, worauf du vor dem Kauf achten solltest.
        </p>
        <div class="hero__cta-row">
          <a href="#finder" class="btn btn--primary btn--lg">Alle 20 Tipps filtern</a>
          <a href="${esc(withBase('/geschenke/auto-reise'))}" class="btn btn--secondary btn--lg">Tipps fürs Auto</a>
        </div>
        <p class="hero__meta">Stand: Dezember 2026 · 20 ausgewählte Tipps · Keine bezahlten Platzierungen</p>
        <div class="hero__quick-links" aria-label="Beliebte Altersstufen">
          <span>Direkt zu:</span>
          <a href="${esc(withBase('/geschenke/1-jahr'))}">1 Jahr</a>
          <a href="${esc(withBase('/geschenke/18-monate'))}">18 Monate</a>
          <a href="${esc(withBase('/geschenke/2-jahre'))}">2 Jahre</a>
          <a href="${esc(withBase('/geschenke/3-jahre'))}">3 Jahre</a>
          <a href="${esc(withBase('/geschenke/ohne-geraeusche'))}">Ohne Gedudel</a>
        </div>
      </div>
      <div class="hero__media">
        <img src="${esc(withBase('/images/hero-wooden-toys.jpg'))}" alt="Stapelturm aus Buchenholz, Bausteine und Holz-Ziehtier auf einer gewebten Spielmatte" width="1280" height="720" />
      </div>
    </div>
  </section>

  <section class="guides-strip">
    <div class="container">
      <div class="section-head section-head--compact">
        <h2>Nach Anlass oder Thema stöbern</h2>
        <p>Die vier häufigsten Fragen von Eltern, Großeltern und Paten direkt auf einen Blick.</p>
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

  <section class="methodology-section">
    <div class="container">
      <div class="section-head section-head--compact">
        <h2>Wie diese Auswahl entsteht</h2>
        <p>Ein kurzer Maßstab, warum hier bewusst nur zwanzig Vorschläge stehen.</p>
      </div>
      <div class="methodology-grid">
        <div class="methodology-item">
          <span class="methodology-num">01</span>
          <h3>Lieber 20 solide Tipps als 200</h3>
          <p>Niemand will sich vor dem Geburtstag durch zwölf fast identische Holz-Kugelbahnen klicken. Hier steht pro Kategorie nur das Prinzip, das im Alltag wirklich funktioniert.</p>
        </div>
        <div class="methodology-item">
          <span class="methodology-num">02</span>
          <h3>Kein Batterie-Geblinke</h3>
          <p>Bis auf die Toniebox als Hörspiel-Ausnahme kommt kein Tipp hier mit Lautsprecher, Blinklicht oder App-Zwang. Das hält das Wohnzimmer ruhiger und die Batteriekiste leer.</p>
        </div>
        <div class="methodology-item">
          <span class="methodology-num">03</span>
          <h3>Zu jedem Tipp gehört der Haken</h3>
          <p>Tonies kosten extra, ein Kletterdreieck braucht Platz, und der PUKY Wutsch passt nur rund ein Jahr. Wenn du das vorher weißt, ärgerst du dich hinterher nicht.</p>
        </div>
      </div>
    </div>
  </section>

  <section class="wishlist-callout">
    <div class="container wishlist-callout__inner">
      <div>
        <h2>Doppelte Geschenke in der Familie vermeiden</h2>
        <p>Leg deine Favoriten mit „+ Merken“ auf die Liste und schick den Link einfach per WhatsApp an Oma, Opa oder Paten. Ganz ohne Benutzerkonto.</p>
      </div>
      <button type="button" class="btn btn--primary btn--lg js-open-wishlist">Wunschzettel öffnen</button>
    </div>
  </section>`;

  const html = renderDocument({
    title: `${config.siteName} – Spielzeug & Geschenke von 0 bis 4 Jahren`,
    description:
      'Zwanzig erprobte Spielideen von 0 bis 48 Monaten, sortiert nach Alter, Budget, Holz, Lautstärke und Auto-Reise. Jeweils mit ehrlichem Hinweis, worauf man achten sollte.',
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
          <a href="#finder" class="btn btn--primary">Zu den ${matchingProducts.length} Tipps</a>
          <button type="button" class="btn btn--secondary js-open-wishlist">Wunschzettel</button>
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
    sectionTitle: `${page.navLabel}: passende Auswahl`,
    sectionLead: 'Die Filter sind schon passend gesetzt. Du kannst sie jederzeit ändern oder Favoriten merken.'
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
      <h2>Weitere Themen</h2>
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
  const heading = childName ? `Wunschzettel: ${childName}` : 'Familien-Wunschzettel';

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
            ? `Hier stehen ${selectedProducts.length} ausgesuchte Ideen. Einfach kurz absprechen, wer was übernimmt.`
            : 'Dieser Wunschzettel ist noch leer. Klicke in der Übersicht bei deinen Favoriten auf „+ Merken“ und teile dann den Link.'
        }
      </p>
      <div class="hero__cta-row">
        <a href="${esc(withBase('/'))}#finder" class="btn btn--primary">Weitere Ideen ansehen</a>
        <button type="button" class="btn btn--secondary js-copy-current-url"${selectedProducts.length > 0 ? '' : ' hidden'}>Link kopieren</button>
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
        <p>Such dir einfach in der Übersicht 2 bis 4 Sachen aus, dann erscheint hier eine fertige Liste für die Familie.</p>
        <a href="${esc(withBase('/'))}" class="btn btn--primary">Zur Übersicht</a>
      </div>
      <p class="legal-note">*Hinweis: Mit Sternchen (*) markierte Links sind Affiliate-Links. Beim Kauf über diesen Link entsteht dir kein Aufpreis.</p>
    </div>
  </section>`;

  const html = renderDocument({
    title: `${heading} | ${config.siteName}`,
    description: 'Geteilter Familien-Wunschzettel mit Spielzeug- und Geschenkideen (0–4 Jahre).',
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
      <h2>Hinweis zu Affiliate-Links</h2>
      <p>
        Diese Website enthält Partnerlinks (mit * gekennzeichnet). Wenn du über einen solchen Link etwas kaufst, erhält der Betreiber gegebenenfalls eine Provision vom Shop. Für dich ändert sich am Preis nichts.
      </p>
      <p>Als Amazon-Partner verdiene ich an qualifizierten Verkäufen.</p>
      <h2>Haftung</h2>
      <p>
        Die Inhalte wurden sorgfältig zusammengestellt. Für aktuelle Preise, Lieferzeiten und Angaben in verlinkten Shops gelten ausschließlich die Daten beim jeweiligen Anbieter.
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
        Beim Aufruf dieser Website werden durch den Hosting-Anbieter technisch notwendige Server-Logdaten (z. B. IP-Adresse in gekürzter Form, Zeitstempel, Browsertyp) verarbeitet, um den sicheren Betrieb zu gewährleisten (Art. 6 Abs. 1 lit. f DSGVO).
      </p>
      <h2>3. Wunschzettel-Speicherung (LocalStorage)</h2>
      <p>
        Deine gemerkten Favoriten werden ausschließlich lokal in deinem eigenen Browser gespeichert und nicht an einen Server gesendet. Beim Teilen stehen die Produkt-IDs lediglich als Parameter in der URL.
      </p>
      <h2>4. Partnerlinks</h2>
      <p>
        Produktempfehlungen verlinken über <code>/go/...</code> auf externe Shops wie Amazon.de. Erst wenn du aktiv auf einen Link klickst, verlässt du diese Website. Dort können Cookies zur Provisionszuordnung gesetzt werden; es gelten die Datenschutzhinweise des jeweiligen Shops.
      </p>
      <h2>5. Google Fonts</h2>
      <p>
        Diese Website nutzt Schriftarten von Google Fonts. Beim Laden wird eine Verbindung zu Servern von Google aufgebaut. Vor dem öffentlichen Produktivstart können die Schriften bei Bedarf lokal eingebunden werden.
      </p>
      <h2>6. Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung deiner personenbezogenen Daten sowie ein Beschwerderecht bei der zuständigen Aufsichtsbehörde.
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
