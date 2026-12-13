import { describe, expect, it } from 'vitest';
import { dateiInhalt, dateiLesen, lesen, linkFuer, qrInhalte, TeileSammler } from '../src/codec';
import { absenden, eingangBestaetigen, eingangErfassen, naechsteNr, pruefen, stand, zusammenfuehren } from '../src/meldung';
import { blaetterAufteilen, dateiName, inhaltZeilen, pdfErzeugen, ZEILEN_SEITE1 } from '../src/pdf';
import { datenAuslesen } from '../src/pdfdaten';
import { normalisieren, type Meldung } from '../src/typen';
import { taktisch, uhrzeit } from '../src/zeit';

// 1×1-PNG als Unterschrift
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function neu(teil: Partial<Meldung> = {}): Meldung {
  return {
    id: 'abc123',
    richtung: 'ausgang',
    nr: '7',
    wege: ['funk'],
    fax: '',
    absender: 'Zugführer TZ Lehrte',
    empfaenger: 'B-Dienst\nLeitstelle',
    ausgang: '',
    eingang: '',
    inhalt: 'WO: Bahnhofstraße 12\nWAS: Dach abgedeckt, Absperrung eingerichtet. Benötigen Hubsteiger.',
    verfasser: 'Muster',
    abfassung: '',
    erledigung: '',
    h: '',
    erstellt: '2026-12-13T14:00:00.000Z',
    ...teil,
  };
}

describe('Ablauf', () => {
  it('Absenden setzt Ausgang und Abfassungszeit und schreibt fest', async () => {
    const m = neu();
    expect(stand(m)).toBe('entwurf');
    await absenden(m, PNG, new Date('2026-12-13T14:34:00Z'));
    expect(m.ausgang).toBe('2026-12-13T14:34:00.000Z');
    expect(m.abfassung).toBe(m.ausgang);
    expect(m.h).toMatch(/^[0-9a-f]{64}$/);
    expect(m.sig?.bildH).toMatch(/^[0-9a-f]{64}$/);
    expect(stand(m)).toBe('abgesendet');
    expect((await pruefen(m)).ok).toBe(true);
    await expect(absenden(m)).rejects.toThrow('bereits');
  });

  it('erkennt Veränderungen am festgeschriebenen Teil, nicht an Eingang und Erledigung', async () => {
    const m = neu();
    await absenden(m);
    eingangBestaetigen(m, new Date('2026-12-13T14:40:00Z'));
    m.erledigung = 'Hubsteiger angefordert';
    expect(stand(m)).toBe('erledigt');
    expect((await pruefen(m)).ok).toBe(true);
    m.inhalt += ' x';
    expect((await pruefen(m)).ok).toBe(false);
  });

  it('Pflichtfelder', async () => {
    await expect(absenden(neu({ absender: ' ', inhalt: '' }))).rejects.toThrow('Absender, Inhalt');
  });

  it('Eingang erfassen schreibt den Eingang mit fest', async () => {
    const m = neu({ richtung: 'eingang', verfasser: '' });
    await eingangErfassen(m, undefined, new Date('2026-12-13T15:00:00Z'));
    expect(m.eingang).toBe('2026-12-13T15:00:00.000Z');
    expect(stand(m)).toBe('eingegangen');
    m.eingang = '2026-12-13T16:00:00.000Z';
    expect((await pruefen(m)).ok).toBe(false);
  });

  it('Eingang nie vor dem Ausgang', async () => {
    const m = neu();
    await absenden(m, undefined, new Date('2026-12-13T14:34:00Z'));
    eingangBestaetigen(m, new Date('2026-12-13T14:00:00Z'));
    expect(m.eingang).toBe(m.ausgang);
  });

  it('Nr.-Vorschlag', () => {
    expect(naechsteNr([neu({ nr: '7' }), neu({ nr: 'M12' }), neu({ nr: '30', eingelesen: true }), neu({ nr: '50', richtung: 'eingang' })])).toBe('13');
    expect(naechsteNr([])).toBe('1');
  });
});

describe('Zusammenführen', () => {
  it('ergänzt Eingang und Erledigung, trennt abweichende Fassungen', async () => {
    const a = neu();
    await absenden(a);
    const b = { ...a, eingang: '2026-12-13T15:00:00.000Z', erledigung: 'erl.' };
    const r = zusammenfuehren(a, b, () => 'neu');
    expect(r.art).toBe('ergaenzt');
    expect(r.meldung.eingang).toBe(b.eingang);
    expect(zusammenfuehren(r.meldung, b, () => 'neu').art).toBe('gleich');
    const c = neu();
    c.inhalt = 'anders';
    await absenden(c);
    const x = zusammenfuehren(a, c, () => 'neu');
    expect(x.art).toBe('abweichend');
    expect(x.meldung.id).toBe('neu');
    expect(zusammenfuehren(null, a, () => 'neu').art).toBe('neu');
  });
});

describe('Weitergabe', () => {
  it('Link und QR-Code', async () => {
    const m = neu();
    await absenden(m, PNG);
    const link = linkFuer(m);
    expect(link.startsWith('https://meldung.tz-lehrte.de/#m=')).toBe(true);
    const g = lesen(link);
    expect(g.art).toBe('meldung');
    if (g.art !== 'meldung') return;
    expect(g.meldung.sig?.bild).toBe(PNG);
    expect((await pruefen(g.meldung)).ok).toBe(true);
    const qr = qrInhalte(m);
    expect(qr).toHaveLength(1);
    const q = lesen(qr[0] ?? '');
    expect(q.art === 'meldung' && q.meldung.sig?.bild).toBeFalsy();
    if (q.art === 'meldung') expect((await pruefen(q.meldung)).ok).toBe(true);
  });

  it('lange Meldung auf mehrere QR-Codes', async () => {
    let x = 12345;
    const zufall = Array.from({ length: 3000 }, () => {
      x = (x * 1103515245 + 12345) % 2147483648;
      return String.fromCharCode(65 + (x % 26));
    }).join('');
    const m = neu({ inhalt: zufall });
    await absenden(m);
    const qr = qrInhalte(m);
    expect(qr.length).toBeGreaterThan(1);
    const s = new TeileSammler();
    let fertig: Meldung | undefined;
    for (const c of [...qr].reverse()) {
      const g = lesen(c);
      if (g.art === 'teil') fertig = s.hinzu(g.teil).meldung ?? fertig;
    }
    expect(fertig?.inhalt).toBe(zufall);
  });

  it('Datei', () => {
    const m = neu({ eingelesen: true });
    const liste = dateiLesen(dateiInhalt([m]));
    expect(liste[0]?.absender).toBe(m.absender);
    expect(liste[0]?.eingelesen).toBeUndefined();
    expect(() => dateiLesen('{}')).toThrow();
  });
});

describe('PDF', () => {
  it('enthält die Meldung als eingebettete Datei und ist reproduzierbar', async () => {
    const m = neu({ wege: ['funk', 'fax'], fax: '05132 1234' });
    await absenden(m, PNG, new Date('2026-12-13T14:34:00Z'));
    const a = await pdfErzeugen(m);
    expect(a.blaetter).toBe(1);
    const text = await datenAuslesen(a.bytes);
    expect(text).toBeTruthy();
    const aus = dateiLesen(text ?? '')[0];
    expect(aus?.h).toBe(m.h);
    const b = await pdfErzeugen(m);
    expect(Buffer.from(b.bytes).equals(Buffer.from(a.bytes))).toBe(true);
  });

  it('leerer Entwurf ergibt einen leeren Vordruck; lange Inhalte laufen auf Folgeblätter', async () => {
    const leer = await pdfErzeugen(neu({ absender: '', empfaenger: '', inhalt: '', verfasser: '', nr: '' }));
    expect(leer.blaetter).toBe(1);
    const lang = neu({ inhalt: Array.from({ length: 40 }, (_, i) => `Zeile ${i + 1}`).join('\n') });
    await absenden(lang);
    expect((await pdfErzeugen(lang)).blaetter).toBe(2);
    expect(blaetterAufteilen(await inhaltZeilen(lang.inhalt))[0]).toHaveLength(ZEILEN_SEITE1);
  });

  it('PDF ohne Meldung', async () => {
    expect(await datenAuslesen(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('Dateiname', () => {
    expect(dateiName(neu({ nr: '7/1', abfassung: '2026-12-13T14:34:00Z' }), '.pdf')).toMatch(/^Meldung_Nr7-1_13\d{4}DEZ26\.pdf$/);
  });
});

describe('Hilfen', () => {
  it('Zeitformate', () => {
    const d = new Date(2026, 11, 13, 9, 5);
    expect(taktisch(d)).toBe('130905DEZ26');
    expect(uhrzeit(d)).toBe('0905');
  });
  it('normalisieren', () => {
    expect(normalisieren({})).toBeNull();
    expect(normalisieren({ id: 'x', wege: ['funk', 'quatsch'], sig: { bildH: 'ab' } })?.wege).toEqual(['funk']);
  });
});
