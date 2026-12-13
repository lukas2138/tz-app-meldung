// PDF nach der Vorlage „Allgemeiner Meldevordruck“ (Fb Fü 1, DIN A5 hoch) mit pdf-lib – Vektortext, durchsuchbar.
// Die Koordinaten stammen aus der Vorlage (Seitenbild 827 × 1169 px) und werden auf A5 umgerechnet.
// Die Meldung wird zusätzlich als Datei „tz-meldung.json“ eingebettet (siehe pdfdaten.ts).
// Ein leerer Entwurf ergibt einen leeren Vordruck zum Ausfüllen von Hand.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { dateiInhalt } from './codec';
import { festgeschrieben } from './meldung';
import { datenEinbetten } from './pdfdaten';
import { WEGE, WEG_TEXT, type Meldung } from './typen';
import { datumTaktisch, taktisch, uhrzeit } from './zeit';

/** A5 hoch in pt */
export const SEITE = { b: 419.53, h: 595.28 };
/** Umrechnung Vorlagen-Pixel → pt */
const K = SEITE.b / 827;
const p = (px: number): number => px * K;

/** Raster der Vorlage (in Vorlagen-Pixeln) */
export const RASTER = {
  links: 98,
  rechts: 758,
  /** Inhalt-Raster Seite 1 */
  oben1: 371,
  /** Inhalt-Raster Folgeseiten */
  oben2: 175,
  unten: 1008,
  zeile: (1008 - 371) / 25,
  spalten: 23,
};
export const ZEILEN_SEITE1 = 25;
export const ZEILEN_FOLGESEITE = Math.floor((RASTER.unten - RASTER.oben2) / RASTER.zeile);
/** Schriftgröße im Inhalt (pt) */
const SCHRIFT_INHALT = 9;
/** nutzbare Breite einer Inhaltszeile (pt) */
export const INHALT_BREITE = p(RASTER.rechts - RASTER.links - 12);

const SCHWARZ = rgb(0, 0, 0);
const BLAU = rgb(0, 0, 1);
const WEISS = rgb(1, 1, 1);
const RASTERFARBE = rgb(0.45, 0.45, 0.45);
const ENTWERTET = rgb(0.85, 0.85, 0.85);
const DUNKELGRAU = rgb(0.35, 0.35, 0.35);

interface Schriften {
  n: PDFFont;
  b: PDFFont;
  zeichen: Set<number>;
}

const ERSATZ: Record<string, string> = { '→': '->', '←': '<-', '⇒': '=>', '≥': '>=', '≤': '<=', '✓': 'v', '…': '...', '\t': '  ' };

/** Ersetzt Zeichen, die die PDF-Standardschrift nicht kennt (z. B. Emojis). */
function bereinigen(s: Schriften, text: string): string {
  let aus = '';
  for (const z of text.normalize('NFC')) {
    const cp = z.codePointAt(0) ?? 63;
    if (s.zeichen.has(cp)) aus += z;
    else aus += ERSATZ[z] ?? (cp < 32 ? '' : '?');
  }
  return aus;
}

export type Messen = (text: string, groesse: number) => number;

/** Bricht Text in Zeilen der Breite `breite` um; Zeilenumbrüche im Text bleiben erhalten, überlange Wörter werden geteilt. */
export function umbrechen(text: string, breite: number, messen: Messen, groesse: number): string[] {
  const zeilen: string[] = [];
  for (const absatz of text.replace(/\r\n?/g, '\n').split('\n')) {
    let zeile = '';
    for (const wort of absatz.split(/ +/)) {
      const kandidat = zeile ? zeile + ' ' + wort : wort;
      if (messen(kandidat, groesse) <= breite) {
        zeile = kandidat;
        continue;
      }
      if (zeile) zeilen.push(zeile);
      zeile = '';
      let rest = wort;
      while (messen(rest, groesse) > breite) {
        let n = rest.length - 1;
        while (n > 1 && messen(rest.slice(0, n), groesse) > breite) n--;
        zeilen.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      zeile = rest;
    }
    zeilen.push(zeile);
  }
  while (zeilen.length && !zeilen.at(-1)?.trim()) zeilen.pop();
  return zeilen;
}

/** Inhaltszeilen auf Blätter verteilen: Blatt 1 hat 25 Zeilen, jedes Folgeblatt mehr. */
export function blaetterAufteilen(zeilen: string[]): string[][] {
  const blaetter: string[][] = [zeilen.slice(0, ZEILEN_SEITE1)];
  for (let i = ZEILEN_SEITE1; i < zeilen.length; i += ZEILEN_FOLGESEITE) blaetter.push(zeilen.slice(i, i + ZEILEN_FOLGESEITE));
  return blaetter;
}

class Zeichner {
  constructor(
    readonly page: PDFPage,
    readonly s: Schriften
  ) {}

  /** Text an Vorlagen-Pixel (x, Grundlinie y), Größe in pt */
  text(t: string, x: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    const b = bereinigen(this.s, t);
    if (!b) return;
    this.page.drawText(b, { x: p(x), y: SEITE.h - p(y), size: groesse, font: fett ? this.s.b : this.s.n, color: farbe });
  }

  breite(t: string, groesse: number, fett = false): number {
    return (fett ? this.s.b : this.s.n).widthOfTextAtSize(bereinigen(this.s, t), groesse) / K;
  }

  textMitte(t: string, xl: number, xr: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    this.text(t, (xl + xr - this.breite(t, groesse, fett)) / 2, y, groesse, fett, farbe);
  }

  textRechts(t: string, xr: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    this.text(t, xr - this.breite(t, groesse, fett), y, groesse, fett, farbe);
  }

  /** Text, der notfalls verkleinert wird, damit er in die Breite passt */
  textPassend(t: string, x: number, y: number, maxBreite: number, groesse: number, fett = false): void {
    let g = groesse;
    while (g > 5 && this.breite(t, g, fett) > maxBreite) g -= 0.25;
    this.text(t, x, y, g, fett);
  }

  rechteck(x1: number, y1: number, x2: number, y2: number, fuellung?: ReturnType<typeof rgb>, rahmen = 0.75): void {
    this.page.drawRectangle({
      x: p(x1),
      y: SEITE.h - p(y2),
      width: p(x2 - x1),
      height: p(y2 - y1),
      ...(fuellung ? { color: fuellung } : {}),
      ...(rahmen ? { borderColor: SCHWARZ, borderWidth: rahmen } : {}),
    });
  }

  linie(x1: number, y1: number, x2: number, y2: number, staerke = 0.75, farbe = SCHWARZ, punkte = false): void {
    this.page.drawLine({
      start: { x: p(x1), y: SEITE.h - p(y1) },
      end: { x: p(x2), y: SEITE.h - p(y2) },
      thickness: staerke,
      color: farbe,
      ...(punkte ? { dashArray: [0.6, 1.4] } : {}),
    });
  }

  kreuzfeld(x: number, y: number, an: boolean): void {
    this.rechteck(x, y, x + 16, y + 16, undefined, 0.6);
    if (an) {
      this.linie(x + 3, y + 3, x + 13, y + 13, 1.1);
      this.linie(x + 13, y + 3, x + 3, y + 13, 1.1);
    }
  }
}

/** Titelzeile (auf jedem Blatt) */
function titel(z: Zeichner): void {
  z.rechteck(98, 98, 187, 137);
  z.rechteck(187, 98, 610, 137, BLAU);
  z.rechteck(610, 98, 758, 137);
  z.textMitte('Fb Fü 1', 98, 187, 123, 8.5, true);
  z.textMitte('Allgemeiner Meldevordruck', 187, 610, 123, 8.5, true, WEISS);
  // Schriftzug wie in der Vorlage, ohne Bildzeichen
  z.textRechts('Technisches', 750, 115, 8, true, BLAU);
  z.textRechts('Hilfswerk', 750, 131, 8, true, BLAU);
}

/** Datum TTMMMJJ und Uhrzeit hhmm in einen Ausgang/Eingang-Block */
function zeitBlock(z: Zeichner, titelText: string, oben: number, iso: string): void {
  z.text(titelText, 501, oben + 15, 7.5, true);
  z.text('Datum:', 501, oben + 35, 7.5);
  z.linie(590, oben + 41, 754, oben + 41, 0.6, SCHWARZ, true);
  z.linie(493, oben + 44, 758, oben + 44, 0.6);
  z.text('Uhrzeit:', 501, oben + 59, 7.5);
  z.linie(590, oben + 66, 754, oben + 66, 0.6, SCHWARZ, true);
  if (iso) {
    z.text(datumTaktisch(iso), 596, oben + 37, 9, true);
    z.text(uhrzeit(iso), 596, oben + 62, 9, true);
  }
}

/** Mehrzeiliges Feld (Absender/Empfänger) rechts neben dem Feldnamen */
function adressfeld(z: Zeichner, name: string, oben: number, text: string): void {
  z.rechteck(98, oben, 493, oben + 76);
  z.rechteck(493, oben, 758, oben + 76);
  z.text(name, 106, oben + 18, 8, true);
  if (!text.trim()) return;
  const messen: Messen = (t, g) => z.breite(t, g) * K;
  const x = 106 + z.breite(name, 8, true) + 10;
  let g = 9;
  let zeilen = umbrechen(text, p(487 - x), messen, g);
  while (zeilen.length > 4 && g > 6) {
    g -= 0.5;
    zeilen = umbrechen(text, p(487 - x), messen, g);
  }
  const abstand = Math.min(16, 58 / Math.max(1, zeilen.length - 1 || 1));
  zeilen.slice(0, 5).forEach((t, i) => z.text(t, x, oben + 18 + i * abstand, g));
}

function kopfBlatt1(z: Zeichner, m: Meldung): void {
  // Nr. | Übermittelt
  z.rechteck(98, 137, 371, 194);
  z.rechteck(371, 137, 758, 194);
  z.text('Nr.:', 106, 171, 8, true);
  if (m.nr) z.textPassend(m.nr, 140, 172, 225, 11, true);
  z.text('Übermittelt:', 395, 156, 8, true);
  const lage: Record<(typeof WEGE)[number], [number, number]> = { funk: [503, 144], melder: [601, 144], telefon: [503, 172], fax: [601, 172] };
  for (const w of WEGE) {
    const [x, y] = lage[w];
    z.kreuzfeld(x, y, m.wege.includes(w));
    z.text(WEG_TEXT[w], x + 23, y + 13, 7.5);
  }
  if (m.fax) {
    const x = 601 + 23 + z.breite(WEG_TEXT.fax, 7.5) + 5;
    z.textPassend(m.fax, x, 185, 755 - x, 7.5, true);
  }

  adressfeld(z, 'Absender:', 194, m.absender);
  zeitBlock(z, 'Ausgang:', 194, m.ausgang);
  adressfeld(z, 'Empfänger:', 270, m.empfaenger);
  zeitBlock(z, 'Eingang:', 270, m.eingang);

  // Inhalt-Kopf, oben kräftige Linie
  z.rechteck(98, 345, 758, 371);
  z.linie(98, 345, 758, 345, 1.6);
  z.text('Inhalt:', 106, 363, 8, true);
  const merke = 'WO WANN WAS WIE WER';
  z.textRechts(merke, 750, 363, 7.5);
  z.textRechts('Merke: ', 750 - z.breite(merke, 7.5), 363, 7.5, true);
}

function kopfFolgeblatt(z: Zeichner, m: Meldung, blatt: number): void {
  z.rechteck(98, 137, 758, 175);
  z.text(`Inhalt – Fortsetzung (Blatt ${blatt})`, 106, 161, 8, true);
  const nr = m.nr ? `zu Nr. ${m.nr}` : '';
  if (nr) z.textRechts(nr, 750, 161, 8, true);
}

/** Raster mit Text; ab `belegt` Zeilen bei festgeschriebenen Meldungen entwerten */
function inhaltRaster(z: Zeichner, oben: number, anzahl: number, zeilen: string[], entwerten: boolean): void {
  const h = RASTER.zeile;
  const unten = oben + anzahl * h;
  const belegt = zeilen.length;
  if (entwerten && belegt < anzahl) {
    const y0 = oben + belegt * h;
    z.rechteck(RASTER.links, y0, RASTER.rechts, unten, ENTWERTET, 0);
  }
  // Raster: waagerecht je Zeile, senkrecht 23 Kästchen (blasser, damit der Text lesbar bleibt)
  const sw = (RASTER.rechts - RASTER.links) / RASTER.spalten;
  // in beschriebenen Zeilen keine senkrechten Linien – sie würden den Text zerschneiden
  const frei = oben + belegt * h;
  if (frei < unten) for (let i = 1; i < RASTER.spalten; i++) z.linie(RASTER.links + i * sw, frei, RASTER.links + i * sw, unten, 0.35, RASTERFARBE);
  for (let i = 1; i < anzahl; i++) z.linie(RASTER.links, oben + i * h, RASTER.rechts, oben + i * h, 0.45, RASTERFARBE);
  z.rechteck(RASTER.links, oben, RASTER.rechts, unten);
  zeilen.forEach((t, i) => z.text(t, RASTER.links + 6, oben + (i + 1) * h - 7, SCHRIFT_INHALT));
  if (entwerten && belegt < anzahl) {
    const y0 = oben + belegt * h;
    // Z-Linie über den Rest
    z.linie(RASTER.links + 4, y0 + 4, RASTER.rechts - 4, y0 + 4, 1);
    z.linie(RASTER.rechts - 4, y0 + 4, RASTER.links + 4, unten - 4, 1);
    z.linie(RASTER.links + 4, unten - 4, RASTER.rechts - 4, unten - 4, 1);
    if (unten - y0 > 2 * h) z.textMitte('– Ende der Meldung, Rest entwertet –', RASTER.links, RASTER.rechts, y0 + 22, 7, false, DUNKELGRAU);
  }
}

function fuss(z: Zeichner, m: Meldung, sigBild: Awaited<ReturnType<PDFDocument['embedPng']>> | null): void {
  z.rechteck(98, 1028, 519, 1068);
  z.rechteck(519, 1028, 758, 1068);
  z.rechteck(98, 1068, 758, 1108);
  z.text('Verfasser', 106, 1043, 7.5, true);
  z.text('Abfassungszeit', 527, 1043, 7.5, true);
  z.text('Erledigung', 106, 1083, 7.5, true);
  if (m.verfasser) z.textPassend(m.verfasser, 106, 1061, sigBild ? 225 : 405, 9, true);
  if (sigBild) {
    const maxB = 175;
    const maxH = 36;
    const f = Math.min(maxB / sigBild.width, maxH / sigBild.height);
    const b = sigBild.width * f;
    const hh = sigBild.height * f;
    z.page.drawImage(sigBild, { x: p(512 - b), y: SEITE.h - p(1066), width: p(b), height: p(hh) });
  }
  if (m.abfassung) {
    const t = taktisch(m.abfassung);
    // TThhmmMMMJJ – hhmm fett
    let x = 527;
    for (const [teil, fett] of [
      [t.slice(0, 2), false],
      [t.slice(2, 6), true],
      [t.slice(6), false],
    ] as [string, boolean][]) {
      z.text(teil, x, 1061, 9, fett);
      x += z.breite(teil, 9, fett);
    }
  }
  if (m.erledigung.trim()) {
    const messen: Messen = (t, g) => z.breite(t, g) * K;
    const x = 106 + z.breite('Erledigung', 7.5, true) + 10;
    let g = 8.5;
    let zeilen = umbrechen(m.erledigung, p(750 - x), messen, g);
    while (zeilen.length > 2 && g > 6) {
      g -= 0.5;
      zeilen = umbrechen(m.erledigung, p(750 - x), messen, g);
    }
    if (zeilen.length > 2) zeilen = [zeilen[0] ?? '', (zeilen[1] ?? '') + ' …'];
    zeilen.forEach((t, i) => z.text(t, x, 1083 + i * 16, g));
  }
}

export interface PdfErgebnis {
  bytes: Uint8Array;
  blaetter: number;
}

let messDoc: Promise<Schriften> | null = null;
async function messSchriften(): Promise<Schriften> {
  messDoc ??= PDFDocument.create().then(schriftenEinbetten);
  return messDoc;
}

async function schriftenEinbetten(doc: PDFDocument): Promise<Schriften> {
  const [n, b] = await Promise.all([doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaBold)]);
  return { n, b, zeichen: new Set(n.getCharacterSet()) };
}

/** Inhaltszeilen so, wie sie in der PDF stehen (auch für die Blattzahl in der App). */
export async function inhaltZeilen(inhalt: string): Promise<string[]> {
  const s = await messSchriften();
  return umbrechen(inhalt, INHALT_BREITE, (t, g) => s.n.widthOfTextAtSize(bereinigen(s, t), g), SCHRIFT_INHALT);
}

export async function pdfErzeugen(m: Meldung): Promise<PdfErgebnis> {
  const doc = await PDFDocument.create();
  const s = await schriftenEinbetten(doc);
  const zeilen = umbrechen(m.inhalt, INHALT_BREITE, (t, g) => s.n.widthOfTextAtSize(bereinigen(s, t), g), SCHRIFT_INHALT);
  const blaetter = blaetterAufteilen(zeilen);
  const fest = festgeschrieben(m);
  const sigBild = m.sig?.bild ? await doc.embedPng(m.sig.bild).catch(() => null) : null;

  for (const [i, blattZeilen] of blaetter.entries()) {
    const page = doc.addPage([SEITE.b, SEITE.h]);
    const z = new Zeichner(page, s);
    titel(z);
    if (i === 0) {
      kopfBlatt1(z, m);
      inhaltRaster(z, RASTER.oben1, ZEILEN_SEITE1, blattZeilen, fest && i === blaetter.length - 1);
    } else {
      kopfFolgeblatt(z, m, i + 1);
      inhaltRaster(z, RASTER.oben2, ZEILEN_FOLGESEITE, blattZeilen, fest && i === blaetter.length - 1);
    }
    fuss(z, m, sigBild);
    // Zeile unter dem Vordruck
    const unten: string[] = [];
    if (fest) unten.push(`Prüfsumme ${m.h.slice(0, 16)}`);
    else if (m.inhalt.trim() || m.absender.trim()) unten.push('ENTWURF – nicht abgesendet');
    if (unten.length) z.text(unten.join(' · '), 98, 1128, 6, false, DUNKELGRAU);
    if (blaetter.length > 1) {
      z.textRechts(`Blatt ${i + 1} von ${blaetter.length}`, 758, 1128, 7, true);
      if (i < blaetter.length - 1) z.textRechts('Fortsetzung auf dem nächsten Blatt', 758, 1022, 6.5, false, DUNKELGRAU);
    }
  }

  // feste Zeitangaben → gleiche Meldung ergibt dieselbe Datei
  const zeit = new Date(m.abfassung || m.ausgang || m.erstellt);
  doc.setTitle(`Meldung ${m.nr ? 'Nr. ' + m.nr : ''}`.trim());
  doc.setSubject('Allgemeiner Meldevordruck (Fb Fü 1)');
  doc.setCreator('TZ-App Meldung');
  doc.setProducer('TZ-App Meldung (pdf-lib)');
  doc.setCreationDate(zeit);
  doc.setModificationDate(zeit);
  await datenEinbetten(doc, dateiInhalt([m], zeit), zeit);
  return { bytes: await doc.save(), blaetter: blaetter.length };
}

/** Dateiname, z. B. „Meldung_Nr12_131534DEZ26.pdf“ */
export function dateiName(m: Meldung, endung: string): string {
  const zeit = m.abfassung || m.ausgang || m.eingang || m.erstellt;
  const nr = m.nr ? `_Nr${m.nr}` : '';
  return `Meldung${nr}_${taktisch(zeit)}`.replace(/[^\p{L}\p{N}_.-]+/gu, '-') + endung;
}
