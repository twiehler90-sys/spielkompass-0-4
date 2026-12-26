#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', 'data', 'affiliate-config.json');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const config = JSON.parse(raw);

  if (Object.keys(args).length === 0 || args.help) {
    console.log('Verwendung:');
    console.log('  node scripts/set-partner-tag.js --amazon deinname-21');
    console.log('  node scripts/set-partner-tag.js --awin 1234567');
    console.log('  node scripts/set-partner-tag.js --preview false  (Suchmaschinen-Sperre aufheben)');
    console.log('  node scripts/set-partner-tag.js --name "Max Mustermann" --street "Musterstraße 1" --city "12345 Berlin" --email "hallo@beispiel.de"');
    console.log('\nAktuelle Konfiguration:');
    console.log(`  Amazon PartnerNet Tag: ${config.amazonPartnerTag || '(noch nicht gesetzt)'}`);
    console.log(`  Awin Publisher ID:     ${config.awinPublisherId || '(noch nicht gesetzt)'}`);
    console.log(`  Vorschau-Modus:        ${config.previewMode ? 'AN (noindex, für Google gesperrt)' : 'AUS (öffentlich indexierbar)'}`);
    console.log(`  Impressum Name:        ${config.legal?.name || '(offen)'}`);
    return;
  }

  let changed = false;

  if (typeof args.preview === 'string') {
    const val = args.preview.trim().toLowerCase();
    if (val === 'true' || val === '1' || val === 'on') {
      config.previewMode = true;
      changed = true;
      console.log('OK: previewMode aktiviert (noindex, nofollow + Disallow: /).');
    } else if (val === 'false' || val === '0' || val === 'off') {
      config.previewMode = false;
      changed = true;
      console.log('OK: previewMode deaktiviert (Seite darf von Suchmaschinen indexiert werden).');
    } else {
      console.error('Fehler: --preview erwartet true oder false.');
      process.exit(1);
    }
  }

  if (typeof args.amazon === 'string') {
    const tag = args.amazon.trim();
    if (tag && !/^[a-zA-Z0-9-]+-21$/.test(tag) && !/^[a-zA-Z0-9._-]+-\d{2}$/.test(tag)) {
      console.error(`Fehler: "${tag}" sieht nicht wie ein gültiger Amazon-PartnerNet-Tag aus (z. B. meinshop-21).`);
      process.exit(1);
    }
    config.amazonPartnerTag = tag;
    changed = true;
    console.log(`OK: amazonPartnerTag gesetzt auf "${tag || '(leer)'}".`);
  }

  if (typeof args.awin === 'string') {
    config.awinPublisherId = args.awin.trim();
    changed = true;
    console.log(`OK: awinPublisherId gesetzt auf "${config.awinPublisherId || '(leer)'}".`);
  }

  config.legal = config.legal || {};
  for (const field of ['name', 'street', 'city', 'email', 'phone']) {
    if (typeof args[field] === 'string' && args[field].trim()) {
      config.legal[field] = args[field].trim();
      changed = true;
      console.log(`OK: legal.${field} aktualisiert.`);
    }
  }

  if (!changed) {
    console.log('Keine Änderungen vorgenommen. Starte mit --help für Beispiele.');
    return;
  }

  config.lastUpdated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', 'utf8');
  console.log(`\nGespeichert in ${CONFIG_PATH}.`);
  console.log('Hinweis: Nach Änderungen neu deployen, damit die Live-Website den neuen Tag nutzt.');
}

main();
