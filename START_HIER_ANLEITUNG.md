# Start-Anleitung: Dein erstes Affiliate-Projekt („SpielKompass 0–4“)

Glückwunsch – deine erste eigene Nischen-Website ist fertig gebaut, mobil-optimiert, suchmaschinenfreundlich und bereit für kostenlosen Traffic. Diese Anleitung erklärt jeden Schritt einfach und ohne Fachchinesisch.

---

## Schritt 1: Deine Live-Seite in Ruhe testen
- Öffne deine Live-URL (auf dem Handy und am Computer).
- Teste die Filter (*1. Geburtstag*, *Auto & Reise*, *Unter 25 €*, *Leise*).
- Lege 2–3 Spielzeuge mit **„+ Merken“** auf den **Familien-Wunschzettel** und probiere **„Per WhatsApp teilen“** aus.
- Hinweis: Die **„Bei Amazon ansehen*“**-Buttons führen aktuell schon auf die passenden Amazon.de-Suchen (`/go/...`), aber noch **ohne** deinen persönlichen Partner-Tag. Sobald du deinen Tag einträgst (Schritt 3), zählen alle Klicks automatisch für dich!

---

## Schritt 2: Erst Besucher aufbauen (100 % kostenlos)
Affiliate-Programme (vor allem **Amazon PartnerNet**) prüfen neue Websites oft streng. Deshalb ist diese Reihenfolge sinnvoll:
1. **Pinterest-Business-Konto anlegen** (kostenlos).
2. Öffne die Datei **`marketing/pinterest-pins.md`** – dort liegen **14 fix und fertige Pin-Vorlagen** (Titel, SEO-Text, Ziel-Link, Bild-Idee).
3. Baue mit dem kostenlosen **Canva** Hochformat-Bilder (1000 × 1500 px) und plane **3–5 Pins pro Woche**.
4. Teile die hilfreichen Seiten zusätzlich natürlich in Bekanntenkreisen (z. B. beim nächsten Kindergeburtstag den integrierten Wunschzettel-Link) – kein Spam in fremden Gruppen.
5. optional: **Google Search Console** kostenlos einrichten und `https://DEINE-URL/sitemap.xml` einreichen, damit Google alle 7 Ratgeberseiten schneller findet.

---

## Schritt 3: Affiliate-Programme anmelden & Tag eintragen
Sobald deine Seite mit deinen echten Impressums-Daten fertig ist und erste Inhalte/Besucher hat:

1. **Amazon PartnerNet (Deutschland):**
   - Anmelden unter https://partnernet.amazon.de/
   - Wichtig: Du brauchst innerhalb von **180 Tagen mindestens 3 qualifizierte Käufe**, sonst schließt Amazon die erste Bewerbung wieder (du kannst dich dann aber erneut bewerben).
   - Nach dem Login bekommst du deine **Partner-ID / Tracking-ID** (endet auf `-21`, z. B. `spielkompass-21`).
2. **Mit einem einzigen Befehl eintragen:**
   ```bash
   node scripts/set-partner-tag.js --amazon dein-tag-21
   ```
   *(Oder sag mir hier im Chat einfach deinen Tag – ich trage ihn ein und aktualisiere deine Live-Seite sofort!)*
3. **Weitere starke Programme für später (höhere Provisionen!):**
   - **Awin** (Babymarkt, Otto, Holzspielzeug-Shops, Etsy-Programme)
   - **Direkte Marken-Programme** (z. B. Kletterdreieck-/Holzspielzeug-Hersteller bieten oft 6–10 % Provision)
   - Dafür kannst du in `data/products.json` jederzeit das Feld `"directUrl"` mit deinem Affiliate-Link ausfüllen.

---

## Schritt 4: Rechtliches in Deutschland (wichtig, *keine Rechtsberatung*)
Bevor du die Seite öffentlich bewirbst und mit Gewinnabsicht Einnahmen erzielst:
1. **Impressum & Datenschutz ausfüllen:** Ersetze die `[PLATZHALTER]` in `data/affiliate-config.json` mit deinem Namen, einer ladungsfähigen Adresse und E-Mail – z. B. per Befehl:
   ```bash
   node scripts/set-partner-tag.js \
     --name "Vorname Nachname" \
     --street "Musterstraße 1" \
     --city "12345 Musterstadt" \
     --email "kontakt@deine-mail.de"
   ```
   *(Erst danach solltest du das GitHub-Repo auf öffentlich stellen oder großflächig Werbung schalten.)*
2. **Gewerbe anmelden:** Sobald du dauerhaft mit Gewinnabsicht arbeitest, ist in Deutschland in der Regel ein **Kleingewerbe** nötig (kostet beim Gewerbeamt meist ca. 20–60 €, Finanzamt-Fragebogen → oft Kleinunternehmerregelung ohne Umsatzsteuer-Aufwand am Anfang).
3. **Affiliate-Kennzeichnung:** Ist bereits eingebaut (`*` an jedem Link + Hinweis im Footer & Impressum).
4. **Google Fonts / DSGVO:** Aktuell laden die Schriften über Google Fonts. Vor dem großen Produktivstart können wir sie bei Bedarf lokal in `public/fonts/` ablegen (100 % abmahnsicherer).
5. **Eigene Domain (erst wenn es läuft!):** Sobald du die ersten Klicks/Einnahmen siehst, lohnt sich für ca. 10 €/Jahr eine eigene `.de`-Domain.

---

## Schritt 5: So ziehen wir Projekt 2, 3 & 4 nach
Dieses Projekt ist absichtlich als **wiederverwendbarer Baukasten** gebaut. Sobald SpielKompass läuft, kopieren wir das Grundgerüst in wenigen Minuten für:
- **Projekt 2 – Grow-Setup- & Stromkosten-Rechner** (eigene Domain, hohe Warenkörbe 300–900 €)
- **Projekt 3 – Sauerteig-Planer & Backform-Umrechner** (Dauer-Traffic + Backzubehör/Geräte)
- **Projekt 4 – Auto-Nische** (Kindersitze passen sogar direkt als eigene Kategorie hier hinein, oder separat z. B. Autopflege / E-Auto-Kostenrechner)
