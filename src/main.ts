import './style.css';
import { TeileSammler, dateiInhalt, dateiLesen, linkFuer, lesen, qrInhalte, type Teil } from './codec';
import { ETB_ADRESSE, ETB_FENSTER, EtbBruecke, anEtbUebergeben } from './etb';
import { etbGeraet } from './geraete';
import { empfangen, scannerAdresse, scannerKennungAusAdresse, verbinden, type Empfaenger, type Sender } from './fernscanner';
import {
  STAND_TEXT,
  absenden,
  bezeichnung,
  eingangBestaetigen,
  eingangErfassen,
  festgeschrieben,
  naechsteNr,
  pruefen,
  stand,
  zusammenfuehren,
} from './meldung';
import { blaetterAufteilen, dateiName, inhaltZeilen, pdfErzeugen } from './pdf';
import { datenAuslesen } from './pdfdaten';
import { herunterladen, qrPdf, qrPngSpeichern, qrSvg } from './qr';
import { KameraLeser, codeAusDatei, kameraVerfuegbar } from './qrleser';
import * as speicher from './speicher';
import './thema';
import type { Meldung, Richtung, Weg } from './typen';
import { Unterschriftenfeld } from './unterschrift';
import { datumTaktisch, klartext, taktisch, uhrzeit } from './zeit';

// ---------- Hilfen ----------

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt`);
  return el as T;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z] ?? z);

let toastZeit = 0;
function melden(text: string, dauer = 3500): void {
  const m = $('toast');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(toastZeit);
  toastZeit = window.setTimeout(() => m.classList.remove('sichtbar'), dauer);
}

function fehler(e: unknown): void {
  melden(e instanceof Error ? e.message : String(e), 6000);
}

/** Führt eine Aktion aus, sperrt dabei den Knopf und meldet Fehler. */
async function mitKnopf(knopf: HTMLButtonElement, f: () => Promise<void>): Promise<void> {
  if (knopf.disabled) return;
  knopf.disabled = true;
  try {
    await f();
  } catch (e) {
    fehler(e);
  } finally {
    knopf.disabled = false;
  }
}

/** TThhmmMMMJJ mit fetter Uhrzeit */
function zeitHtml(iso: string): string {
  const t = taktisch(iso);
  return `${t.slice(0, 2)}<b>${t.slice(2, 6)}</b>${t.slice(6)}`;
}

/** Datum und Uhrzeit wie im Vordruck: „13DEZ26 · 1534“ */
function datumUhrHtml(iso: string): string {
  return iso ? `${datumTaktisch(iso)} · <b>${uhrzeit(iso)}</b>` : '–';
}

/** ISO → Wert für <input type="datetime-local"> (Ortszeit) */
function alsLokal(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const z = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

function vonLokal(wert: string): string {
  if (!wert) return '';
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

const AKTIV_SCHLUESSEL = 'tz-meldung-aktiv';
const LETZTE_PERSON = 'tz-meldung-verfasser';

// ---------- Zustand ----------

let aktiv: Meldung;
let renderLauf = 0;

const feld = {
  nr: $<HTMLInputElement>('f-nr'),
  fax: $<HTMLInputElement>('f-fax'),
  absender: $<HTMLTextAreaElement>('f-absender'),
  empfaenger: $<HTMLTextAreaElement>('f-empfaenger'),
  inhalt: $<HTMLTextAreaElement>('f-inhalt'),
  verfasser: $<HTMLInputElement>('f-verfasser'),
  erledigung: $<HTMLTextAreaElement>('f-erledigung'),
  ausgang: $<HTMLInputElement>('f-ausgang'),
  abfassung: $<HTMLInputElement>('f-abfassung'),
};
const wegFelder = [...document.querySelectorAll<HTMLInputElement>('input[data-weg]')];
const richtungFelder = [...document.querySelectorAll<HTMLInputElement>('input[name="richtung"]')];

// ---------- Liste ----------

function listeRendern(): void {
  const ul = $('meldungen');
  const liste = speicher.alle().sort((a, b) => (b.geaendert ?? b.erstellt).localeCompare(a.geaendert ?? a.erstellt));
  ul.innerHTML = '';
  if (!liste.length) ul.innerHTML = '<li class="leer">Noch keine Meldungen.</li>';
  for (const m of liste) {
    const li = document.createElement('li');
    const ein = m.richtung === 'eingang' || m.eingelesen;
    const st = stand(m);
    const zeit = m.eingang || m.ausgang;
    li.innerHTML = `<button class="eintrag-liste${m.id === aktiv.id ? ' aktiv' : ''}">
        <span class="liste-symbol${st === 'entwurf' ? ' entwurf' : ''}${ein ? ' ein' : ''}">${ein ? 'EIN' : 'AUS'}</span>
        <span class="liste-text"><strong>${esc(bezeichnung(m))}</strong>
        <small>${STAND_TEXT[st]}${zeit ? ' · ' + taktisch(zeit) : ''}</small></span>
      </button>`;
    li.querySelector('button')?.addEventListener('click', () => {
      laden(m.id);
      document.body.classList.remove('liste-offen');
    });
    ul.appendChild(li);
  }
}

// ---------- Laden / Anzeigen ----------

function laden(id: string): void {
  const m = speicher.hole(id);
  if (!m) return;
  aktiv = m;
  localStorage.setItem(AKTIV_SCHLUESSEL, id);
  render();
}

function render(): void {
  const m = aktiv;
  const fest = festgeschrieben(m);
  const eingang = m.richtung === 'eingang';
  const st = stand(m);

  for (const r of richtungFelder) {
    r.checked = r.value === m.richtung;
    r.disabled = fest;
  }
  $('richtung-hinweis').textContent = fest
    ? m.eingelesen
      ? 'Diese Meldung wurde auf dieses Gerät eingelesen. Hier werden Eingang und Erledigung eingetragen.'
      : ''
    : eingang
      ? 'Eingehende Meldung mitschreiben (z. B. Funk oder Telefon). „Eingang erfassen“ setzt den Eingang auf jetzt.'
      : 'Meldung schreiben und absenden. „Absenden“ setzt Ausgang und Abfassungszeit auf jetzt.';

  const werte: [HTMLInputElement | HTMLTextAreaElement, string][] = [
    [feld.nr, m.nr],
    [feld.fax, m.fax],
    [feld.absender, m.absender],
    [feld.empfaenger, m.empfaenger],
    [feld.inhalt, m.inhalt],
    [feld.verfasser, m.verfasser],
    [feld.erledigung, m.erledigung],
  ];
  for (const [f, w] of werte) {
    if (document.activeElement !== f) f.value = w;
    f.readOnly = fest && f !== feld.erledigung;
  }
  for (const w of wegFelder) {
    w.checked = m.wege.includes(w.dataset.weg as Weg);
    w.disabled = fest;
  }
  feld.fax.hidden = !m.wege.includes('fax');

  // Zeiten: bei selbst erfassten Eingängen im Entwurf von Hand (falls bekannt)
  const vonHand = eingang && !fest;
  feld.ausgang.hidden = !vonHand;
  feld.abfassung.hidden = !vonHand;
  $('o-ausgang').hidden = vonHand;
  $('o-abfassung').hidden = vonHand;
  if (vonHand) {
    if (document.activeElement !== feld.ausgang) feld.ausgang.value = alsLokal(m.ausgang);
    if (document.activeElement !== feld.abfassung) feld.abfassung.value = alsLokal(m.abfassung);
  }
  $('o-ausgang').innerHTML = datumUhrHtml(m.ausgang);
  $('o-ausgang').title = m.ausgang ? klartext(m.ausgang) : eingang ? '' : 'wird beim Absenden gesetzt';
  $('o-eingang').innerHTML = datumUhrHtml(m.eingang);
  $('o-eingang').title = m.eingang ? klartext(m.eingang) : '';
  $('o-abfassung').innerHTML = m.abfassung ? zeitHtml(m.abfassung) : '–';
  $('o-abfassung').title = m.abfassung ? klartext(m.abfassung) : eingang ? '' : 'wird beim Absenden gesetzt';

  const sig = $('sig-anzeige');
  sig.hidden = !m.sig;
  sig.innerHTML = m.sig
    ? m.sig.bild
      ? `<small>Unterschrift Verfasser:</small><img src="${esc(m.sig.bild)}" alt="Unterschrift">`
      : '<small>Unterschrift Verfasser liegt auf diesem Gerät nicht vor (per QR-Code eingelesen) – mit der PDF weitergeben.</small>'
    : '';

  feld.erledigung.disabled = !fest;
  $('erledigung-hinweis').textContent = fest ? 'Erledigung wird beim Empfänger eingetragen und gespeichert, sobald Sie tippen.' : 'Erledigung kann nach dem Absenden bzw. Erfassen eingetragen werden.';

  const stEl = $('stand');
  stEl.textContent = STAND_TEXT[st];
  stEl.className = 'marke' + (st === 'entwurf' ? ' grau' : st === 'abgesendet' ? ' ersetzt' : st === 'erledigt' ? ' ende' : '');
  $('herkunft').hidden = !m.eingelesen;

  $('aktionen-entwurf').hidden = fest;
  $('btn-absenden').hidden = eingang;
  $('btn-erfassen').hidden = !eingang;
  $('aktionen-eingang').hidden = !(fest && !m.eingang && m.eingelesen);

  for (const id of ['btn-teilen', 'btn-etb']) {
    const k = $<HTMLButtonElement>(id);
    k.disabled = !fest;
    k.title = fest ? '' : 'Erst nach dem Absenden bzw. Erfassen möglich';
  }
  void pruefungAnzeigen(++renderLauf);
  void blaetterAnzeigen(renderLauf);
  teilenVorbereiten();
  listeRendern();
}

async function pruefungAnzeigen(lauf: number): Promise<void> {
  const el = $('pruef');
  if (!festgeschrieben(aktiv)) {
    el.hidden = true;
    return;
  }
  try {
    const r = await pruefen(aktiv);
    if (lauf !== renderLauf) return;
    el.hidden = false;
    el.textContent = r.ok ? '✓ Prüfsumme in Ordnung' : `⚠ ${r.grund}`;
    el.className = r.ok ? 'marke' : 'marke warn';
    el.title = `Prüfsumme ${aktiv.h}`;
  } catch (e) {
    el.hidden = false;
    el.textContent = '⚠ ' + (e instanceof Error ? e.message : String(e));
    el.className = 'marke warn';
  }
}

async function blaetterAnzeigen(lauf: number): Promise<void> {
  const zeilen = await inhaltZeilen(aktiv.inhalt);
  if (lauf !== renderLauf) return;
  const n = blaetterAufteilen(zeilen).length;
  $('blaetter').textContent =
    n > 1 ? `${zeilen.length} Zeilen – im Vordruck ${n} Blätter (Blatt 1: 25 Zeilen).` : `${zeilen.length} von 25 Zeilen des Vordrucks.`;
}

// ---------- Bearbeiten (nur Entwurf) ----------

function entwurfAendern(f: (m: Meldung) => void): void {
  if (festgeschrieben(aktiv)) return;
  f(aktiv);
  speicher.speichere(aktiv);
  listeRendern();
  void blaetterAnzeigen(++renderLauf);
  teilenVorbereiten();
}

feld.nr.addEventListener('input', () => entwurfAendern((m) => (m.nr = feld.nr.value)));
feld.fax.addEventListener('input', () => entwurfAendern((m) => (m.fax = feld.fax.value)));
feld.absender.addEventListener('input', () => entwurfAendern((m) => (m.absender = feld.absender.value)));
feld.empfaenger.addEventListener('input', () => entwurfAendern((m) => (m.empfaenger = feld.empfaenger.value)));
feld.inhalt.addEventListener('input', () => entwurfAendern((m) => (m.inhalt = feld.inhalt.value)));
feld.verfasser.addEventListener('input', () => entwurfAendern((m) => (m.verfasser = feld.verfasser.value)));
feld.ausgang.addEventListener('change', () => entwurfAendern((m) => (m.ausgang = vonLokal(feld.ausgang.value))));
feld.abfassung.addEventListener('change', () => entwurfAendern((m) => (m.abfassung = vonLokal(feld.abfassung.value))));
for (const w of wegFelder) {
  w.addEventListener('change', () => {
    entwurfAendern((m) => {
      const weg = w.dataset.weg as Weg;
      m.wege = w.checked ? [...new Set([...m.wege, weg])] : m.wege.filter((x) => x !== weg);
      if (!m.wege.includes('fax')) m.fax = '';
    });
    feld.fax.hidden = !aktiv.wege.includes('fax');
    if (w.dataset.weg === 'fax' && w.checked) feld.fax.focus();
  });
}
for (const r of richtungFelder) {
  r.addEventListener('change', () => {
    entwurfAendern((m) => {
      m.richtung = r.value as Richtung;
      // von Hand eingetragene Zeiten gehören nur zum Eingang
      if (m.richtung === 'ausgang') {
        m.ausgang = '';
        m.abfassung = '';
      }
    });
    render();
  });
}
feld.erledigung.addEventListener('input', () => {
  if (!festgeschrieben(aktiv)) return;
  aktiv.erledigung = feld.erledigung.value;
  speicher.speichere(aktiv);
  const st = stand(aktiv);
  $('stand').textContent = STAND_TEXT[st];
  $('stand').className = 'marke' + (st === 'erledigt' ? ' ende' : st === 'abgesendet' ? ' ersetzt' : '');
  listeRendern();
  teilenVorbereiten();
});

// ---------- Absenden / Eingang ----------

const pad = new Unterschriftenfeld($<HTMLCanvasElement>('ab-sig'));

function absendenOeffnen(): void {
  const eingang = aktiv.richtung === 'eingang';
  $('ab-titel').textContent = eingang ? 'Eingang erfassen' : 'Meldung absenden';
  $('ab-hinweis').textContent = eingang
    ? 'Datum und Uhrzeit des Eingangs werden auf jetzt gesetzt. Danach ist die Meldung festgeschrieben.'
    : 'Datum und Uhrzeit des Ausgangs sowie die Abfassungszeit werden auf jetzt gesetzt. Danach ist die Meldung festgeschrieben und kann weitergegeben werden.';
  $('ab-ok').textContent = eingang ? 'Eingang erfassen' : 'Absenden';
  $<HTMLDialogElement>('dlg-absenden').showModal();
  requestAnimationFrame(() => pad.vorbereiten());
}

async function absendenAusfuehren(): Promise<void> {
  const sig = pad.alsPng() ?? undefined;
  const kopie: Meldung = structuredClone(aktiv);
  if (kopie.richtung === 'eingang') await eingangErfassen(kopie, sig);
  else await absenden(kopie, sig);
  aktiv = kopie;
  speicher.speichere(aktiv);
  if (aktiv.verfasser && aktiv.richtung === 'ausgang') localStorage.setItem(LETZTE_PERSON, aktiv.verfasser);
  $<HTMLDialogElement>('dlg-absenden').close();
  render();
  melden(
    aktiv.richtung === 'eingang'
      ? `Eingang erfasst (${taktisch(aktiv.eingang)}).`
      : `Abgesendet (${taktisch(aktiv.ausgang)}) – jetzt weitergeben: PDF, Link & QR-Code oder an das ETB.`,
    6000
  );
}

// ---------- PDF ----------

async function pdfBlob(m = aktiv): Promise<Blob> {
  const r = await pdfErzeugen(m);
  return new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

// Teilen über das Teilen-Menü des Geräts (Web Share API): navigator.share() muss unmittelbar aus dem Klick
// heraus aufgerufen werden – deshalb wird die PDF vorab im Hintergrund erzeugt.
const teilenMoeglich = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
const pdfTeilbar = ((): boolean => {
  if (!teilenMoeglich) return false;
  try {
    return navigator.canShare({ files: [new File(['%PDF'], 'test.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
})();

const standSchluessel = (m: Meldung): string => `${m.id}:${m.geaendert ?? ''}:${m.h}:${m.eingang}:${m.erledigung}`;
let fertigePdf: { schluessel: string; blob: Blob } | null = null;
let teilenZeit = 0;

function teilenVorbereiten(): void {
  if (!pdfTeilbar) return;
  clearTimeout(teilenZeit);
  teilenZeit = window.setTimeout(() => {
    const m = aktiv;
    const schluessel = standSchluessel(m);
    if (fertigePdf?.schluessel === schluessel) return;
    pdfBlob(m)
      .then((blob) => {
        if (standSchluessel(aktiv) === schluessel) fertigePdf = { schluessel, blob };
      })
      .catch(() => undefined);
  }, 400);
}

function pdfTeilen(): Promise<void> {
  const bereit = fertigePdf?.schluessel === standSchluessel(aktiv) ? fertigePdf.blob : null;
  if (bereit) {
    const datei = new File([bereit], dateiName(aktiv, '.pdf'), { type: 'application/pdf' });
    // ohne vorheriges await – sonst verfällt die Nutzeraktion
    return navigator.share({ files: [datei], title: `Meldung ${aktiv.nr ? 'Nr. ' + aktiv.nr : ''}`.trim() }).catch((e: unknown) => {
      const name = (e as Error).name;
      if (name === 'AbortError') return;
      herunterladen(bereit, dateiName(aktiv, '.pdf'));
      melden('Teilen wurde vom Browser abgelehnt – PDF gespeichert.', 6000);
    });
  }
  return pdfBlob().then((blob) => {
    herunterladen(blob, dateiName(aktiv, '.pdf'));
    melden('Die PDF war noch nicht fertig vorbereitet – sie wurde gespeichert.', 6000);
  });
}

// ---------- Link & QR ----------

let qrCodes: string[] = [];
let qrIndex = 0;

function qrZeigen(): void {
  $('qr').innerHTML = qrSvg(qrCodes[qrIndex] ?? '');
  $('qr-blaettern').hidden = qrCodes.length < 2;
  $('qr-stand').textContent = `Code ${qrIndex + 1} von ${qrCodes.length}`;
}

function teilenOeffnen(): void {
  if (!festgeschrieben(aktiv)) throw new Error('Bitte die Meldung zuerst absenden bzw. den Eingang erfassen.');
  qrCodes = qrInhalte(aktiv);
  qrIndex = 0;
  $<HTMLTextAreaElement>('link').value = linkFuer(aktiv);
  const teile = [qrCodes.length > 1 ? `QR-Code: verteilt auf ${qrCodes.length} Codes – alle nacheinander einlesen.` : 'QR-Code: die ganze Meldung in einem Code.'];
  if (aktiv.sig?.bild) teile.push('Das Unterschriftsbild ist nur im Link und in der PDF enthalten, nicht im QR-Code.');
  $('teilen-umfang').textContent = teile.join(' ');
  qrZeigen();
  $<HTMLDialogElement>('dlg-teilen').showModal();
}

// ---------- Einlesen (Link, QR-Code, Datei) ----------

function uebernehmen(ein: Meldung): string {
  const hier = speicher.hole(ein.id);
  const r = zusammenfuehren(hier, ein, speicher.neueId);
  const m = r.meldung;
  if (r.art === 'neu' || r.art === 'abweichend') m.eingelesen = true;
  else if (hier?.eingelesen || !hier) m.eingelesen = true;
  else delete m.eingelesen;
  speicher.speichere(m);
  laden(m.id);
  const name = bezeichnung(m);
  const tipp = festgeschrieben(m) && !m.eingang && m.eingelesen ? ' Jetzt „Eingang bestätigen“.' : '';
  switch (r.art) {
    case 'neu':
      return `Meldung ${name} eingelesen.${tipp}`;
    case 'ergaenzt':
      return `Meldung ${name} aktualisiert.${tipp}`;
    case 'gleich':
      return `Meldung ${name} ist auf diesem Gerät bereits aktuell.`;
    case 'abweichend':
      return `Meldung ${name} weicht von der Fassung auf diesem Gerät ab – als eigene Meldung abgelegt.`;
  }
}

async function dateiEinlesen(datei: File): Promise<void> {
  const bytes = new Uint8Array(await datei.arrayBuffer());
  const istPdf = datei.type === 'application/pdf' || /\.pdf$/i.test(datei.name) || new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
  let text: string | null;
  if (istPdf) {
    text = await datenAuslesen(bytes);
    if (!text) throw new Error('Diese PDF enthält keine Meldungsdaten (nur PDFs aus der App „Meldung“ lassen sich einlesen).');
  } else text = new TextDecoder().decode(bytes);
  const liste = dateiLesen(text);
  const meldungen = liste.map(uebernehmen);
  melden(liste.length > 1 ? `${liste.length} Meldungen eingelesen.` : (meldungen[0] ?? ''), 7000);
}

// ---------- QR-Code einlesen ----------

const sammler = new TeileSammler();
const gefunden = new Map<string, Meldung>();
const teilStand = new Map<string, string>();
const leser = new KameraLeser($<HTMLVideoElement>('qrl-video'), (t) => codeVerarbeiten(t));
let letzterCode = '';

function qrlStatus(text: string, istFehler = false): void {
  const s = $('qrl-status');
  s.textContent = text;
  s.classList.toggle('fehler', istFehler);
}

function qrlListe(): void {
  const ul = $('qrl-liste');
  ul.innerHTML = '';
  for (const [, t] of teilStand) ul.insertAdjacentHTML('beforeend', `<li>▦ <span>${esc(t)}</span></li>`);
  for (const m of gefunden.values()) ul.insertAdjacentHTML('beforeend', `<li>✓ <span>${esc(bezeichnung(m))}</span></li>`);
  $<HTMLButtonElement>('qrl-uebernehmen').disabled = !gefunden.size;
}

function teilAufnehmen(t: Teil): void {
  const r = sammler.hinzu(t);
  if (r.meldung) {
    teilStand.delete(t.kennung);
    gefunden.set(r.meldung.id, r.meldung);
    qrlStatus(`Alle ${r.n} Codes gelesen: ${bezeichnung(r.meldung)}.`);
    if (leser.aktiv) leserStoppen();
  } else {
    teilStand.set(t.kennung, `Mehrteiliger Code: ${r.vorhanden} von ${r.n} gelesen`);
    qrlStatus(`Code ${t.i} von ${t.n} gelesen – weiter mit dem nächsten.`);
  }
  qrlListe();
}

function codeVerarbeiten(text: string): void {
  if (text === letzterCode) return;
  letzterCode = text;
  try {
    const g = lesen(text);
    if (g.art === 'meldung') {
      gefunden.set(g.meldung.id, g.meldung);
      qrlStatus(`Gelesen: ${bezeichnung(g.meldung)}.`);
      if (leser.aktiv) leserStoppen();
      qrlListe();
    } else teilAufnehmen(g.teil);
  } catch {
    qrlStatus('Kein Meldungs-Code.', true);
  }
}

function leserStoppen(): void {
  leser.stoppen();
  $('qrl-kamera').hidden = true;
  $('qrl-kamera-btn').textContent = '📷 Kamera starten';
}

function qrLesenOeffnen(): void {
  gefunden.clear();
  teilStand.clear();
  letzterCode = '';
  qrlStatus('');
  qrlListe();
  $('qrl-kamera-btn').hidden = !kameraVerfuegbar();
  $<HTMLDialogElement>('dlg-qr-lesen').showModal();
}

// ---------- Neue Meldung ----------

function istLeer(m: Meldung): boolean {
  return !festgeschrieben(m) && !m.absender.trim() && !m.empfaenger.trim() && !m.inhalt.trim();
}

function neueMeldung(): void {
  if (istLeer(aktiv)) {
    feld.absender.focus();
    return;
  }
  const m = speicher.leer(naechsteNr(speicher.alle()));
  m.verfasser = localStorage.getItem(LETZTE_PERSON) ?? '';
  speicher.speichere(m);
  laden(m.id);
  feld.absender.focus();
}

// ---------- Ereignisse ----------

$('btn-liste').addEventListener('click', () => document.body.classList.toggle('liste-offen'));
$('btn-neu').addEventListener('click', neueMeldung);

$('btn-absenden').addEventListener('click', absendenOeffnen);
$('btn-erfassen').addEventListener('click', absendenOeffnen);
$('ab-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-absenden').close());
$('ab-sig-leeren').addEventListener('click', () => pad.loeschen());
const btnAbOk = $<HTMLButtonElement>('ab-ok');
btnAbOk.addEventListener('click', () => void mitKnopf(btnAbOk, absendenAusfuehren));

$('btn-eingang').addEventListener('click', () => {
  try {
    eingangBestaetigen(aktiv);
    speicher.speichere(aktiv);
    render();
    melden(`Eingang bestätigt (${taktisch(aktiv.eingang)}).`);
    feld.erledigung.focus();
  } catch (e) {
    fehler(e);
  }
});

const btnPdf = $<HTMLButtonElement>('btn-pdf');
btnPdf.addEventListener('click', () => void mitKnopf(btnPdf, async () => herunterladen(await pdfBlob(), dateiName(aktiv, '.pdf'))));
const btnDrucken = $<HTMLButtonElement>('btn-drucken');
btnDrucken.addEventListener('click', () => {
  // Fenster sofort öffnen (sonst blockiert der Browser das Pop-up), PDF danach hineinladen
  const w = window.open('', '_blank');
  void mitKnopf(btnDrucken, async () => {
    try {
      const blob = await pdfBlob();
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url;
      else herunterladen(blob, dateiName(aktiv, '.pdf'));
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) {
      w?.close();
      throw e;
    }
  });
});
const btnPdfTeilen = $<HTMLButtonElement>('btn-pdf-teilen');
btnPdfTeilen.hidden = !pdfTeilbar;
btnPdfTeilen.addEventListener('click', () => void mitKnopf(btnPdfTeilen, pdfTeilen));

$('btn-teilen').addEventListener('click', () => {
  try {
    teilenOeffnen();
  } catch (e) {
    fehler(e);
  }
});
$('qr-zurueck').addEventListener('click', () => {
  qrIndex = (qrIndex - 1 + qrCodes.length) % qrCodes.length;
  qrZeigen();
});
$('qr-weiter').addEventListener('click', () => {
  qrIndex = (qrIndex + 1) % qrCodes.length;
  qrZeigen();
});
$('btn-link-kopieren').addEventListener('click', () => {
  const t = $<HTMLTextAreaElement>('link').value;
  navigator.clipboard.writeText(t).then(
    () => melden('Link kopiert.'),
    () => {
      $<HTMLTextAreaElement>('link').select();
      melden('Bitte den markierten Link kopieren.');
    }
  );
});
const btnLinkTeilen = $<HTMLButtonElement>('btn-link-teilen');
btnLinkTeilen.hidden = !('share' in navigator);
btnLinkTeilen.addEventListener('click', () => {
  navigator.share({ title: `Meldung ${bezeichnung(aktiv)}`, url: $<HTMLTextAreaElement>('link').value }).catch(() => undefined);
});
const btnQrPng = $<HTMLButtonElement>('btn-qr-png');
btnQrPng.addEventListener('click', () =>
  void mitKnopf(btnQrPng, () =>
    qrPngSpeichern(qrCodes[qrIndex] ?? '', dateiName(aktiv, qrCodes.length > 1 ? `_QR_${qrIndex + 1}von${qrCodes.length}.png` : '_QR.png'))
  )
);
const btnQrPdf = $<HTMLButtonElement>('btn-qr-pdf');
btnQrPdf.addEventListener('click', () =>
  void mitKnopf(btnQrPdf, async () => {
    const bytes = await qrPdf(qrCodes, `Meldung ${bezeichnung(aktiv)}`);
    herunterladen(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), dateiName(aktiv, '_QR-Codes.pdf'));
  })
);

const btnEtb = $<HTMLButtonElement>('btn-etb');
const bruecke = new EtbBruecke(() => {
  const n = bruecke.tabs.length;
  btnEtb.title = !festgeschrieben(aktiv)
    ? 'Erst nach dem Absenden bzw. Erfassen möglich'
    : n
      ? `Einsatztagebuch ist bereits geöffnet${bruecke.tabs[0]?.einsatz ? ` („${bruecke.tabs[0].einsatz}“)` : ''} – die Meldung geht in diesen Tab.`
      : 'Öffnet das Einsatztagebuch in einem neuen Tab.';
});

function etbNeuerTab(m: Meldung): void {
  // Fenster direkt im Klick öffnen, sonst blockiert der Browser das Pop-up.
  // Der feste Fenstername sorgt dafür, dass ein von hier geöffneter ETB-Tab wiederverwendet wird.
  const w = window.open(ETB_ADRESSE + '#meldung-empfang', ETB_FENSTER);
  if (!w) {
    fehler(new Error('Das Einsatztagebuch konnte nicht geöffnet werden (Pop-up blockiert?). Alternativ die PDF speichern und im ETB über „✉ Meldung übernehmen“ einlesen.'));
    return;
  }
  const pdf = pdfErzeugen(m).then((r) => ({ name: dateiName(m, '.pdf'), bytes: r.bytes }));
  void mitKnopf(btnEtb, async () => {
    melden('Einsatztagebuch wird geöffnet …');
    const r = await anEtbUebergeben(w, pdf);
    melden((r.ok ? '✓ ' : '⚠ ') + r.text, 8000);
  });
}

function etbUebergeben(aufDiesemGeraet = false): void {
  if (!festgeschrieben(aktiv)) {
    fehler(new Error('Bitte die Meldung zuerst absenden bzw. den Eingang erfassen.'));
    return;
  }
  const m = aktiv;
  // Mit dem Einsatztagebuch auf einem anderen Gerät verbunden (Issue #3)
  if (anderesGeraet.gekoppelt && !aufDiesemGeraet) {
    void mitKnopf(btnEtb, () => anderesGeraet.uebergeben(async () => (await pdfErzeugen(m)).bytes));
    return;
  }
  if (!bruecke.vorhanden) {
    etbNeuerTab(m);
    return;
  }
  // Einsatztagebuch ist bereits in einem Tab geöffnet → dorthin (Issue #2)
  void mitKnopf(btnEtb, async () => {
    melden('Meldung wird an das geöffnete Einsatztagebuch übergeben …');
    const r = await bruecke.senden((await pdfErzeugen(m)).bytes);
    if (r) {
      melden((r.ok ? '✓ ' : '⚠ ') + r.text + (r.ok ? ' Das Einsatztagebuch ist bereits in einem Tab geöffnet – bitte dorthin wechseln.' : ''), 10000);
      return;
    }
    melden('Das Einsatztagebuch ist nicht mehr geöffnet. Bitte noch einmal „→ An ETB übergeben“ tippen – es öffnet sich dann neu.', 8000);
  });
}
const anderesGeraet = etbGeraet({ app: 'meldung', melden, lokal: () => etbUebergeben(true) });
btnEtb.addEventListener('click', () => etbUebergeben());

$('btn-loeschen').addEventListener('click', () => {
  $('loeschen-name').textContent = bezeichnung(aktiv);
  $<HTMLDialogElement>('dlg-loeschen').showModal();
});
$('loeschen-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-loeschen').close());
$('loeschen-sichern').addEventListener('click', () => btnPdf.click());
$('loeschen-ok').addEventListener('click', () => {
  speicher.loesche(aktiv.id);
  $<HTMLDialogElement>('dlg-loeschen').close();
  const rest = speicher.alle();
  const naechste = rest[0] ?? speicher.leer(naechsteNr(rest));
  if (!rest.length) speicher.speichere(naechste);
  laden(naechste.id);
  melden('Meldung gelöscht.');
});

const btnAlle = $<HTMLButtonElement>('btn-alle-sichern');
btnAlle.addEventListener('click', () =>
  void mitKnopf(btnAlle, async () => {
    const blob = new Blob([dateiInhalt(speicher.alle())], { type: 'application/json' });
    herunterladen(blob, `Meldungen_Sicherung_${datumTaktisch(new Date())}.meldung.json`);
  })
);
$<HTMLInputElement>('datei-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) dateiEinlesen(datei).catch(fehler);
});

$('btn-qr-lesen').addEventListener('click', qrLesenOeffnen);
$('qrl-kamera-btn').addEventListener('click', () => {
  if (leser.aktiv) {
    leserStoppen();
    return;
  }
  $('qrl-kamera').hidden = false;
  $('qrl-kamera-btn').textContent = '■ Kamera stoppen';
  leser.starten().catch((e: unknown) => {
    leserStoppen();
    qrlStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), true);
  });
});
$<HTMLInputElement>('qrl-datei').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const dateien = [...(input.files ?? [])];
  input.value = '';
  void (async () => {
    for (const d of dateien) {
      const t = await codeAusDatei(d).catch(() => null);
      if (t) codeVerarbeiten(t);
      else qrlStatus(`In „${d.name}“ wurde kein QR-Code gefunden.`, true);
    }
  })();
});

// ---------- Handy als Scanner (PC-Seite) ----------

let empfaenger: Empfaenger | null = null;

function handyStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('qrl-handy-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function handyBeenden(): void {
  empfaenger?.beenden();
  empfaenger = null;
  $('qrl-handy').hidden = true;
  $('qrl-handy-btn').hidden = false;
}

async function handyKoppeln(): Promise<void> {
  if (leser.aktiv) leserStoppen();
  $('qrl-handy').hidden = false;
  $('qrl-handy-btn').hidden = true;
  $('qrl-handy-qr').innerHTML = '';
  handyStatus('Verbindung wird vorbereitet …');
  try {
    empfaenger = await empfangen({
      verbunden: (geraet) => handyStatus(`✓ Handy verbunden (${geraet}) – QR-Codes jetzt mit dem Handy scannen.`, 'ok'),
      getrennt: () => handyStatus('Handy getrennt. Zum erneuten Verbinden den Code noch einmal scannen.'),
      fehler: (t) => handyStatus(t, 'fehler'),
      code: (text) => {
        letzterCode = '';
        codeVerarbeiten(text);
        const st = $('qrl-status');
        return { ok: !st.classList.contains('fehler'), text: st.textContent || 'Übertragen.' };
      },
    });
    $('qrl-handy-qr').innerHTML = qrSvg(scannerAdresse(empfaenger.kennung));
    handyStatus('Warte auf das Handy …');
  } catch (e) {
    handyStatus(e instanceof Error ? e.message : String(e), 'fehler');
  }
}

$('qrl-handy-btn').addEventListener('click', () => void handyKoppeln());
$('qrl-handy-ende').addEventListener('click', handyBeenden);

// ---------- Scanner-Modus (Handy-Seite) ----------

let sender: Sender | null = null;
let fsLeser: KameraLeser | null = null;
let fsLetzter = '';

function fsStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('fs-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function fsKameraStarten(): void {
  if (!fsLeser || fsLeser.aktiv) return;
  $('fs-kamera').hidden = false;
  $('fs-kamera-btn').hidden = true;
  fsLeser.starten().catch((e: unknown) => {
    $('fs-kamera').hidden = true;
    $('fs-kamera-btn').hidden = false;
    fsStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), 'fehler');
  });
}

function scannerModus(kennung: string): void {
  $<HTMLDialogElement>('dlg-fernscanner').showModal();
  fsLeser = new KameraLeser($<HTMLVideoElement>('fs-video'), (text) => {
    if (text === fsLetzter || !sender) return;
    fsLetzter = text;
    sender.senden(text);
    fsStatus('Gesendet – warte auf den PC …');
  });
  verbinden(kennung, {
    verbunden: () => {
      fsStatus('✓ Mit dem PC verbunden – QR-Code vor die Kamera halten.', 'ok');
      fsKameraStarten();
    },
    getrennt: () => {
      fsStatus('Verbindung zum PC beendet.', 'fehler');
      fsLeser?.stoppen();
    },
    fehler: (t) => fsStatus(t, 'fehler'),
    antwort: (ok, text) => {
      fsStatus(`${ok ? '✓' : '⚠'} PC: ${text}`, ok ? 'ok' : 'fehler');
      $('fs-liste').insertAdjacentHTML('afterbegin', `<li>${ok ? '✓' : '⚠'} <span>${esc(text)}</span></li>`);
      if (navigator.vibrate) navigator.vibrate(ok ? 80 : [60, 60, 60]);
      if (!ok) setTimeout(() => (fsLetzter = ''), 2500);
    },
  })
    .then((s) => (sender = s))
    .catch((e: unknown) => fsStatus(e instanceof Error ? e.message : String(e), 'fehler'));
}

$('fs-kamera-btn').addEventListener('click', fsKameraStarten);
$('fs-ende').addEventListener('click', () => {
  fsLeser?.stoppen();
  sender?.beenden();
  sender = null;
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLDialogElement>('dlg-fernscanner').close();
});
$<HTMLDialogElement>('dlg-fernscanner').addEventListener('cancel', (ev) => ev.preventDefault());

const dlgQr = $<HTMLDialogElement>('dlg-qr-lesen');
dlgQr.addEventListener('close', () => {
  leserStoppen();
  handyBeenden();
});
$('qrl-abbrechen').addEventListener('click', () => dlgQr.close());
$('qrl-uebernehmen').addEventListener('click', () => {
  const meldungen = [...gefunden.values()].map(uebernehmen);
  dlgQr.close();
  melden(meldungen.join(' '), 7000);
});

// ---------- Start ----------

function start(): void {
  const liste = speicher.alle();
  const gemerkt = localStorage.getItem(AKTIV_SCHLUESSEL);
  let m = liste.find((e) => e.id === gemerkt) ?? liste[0];
  if (!m) {
    m = speicher.leer(naechsteNr(liste));
    speicher.speichere(m);
  }
  aktiv = m;
  laden(m.id);

  // Handy als Scanner für einen PC: #scanner=…
  const scannerKennung = scannerKennungAusAdresse(location.hash);
  if (scannerKennung) scannerModus(scannerKennung);

  // Weitergabe per Link: #m=… (komplett) oder #q=… (Teil eines mehrteiligen QR-Codes)
  const hash = location.hash;
  if (/#[mq]=/.test(hash)) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const g = lesen(hash);
      if (g.art === 'meldung') melden(uebernehmen(g.meldung), 7000);
      else {
        qrLesenOeffnen();
        teilAufnehmen(g.teil);
      }
    } catch (e) {
      fehler(e);
    }
  }
}

start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
}
