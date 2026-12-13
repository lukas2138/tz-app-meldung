// Fachlogik der Meldung – ohne Oberfläche und Speicher, damit sie testbar bleibt.
//
// Ablauf
//   Ausgang: Entwurf schreiben → „Absenden“: Ausgang (Datum/Uhrzeit) und Abfassungszeit werden gesetzt,
//            der Absender-Teil wird festgeschrieben (Prüfsumme). Weitergabe als PDF, Link oder QR-Code.
//   Eingang: a) eine weitergegebene Meldung einlesen → „Eingang bestätigen“ setzt Eingang (Datum/Uhrzeit)
//            b) eine Meldung selbst mitschreiben (Funk, Telefon …) → „Eingang erfassen“ setzt Eingang und schreibt fest
//   Danach kann beim Empfänger „Erledigung“ eingetragen werden.
// Festgeschriebenes (alles außer Eingang und Erledigung) kann nicht mehr geändert werden.

import type { Meldung } from './typen';

const hex = (buf: ArrayBuffer): string => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(daten: string | Uint8Array | ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Diese Umgebung bietet keine Prüfsummen (nur über https nutzbar).');
  const bytes = typeof daten === 'string' ? new TextEncoder().encode(daten) : daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

export const festgeschrieben = (m: Meldung): boolean => !!m.h;

/** Inhalt, über den die Prüfsumme gebildet wird (ohne Eingang und Erledigung, Unterschrift nur über ihre Prüfsumme). */
function pruefInhalt(m: Meldung): string {
  return JSON.stringify([
    'tz-meldung-1',
    m.id,
    m.richtung,
    m.nr,
    m.wege,
    m.fax,
    m.absender,
    m.empfaenger,
    m.ausgang,
    m.inhalt,
    m.verfasser,
    m.abfassung,
    m.sig?.bildH ?? null,
    // bei selbst erfassten Eingängen gehört der Eingang zum festgeschriebenen Teil
    m.richtung === 'eingang' ? m.eingang : null,
  ]);
}

export const pruefsumme = (m: Meldung): Promise<string> => sha256(pruefInhalt(m));

export interface Pruefergebnis {
  ok: boolean;
  grund?: string;
}

export async function pruefen(m: Meldung): Promise<Pruefergebnis> {
  if (!m.h) return { ok: true };
  if ((await pruefsumme(m)) !== m.h) return { ok: false, grund: 'Inhalt verändert' };
  if (m.sig?.bild && (await sha256(m.sig.bild)) !== m.sig.bildH) return { ok: false, grund: 'Unterschrift verändert' };
  return { ok: true };
}

/** Pflichtfelder vor dem Festschreiben */
export function fehlendeAngaben(m: Meldung): string[] {
  const f: string[] = [];
  if (!m.absender.trim()) f.push('Absender');
  if (!m.empfaenger.trim()) f.push('Empfänger');
  if (!m.inhalt.trim()) f.push('Inhalt');
  if (m.richtung === 'ausgang' && !m.verfasser.trim()) f.push('Verfasser');
  return f;
}

function felderBereinigen(m: Meldung): void {
  m.nr = m.nr.trim();
  m.fax = m.wege.includes('fax') ? m.fax.trim() : '';
  m.absender = m.absender.trim();
  m.empfaenger = m.empfaenger.trim();
  m.inhalt = m.inhalt.replace(/\s+$/, '');
  m.verfasser = m.verfasser.trim();
}

/**
 * Ausgang: Meldung absenden. Setzt Ausgang und – falls leer – Abfassungszeit auf jetzt und schreibt fest.
 * Unterschrift (freiwillig) als PNG-data-URL.
 */
export async function absenden(m: Meldung, sigBild?: string, jetzt = new Date()): Promise<void> {
  if (festgeschrieben(m)) throw new Error('Die Meldung ist bereits festgeschrieben.');
  if (m.richtung !== 'ausgang') throw new Error('Nur ausgehende Meldungen werden abgesendet.');
  const fehlt = fehlendeAngaben(m);
  if (fehlt.length) throw new Error(`Bitte ausfüllen: ${fehlt.join(', ')}.`);
  felderBereinigen(m);
  m.ausgang = jetzt.toISOString();
  if (!m.abfassung) m.abfassung = m.ausgang;
  m.eingang = '';
  if (sigBild) m.sig = { bild: sigBild, bildH: await sha256(sigBild) };
  else delete m.sig;
  m.h = await pruefsumme(m);
}

/**
 * Eingang selbst erfassen (Meldung wurde z. B. per Funk oder Telefon empfangen und hier mitgeschrieben).
 * Setzt Eingang auf jetzt und schreibt fest. Ausgang und Abfassungszeit bleiben, wie eingegeben (oder leer).
 */
export async function eingangErfassen(m: Meldung, sigBild?: string, jetzt = new Date()): Promise<void> {
  if (festgeschrieben(m)) throw new Error('Die Meldung ist bereits festgeschrieben.');
  if (m.richtung !== 'eingang') throw new Error('Nur eingehende Meldungen werden als Eingang erfasst.');
  const fehlt = fehlendeAngaben(m);
  if (fehlt.length) throw new Error(`Bitte ausfüllen: ${fehlt.join(', ')}.`);
  felderBereinigen(m);
  m.eingang = jetzt.toISOString();
  if (sigBild) m.sig = { bild: sigBild, bildH: await sha256(sigBild) };
  else delete m.sig;
  m.h = await pruefsumme(m);
}

/** Eingang einer weitergegebenen (abgesendeten) Meldung beim Empfänger bestätigen. */
export function eingangBestaetigen(m: Meldung, jetzt = new Date()): void {
  if (!festgeschrieben(m)) throw new Error('Die Meldung wurde noch nicht abgesendet.');
  if (m.eingang) throw new Error('Der Eingang ist bereits eingetragen.');
  // Eingang nie vor dem Ausgang (z. B. falsch gestellte Uhr)
  m.eingang = m.ausgang && new Date(m.ausgang) > jetzt ? m.ausgang : jetzt.toISOString();
}

export type Stand = 'entwurf' | 'abgesendet' | 'eingegangen' | 'erledigt';

export function stand(m: Meldung): Stand {
  if (!festgeschrieben(m)) return 'entwurf';
  if (m.erledigung.trim()) return 'erledigt';
  return m.eingang ? 'eingegangen' : 'abgesendet';
}

export const STAND_TEXT: Record<Stand, string> = {
  entwurf: 'Entwurf',
  abgesendet: 'Abgesendet',
  eingegangen: 'Eingegangen',
  erledigt: 'Erledigt',
};

/** Vorschlag für „Nr.“: höchste Zahl unter den Meldungen dieses Geräts (Ausgang) + 1. */
export function naechsteNr(alle: Meldung[]): string {
  let max = 0;
  for (const m of alle) {
    if (m.richtung !== 'ausgang' || m.eingelesen) continue;
    const n = Number(m.nr.match(/\d+/)?.[0]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return String(max + 1);
}

export type Ergebnis = { art: 'neu' | 'ergaenzt' | 'gleich' | 'abweichend'; meldung: Meldung };

/**
 * Führt eine eingelesene Meldung mit der gespeicherten Fassung zusammen.
 *  - nicht vorhanden → neu
 *  - gleich festgeschrieben → Eingang/Erledigung ergänzen, wo hier noch leer
 *  - hier Entwurf, eingelesen festgeschrieben → eingelesene Fassung übernehmen
 *  - beide festgeschrieben, aber verschieden → eingelesene als eigene Meldung (neue Kennung)
 */
export function zusammenfuehren(hier: Meldung | null, ein: Meldung, neueId: () => string): Ergebnis {
  if (!hier) return { art: 'neu', meldung: ein };
  if (hier.h && ein.h && hier.h !== ein.h) return { art: 'abweichend', meldung: { ...ein, id: neueId() } };
  if (!hier.h && ein.h) return { art: 'ergaenzt', meldung: ein };
  if (hier.h && !ein.h) return { art: 'gleich', meldung: hier };
  if (!hier.h && !ein.h) {
    const neuer = (ein.geaendert ?? ein.erstellt) > (hier.geaendert ?? hier.erstellt);
    return neuer ? { art: 'ergaenzt', meldung: ein } : { art: 'gleich', meldung: hier };
  }
  const m = { ...hier };
  let geaendert = false;
  if (!m.eingang && ein.eingang) {
    m.eingang = ein.eingang;
    geaendert = true;
  }
  if (!m.erledigung.trim() && ein.erledigung.trim()) {
    m.erledigung = ein.erledigung;
    geaendert = true;
  }
  if (!m.sig?.bild && ein.sig?.bild && ein.sig.bildH === m.sig?.bildH) {
    m.sig = { ...ein.sig };
    geaendert = true;
  }
  return { art: geaendert ? 'ergaenzt' : 'gleich', meldung: m };
}

/** Kurzbezeichnung, z. B. „Nr. 12 · Zugführer → B-Dienst“ */
export function bezeichnung(m: Meldung): string {
  const erste = (t: string): string => t.split('\n')[0]?.trim() || '…';
  return `${m.nr ? `Nr. ${m.nr}` : 'ohne Nr.'} · ${erste(m.absender)} → ${erste(m.empfaenger)}`;
}
