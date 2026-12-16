# Regeln für Änderungen an tz-app-meldung

## Anleitung immer mitpflegen (verbindlich)

`anleitung.html` beschreibt die Nutzung und alle Möglichkeiten der App. **Bei jeder Änderung** an Funktionen,
Bedienung, Knopf- oder Feldbeschriftungen, Formaten, PDF-Ausgabe, Weitergabe/Einlesen, Übergabe an das Einsatztagebuch,
Grenzen oder Verhalten **wird `anleitung.html` im selben Commit angepasst**. Die Anleitung darf nie etwas beschreiben, das es
nicht (mehr) gibt, und muss jede neue Funktion enthalten. Danach `README.md` auf Stimmigkeit prüfen.
`test/anleitung.test.ts` prüft, dass jeder Knopf der App in der Anleitung vorkommt.

Ausnahme: rein interne Änderungen ohne sichtbare Auswirkung (Refactoring, Tests, Build).

## Weitere Arbeitsweise

- Vom Nutzer im Chat genannte Issues als GitHub-Issue im Repo anlegen und mit `Fixes #n` im Commit schließen.
- Sprache in Oberfläche, Anleitung, Commits und Issues: Deutsch.
- `npm run build` (Typprüfung + Tests + Build) muss vor dem Push durchlaufen.
- Link und QR-Code verwenden die feste Adresse `https://meldung.tz-lehrte.de/` (`src/codec.ts`, `APP_ADRESSE`).
- Grundsätze der App: Layout nach Vorlage „Allgemeiner Meldevordruck (Fb Fü 1)“, DIN A5; festgeschriebene Meldungen
  (nach „Absenden“/„Eingang erfassen“) sind unveränderlich, nur Eingang und Erledigung werden ergänzt; Daten bleiben lokal.
- Schnittstelle zur App Einsatztagebuch (`tz-app-einsatztagebuch`):
  - Jede Meldungs-PDF enthält die eingebettete Datei `tz-meldung.json` (Format `tz-meldung`, siehe `src/codec.ts`).
    `src/pdfdaten.ts` gibt es gleichlautend in tz-app-meldung, tz-app-einsatztagebuch, tz-app-atemschutzueberwachung und
    tz-app-abstuetzen – Änderungen in allen vier Repos nachziehen.
  - Direkte Übergabe per `postMessage` (`src/etb.ts`): `tz-etb-bereit` → `tz-meldung` { name, pdf } → `tz-etb-ergebnis`.
  - Bereits geöffnete ETB-Tabs (Issue #2): unsichtbares iframe `bruecke.html` des ETB (`EtbBruecke`), dieses erreicht die
    Tabs über BroadcastChannel `tz-etb-meldung`.
- Verbindung zu einem Einsatztagebuch auf einem anderen Gerät (Issue #3): `src/kopplung.ts` (Technik, gleichlautend in
  tz-app-einsatztagebuch, tz-app-meldung, tz-app-einsatzauftrag, tz-app-atemschutzueberwachung und tz-app-abstuetzen, samt
  `test/kopplung.test.ts`) und `src/geraete.ts` (Bedienung, gleichlautend in den vier sendenden Apps). Änderungen überall
  nachziehen, sonst verstehen sich die Apps nicht mehr. `VITE_PEER_SERVER` muss in allen Apps gleich sein.
- Kopplung ohne Internet (Issue #4): `src/offline.ts` (Code und Leitung), `src/codeaustausch.ts` (QR-Code, Datei, Kamera, Handscanner),
  `src/qrleser.ts` und `test/offline.test.ts`, ebenfalls gleichlautend in allen fünf Apps. Ändert sich der Aufbau des Codes, die Ziffer im
  Kennzeichen (`TKA1`/`TKB1`) erhöhen. `public/sw.js` ist bis auf den Namen des Zwischenspeichers in allen fünf gleich; was die
  Übergabe braucht, muss ohne Netz verfügbar sein (nicht erst bei Bedarf laden).
