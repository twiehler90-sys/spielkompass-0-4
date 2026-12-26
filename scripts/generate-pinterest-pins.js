#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SEO_PATH = path.join(ROOT, 'data', 'seo-pages.json');
const PRODUCTS_PATH = path.join(ROOT, 'data', 'products.json');
const OUT_DIR = path.join(ROOT, 'marketing');
const OUT_FILE = path.join(OUT_DIR, 'pinterest-pins.md');

function cleanBaseUrl(raw) {
  const input = (raw || 'https://DEINE-LIVE-URL.run.app').trim();
  return input.replace(/\/+$/, '');
}

function main() {
  const baseUrl = cleanBaseUrl(process.argv[2]);
  const seoData = JSON.parse(fs.readFileSync(SEO_PATH, 'utf8'));
  const products = JSON.parse(fs.readFileSync(PRODUCTS_PATH, 'utf8'));

  const guidePins = seoData.pages.map((page, index) => ({
    nr: index + 1,
    board: page.slug === 'auto-reise' ? 'Reisen & Autofahren mit Kleinkind' : 'Geschenkideen 0–4 Jahre',
    title: `${page.h1} – ohne Fehlkauf & Dauerblinken`,
    description: `${page.metaDescription} Entdecke kuratierte Empfehlungen mit ehrlichem Eltern-Check, Altersfilter und kostenlosem Familien-Wunschzettel. #kleinkindgeschenk #holzspielzeug #montessori #elternalltag`,
    url: `${baseUrl}/geschenke/${page.slug}`,
    imageIdea: `Hochformat 2:3 (1000x1500 px) in Canva erstellen: Foto aus \`public${page.heroImage}\` als Hintergrund, heller Creme-Streifen oben mit ruhiger Serif-Schrift: "${page.navLabel}: Sinnvolle Tipps".`
  }));

  const listicleConfigs = [
    {
      slugUrl: `${baseUrl}/?budget=under25&quiet=1`,
      board: 'Geschenke unter 25 Euro',
      title: 'Kleine Geschenke unter 25 € (0–4 Jahre) – leise & sinnvoll',
      description: 'Schöne Mitbringsel ohne Plastik-Lärm: Busy-Board, LCD-Maltafel, Schneideobst aus Holz oder Kontrastbuch. Sofort nach Alter filterbar & als Wunschzettel teilbar! #mitbringselkind #unter25euro #kleinkind',
      imageIdea: 'Hochformat-Collage aus 3 ruhigen Fotos (Busy-Board, Maltafel, Holz-Schneideobst) auf Leinen-Hintergrund.'
    },
    {
      slugUrl: `${baseUrl}/?occasion=grosseltern`,
      board: 'Großeltern-Geschenke & Dauerbrenner',
      title: 'Großeltern-Geschenke, die 4+ Jahre bespielt werden',
      description: 'Statt 5 kleiner Teile lieber ein echtes Highlight: Stapelstein, Pikler-Dreieck, Laufrad oder Spielküche – plus kostenloser WhatsApp-Wunschzettel für die ganze Familie. #geschenkeomaopa #erstergeburtstag',
      imageIdea: 'Ruhiges Wohnzimmer-Foto mit Pikler-Dreieck und Stapelsteinen (`public/images/cat-motorik.jpg`) mit Text-Overlay "1 Highlight statt 5 Kleinteile".'
    },
    {
      slugUrl: `${baseUrl}/?age=0-6`,
      board: 'Baby Erstausstattung & Geburt',
      title: 'Sinnvolles Spielzeug für Babys (0–6 Monate) – weniger ist mehr',
      description: 'Welche ersten Spielsachen Babys wirklich brauchen: Holz-Spielbogen, Kontrastbuch und Bio-Schmusetuch. Ruhige Reize statt Dauerblinken. #babygeschenk #geburtsgeschenk #erstesjahr',
      imageIdea: 'Warmes Tageslicht-Foto vom Holz-Spielbogen (`public/images/hero-wooden-toys.jpg`) mit sanfter Überschrift "0–6 Monate: Weniger ist mehr".'
    },
    {
      slugUrl: `${baseUrl}/?age=6-12`,
      board: 'Geschenkideen 0–4 Jahre',
      title: 'Top Spielzeug ab 6–12 Monaten (Krabbel- & Entdeckerphase)',
      description: 'Objektpermanenz-Box, Stapelturm aus Buchenholz und Lauflernwagen mit Bremse – genau abgestimmt auf den großen Entwicklungssprung. #baby10monate #montessoribaby #krabbelbaby',
      imageIdea: 'Minimalistisches Hochformat-Design mit Buchenholz-Stapelringen und 3 kurzen Bulletpoints.'
    },
    {
      slugUrl: `${baseUrl}/?travel=1&quiet=1`,
      board: 'Reisen & Autofahren mit Kleinkind',
      title: 'Lange Autofahrt mit Kleinkind? 5 leise Ideen ohne Tablet',
      description: 'Vom Filz-Busy-Board bis zum Magnetspielbuch: diese kompakten Reisebegleiter sind sicher im Kindersitz und retten jede Urlaubsfahrt. #autofahrtmitkind #reisespielzeug #urlaubmitkleinkind',
      imageIdea: 'Flatlay aus `public/images/cat-reise.jpg` mit klarem Titel "Auto & Zug: 5 ruhige Ideen ohne Bildschirm".'
    },
    {
      slugUrl: `${baseUrl}/?long=1&natural=1`,
      board: 'Montessori & Holzspielzeug',
      title: 'Holzspielzeug, das über Jahre mitwächst (0–4 Jahre)',
      description: 'Zeitlose Favoriten aus Holz, die sowohl Einjährige als auch Geschwister und Kitafreunde noch täglich begeistern. #holzspielzeug #nachhaltigesspielzeug #kinderzimmer',
      imageIdea: 'Warmes Editorial-Foto (`public/images/cat-rollenspiel.jpg`) mit Fokus auf Holzeisenbahn & Spielküchen-Zubehör.'
    },
    {
      slugUrl: `${baseUrl}/wunschzettel?items=stapelstein-original-set,montessori-busy-board-auto,holz-schneideobst-klett&name=Beispiel-Wunschzettel`,
      board: 'Eltern-Hacks & Organisation',
      title: 'Kindergeburtstag ohne doppelte Geschenke – Familien-Wunschzettel',
      description: 'Stell deinen Spielzeug-Wunschzettel in 1 Minute zusammen und schicke den fertigen Link direkt per WhatsApp an Oma, Opa & Paten – komplett ohne Registrierung! #kindergeburtstag #wunschzettel #familienalltag',
      imageIdea: 'Smartphone-Mockup oder schlichte Checkliste im Hochformat: "Wunschzettel in 1 Minute teilen (ohne App & Konto)".'
    }
  ];

  const listiclePins = listicleConfigs.map((cfg, idx) => ({
    nr: guidePins.length + idx + 1,
    board: cfg.board,
    title: cfg.title,
    description: cfg.description,
    url: cfg.slugUrl,
    imageIdea: cfg.imageIdea
  }));

  const allPins = [...guidePins, ...listiclePins];

  const md = `# Pinterest-Startpaket: SpielKompass 0–4

Automatisch generiert aus \`data/seo-pages.json\` und \`data/products.json\` (${products.length} Produkte).
Basis-URL: \`${baseUrl}\`

## So nutzt du die Vorlagen (100 % kostenlos)
1. Lege ein kostenloses **Pinterest-Business-Konto** an (damit du Klicks & Statistiken siehst).
2. Erstelle 3–4 Pinnwände (z. B. *Geschenkideen 0–4 Jahre*, *Reisen & Autofahren mit Kleinkind*, *Montessori & Holzspielzeug*, *Geschenke unter 25 Euro*).
3. Lade dir die kostenlose Vorlage in **Canva** im Format **1000 × 1500 px (2:3)** und nutze die fertigen Fotos aus \`public/images/\`.
4. Poste **nicht alle 14 Pins an einem Tag**, sondern idealerweise **1 Pin pro Tag** (oder 3–5 pro Woche) über den kostenlosen Pinterest-Planer.
5. Wichtig: Sobald Affiliate-Links aktiv sind, markiere Pins bei Bedarf transparent als Werbung/Affiliate-Hinweis gemäß Pinterest-Richtlinien.

---

${allPins
  .map(
    (pin) => `## Pin ${pin.nr}: ${pin.title}

- **Pinnwand:** ${pin.board}
- **Ziel-URL:** ${pin.url}
- **Beschreibung (zum Kopieren):**
  ${pin.description}
- **Bild-Idee:** ${pin.imageIdea}
`
  )
  .join('\n---\n\n')}
`;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, md, 'utf8');
  console.log(`Fertig: ${allPins.length} Pinterest-Pin-Vorlagen geschrieben nach ${OUT_FILE}`);
}

main();
