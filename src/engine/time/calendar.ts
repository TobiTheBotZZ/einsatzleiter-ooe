// Kalender für Oberösterreich: Ortszeit (MEZ/MESZ), gesetzliche Feiertage, Schulferien OÖ.
// Ohne Intl, damit das Ergebnis auf allen Geräten identisch ist (Determinismus).

export const STUNDE_MS = 3_600_000;
export const TAG_MS = 24 * STUNDE_MS;

/** Letzter Sonntag eines Monats (UTC-Datum, Monat 0-basiert). */
function letzterSonntag(jahr: number, monat: number): number {
  const ende = Date.UTC(jahr, monat + 1, 0);
  const wt = new Date(ende).getUTCDay();
  return ende - wt * TAG_MS;
}

/** EU-Sommerzeit: letzter Sonntag im März 01:00 UTC bis letzter Sonntag im Oktober 01:00 UTC. */
export function istSommerzeit(tUtc: number): boolean {
  const j = new Date(tUtc).getUTCFullYear();
  const beginn = letzterSonntag(j, 2) + STUNDE_MS;
  const ende = letzterSonntag(j, 9) + STUNDE_MS;
  return tUtc >= beginn && tUtc < ende;
}

export function utcOffsetStunden(tUtc: number): number {
  return istSommerzeit(tUtc) ? 2 : 1;
}

export interface Ortszeit {
  jahr: number;
  monat: number; // 1–12
  tag: number;
  stunde: number; // 0–23
  minute: number;
  /** 0 = Montag … 6 = Sonntag */
  wochentag: number;
  /** Tag im Jahr, 0-basiert */
  tagImJahr: number;
  /** ms-Zeitstempel von 00:00 Ortszeit als „lokales UTC-Datum“ (für Datumsvergleiche) */
  datumKey: number;
}

export function ortszeit(tUtc: number): Ortszeit {
  const lokal = tUtc + utcOffsetStunden(tUtc) * STUNDE_MS;
  const d = new Date(lokal);
  const jahr = d.getUTCFullYear();
  const datumKey = Date.UTC(jahr, d.getUTCMonth(), d.getUTCDate());
  return {
    jahr,
    monat: d.getUTCMonth() + 1,
    tag: d.getUTCDate(),
    stunde: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    wochentag: (d.getUTCDay() + 6) % 7,
    tagImJahr: Math.round((datumKey - Date.UTC(jahr, 0, 1)) / TAG_MS),
    datumKey,
  };
}

/** Ostersonntag (Gauß/Meeus), als UTC-Datum. */
export function ostersonntag(jahr: number): number {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(jahr, monat - 1, tag);
}

const cache = new Map<number, { feiertage: Map<number, string>; ferien: [number, number, string][] }>();

/** Samstag am oder vor einem Datum */
function samstagVor(datum: number): number {
  const wt = new Date(datum).getUTCDay(); // 6 = Samstag
  return datum - ((wt + 1) % 7) * TAG_MS;
}
/** n-ter Wochentag (0=So … 6=Sa) eines Monats */
function nterWochentag(jahr: number, monat: number, wochentag: number, n: number): number {
  const erster = Date.UTC(jahr, monat, 1);
  const diff = (wochentag - new Date(erster).getUTCDay() + 7) % 7;
  return erster + (diff + 7 * (n - 1)) * TAG_MS;
}

function jahresdaten(jahr: number) {
  let c = cache.get(jahr);
  if (c) return c;
  const os = ostersonntag(jahr);
  const f = new Map<number, string>([
    [Date.UTC(jahr, 0, 1), 'Neujahr'],
    [Date.UTC(jahr, 0, 6), 'Heilige Drei Könige'],
    [os + TAG_MS, 'Ostermontag'],
    [Date.UTC(jahr, 4, 1), 'Staatsfeiertag'],
    [os + 39 * TAG_MS, 'Christi Himmelfahrt'],
    [os + 50 * TAG_MS, 'Pfingstmontag'],
    [os + 60 * TAG_MS, 'Fronleichnam'],
    [Date.UTC(jahr, 7, 15), 'Mariä Himmelfahrt'],
    [Date.UTC(jahr, 9, 26), 'Nationalfeiertag'],
    [Date.UTC(jahr, 10, 1), 'Allerheiligen'],
    [Date.UTC(jahr, 11, 8), 'Mariä Empfängnis'],
    [Date.UTC(jahr, 11, 25), 'Christtag'],
    [Date.UTC(jahr, 11, 26), 'Stefanitag'],
  ]);
  // Schulferien OÖ – vereinfachte Regeln (Schulzeitgesetz), siehe docs/kalibrierung.md:
  //  Weihnachten 24.12.–6.1., Semesterferien OÖ = 3. Februarwoche (Mo–Sa der Woche mit dem 3. Montag),
  //  Ostern Sa vor Palmsonntag – Ostermontag, Pfingsten Sa vor Pfingsten – Pfingstdienstag,
  //  Sommer: Samstag zwischen 10. und 16. Juli bis zum 2. Sonntag im September
  //  (passt zu OÖ 2024: 13.7.–8.9. und 2025: 12.7.–14.9.), Herbst 27.–31.10.
  //  Semesterferien sind vereinfacht (Termin schwankt zwischen 2. und 3. Februarwoche).
  const sommerBeginn = samstagVor(Date.UTC(jahr, 6, 16));
  const sommerEnde = nterWochentag(jahr, 8, 0, 2);
  const semesterMo = nterWochentag(jahr, 1, 1, 3);
  const ferien: [number, number, string][] = [
    [Date.UTC(jahr, 0, 1), Date.UTC(jahr, 0, 6), 'Weihnachtsferien'],
    [semesterMo - 2 * TAG_MS, semesterMo + 5 * TAG_MS, 'Semesterferien'],
    [samstagVor(os - 7 * TAG_MS), os + TAG_MS, 'Osterferien'],
    [samstagVor(os + 49 * TAG_MS), os + 51 * TAG_MS, 'Pfingstferien'],
    [sommerBeginn, sommerEnde, 'Sommerferien'],
    [Date.UTC(jahr, 9, 27), Date.UTC(jahr, 9, 31), 'Herbstferien'],
    [Date.UTC(jahr, 11, 24), Date.UTC(jahr, 11, 31), 'Weihnachtsferien'],
  ];
  c = { feiertage: f, ferien };
  cache.set(jahr, c);
  return c;
}

export function feiertag(o: Ortszeit): string | undefined {
  return jahresdaten(o.jahr).feiertage.get(o.datumKey);
}

export function ferien(o: Ortszeit): string | undefined {
  for (const [a, b, n] of jahresdaten(o.jahr).ferien) if (o.datumKey >= a && o.datumKey <= b) return n;
  return undefined;
}

export type TagesTyp = 'werktag' | 'samstag' | 'sonntag';

/** Feiertage zählen wie Sonntage. */
export function tagesTyp(o: Ortszeit): TagesTyp {
  if (o.wochentag === 6 || feiertag(o)) return 'sonntag';
  if (o.wochentag === 5) return 'samstag';
  return 'werktag';
}

/** Stundenindex seit Epoche (UTC-Stunde) – Schlüssel für den Zufall. */
export const stundenIndex = (tUtc: number) => Math.floor(tUtc / STUNDE_MS);
