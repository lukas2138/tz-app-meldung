// Datentypen einer Meldung nach dem „Allgemeinen Meldevordruck“ (Fb Fü 1) und Normalisierung
// gespeicherter bzw. eingelesener Daten.

/** Übermittelt: Funk, Melder, Telefon, Fax-Nr. (Ankreuzfelder der Vorlage) */
export type Weg = 'funk' | 'melder' | 'telefon' | 'fax';
export const WEGE: readonly Weg[] = ['funk', 'melder', 'telefon', 'fax'];
export const WEG_TEXT: Record<Weg, string> = { funk: 'Funk', melder: 'Melder', telefon: 'Telefon', fax: 'Fax-Nr.' };

/**
 * Wie die Meldung auf diesem Gerät entstanden ist:
 *   ausgang – hier geschrieben und abgesendet
 *   eingang – hier als eingehende Meldung erfasst (z. B. Funkspruch mitgeschrieben)
 */
export type Richtung = 'ausgang' | 'eingang';

export interface Unterschrift {
  /** PNG als data-URL – fehlt, wenn die Meldung per QR-Code (ohne Bild) weitergegeben wurde */
  bild?: string;
  /** SHA-256 des Bildes (hex) – geht in die Prüfsumme ein */
  bildH: string;
}

export interface Meldung {
  id: string;
  richtung: Richtung;
  /** Feld „Nr.“ */
  nr: string;
  /** Feld „Übermittelt“ */
  wege: Weg[];
  /** Fax-Nummer (Feld „Fax-Nr.“) */
  fax: string;
  absender: string;
  empfaenger: string;
  /** Ausgang beim Absender (ISO) – Datum und Uhrzeit */
  ausgang: string;
  /** Eingang beim Empfänger (ISO) – Datum und Uhrzeit */
  eingang: string;
  /** Feld „Inhalt“ */
  inhalt: string;
  verfasser: string;
  /** Abfassungszeit (ISO) */
  abfassung: string;
  /** Feld „Erledigung“ (beim Empfänger) */
  erledigung: string;
  /** Unterschrift des Verfassers (freiwillig) */
  sig?: Unterschrift;
  /**
   * Prüfsumme (SHA-256) über den festgeschriebenen Teil (alles außer Eingang und Erledigung).
   * Leer = Entwurf, der noch bearbeitet werden kann.
   */
  h: string;
  erstellt: string;
  geaendert?: string;
  /** nur lokal: Meldung wurde auf dieses Gerät eingelesen (Link, QR-Code, Datei) und nicht hier geschrieben */
  eingelesen?: boolean;
}

const str = (v: unknown): string => (v == null ? '' : String(v));

/** Bringt beliebige (z. B. eingelesene) Daten in die aktuelle Form. */
export function normalisieren(o: unknown): Meldung | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if (!r.id) return null;
  const m: Meldung = {
    id: str(r.id),
    richtung: r.richtung === 'eingang' ? 'eingang' : 'ausgang',
    nr: str(r.nr),
    wege: (Array.isArray(r.wege) ? r.wege : []).filter((w): w is Weg => WEGE.includes(w as Weg)),
    fax: str(r.fax),
    absender: str(r.absender),
    empfaenger: str(r.empfaenger),
    ausgang: str(r.ausgang),
    eingang: str(r.eingang),
    inhalt: str(r.inhalt),
    verfasser: str(r.verfasser),
    abfassung: str(r.abfassung),
    erledigung: str(r.erledigung),
    h: str(r.h),
    erstellt: str(r.erstellt) || new Date().toISOString(),
  };
  const s = r.sig as Record<string, unknown> | undefined;
  if (s && typeof s === 'object' && typeof s.bildH === 'string' && s.bildH) {
    m.sig = { bildH: s.bildH };
    if (typeof s.bild === 'string' && s.bild.startsWith('data:image/')) m.sig.bild = s.bild;
  }
  if (typeof r.geaendert === 'string') m.geaendert = r.geaendert;
  if (r.eingelesen === true) m.eingelesen = true;
  return m;
}
