// Mannschaft einer Feuerwehr: Aktivstand, Qualifikationen, Verfügbarkeit im Tagesverlauf und Eintreffen im
// Feuerwehrhaus nach einer Alarmierung, Besetzen der Fahrzeuge und Ausrückregel.
// Reine Logik, deterministisch (zählerbasierter Zufall): gleiche Alarmierung → gleiche Mannschaft.
//
// Quellen:
//  APV-A4    = Oö. APV 2026 (LGBl. Nr. 53/2026), Anlage 4: Mindestmannschaft 23 Aktive, Grundstamm 12 + Mannschaft je
//              Fahrzeug (Tab. 1), Ausbildungen je Fahrzeug (Tab. 2), Atemschutzträger je AS-Fahrzeug 9/9/6/6/3 (Tab. 3)
//  APV §12   = BF in Pflichtbereichsklasse 9: mind. drei Züge + 3 Nachrichtenpersonal ständig einsatzbereit
//  LFV       = Oö. LFV Jahresbilanz 2025: rund 62.000 aktive Mitglieder bei 909 Feuerwehren
//  AEST      = Statistik Austria, Abgestimmte Erwerbsstatistik 2024 (Gemeinde): Erwerbstätigenquote, Auspendleranteil
//  geschätzt = Verfügbarkeitsprofil, Eintreffzeiten, Ausrückregel, Erholung/Erschöpfung – für Österreich gibt es dazu
//              keine öffentliche Erhebung (siehe docs/mannschaft-bericht.md). Werte unten zentral änderbar.

import { TYP_BY_ID } from '../fleet/types';
import { strKey, uniform } from '../rng';
import { ferien, ortszeit, tagesTyp } from '../time/calendar';

// ------------------------------------------------------------------------------------------ APV Anlage 4

/** Zuordnung unserer Fahrzeugtypen zu den Zeilen der APV-Anlage 4 (Tab. 1/2). Nicht angeführte Typen zählen nicht. */
export const APV_ZEILE: Record<string, string> = {
  TLF1000: '(G)TLF', TLF2000: '(G)TLF', TLF4000: '(G)TLF', GTLF: '(G)TLF', 'TLF-B2000': 'TLF-B', RLF2000: 'RLF',
  KLF: 'KLF/LF', LF: 'KLF/LF', 'LF-B': 'KLF/LF', 'KLF-L': 'KLF-L', KDOF: 'KDOF', HRF: 'HRF', ASF: 'ASF',
};
/** APV-A4 Tabelle 1: Mannschaft je Fahrzeug */
export const APV_TAB1: Record<string, number> = { '(G)TLF': 11, 'TLF-B': 11, RLF: 11, 'KLF/LF': 14, 'KLF-L': 11, KDOF: 6, HRF: 6, ASF: 6 };
/** APV-A4 Tabelle 2 (Auszug): Maschinisten (MA) und Führen I (Gruppenkommandant) je Fahrzeug */
export const APV_TAB2: Record<string, { ma: number; f1: number }> = {
  '(G)TLF': { ma: 4, f1: 2 }, 'TLF-B': { ma: 4, f1: 2 }, RLF: { ma: 4, f1: 2 }, 'KLF/LF': { ma: 4, f1: 2 },
  'KLF-L': { ma: 4, f1: 2 }, KDOF: { ma: 0, f1: 2 }, HRF: { ma: 4, f1: 2 }, ASF: { ma: 4, f1: 2 },
};
export const APV_GRUNDSTAMM = 12;
export const APV_MINDEST = 23;
/** APV-A4 Tabelle 3: Atemschutzträger für das 1., 2., 3., 4. und ab dem 5. Fahrzeug mit Atemschutzgeräten */
export const APV_TAB3 = [9, 9, 6, 6, 3];

export interface ApvSoll {
  mannschaft: number;
  atemschutz: number;
  maschinisten: number;
  fuehrung: number;
}

/** Mindestanforderungen nach APV-A4 für einen Fuhrpark (Liste von Typ-IDs) */
export function apvSoll(typen: string[]): ApvSoll {
  let mannschaft = APV_GRUNDSTAMM, maschinisten = 0, fuehrung = 0, atemschutz = 0, asNr = 0;
  for (const t of typen) {
    const z = APV_ZEILE[t];
    if (z) {
      mannschaft += APV_TAB1[z]!;
      maschinisten += APV_TAB2[z]!.ma;
      fuehrung += APV_TAB2[z]!.f1;
    }
    if ((TYP_BY_ID.get(t)?.atemschutzGeraete ?? 0) > 0) atemschutz += APV_TAB3[Math.min(asNr++, 4)]!;
  }
  return { mannschaft: Math.max(APV_MINDEST, mannschaft), atemschutz, maschinisten, fuehrung };
}

// ------------------------------------------------------------------------------------------ Daten je Wache

export interface MannschaftDaten {
  art: 'FF' | 'BF' | 'BtF';
  aktive: number;
  atemschutz: number;
  maschinisten: number;
  fuehrung: number;
  /** Erwerbstätigenquote 15–64 der Standortgemeinde (AEST 2024), 0–1 */
  erwerbsquote: number;
  /** Anteil der Erwerbstätigen, die aus der Gemeinde auspendeln (AEST 2024), 0–1 */
  auspendler: number;
  quelle: 'geschätzt' | 'real';
  soll: ApvSoll;
}

export type Erwerb = 'pendler' | 'ort' | 'ohne';

export interface Mitglied {
  nr: number;
  erwerb: Erwerb;
  as: boolean;
  ma: boolean;
  fk: boolean;
}

/** Mitglieder einer Wache – deterministisch aus Stations-ID (gleiche Personen bei jeder Alarmierung) */
export function mitglieder(stationId: string, m: MannschaftDaten): Mitglied[] {
  const k = strKey(stationId);
  const n = m.aktive;
  const reihe = (salz: number) => [...Array(n).keys()].sort((a, b) => uniform(k, a, salz) - uniform(k, b, salz));
  const as = new Set(reihe(1).slice(0, m.atemschutz));
  const ma = new Set(reihe(2).slice(0, m.maschinisten));
  const fk = new Set(reihe(3).slice(0, m.fuehrung));
  return [...Array(n).keys()].map((nr) => {
    const u = uniform(k, nr, 4);
    const erwerb: Erwerb = u < m.erwerbsquote * m.auspendler ? 'pendler' : u < m.erwerbsquote ? 'ort' : 'ohne';
    return { nr, erwerb, as: as.has(nr), ma: ma.has(nr), fk: fk.has(nr) };
  });
}

// ------------------------------------------------------------------------------------------ Verfügbarkeit

/**
 * Wahrscheinlichkeit, dass ein Mitglied auf eine Alarmierung hin ins Feuerwehrhaus kommt – GESCHÄTZT.
 * Logik: Werktags während der Arbeitszeit fehlen vor allem Auspendler; abends/nachts/am Wochenende ist die
 * Erreichbarkeit höher, aber nie vollständig (Schlaf, Abwesenheit, Urlaub). Sommerferien: Urlaubsabschlag.
 */
export const VERFUEGBARKEIT = {
  nacht: 0.4, // 23–5 Uhr
  frueh: 0.35, // 5–7 Uhr
  abend: 0.45, // 18–23 Uhr
  freierTag: 0.35, // Samstag/Sonn-/Feiertag 7–18 Uhr
  arbeitszeit: { pendler: 0.04, ort: 0.3, ohne: 0.45 } as Record<Erwerb, number>, // Werktag 7–17 Uhr
  sommerUrlaub: 0.85,
  betrieb: { tag: 0.5, sonst: 0.2 }, // Betriebsfeuerwehr: im Werk anwesend werktags 6–18 Uhr
  erschoepft: 0.5, // Faktor nach langem Einsatz in den letzten Stunden
};

function basis(stunde: number): number {
  if (stunde >= 23 || stunde < 5) return VERFUEGBARKEIT.nacht;
  if (stunde < 7) return VERFUEGBARKEIT.frueh;
  if (stunde >= 18) return VERFUEGBARKEIT.abend;
  return VERFUEGBARKEIT.freierTag;
}

/** Arbeitszeit-Gewicht 0–1 (Werktag 7–17 voll, 6–7 und 17–18 halb) */
function arbeitszeit(t: number): number {
  const o = ortszeit(t);
  if (tagesTyp(o) !== 'werktag') return 0;
  const h = o.stunde + o.minute / 60;
  if (h >= 7 && h < 17) return 1;
  if ((h >= 6 && h < 7) || (h >= 17 && h < 18)) return 0.5;
  return 0;
}

export function antwortWahrscheinlichkeit(mg: Mitglied, t: number, art: MannschaftDaten['art'] = 'FF'): number {
  const o = ortszeit(t);
  if (art === 'BtF') return tagesTyp(o) === 'werktag' && o.stunde >= 6 && o.stunde < 18 ? VERFUEGBARKEIT.betrieb.tag : VERFUEGBARKEIT.betrieb.sonst;
  const w = arbeitszeit(t);
  const frei = basis(o.stunde);
  let p = w * VERFUEGBARKEIT.arbeitszeit[mg.erwerb] + (1 - w) * frei;
  if (ferien(o) === 'Sommerferien') p *= VERFUEGBARKEIT.sommerUrlaub;
  return p;
}

/** Erwartete Zahl antwortender Mitglieder zur Zeit t (für Anzeige „Tagesalarmsicherheit“) */
export function erwarteteMannschaft(ms: Mitglied[], t: number, art: MannschaftDaten['art'] = 'FF'): { gesamt: number; as: number; ma: number } {
  let gesamt = 0, as = 0, ma = 0;
  for (const mg of ms) {
    const p = antwortWahrscheinlichkeit(mg, t, art);
    gesamt += p;
    if (mg.as) as += p;
    if (mg.ma) ma += p;
  }
  return { gesamt, as, ma };
}

// ------------------------------------------------------------------------------------------ Alarmierung

export interface Ankunft {
  nr: number;
  /** Minuten nach Alarm im Feuerwehrhaus */
  min: number;
  as: boolean;
  ma: boolean;
  fk: boolean;
}

/** Eintreffzeiten im Feuerwehrhaus (geschätzt): Median 4 min von daheim, 5,5 min aus dem Ort, nachts +1 min */
export const EINTREFFEN = { daheimMin: 4, ortMin: 5.5, pendlerMin: 9, nachtZuschlag: 1, sigma: 0.35, mindestMin: 1.5, bfMin: 0.5 };

function normal(u1: number, u2: number) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, u1))) * Math.cos(2 * Math.PI * u2);
}

/**
 * Wer kommt wann ins Feuerwehrhaus? `gebunden`: Mitglieder, die gerade in einem anderen Einsatz sind;
 * `erschoepft`: Mitglieder nach langem Einsatz (geringere Bereitschaft). BF: ständig besetzte Wache.
 */
export function alarmiereMannschaft(
  stationId: string,
  m: MannschaftDaten,
  ms: Mitglied[],
  t: number,
  alarmKey: string,
  gebunden: ReadonlySet<number> = new Set(),
  erschoepft: ReadonlySet<number> = new Set(),
): Ankunft[] {
  const k = strKey(`${stationId}|${alarmKey}`);
  const res: Ankunft[] = [];
  if (m.art === 'BF') {
    for (const mg of ms) if (!gebunden.has(mg.nr)) res.push({ nr: mg.nr, min: EINTREFFEN.bfMin, as: mg.as, ma: mg.ma, fk: mg.fk });
    return res;
  }
  const o = ortszeit(t);
  const nacht = o.stunde >= 23 || o.stunde < 6;
  const w = arbeitszeit(t);
  for (const mg of ms) {
    if (gebunden.has(mg.nr)) continue;
    let p = antwortWahrscheinlichkeit(mg, t, m.art);
    if (erschoepft.has(mg.nr)) p *= VERFUEGBARKEIT.erschoepft;
    if (uniform(k, mg.nr, 1) >= p) continue;
    const median = w > 0.5 ? (mg.erwerb === 'pendler' ? EINTREFFEN.pendlerMin : mg.erwerb === 'ort' ? EINTREFFEN.ortMin : EINTREFFEN.daheimMin) : EINTREFFEN.daheimMin;
    const z = normal(uniform(k, mg.nr, 2), uniform(k, mg.nr, 3));
    const min = Math.max(EINTREFFEN.mindestMin, median * Math.exp(EINTREFFEN.sigma * z) + (nacht ? EINTREFFEN.nachtZuschlag : 0));
    res.push({ nr: mg.nr, min: Math.round(min * 10) / 10, as: mg.as, ma: mg.ma, fk: mg.fk });
  }
  return res.sort((a, b) => a.min - b.min || a.nr - b.nr);
}

// ------------------------------------------------------------------------------------------ Besetzen & Ausrücken

export interface Sitz {
  nr: number;
  as: boolean;
  ma: boolean;
  fk: boolean;
}

/**
 * Ausrückregel (geschätzt, als Spielregel einstellbar): ein volles Fahrzeug fährt sofort; ein Löschfahrzeug fährt
 * mit mindestens Staffelstärke (1:5, APV § 3) nach kurzer Wartezeit; spätestens nach `spaetestensMin` mit
 * Truppstärke (1:2). Die LWZ alarmiert nach `lwzMin` ohne Ausrückmeldung die nächste Feuerwehr nach.
 */
export const AUSRUECKEN = { wartenNachMindestMin: 2, spaetestensMin: 10, lwzMin: 10, aufgebenMin: 20, ohneMaschinistAbMin: 8 };

export function mindestBesatzung(typId: string): number {
  const ty = TYP_BY_ID.get(typId);
  if (!ty) return 3;
  if (ty.taktisch && ty.besatzung >= 6 && ty.faehigkeiten.includes('pumpe')) return 6;
  return Math.min(ty.besatzung, ty.id === 'KDOF' ? 2 : 3);
}

/** Nächste Person aus dem Pool für ein Fahrzeug: Maschinist, dann Gruppenkommandant, dann AS-Träger (falls AS-Fahrzeug) */
export function naechsterSitz(pool: Ankunft[], crew: Sitz[], mitAtemschutz: boolean, minSeitAlarm: number): number {
  if (!pool.length) return -1;
  const idx = (f: (a: Ankunft) => boolean) => pool.findIndex(f);
  if (!crew.some((c) => c.ma)) {
    const i = idx((a) => a.ma);
    if (i >= 0) return i;
    if (minSeitAlarm < AUSRUECKEN.ohneMaschinistAbMin && crew.length === 0) return -1; // ohne Fahrer:in noch warten
  }
  if (!crew.some((c) => c.fk)) {
    const i = idx((a) => a.fk);
    if (i >= 0) return i;
  }
  if (mitAtemschutz && crew.filter((c) => c.as).length < 4) {
    const i = idx((a) => a.as);
    if (i >= 0) return i;
  }
  return 0;
}

export function ausrueckBereit(
  crew: Sitz[],
  plaetze: number,
  mindest: number,
  minSeitMindest: number | undefined,
  minSeitAlarm: number,
  erzwungen: boolean,
): boolean {
  const fahrer = crew.some((c) => c.ma) || minSeitAlarm >= AUSRUECKEN.ohneMaschinistAbMin;
  if (!fahrer || crew.length === 0) return false;
  if (crew.length >= plaetze) return true;
  if (erzwungen && crew.length >= 2) return true;
  if (crew.length >= mindest && minSeitMindest !== undefined && minSeitMindest >= AUSRUECKEN.wartenNachMindestMin) return true;
  return crew.length >= Math.min(3, plaetze) && minSeitAlarm >= AUSRUECKEN.spaetestensMin;
}

// ------------------------------------------------------------------------------------------ Einsatzdauer & Erschöpfung

/**
 * Leistungsfaktor einer Fahrzeugbesatzung nach Einsatzdauer vor Ort (geschätzt): 2 h volle Leistung, danach linear
 * bis 60 % nach 6 h. Ablöse durch frische Kräfte (Nachalarmierung) hebt den Abfall auf.
 */
export const ERSCHOEPFUNG = { vollMin: 120, minimal: 0.6, bisMin: 360, hinweisMin: 180, nachwirkungStunden: 8, langMin: 180 };

export function leistung(minVorOrt: number): number {
  if (minVorOrt <= ERSCHOEPFUNG.vollMin) return 1;
  const x = Math.min(1, (minVorOrt - ERSCHOEPFUNG.vollMin) / (ERSCHOEPFUNG.bisMin - ERSCHOEPFUNG.vollMin));
  return 1 - x * (1 - ERSCHOEPFUNG.minimal);
}

/**
 * Atemschutz (Annahmen nach gängiger Praxis, geschätzt): Trupp = 2 Geräteträger je Flasche (~25 min), zusätzlich
 * ein einsatzbereiter Sicherungstrupp (2) an der Einsatzstelle; je Träger höchstens 2 Flaschen pro Einsatz,
 * dazwischen mindestens 20 min Erholung.
 */
export const ATEMSCHUTZ = { truppGroesse: 2, sicherungstrupp: 2, flaschenMax: 2, erholungMin: 20 };
