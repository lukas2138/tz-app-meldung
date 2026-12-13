// Meldungsdaten in einer PDF: Jede Meldungs-PDF trägt die Meldung zusätzlich als eingebettete Datei
// „tz-meldung.json“ (Format „tz-meldung“). So ist die PDF zugleich Ausdruck und Datenträger:
// Sie lässt sich in der App „Meldung“ wieder einlesen und in der App „Einsatztagebuch“ als Eintrag übernehmen.
//
// Diese Datei gibt es gleichlautend in tz-app-meldung und tz-app-einsatztagebuch – Änderungen in beiden pflegen.

import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from 'pdf-lib';

export const PDF_DATEN_NAME = 'tz-meldung.json';

/** Bettet den Text (JSON) als Datei in die PDF ein. */
export async function datenEinbetten(doc: PDFDocument, json: string, zeit: Date): Promise<void> {
  await doc.attach(new TextEncoder().encode(json), PDF_DATEN_NAME, {
    mimeType: 'application/json',
    description: 'Meldungsdaten (TZ-App Meldung)',
    creationDate: zeit,
    modificationDate: zeit,
  });
}

function nameText(o: unknown): string {
  if (o instanceof PDFString || o instanceof PDFHexString) return o.decodeText();
  return '';
}

/** Liest die eingebettete Datei „tz-meldung.json“ aus einer PDF; null, wenn es keine gibt. */
export async function datenAuslesen(bytes: Uint8Array | ArrayBuffer): Promise<string | null> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  } catch {
    return null;
  }
  const namen = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const dateien = namen?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  const liste = dateien?.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (!liste) return null;
  for (let i = 0; i + 1 < liste.size(); i += 2) {
    if (nameText(liste.lookup(i)) !== PDF_DATEN_NAME) continue;
    const spec = liste.lookupMaybe(i + 1, PDFDict);
    const ef = spec?.lookupMaybe(PDFName.of('EF'), PDFDict);
    const strom = ef?.lookup(PDFName.of('F'));
    if (!(strom instanceof PDFRawStream)) continue;
    return new TextDecoder().decode(decodePDFRawStream(strom).decode());
  }
  return null;
}
