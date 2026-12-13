// Lokale Ablage im Browser (localStorage). Nichts verlässt das Gerät.

import { normalisieren, type Meldung } from './typen';

const SCHLUESSEL = 'tz-meldung-v1';

export function neueId(): string {
  return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 18);
}

export function alle(): Meldung[] {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]');
    if (!Array.isArray(roh)) return [];
    return roh.map(normalisieren).filter((e): e is Meldung => !!e);
  } catch {
    return [];
  }
}

function schreibe(liste: Meldung[]): void {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
  } catch (e) {
    throw new Error('Speicher voll – bitte ältere Meldungen sichern und löschen. (' + String(e) + ')');
  }
}

export function hole(id: string): Meldung | null {
  return alle().find((e) => e.id === id) ?? null;
}

export function speichere(m: Meldung): void {
  const liste = alle();
  m.geaendert = new Date().toISOString();
  const i = liste.findIndex((e) => e.id === m.id);
  if (i >= 0) liste[i] = m;
  else liste.push(m);
  schreibe(liste);
}

export function loesche(id: string): void {
  schreibe(alle().filter((e) => e.id !== id));
}

export function leer(nr = ''): Meldung {
  return {
    id: neueId(),
    richtung: 'ausgang',
    nr,
    wege: [],
    fax: '',
    absender: '',
    empfaenger: '',
    ausgang: '',
    eingang: '',
    inhalt: '',
    verfasser: '',
    abfassung: '',
    erledigung: '',
    h: '',
    erstellt: new Date().toISOString(),
  };
}
