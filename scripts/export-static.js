#!/usr/bin/env node
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const PORT = 18089;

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

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function fetchRoute(routePath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: routePath }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Route ${routePath} returned HTTP ${res.statusCode}`));
        }
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
    });
    req.on('error', reject);
  });
}

function writeFile(relPath, content) {
  const fullPath = path.join(DIST_DIR, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function main() {
  const baseUrlArg = (process.argv[2] || '').trim().replace(/\/+$/, '');
  const basePathArg = (process.argv[3] || '').trim().replace(/\/+$/, '');
  const normalizedBasePath = basePathArg && !basePathArg.startsWith('/') ? `/${basePathArg}` : basePathArg;
  let originReplace = '';
  if (baseUrlArg) {
    try {
      originReplace = new URL(baseUrlArg).origin;
    } catch {
      originReplace = baseUrlArg;
    }
  }

  const config = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'affiliate-config.json'), 'utf8'));
  const products = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'products.json'), 'utf8'));
  const seoData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'seo-pages.json'), 'utf8'));

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  copyDir(PUBLIC_DIR, DIST_DIR);

  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), BASE_PATH: normalizedBasePath },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const timeout = setTimeout(() => {
    child.kill('SIGTERM');
    console.error('Timeout beim Starten des Export-Servers.');
    process.exit(1);
  }, 10000);

  child.stdout.once('data', async () => {
    try {
      const pages = [
        { route: '/', out: 'index.html' },
        { route: '/wunschzettel', out: 'wunschzettel/index.html' },
        { route: '/impressum', out: 'impressum/index.html' },
        { route: '/datenschutz', out: 'datenschutz/index.html' },
        { route: '/sitemap.xml', out: 'sitemap.xml' },
        { route: '/robots.txt', out: 'robots.txt' },
        { route: '/api/catalog', out: 'api/catalog/index.json' },
        ...seoData.pages.map((p) => ({
          route: `/geschenke/${p.slug}`,
          out: `geschenke/${p.slug}/index.html`
        }))
      ];

      for (const page of pages) {
        let content = await fetchRoute(page.route);
        if (originReplace) {
          content = content.replaceAll(`http://127.0.0.1:${PORT}`, originReplace);
        }
        writeFile(page.out, content);
      }

      for (const product of products) {
        const target = buildAmazonUrl(product, config);
        const redirectHtml = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <meta http-equiv="refresh" content="0; url=${esc(target)}" />
  <title>Weiterleitung zu Amazon…</title>
  <script>window.location.replace(${JSON.stringify(target)});</script>
</head>
<body>
  <p>Weiterleitung zu <a href="${esc(target)}" rel="sponsored nofollow noopener">${esc(product.title)} bei Amazon*</a>…</p>
</body>
</html>
`;
        writeFile(`go/${product.id}/index.html`, redirectHtml);
      }

      const homeTarget = `${normalizedBasePath}/`;
      writeFile('.nojekyll', '');
      writeFile(
        '404.html',
        `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow" />
  <meta http-equiv="refresh" content="0; url=${esc(homeTarget)}" />
  <title>Seite nicht gefunden – SpielKompass 0–4</title>
  <script>window.location.replace(${JSON.stringify(homeTarget)});</script>
</head>
<body>
  <p>Weiterleitung zur <a href="${esc(homeTarget)}">Startseite</a>…</p>
</body>
</html>
`
      );

      clearTimeout(timeout);
      child.kill('SIGTERM');
      console.log(
        `Fertig: Statischer Export geschrieben nach ${DIST_DIR} (${pages.length} Seiten + ${products.length} Affiliate-Redirects, BASE_PATH="${normalizedBasePath || '/'}", previewMode=${Boolean(config.previewMode)}).`
      );
    } catch (err) {
      clearTimeout(timeout);
      child.kill('SIGTERM');
      console.error('Export fehlgeschlagen:', err);
      process.exit(1);
    }
  });

  child.stderr.on('data', (d) => process.stderr.write(d));
}

main();
