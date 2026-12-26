# SpielKompass 0–4

Interaktiver Spielzeug- und Geschenkefinder (0–48 Monate) mit Programmatic-SEO-Ratgebern, teilbarem Familien-Wunschzettel (ohne Login/Datenbank) und zentraler Affiliate-Link-Verwaltung.

## Schnellstart lokal

Keine externen Abhängigkeiten nötig (reines Node.js >= 22):

```bash
npm start
# Öffnet http://localhost:8080
```

## Wichtige Dateien

| Datei | Zweck |
| :--- | :--- |
| `data/affiliate-config.json` | Zentrale Stelle für Amazon PartnerNet Tag, Awin ID & Impressumsdaten |
| `data/products.json` | Produktkatalog (20 kuratierte Bestseller 0–48 Monate) |
| `data/seo-pages.json` | Alters-Meilensteine & 7 SEO-Landingpages (`/geschenke/...`) inkl. FAQ |
| `server.js` | Nativer Node.js HTTP SSR-Server, `/go/:id` Affiliate-Redirect, Sitemap & robots.txt |
| `scripts/set-partner-tag.js` | CLI zum Eintragen von Partner-Tags und Impressum |
| `scripts/generate-pinterest-pins.js` | Erzeugt 14 fertige Pinterest-Pin-Vorlagen in `marketing/pinterest-pins.md` |
| `START_HIER_ANLEITUNG.md` | Schritt-für-Schritt-Startanleitung für Einsteiger |

## Nützliche Befehle

```bash
# PartnerNet-Tag eintragen
node scripts/set-partner-tag.js --amazon dein-tag-21

# Pinterest-Vorlagen mit eigener Live-URL neu erzeugen
node scripts/generate-pinterest-pins.js https://deine-url.cloud.run
```
