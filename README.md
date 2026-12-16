# TZ-App Meldung

Web-App für den **Allgemeinen Meldevordruck (Fb Fü 1)** – Meldungen absenden (Ausgang) und empfangen (Eingang),
als PDF weiterschicken und an ein Einsatztagebuch übergeben. Alles läuft im Browser, kein Login, kein Server, keine Cloud.

**Aufruf:** https://meldung.tz-lehrte.de/ (GitHub Pages)

## Funktionen

Die ausführliche Bedienungsanleitung steht in der App unter **„Anleitung“** (auf dem Handy „?“) (`anleitung.html`).
**Sie wird bei jeder Änderung der App mit angepasst** (siehe `CLAUDE.md`).

- **Felder wie Vorlage**: Nr. (fortlaufend vorgeschlagen), Übermittelt (Funk, Melder, Telefon, Fax-Nr.), Absender mit Ausgang,
  Empfänger mit Eingang, Inhalt (Merke: WO WANN WAS WIE WER), Verfasser, Abfassungszeit, Erledigung.
  Datum `TTMMMJJ`, Uhrzeit `hhmm`, Abfassungszeit `TThhmmMMMJJ`.
- **Ausgang**: „Absenden“ setzt Ausgang und Abfassungszeit und schreibt die Meldung fest (Prüfsumme SHA-256).
- **Eingang**: weitergegebene Meldung einlesen und „Eingang bestätigen“ – oder eine Meldung (Funk, Telefon) selbst
  mitschreiben und „Eingang erfassen“. Danach Erledigung eintragen.
- **Unterschrift** des Verfassers freiwillig.
- **PDF** (DIN A5, Vektortext) nach Vorlage; nicht beschriebene Zeilen werden nach dem Festschreiben entwertet;
  lange Meldungen laufen auf Folgeblättern weiter. Ein leerer Entwurf ergibt einen leeren Vordruck.
  Die PDF enthält die Meldung als eingebettete Datei `tz-meldung.json` und lässt sich wieder einlesen.
- **Weitergabe**: PDF teilen (Teilen-Menü), Link, QR-Code (mehrteilig bei langen Meldungen), QR-Codes als PDF,
  Handy als QR-Scanner für den PC.
- **Übergabe an das Einsatztagebuch** (`tz-app-einsatztagebuch`): „→ An ETB übergeben“ bereitet im ETB einen Eintrag mit der
  Meldungs-PDF als Anlage vor – in einem bereits geöffneten ETB-Tab (über `bruecke.html` des ETB und BroadcastChannel),
  sonst in einem neuen Tab; auf anderen Geräten die PDF im ETB über „✉ Meldung übernehmen“ einlesen.
- **Verbindung zu einem anderen Gerät**: „⇆ Mit ETB verbinden“ koppelt die App über einen 6-stelligen Code mit dem Einsatztagebuch
  auf einem anderen PC (WebRTC über PeerJS, Internet nötig). „→ An ETB übergeben“ geht dann in dessen Posteingang.
  Ohne Internet, im selben WLAN: „Ohne Internet koppeln“ per QR-Code, Datei oder Handscanner in beide Richtungen.
- Helles/dunkles Layout, offline-fähig (PWA), Sicherung aller Meldungen als Datei.

## Aufbau

TypeScript (strict) mit [Vite](https://vite.dev/), Tests mit Vitest. GitHub Actions baut bei jedem Push auf `main`
und veröffentlicht `dist/` auf GitHub Pages (`.github/workflows/pages.yml`).
In den Repository-Einstellungen muss unter *Settings → Pages → Source* „GitHub Actions“ gewählt und als
*Custom domain* `meldung.tz-lehrte.de` eingetragen sein (DNS: CNAME `meldung` → `lukas2138.github.io`).

| Pfad | Inhalt |
|---|---|
| `index.html`, `src/style.css` | Oberfläche (Design wie TZ-App Einsatztagebuch) |
| `anleitung.html` | Anleitung – bei jeder Änderung mitpflegen |
| `src/main.ts` | Bedienung |
| `src/meldung.ts` | Fachlogik: Absenden, Eingang, Prüfsumme, Zusammenführen |
| `src/pdf.ts` | PDF nach Vorlage (A5) mit pdf-lib |
| `src/pdfdaten.ts` | Meldungsdaten in der PDF einbetten/auslesen (gleichlautend im ETB) |
| `src/codec.ts` | Link/QR-Kodierung, Meldungsdatei |
| `src/etb.ts` | Übergabe an das Einsatztagebuch (postMessage) |
| `src/kopplung.ts`, `src/geraete.ts` | Verbindung zum Einsatztagebuch auf einem anderen Gerät (PeerJS/WebRTC) |
| `src/offline.ts`, `src/codeaustausch.ts` | Kopplung ohne Internet: Code bauen/lesen, anzeigen und einlesen |
| `src/fernscanner.ts` | Handy als QR-Scanner für den PC (PeerJS/WebRTC) |
| `src/qr.ts`, `src/qrleser.ts` | QR-Code erzeugen und lesen |
| `src/unterschrift.ts`, `src/thema.ts`, `src/zeit.ts` | Unterschriftenfeld, hell/dunkel, Zeitformate |
| `src/speicher.ts` | localStorage |
| `test/` | Tests |

```bash
npm ci
npm run dev        # Entwicklungsserver
npm test           # Tests
npm run build      # Typprüfung + Tests + Build nach dist/
```

Für einen lokalen Test der ETB-Übergabe: `VITE_ETB_ADRESSE=http://localhost:5174/ npm run dev`.

## Lizenzen

- pdf-lib: MIT · PeerJS: MIT · fflate: MIT · qrcode-generator (Kazuhiko Arase): MIT · jsQR (Cosmo Wolfe): Apache 2.0
- Layout nach der Vorlage „Allgemeiner Meldevordruck (Fb Fü 1)“; oben rechts nur der Schriftzug, ohne Bildzeichen
