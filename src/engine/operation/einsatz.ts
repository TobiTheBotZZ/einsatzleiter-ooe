// Einsatzablauf: Alarm → Ausrücken → Anfahrt → Erkundung → Maßnahmen → Abschluss → Rückfahrt → Wiederherstellung.
// Die echte Lage („wahr“) wird bei der Alarmierung deterministisch erzeugt und kann von der Meldung abweichen;
// der Spieler erfährt sie schrittweise (Lagemeldungen). Reine Logik, minutenweise Simulation.
//
// Modellwerte ohne öffentliche Quelle sind „geschätzt“ und als Konstanten gesammelt (WERTE), damit sie
// sichtbar und änderbar sind. Darstellung bewusst nicht drastisch (keine Opferdetails).
import type { Ereignis } from '../incidents/generator';
import { STICHWORT_BY_ID } from '../incidents/catalog';
import { TYP_BY_ID, type Faehigkeit } from '../fleet/types';
import { strKey, uniform } from '../rng';
import {
  ATEMSCHUTZ,
  AUSRUECKEN,
  ausrueckBereit,
  ERSCHOEPFUNG,
  leistung,
  mindestBesatzung,
  naechsterSitz,
  type Ankunft,
  type Sitz,
} from '../crew/mannschaft';

export const MIN = 60_000;

/** Modellwerte (geschätzt, außer wo angegeben) */
export const WERTE = {
  /** BMA: Anteil ohne Brand – BF Linz 2022–2024: (Täuschungs- + Fehlalarme) / Melderalarme ≈ 82 % (Quelle) */
  bmaOhneBrand: 0.82,
  /** Effektive Wassermenge je gelöschtem m² Brandfläche inkl. Verluste (l/m²) – geschätzt */
  loeschLiterProM2: 60,
  /** Personen je Fahrzeug, die gleichzeitig an einer technischen Aufgabe arbeiten (ein Trupp) – geschätzt */
  truppGroesse: 3,
  /** Personen je Fahrzeug bei der technischen Menschenrettung (Rettungssatz) – geschätzt */
  rettungsTrupp: 4,
  /** Wasserabgabe je Angriffstrupp (C-Rohr) l/min – geschätzt */
  rohrLmin: 200,
  /** Einsatzzeit eines Atemschutztrupps (min) bis Flaschenwechsel – geschätzt */
  atemschutzMin: 25,
  /** Rettung einer Person aus verrauchtem Gebäude (min je Trupp) – geschätzt */
  rettungMinProPerson: 5,
  /** Aufbau Wasserversorgung (min) bei Hydrant bzw. offener Wasserentnahmestelle – geschätzt */
  wasserversorgungHydrantMin: 6,
  wasserversorgungOffenMin: 14,
  /** Tauchpumpe bzw. Tragkraftspritze beim Auspumpen (m³/min) – geschätzt */
  tauchpumpeM3Min: 0.5,
  tsAuspumpenM3Min: 0.9,
  /** Erkundung nach Eintreffen (min) */
  erkundungMin: 3,
  /** Absicherung: ab dieser Zeit nach Eintreffen ohne Absicherung gilt die Einsatzstelle als gefährdet (min) */
  absicherungFrist: 8,
  /** Wiederherstellung: Tank füllen (l/min), Schläuche (min), Atemschutz (min) – geschätzt */
  tankFuellenLmin: 500,
  schlaeucheMin: 20,
  atemschutzWiederherstellenMin: 45,
  /** Unfallaufnahme durch die Polizei bis zur Freigabe der Bergung (geschätzt) */
  unfallaufnahmeMin: 20,
  /** Ausrückzeit Rettungsdienst bzw. Polizei nach Alarmierung (geschätzt) */
  rettungAusrueckMin: 2,
  polizeiAusrueckMin: 3,
};

export type FzStatus = 'bereit' | 'ausrueckend' | 'anfahrt' | 'vorOrt' | 'rueckfahrt' | 'wiederherstellung';
export const STATUS_TEXT: Record<FzStatus, string> = {
  bereit: 'Einsatzbereit',
  ausrueckend: 'Rückt aus',
  anfahrt: 'Anfahrt',
  vorOrt: 'Am Einsatzort',
  rueckfahrt: 'Rückfahrt',
  wiederherstellung: 'Wiederherstellung',
};

export type AufgabeTyp =
  | 'innenangriff'
  | 'aussenangriff'
  | 'wasserversorgung'
  | 'menschenrettung'
  | 'technisch'
  | 'auspumpen'
  | 'absicherung'
  | 'bereitstellung';

export const AUFGABE_TEXT: Record<AufgabeTyp, string> = {
  innenangriff: 'Innenangriff (Atemschutz)',
  aussenangriff: 'Außenangriff',
  wasserversorgung: 'Wasserversorgung',
  menschenrettung: 'Menschenrettung',
  technisch: 'Technische Hilfeleistung',
  auspumpen: 'Auspumpen',
  absicherung: 'Absicherung',
  bereitstellung: 'Bereitstellung',
};

export interface FahrzeugZustand {
  id: string;
  typ: string;
  name: string;
  stationId: string;
  /** gehört zur eigenen Feuerwehr (vom Spieler steuerbar) */
  eigen: boolean;
  status: FzStatus;
  besatzung: number;
  wasserL: number;
  atemschutzVoll: number;
  /** 0–100 */
  zustand: number;
  einsatzId?: string;
  abfahrt?: number;
  ankunft?: number;
  /** Fahrzeit (s) der Anfahrt – für die Rückfahrt */
  fahrzeitS?: number;
  bereitAb?: number;
  aufgabe?: AufgabeTyp;
  aufgabeSeit?: number;
  /** Verbrauch im laufenden Einsatz (für Wiederherstellung) */
  verbrauch: { wasserL: number; schlaeuche: boolean; atemschutz: number };
  /** Besatzung (Mitglieder-Nummern der eigenen Wache) – ab M4 */
  crew?: Sitz[];
  /** Zeitpunkt, ab dem die Mindestbesatzung an Bord war */
  mindestSeit?: number;
  /** Spieler hat „Jetzt ausrücken“ gewählt */
  erzwungen?: boolean;
  /** laufender Atemschutzeinsatz (Trupp-Schlüssel, Ende der Flasche) */
  trupp?: { keys: string[]; bis: number };
  muedeGemeldet?: boolean;
  /** Mitglieder nach einem langen Einsatz (geringere Verfügbarkeit bis `bis`) */
  letzteCrew?: { nrs: number[]; bis: number };
}

export interface LageWahr {
  art: 'brand' | 'bma' | 'vu' | 'technisch' | 'pumpen';
  brandM2: number;
  brandMaxM2: number;
  /** Ausbreitungsrate (1/min) */
  brandRate: number;
  brandGeloescht: boolean;
  nachloeschenPmin: number;
  nachloeschenFortschritt: number;
  bmaTaeuschung: boolean;
  personenGefaehrdet: number;
  personenGerettet: number;
  /** Minuten nach Alarm, ab denen gefährdete Personen ernsthaft Schaden nehmen */
  personenKritischMin: number;
  personenVerletzt: number;
  eingeklemmt: number;
  befreiungPmin: number;
  befreiungFortschritt: number;
  technikPmin: number;
  technikFortschritt: number;
  technikBenoetigt: Faehigkeit[];
  wasserM3: number;
  absicherungNoetig: boolean;
  abgesichert: boolean;
  absicherungVersaeumt: boolean;
  /** Löschwasser: Hydrant in der Nähe? sonst offene Entnahmestelle */
  hydrant: boolean;
  wasserversorgungAb?: number;
  schaden: number;
  wasserVerbrauchtL: number;
  /** zuletzt gemeldete Brandfläche (für Ausbreitungsmeldungen) */
  gemeldetM2: number;
  /** Änderung der Brandfläche in der letzten Minute (m²/min; > 0 = Brand wächst) */
  brandTrend: number;
  /** Schaden, der nach dem Eintreffen entstanden ist (Bewertungsgrundlage) */
  schadenNachEintreffen: number;
}

/** Alarmierung einer Wache: wer wann im Feuerwehrhaus eintrifft (aus crew/mannschaft.ts) */
export interface Alarmierung {
  name: string;
  t0: number;
  ankunft: Ankunft[];
  /** Zeitpunkt des ersten Ausrückens */
  ausgerueckt?: number;
  lwzGemeldet?: boolean;
}

/** Rettungsdienst bzw. Polizei (NPC, nur Ankunftszeit) */
export interface NpcEinheit {
  name: string;
  ab: number;
  an: number;
  gemeldet?: boolean;
}

export interface Lagemeldung {
  t: number;
  text: string;
  wichtig?: boolean;
}

export interface Einsatz {
  id: string;
  ereignis: Ereignis;
  ort: [number, number];
  zustaendig: boolean;
  start: number;
  erstesEintreffen?: number;
  erkundungFertig?: number;
  unterKontrolle?: number;
  ende?: number;
  phase: 'anfahrt' | 'erkundung' | 'massnahmen' | 'abschluss' | 'beendet';
  lage: LageWahr;
  bekannt: { lage: boolean };
  meldungen: Lagemeldung[];
  fahrzeuge: string[];
  letzterSchritt: number;
  /** aktuelle Alarmstufe (Start: Stichwort, durch Nachalarmierung erhöhbar) */
  alarmstufe: number;
  alarmierungen: Record<string, Alarmierung>;
  /** Atemschutzträger an der Einsatzstelle: Schlüssel Wache:Nr → verbrauchte Flaschen, Erholung bis */
  atemschutz: Record<string, { flaschen: number; freiAb: number }>;
  /** Momentaufnahme Atemschutz-Sammelplatz (jede Minute aktualisiert) */
  asLage: { frisch: number; flaschen: number; trupps: number };
  npc: { rettung?: NpcEinheit; polizei?: NpcEinheit };
  /** Wachen ohne Ausrückmeldung, für die die LWZ eine Ersatzfeuerwehr alarmieren muss (UI arbeitet ab) */
  lwzOffen: string[];
  /** Ausfälle der eigenen Feuerwehr (für die Bewertung) */
  eigenerAusfall?: boolean;
  freigabeGemeldet?: boolean;
  /** letzter Hinweis „Kräfte reichen nicht“ */
  kraefteHinweis?: number;
  /** wartet auf Spieler (neue Lageinformation) */
  neueInfo: boolean;
}

const r = (e: Ereignis, k: number) => uniform(strKey(e.id), 0x4c616765, k);
const zw = (u: number, a: number, b: number) => a + u * (b - a);

/** Echte Lage zum Ereignis (deterministisch). Abweichungen von der Meldung sind gewollt. */
export function erzeugeLage(e: Ereignis): LageWahr {
  const sw = STICHWORT_BY_ID.get(e.stichwort)!;
  const L: LageWahr = {
    art: 'technisch', brandM2: 0, brandMaxM2: 0, brandRate: 0, brandGeloescht: false, nachloeschenPmin: 0, nachloeschenFortschritt: 0,
    bmaTaeuschung: false, personenGefaehrdet: 0, personenGerettet: 0, personenKritischMin: 60, personenVerletzt: 0,
    eingeklemmt: 0, befreiungPmin: 0, befreiungFortschritt: 0, technikPmin: 0, technikFortschritt: 0, technikBenoetigt: [],
    wasserM3: 0, absicherungNoetig: false, abgesichert: false, absicherungVersaeumt: false, hydrant: r(e, 1) < 0.7,
    schaden: 0, wasserVerbrauchtL: 0, gemeldetM2: 0, brandTrend: 0, schadenNachEintreffen: 0,
  };
  const brand = (m2: number, max: number, rate: number, nachPmin: number) => {
    L.art = 'brand';
    L.brandM2 = m2;
    L.brandMaxM2 = max;
    L.brandRate = rate;
    L.nachloeschenPmin = nachPmin;
  };
  switch (sw.id) {
    case 'B-BMA':
      L.art = 'bma';
      L.bmaTaeuschung = r(e, 2) < WERTE.bmaOhneBrand;
      if (!L.bmaTaeuschung) brand(zw(r(e, 3), 1, 4), 40, 0.06, 40);
      L.technikPmin = 10; // Anlage zurückstellen, Kontrolle
      if (!L.bmaTaeuschung) L.art = 'brand';
      break;
    case 'B-KAMIN':
      brand(0, 0, 0, 0);
      L.art = 'technisch';
      L.technikPmin = zw(r(e, 2), 40, 90); // Kontrolle, Rauchfangkehrer, Nachkontrolle
      if (r(e, 3) < 0.12) brand(zw(r(e, 4), 3, 10), 120, 0.07, 180); // Übergriff auf Dachstuhl (geschätzt 12 %)
      break;
    case 'B-KUECHE':
      if (r(e, 2) < 0.2) { L.art = 'technisch'; L.technikPmin = 20; } // bereits gelöscht, Belüften (geschätzt 20 %)
      else brand(zw(r(e, 3), 2, 8), 60, 0.09, 60);
      if (r(e, 4) < 0.15) L.personenGefaehrdet = 1;
      L.personenKritischMin = zw(r(e, 5), 25, 40);
      break;
    case 'B-WOHNHAUS':
      if (r(e, 2) < 0.25) brand(zw(r(e, 3), 3, 10), 80, 0.08, 90); // stellt sich als kleiner heraus
      else brand(zw(r(e, 3), 15, 45), zw(r(e, 4), 150, 260), 0.07, 720);
      L.personenGefaehrdet = r(e, 5) < 0.3 ? 1 + Math.floor(r(e, 6) * 2) : 0;
      L.personenKritischMin = zw(r(e, 7), 24, 40);
      break;
    case 'B-LANDW':
      brand(zw(r(e, 2), 30, 80), zw(r(e, 3), 300, 600), 0.06, 1500);
      L.hydrant = r(e, 1) < 0.35;
      if (r(e, 4) < 0.3) { L.technikPmin = 60; L.technikBenoetigt = []; } // Tiere aus dem Stall
      break;
    case 'B-GEWERBE':
      brand(zw(r(e, 2), 10, 40), zw(r(e, 3), 150, 400), 0.06, 900);
      break;
    case 'B-FAHRZEUG':
      brand(zw(r(e, 2), 4, 10), 15, 0.12, 30);
      L.absicherungNoetig = true;
      break;
    case 'B-KLEIN':
      brand(zw(r(e, 2), 1, 5), 20, 0.08, 20);
      break;
    case 'B-FLUR':
      // meist kleine Flurbrände (Böschung, Wiese), ca. 15 % größere Ausdehnung – geschätzt
      if (r(e, 4) < 0.15) brand(zw(r(e, 2), 300, 800), zw(r(e, 3), 1500, 4000), 0.05, 360);
      else brand(zw(r(e, 2), 20, 150), zw(r(e, 3), 300, 900), 0.05, 120);
      L.hydrant = false;
      break;
    case 'T-VU-P':
      L.art = 'vu';
      L.absicherungNoetig = true;
      L.eingeklemmt = r(e, 2) < 0.06 ? 0 : r(e, 3) < 0.2 ? 2 : 1; // „bereits befreit“ bzw. zwei Personen – geschätzt
      L.befreiungPmin = L.eingeklemmt * zw(r(e, 4), 45, 90);
      L.personenKritischMin = 60;
      L.technikPmin = zw(r(e, 5), 20, 40); // Bindemittel, Fahrbahn räumen
      L.technikBenoetigt = ['oelwehr'];
      break;
    case 'T-VU':
    case 'T-BERGUNG':
      L.art = 'technisch';
      L.absicherungNoetig = true;
      L.technikPmin = zw(r(e, 2), 30, 80);
      L.technikBenoetigt = r(e, 3) < 0.3 ? ['seilwinde'] : ['oelwehr'];
      break;
    case 'T-STURM':
    case 'T-BAUM':
    case 'T-SCHNEE':
      L.art = 'technisch';
      L.absicherungNoetig = r(e, 2) < 0.7;
      L.technikPmin = zw(r(e, 3), 30, 100) * (r(e, 4) < 0.2 ? 2 : 1); // mehrere Bäume
      L.technikBenoetigt = ['motorsaege'];
      break;
    case 'T-WASSER-EIN':
    case 'T-HOCHWASSER':
      L.art = 'pumpen';
      L.wasserM3 = zw(r(e, 2), 5, 60) * (sw.id === 'T-HOCHWASSER' ? 4 : 1);
      L.technikPmin = 15;
      break;
    case 'S-OEL':
    case 'S-STOFF':
      L.art = 'technisch';
      L.absicherungNoetig = sw.id === 'S-OEL';
      L.technikPmin = zw(r(e, 2), 30, 90);
      L.technikBenoetigt = sw.id === 'S-STOFF' ? ['schadstoff', 'atemschutz'] : ['oelwehr'];
      break;
    default:
      L.art = 'technisch';
      L.technikPmin = zw(r(e, 2), 20, 90);
      if (sw.id === 'T-NUTZWASSER') L.technikBenoetigt = ['tank'];
      if (sw.id === 'T-PERSON' || sw.id === 'T-TUER') L.personenKritischMin = 40;
  }
  return L;
}

export function starteEinsatz(e: Ereignis, ort: [number, number], zustaendig: boolean, t: number): Einsatz {
  const sw = STICHWORT_BY_ID.get(e.stichwort)!;
  return {
    id: e.id,
    ereignis: e,
    ort,
    zustaendig,
    start: t,
    phase: 'anfahrt',
    lage: erzeugeLage(e),
    bekannt: { lage: false },
    meldungen: [{ t, text: `Alarmierung: ${sw.name} – „${e.meldung}“`, wichtig: true }],
    fahrzeuge: [],
    letzterSchritt: t,
    neueInfo: false,
    alarmstufe: e.alarmstufe,
    alarmierungen: {},
    atemschutz: {},
    asLage: { frisch: 0, flaschen: 0, trupps: 0 },
    npc: {},
    lwzOffen: [],
  };
}

/** Einsätze aus M3-Spielständen um M4-Felder ergänzen */
export function migriereEinsatz(e: Einsatz): Einsatz {
  e.alarmstufe ??= e.ereignis.alarmstufe;
  e.alarmierungen ??= {};
  e.atemschutz ??= {};
  e.asLage ??= { frisch: 0, flaschen: 0, trupps: 0 };
  e.npc ??= {};
  e.lwzOffen ??= [];
  return e;
}

/**
 * Rettungsdienst/Polizei je Stichwort – Annahme, wann die LWZ sie parallel alarmiert (keine Quelle; geschätzt).
 * Später erkannte Personen fordern den Rettungsdienst nach (siehe Lageerkundung).
 */
export const NPC_ALARM: Record<string, { rettung?: boolean; polizei?: boolean }> = {
  'T-VU-P': { rettung: true, polizei: true },
  'T-VU': { polizei: true },
  'T-BERGUNG': { polizei: true },
  'B-WOHNHAUS': { rettung: true, polizei: true },
  'B-KUECHE': { rettung: true },
  'B-GEWERBE': { rettung: true, polizei: true },
  'B-LANDW': { polizei: true },
  'B-FAHRZEUG': { polizei: true },
  'T-PERSON': { rettung: true },
  'T-TUER': { rettung: true, polizei: true },
  'S-STOFF': { rettung: true, polizei: true },
};

/** Wache alarmieren: Eintreffen der Mannschaft im Feuerwehrhaus festlegen (einmal je Wache und Einsatz) */
export function alarmiereWache(e: Einsatz, stationId: string, name: string, t: number, ankunft: Ankunft[]) {
  if (e.alarmierungen[stationId]) return;
  e.alarmierungen[stationId] = { name, t0: t, ankunft };
}

/**
 * Ausrücken: `ausrueckMinuten` = feste Ausrückzeit (Tests, Fahrzeuge ohne Mannschaftsmodell) oder null →
 * das Fahrzeug wartet im Feuerwehrhaus auf Besatzung (Alarmierung der Wache muss vorliegen).
 */
export function ausruecken(e: Einsatz, f: FahrzeugZustand, t: number, ausrueckMinuten: number | null, fahrzeitS: number) {
  f.status = 'ausrueckend';
  f.einsatzId = e.id;
  f.fahrzeitS = fahrzeitS;
  f.aufgabe = undefined;
  f.trupp = undefined;
  f.muedeGemeldet = false;
  f.erzwungen = false;
  f.mindestSeit = undefined;
  f.verbrauch = { wasserL: 0, schlaeuche: false, atemschutz: 0 };
  if (ausrueckMinuten === null) {
    f.abfahrt = undefined;
    f.ankunft = undefined;
    f.crew = [];
    f.besatzung = 0;
  } else {
    f.abfahrt = t + ausrueckMinuten * MIN;
    f.ankunft = f.abfahrt + fahrzeitS * 1000;
    f.besatzung = TYP_BY_ID.get(f.typ)?.besatzung ?? f.besatzung;
    f.crew = undefined;
  }
  if (!e.fahrzeuge.includes(f.id)) e.fahrzeuge.push(f.id);
}

/** Spieler: Fahrzeug sofort mit der vorhandenen Besatzung ausrücken lassen (mind. 2 inkl. Fahrer:in) */
export function jetztAusruecken(f: FahrzeugZustand): string | null {
  if (f.status !== 'ausrueckend' || f.abfahrt !== undefined) return 'Fahrzeug wartet nicht auf Besatzung';
  if ((f.crew?.length ?? 0) < 2) return 'Noch keine Besatzung (mind. 2) im Feuerwehrhaus';
  f.erzwungen = true;
  return null;
}

/** Einzelnes Fahrzeug aus dem Einsatz entlassen (Ablöse, nicht mehr benötigt) */
export function entlasse(e: Einsatz, f: FahrzeugZustand, t: number): string | null {
  if (f.einsatzId !== e.id) return 'nicht in diesem Einsatz';
  if (f.status === 'ausrueckend' && f.abfahrt === undefined) {
    freigeben(f, t);
    e.meldungen.push({ t, text: `${f.name}: Alarmierung zurückgenommen.` });
    return null;
  }
  if (f.status !== 'vorOrt') return 'nur am Einsatzort möglich';
  rueckfahrt(f, t);
  e.meldungen.push({ t, text: `${f.name} rückt ein.` });
  return null;
}

/** Fahrzeug wieder einsatzbereit: Besatzung geht heim; nach langem Einsatz bleibt sie eine Zeit lang erschöpft */
function freigeben(f: FahrzeugZustand, t: number) {
  f.status = 'bereit';
  f.einsatzId = undefined;
  f.aufgabe = undefined;
  f.trupp = undefined;
  f.abfahrt = undefined;
  f.ankunft = undefined;
  f.erzwungen = false;
  f.mindestSeit = undefined;
  f.crew = undefined;
  const ty = TYP_BY_ID.get(f.typ);
  if (ty) f.besatzung = ty.besatzung;
  void t;
}

function rueckfahrt(f: FahrzeugZustand, t: number) {
  const zurueckS =
    f.status === 'ausrueckend' ? 0 : f.status === 'anfahrt' && f.abfahrt !== undefined ? Math.max(0, (t - f.abfahrt) / 1000) : (f.fahrzeitS ?? 600);
  if (f.status === 'vorOrt' && f.ankunft !== undefined && f.crew?.length && (t - f.ankunft) / MIN >= ERSCHOEPFUNG.langMin)
    f.letzteCrew = { nrs: f.crew.map((c) => c.nr), bis: t + ERSCHOEPFUNG.nachwirkungStunden * 60 * MIN };
  f.status = 'rueckfahrt';
  f.ankunft = t + Math.max(60, zurueckS * 1.3) * 1000;
  f.aufgabe = undefined;
  f.trupp = undefined;
}

const hat = (f: FahrzeugZustand, x: Faehigkeit) => TYP_BY_ID.get(f.typ)?.faehigkeiten.includes(x) ?? false;
const typ = (f: FahrzeugZustand) => TYP_BY_ID.get(f.typ)!;

/**
 * Atemschutz-Sammelplatz: Kann (noch) ein Trupp gebildet werden? Ein Fahrzeug mit laufendem Trupp darf
 * weitermachen. Grundlage ist die jede Minute aktualisierte Momentaufnahme `e.asLage`.
 */
function asGrund(f: FahrzeugZustand, e: Einsatz): string | null {
  if (f.trupp && f.trupp.bis > e.letzterSchritt) return null;
  const A = e.asLage;
  if (A.frisch < ATEMSCHUTZ.truppGroesse + ATEMSCHUTZ.sicherungstrupp) return 'zu wenig Atemschutzträger (Trupp + Sicherungstrupp)';
  if (A.flaschen < ATEMSCHUTZ.truppGroesse) return 'keine vollen Atemschutzflaschen';
  return null;
}

/** Wie viele weitere Atemschutztrupps können gebildet werden? (Sicherungstrupp bleibt frei) */
function freieTrupps(e: Einsatz): number {
  const A = e.asLage;
  return Math.max(0, Math.min(Math.floor((A.frisch - ATEMSCHUTZ.sicherungstrupp) / ATEMSCHUTZ.truppGroesse), Math.floor(A.flaschen / ATEMSCHUTZ.truppGroesse)));
}

/** Kann das Fahrzeug die Aufgabe übernehmen? (Grund, falls nicht) */
export function aufgabeMoeglich(f: FahrzeugZustand, a: AufgabeTyp, e: Einsatz): string | null {
  const L = e.lage;
  switch (a) {
    case 'innenangriff':
      if (!hat(f, 'atemschutz')) return 'kein Atemschutz';
      if (!hat(f, 'pumpe')) return 'keine Pumpe';
      if (f.besatzung < 3) return 'zu wenig Besatzung';
      return asGrund(f, e);
    case 'aussenangriff':
      return hat(f, 'pumpe') ? null : 'keine Pumpe';
    case 'wasserversorgung':
      return hat(f, 'pumpe') ? null : 'keine Pumpe';
    case 'menschenrettung':
      if (L.eingeklemmt > 0) return hat(f, 'hydraulik') ? null : 'kein hydraulisches Rettungsgerät';
      if (L.art === 'brand' || L.art === 'bma') return hat(f, 'atemschutz') ? asGrund(f, e) : 'kein Atemschutz';
      return null;
    case 'technisch':
      for (const b of L.technikBenoetigt) if (!hat(f, b)) return `benötigt ${b}`;
      return null;
    case 'auspumpen':
      return hat(f, 'tauchpumpe') || hat(f, 'pumpe') ? null : 'keine Pumpe';
    case 'absicherung':
      return null;
    case 'bereitstellung':
      return null;
  }
}

export function setzeAufgabe(e: Einsatz, f: FahrzeugZustand, a: AufgabeTyp, t: number): string | null {
  if (f.status !== 'vorOrt') return 'Fahrzeug nicht am Einsatzort';
  // Gleiche Aufgabe erneut zuweisen ändert nichts – sonst begänne Rettung/Wasserversorgung von vorn.
  if (f.aufgabe === a) return null;
  const grund = aufgabeMoeglich(f, a, e);
  if (grund) return grund;
  f.aufgabe = a;
  f.aufgabeSeit = t;
  if (a === 'innenangriff' || a === 'aussenangriff' || a === 'wasserversorgung') f.verbrauch.schlaeuche = true;
  return null;
}

/** Sinnvolle Standardaufgabe (für Nachbarfeuerwehren und als Vorschlag) */
export function standardAufgabe(e: Einsatz, f: FahrzeugZustand, alle: FahrzeugZustand[]): AufgabeTyp {
  const L = e.lage;
  const vorOrt = alle.filter((x) => x.status === 'vorOrt' && x.einsatzId === e.id && x.id !== f.id);
  const belegt = (a: AufgabeTyp) => vorOrt.some((x) => x.aufgabe === a);
  const offen = (cond: boolean, a: AufgabeTyp) => cond && !aufgabeMoeglich(f, a, e);
  if (offen(L.eingeklemmt > 0 && L.befreiungFortschritt < L.befreiungPmin, 'menschenrettung')) return 'menschenrettung';
  if (offen(L.personenGefaehrdet > L.personenGerettet, 'menschenrettung')) return 'menschenrettung';
  if (offen(L.absicherungNoetig && !L.abgesichert && !belegt('absicherung'), 'absicherung')) return 'absicherung';
  if (L.art === 'brand' && !L.brandGeloescht) {
    if (offen(!belegt('innenangriff') && L.brandM2 < 300, 'innenangriff')) return 'innenangriff';
    if (offen(L.wasserversorgungAb === undefined && !belegt('wasserversorgung') && !hat(f, 'tank'), 'wasserversorgung')) return 'wasserversorgung';
    if (offen(true, 'aussenangriff')) return 'aussenangriff';
  }
  if (offen(L.art === 'pumpen' && L.wasserM3 > 0, 'auspumpen')) return 'auspumpen';
  if (offen(L.technikFortschritt < L.technikPmin || (L.brandGeloescht && L.nachloeschenFortschritt < L.nachloeschenPmin), 'technisch')) return 'technisch';
  return 'bereitstellung';
}

/**
 * Aufgabenplanung für alle steuerbaren Fahrzeuge am Einsatzort: zuerst Hauptaufgaben an fähige Fahrzeuge
 * (Menschenrettung, Brand, Auspumpen, Technik), dann Absicherung an das am wenigsten spezialisierte Fahrzeug,
 * Rest unterstützt die Technik bzw. Bereitstellung. Liefert Fahrzeug-ID → Aufgabe.
 */
export function planeAufgaben(e: Einsatz, fahrzeuge: FahrzeugZustand[]): Map<string, AufgabeTyp> {
  const L = e.lage;
  const plan = new Map<string, AufgabeTyp>();
  const frei = () => fahrzeuge.filter((f) => !plan.has(f.id));
  const kann = (f: FahrzeugZustand, a: AufgabeTyp) => !aufgabeMoeglich(f, a, e);
  const spezial = (f: FahrzeugZustand) => typ(f).faehigkeiten.length;
  // Atemschutztrupps sind knapp: laufende Trupps zählen nicht, neue nur so viele, wie der Sammelplatz hergibt
  let trupps = freieTrupps(e);
  const brauchtAs = (a: AufgabeTyp) => a === 'innenangriff' || (a === 'menschenrettung' && (L.art === 'brand' || L.art === 'bma'));
  const vergib = (a: AufgabeTyp, n: number) => {
    const k = frei().filter((f) => kann(f, a)).sort((x, y) => Number(!!y.trupp) - Number(!!x.trupp) || y.besatzung - x.besatzung);
    for (const f of k.slice(0, n)) {
      if (brauchtAs(a) && !f.trupp) {
        if (trupps <= 0) continue;
        trupps--;
      }
      plan.set(f.id, a);
    }
  };
  if (L.eingeklemmt > 0 && L.befreiungFortschritt < L.befreiungPmin) vergib('menschenrettung', 2);
  if (L.personenGefaehrdet > L.personenGerettet + L.personenVerletzt) vergib('menschenrettung', 1);
  if (L.art === 'brand' && !L.brandGeloescht) {
    vergib('innenangriff', L.brandM2 > 80 ? 2 : 1);
    if (L.wasserversorgungAb === undefined) {
      const k = frei().filter((f) => kann(f, 'wasserversorgung')).sort((x, y) => Number(hat(x, 'tank')) - Number(hat(y, 'tank')));
      if (k[0]) plan.set(k[0].id, 'wasserversorgung');
    }
    vergib('aussenangriff', 3);
  }
  if (L.art === 'pumpen' && L.wasserM3 > 0) vergib('auspumpen', 3);
  const technikOffen = L.technikFortschritt < L.technikPmin || (L.brandGeloescht && L.nachloeschenFortschritt < L.nachloeschenPmin);
  if (technikOffen) vergib('technisch', 1);
  if (L.absicherungNoetig && !L.abgesichert) {
    const k = frei().sort((x, y) => spezial(x) - spezial(y));
    if (k[0]) plan.set(k[0].id, 'absicherung');
  }
  for (const f of frei()) plan.set(f.id, technikOffen && kann(f, 'technisch') ? 'technisch' : 'bereitstellung');
  return plan;
}

/** Fähigkeiten, die für die (bekannte) Lage fehlen – Grundlage der Nachalarmierung */
export function fehlendeFaehigkeiten(e: Einsatz, amOrtOderUnterwegs: FahrzeugZustand[]): Faehigkeit[] {
  if (!e.bekannt.lage) return [];
  const L = e.lage;
  const vorhanden = new Set(amOrtOderUnterwegs.flatMap((f) => typ(f).faehigkeiten));
  const noetig = new Set<Faehigkeit>(L.technikFortschritt < L.technikPmin ? L.technikBenoetigt : []);
  if (L.eingeklemmt > 0 && L.befreiungFortschritt < L.befreiungPmin) noetig.add('hydraulik');
  if (L.art === 'brand' && !L.brandGeloescht) {
    noetig.add('pumpe');
    if (L.personenGefaehrdet > L.personenGerettet + L.personenVerletzt || L.brandM2 > 20) {
      noetig.add('atemschutz');
      // Fähigkeit vorhanden, aber Träger/Flaschen erschöpft → trotzdem Atemschutz nachfordern
      const unterwegsAs = amOrtOderUnterwegs.some((f) => f.status !== 'vorOrt' && hat(f, 'atemschutz'));
      if (e.asLage.trupps === 0 && freieTrupps(e) === 0 && !unterwegsAs && amOrtOderUnterwegs.some((f) => f.status === 'vorOrt'))
        return [...new Set([...[...noetig].filter((x) => !vorhanden.has(x)), 'atemschutz' as Faehigkeit])];
    }
  }
  if (L.art === 'pumpen' && L.wasserM3 > 0 && !vorhanden.has('tauchpumpe') && !vorhanden.has('pumpe')) noetig.add('tauchpumpe');
  return [...noetig].filter((x) => !vorhanden.has(x));
}

function lageText(e: Einsatz): string[] {
  const L = e.lage;
  const t: string[] = [];
  if (L.art === 'bma' || (e.ereignis.stichwort === 'B-BMA' && L.bmaTaeuschung)) t.push('Brandmeldeanlage: kein Brand feststellbar (Täuschungsalarm). Anlage zurückstellen.');
  if (e.ereignis.stichwort === 'B-BMA' && !L.bmaTaeuschung) t.push(`Brandmeldeanlage: Brand bestätigt, ca. ${Math.round(L.brandM2)} m² betroffen.`);
  else if (L.art === 'brand') t.push(`Brand: ca. ${Math.round(L.brandM2)} m² betroffen, Ausbreitung ${L.brandRate > 0.075 ? 'rasch' : 'mäßig'}.`);
  if (e.ereignis.stichwort === 'B-KAMIN' && L.art !== 'brand') t.push('Rauchfangbrand, auf den Rauchfang begrenzt. Kontrolle der angrenzenden Räume, Rauchfangkehrer verständigen.');
  if (e.ereignis.stichwort === 'B-KUECHE' && L.art !== 'brand') t.push('Brand bereits durch Bewohner gelöscht. Belüften und kontrollieren.');
  if (L.personenGefaehrdet > 0) t.push(`${L.personenGefaehrdet} Person${L.personenGefaehrdet > 1 ? 'en' : ''} vermutlich noch im Gebäude!`);
  if (L.art === 'vu') t.push(L.eingeklemmt === 0 ? 'Keine Person mehr eingeklemmt – Lenker bereits beim Rettungsdienst.' : `${L.eingeklemmt} Person${L.eingeklemmt > 1 ? 'en' : ''} eingeklemmt, Rettungsdienst vor Ort.`);
  if (L.art === 'pumpen') t.push(`Ca. ${Math.round(L.wasserM3)} m³ Wasser abzupumpen.`);
  if (L.technikPmin > 0 && L.art === 'technisch' && e.ereignis.stichwort !== 'B-KAMIN') {
    const umfang = L.technikPmin > 70 ? 'größerer' : 'überschaubarer';
    t.push(`Technischer Einsatz, ${umfang} Aufwand${L.technikBenoetigt.length ? ` (benötigt: ${L.technikBenoetigt.join(', ')})` : ''}.`);
  }
  if (L.absicherungNoetig) t.push('Einsatzstelle im Straßenverkehr – Absicherung erforderlich.');
  if (L.art === 'brand' && !L.hydrant) t.push('Kein Hydrant in der Nähe – Wasserversorgung über offene Entnahmestelle.');
  return t;
}

export function erledigt(L: LageWahr): boolean {
  const brandOk = L.art !== 'brand' || (L.brandGeloescht && L.nachloeschenFortschritt >= L.nachloeschenPmin);
  const personenOk = L.personenGerettet + L.personenVerletzt >= L.personenGefaehrdet;
  const befreitOk = L.eingeklemmt === 0 || L.befreiungFortschritt >= L.befreiungPmin;
  const technikOk = L.technikFortschritt >= L.technikPmin;
  const pumpenOk = L.wasserM3 <= 0;
  return brandOk && personenOk && befreitOk && technikOk && pumpenOk;
}

/** Simulation bis `bis` (minutenweise). Liefert neue Lagemeldungen. */
export function schritt(e: Einsatz, fz: Map<string, FahrzeugZustand>, bis: number): Lagemeldung[] {
  const neu: Lagemeldung[] = [];
  const melde = (t: number, text: string, wichtig = false) => {
    const m = { t, text, wichtig };
    e.meldungen.push(m);
    neu.push(m);
    if (wichtig) e.neueInfo = true;
  };
  const L = e.lage;
  for (let t = e.letzterSchritt + MIN; t <= bis; t += MIN) {
    e.letzterSchritt = t;
    const liste = e.fahrzeuge.map((id) => fz.get(id)!).filter(Boolean);
    besetzen(e, liste, t, melde);
    // Bewegung
    for (const f of liste) {
      if (f.status === 'ausrueckend' && f.abfahrt !== undefined && t >= f.abfahrt) {
        f.status = 'anfahrt';
        const as = f.crew ? f.crew.filter((c) => c.as).length : 0;
        melde(t, `${f.name} ausgerückt (1:${f.besatzung - 1}${as ? `, ${as} AS` : ''}).`);
      }
      if (f.status === 'anfahrt' && f.ankunft !== undefined && t >= f.ankunft) {
        f.status = 'vorOrt';
        melde(t, `${f.name} am Einsatzort.`);
        if (!e.erstesEintreffen) {
          e.erstesEintreffen = t;
          e.erkundungFertig = t + WERTE.erkundungMin * MIN;
          e.phase = 'erkundung';
          melde(t, ersterEindruck(e), true);
        }
        if (!f.eigen || !e.zustaendig) f.aufgabe = standardAufgabe(e, f, liste);
      }
      if (f.status === 'rueckfahrt' && f.ankunft !== undefined && t >= f.ankunft) {
        f.status = 'wiederherstellung';
        const min =
          f.verbrauch.wasserL / WERTE.tankFuellenLmin + (f.verbrauch.schlaeuche ? WERTE.schlaeucheMin : 0) + (f.verbrauch.atemschutz > 0 ? WERTE.atemschutzWiederherstellenMin : 0) + 5;
        f.bereitAb = t + min * MIN;
      }
      if (f.status === 'wiederherstellung' && f.bereitAb !== undefined && t >= f.bereitAb) {
        const ty = typ(f);
        freigeben(f, t);
        f.wasserL = ty.wasserL;
        f.atemschutzVoll = ty.atemschutzGeraete;
        f.zustand = Math.max(0, f.zustand - 0.5);
      }
    }
    if (e.phase === 'beendet') continue;
    if (e.phase === 'erkundung' && e.erkundungFertig && t >= e.erkundungFertig) {
      e.phase = 'massnahmen';
      e.bekannt.lage = true;
      L.gemeldetM2 = L.brandM2;
      for (const s of lageText(e)) melde(t, `Lage: ${s}`, true);
    }
    npcMeldungen(e, t, melde);
    if (!e.erstesEintreffen) {
      // Vor Eintreffen entwickelt sich die Lage ungebremst
      wachse(L, 1);
      continue;
    }
    const vorOrt = liste.filter((f) => f.status === 'vorOrt');
    const mit = (a: AufgabeTyp) => vorOrt.filter((f) => f.aufgabe === a);
    atemschutzTakt(e, vorOrt, t, melde);
    const kraft = (f: FahrzeugZustand) => {
      const min = f.ankunft !== undefined ? (t - f.ankunft) / MIN : 0;
      if (min >= ERSCHOEPFUNG.hinweisMin && !f.muedeGemeldet) {
        f.muedeGemeldet = true;
        melde(t, `${f.name}: Mannschaft seit ${Math.round(min / 60)} h im Einsatz – Leistung lässt nach, Ablöse vorsehen.`, true);
      }
      return leistung(min);
    };
    // Wasserversorgung
    if (L.wasserversorgungAb === undefined && mit('wasserversorgung').length) {
      const seit = Math.min(...mit('wasserversorgung').map((f) => f.aufgabeSeit ?? t));
      const dauer = L.hydrant ? WERTE.wasserversorgungHydrantMin : WERTE.wasserversorgungOffenMin;
      if (t - seit >= dauer * MIN) {
        L.wasserversorgungAb = t;
        melde(t, 'Wasserversorgung hergestellt.');
      }
    }
    // Brandbekämpfung
    let loesch = 0;
    for (const f of [...mit('innenangriff'), ...mit('aussenangriff')]) {
      const ty = typ(f);
      const trupps = f.aufgabe === 'innenangriff' ? 1 : Math.max(1, Math.floor(f.besatzung / 3));
      let q = Math.min(ty.pumpeLmin, trupps * WERTE.rohrLmin * (f.aufgabe === 'innenangriff' ? 1 : 1.5));
      if (L.wasserversorgungAb === undefined) {
        q = Math.min(q, f.wasserL);
        f.wasserL -= q;
        f.verbrauch.wasserL += q;
        if (f.wasserL <= 0 && q > 0) melde(t, `${f.name}: Tank leer!`, true);
      }
      L.wasserVerbrauchtL += q;
      loesch += q * (f.aufgabe === 'innenangriff' ? 1.6 : 1); // Innenangriff wirkt gezielter (geschätzt)
    }
    if (L.art === 'brand' && !L.brandGeloescht) {
      const vorher = L.brandM2;
      const schadenVorher = L.schaden;
      wachse(L, 1);
      L.schadenNachEintreffen += L.schaden - schadenVorher;
      L.brandM2 = Math.max(0, L.brandM2 - loesch / WERTE.loeschLiterProM2);
      L.brandTrend = L.brandM2 - vorher;
      if (L.brandM2 < 0.5) {
        L.brandM2 = 0;
        L.brandGeloescht = true;
        melde(t, 'Brand aus. Nachlöscharbeiten und Kontrolle (Wärmebildkamera).', true);
      } else if (e.bekannt.lage && L.brandM2 > Math.max(10, L.gemeldetM2 * 1.5)) {
        L.gemeldetM2 = L.brandM2;
        melde(t, `Brand breitet sich aus: ca. ${Math.round(L.brandM2)} m². Löschkräfte reichen nicht – weitere Rohre/Nachalarmierung prüfen.`, true);
      }
    }
    // Menschenrettung
    if (L.eingeklemmt > 0 && L.befreiungFortschritt < L.befreiungPmin) {
      for (const f of mit('menschenrettung')) L.befreiungFortschritt += Math.min(f.besatzung, WERTE.rettungsTrupp) * kraft(f);
      if (L.befreiungFortschritt >= L.befreiungPmin) {
        L.personenGerettet += L.eingeklemmt;
        melde(t, `Person${L.eingeklemmt > 1 ? 'en' : ''} befreit – ${uebergabe(e, t)}.`, true);
      }
    } else if (L.personenGefaehrdet > L.personenGerettet + L.personenVerletzt) {
      const trupps = mit('menschenrettung').length;
      if (trupps > 0) {
        const seit = Math.min(...mit('menschenrettung').map((f) => f.aufgabeSeit ?? t));
        const rettbar = Math.floor((t - seit) / MIN / WERTE.rettungMinProPerson) * trupps;
        while (L.personenGerettet + L.personenVerletzt < Math.min(L.personenGefaehrdet, rettbar)) {
          const spaet = t - e.start > L.personenKritischMin * MIN;
          if (spaet) L.personenVerletzt++;
          else L.personenGerettet++;
          melde(t, `Person gerettet${spaet ? ' (mit Verletzungen)' : ''} – ${uebergabe(e, t)}.`, true);
        }
      }
    }
    // Technik / Nachlöschen
    const technik = mit('technisch');
    const trupp = (f: FahrzeugZustand) => Math.min(f.besatzung, WERTE.truppGroesse) * kraft(f);
    if (L.brandGeloescht && L.nachloeschenFortschritt < L.nachloeschenPmin)
      for (const f of [...technik, ...mit('aussenangriff'), ...mit('innenangriff')]) L.nachloeschenFortschritt += trupp(f);
    else if (L.technikFortschritt < L.technikPmin) {
      // Verkehrsunfall: Bergung erst nach Unfallaufnahme durch die Polizei (Befreiung von Personen geht immer vor)
      const P = e.npc.polizei;
      const gesperrt = istVU(e) && P !== undefined && t < P.an + WERTE.unfallaufnahmeMin * MIN;
      if (gesperrt && technik.length && !e.freigabeGemeldet && P!.an > t) {
        e.freigabeGemeldet = true;
        melde(t, 'Bergung erst nach Unfallaufnahme durch die Polizei – Fahrzeuge bis dahin nicht verändern.', true);
      }
      if (!gesperrt) for (const f of technik) L.technikFortschritt += trupp(f);
      if (L.technikFortschritt >= L.technikPmin) melde(t, 'Technische Arbeiten abgeschlossen.');
    }
    // Auspumpen
    if (L.wasserM3 > 0) {
      for (const f of mit('auspumpen')) L.wasserM3 -= (hat(f, 'tauchpumpe') ? WERTE.tauchpumpeM3Min : WERTE.tsAuspumpenM3Min) * kraft(f);
      if (L.wasserM3 <= 0) { L.wasserM3 = 0; melde(t, 'Auspumparbeiten abgeschlossen.'); }
    }
    // Absicherung
    if (L.absicherungNoetig && !L.abgesichert) {
      if (mit('absicherung').length) { L.abgesichert = true; melde(t, 'Einsatzstelle abgesichert.'); }
      else if (!L.absicherungVersaeumt && t - e.erstesEintreffen > WERTE.absicherungFrist * MIN) {
        L.absicherungVersaeumt = true;
        melde(t, 'Achtung: Einsatzstelle nicht abgesichert – Gefahr durch Verkehr!', true);
      }
    }
    // Reichen die Kräfte? (höchstens stündlich melden)
    if (e.bekannt.lage && e.phase === 'massnahmen' && (t - e.start) % (15 * MIN) === 0 && (e.kraefteHinweis === undefined || t - e.kraefteHinweis >= 60 * MIN)) {
      const r = restdauerMin(e, vorOrt, t);
      if (r > 120 && Number.isFinite(r)) {
        e.kraefteHinweis = t;
        melde(t, `Mit den eingesetzten Kräften dauern die Arbeiten noch ca. ${Math.round(r / 60)} h – weitere Kräfte nachalarmieren bzw. Ablöse vorsehen.`, true);
      }
    }
    // Gefährdete Personen ohne Rettung
    if (L.personenGefaehrdet > L.personenGerettet + L.personenVerletzt && t - e.start === Math.round(L.personenKritischMin) * MIN)
      melde(t, 'Zeitkritisch: Personenrettung hat höchste Priorität!', true);
    if (e.phase !== 'abschluss' && erledigt(L)) {
      e.phase = 'abschluss';
      e.unterKontrolle = t;
      melde(t, 'Alle Aufgaben erledigt – Einsatz kann beendet werden („Einsatz beenden“).', true);
    }
  }
  return neu;
}

type Melde = (t: number, text: string, wichtig?: boolean) => void;

/**
 * Geschätzte Restdauer (min) der offenen Arbeiten mit den aktuell eingesetzten Kräften (ohne Brandbekämpfung,
 * deren Verlauf der Brandtrend zeigt). Infinity = Arbeit offen, aber niemand daran.
 */
export function restdauerMin(e: Einsatz, vorOrt: FahrzeugZustand[], t: number): number {
  const L = e.lage;
  const mit = (a: AufgabeTyp) => vorOrt.filter((f) => f.aufgabe === a);
  const kraft = (f: FahrzeugZustand) => leistung(f.ankunft !== undefined ? (t - f.ankunft) / MIN : 0);
  const trupp = (f: FahrzeugZustand) => Math.min(f.besatzung, WERTE.truppGroesse) * kraft(f);
  const rest = (offen: number, rate: number) => (offen <= 0 ? 0 : rate > 0 ? offen / rate : Infinity);
  let m = 0;
  if (L.wasserM3 > 0)
    m = Math.max(m, rest(L.wasserM3, mit('auspumpen').reduce((s, f) => s + (hat(f, 'tauchpumpe') ? WERTE.tauchpumpeM3Min : WERTE.tsAuspumpenM3Min) * kraft(f), 0)));
  if (L.brandGeloescht && L.nachloeschenFortschritt < L.nachloeschenPmin)
    m = Math.max(m, rest(L.nachloeschenPmin - L.nachloeschenFortschritt, [...mit('technisch'), ...mit('aussenangriff'), ...mit('innenangriff')].reduce((s, f) => s + trupp(f), 0)));
  else if (L.technikFortschritt < L.technikPmin) m = Math.max(m, rest(L.technikPmin - L.technikFortschritt, mit('technisch').reduce((s, f) => s + trupp(f), 0)));
  if (L.eingeklemmt > 0 && L.befreiungFortschritt < L.befreiungPmin)
    m = Math.max(m, rest(L.befreiungPmin - L.befreiungFortschritt, mit('menschenrettung').reduce((s, f) => s + Math.min(f.besatzung, WERTE.rettungsTrupp) * kraft(f), 0)));
  return m;
}

/**
 * Mannschaft im Feuerwehrhaus auf wartende Fahrzeuge verteilen und Ausrückregel prüfen (je Wache).
 * Ohne Ausrückmeldung nach AUSRUECKEN.lwzMin trägt sich die Wache in `e.lwzOffen` ein (LWZ alarmiert Ersatz).
 */
function besetzen(e: Einsatz, liste: FahrzeugZustand[], t: number, melde: Melde) {
  for (const [sid, a] of Object.entries(e.alarmierungen)) {
    const minSeit = (t - a.t0) / MIN;
    const eigeneWache = liste.filter((f) => f.stationId === sid);
    const wartend = eigeneWache.filter((f) => f.status === 'ausrueckend' && f.abfahrt === undefined && f.einsatzId === e.id);
    if (wartend.length) {
      const vergeben = new Set(eigeneWache.flatMap((f) => (f.einsatzId === e.id ? (f.crew ?? []).map((c) => c.nr) : [])));
      const pool = a.ankunft.filter((x) => x.min <= minSeit && !vergeben.has(x.nr));
      for (const f of wartend) {
        const ty = typ(f);
        f.crew ??= [];
        while (f.crew.length < ty.besatzung) {
          const i = naechsterSitz(pool, f.crew, ty.atemschutzGeraete > 0, minSeit);
          if (i < 0) break;
          const [x] = pool.splice(i, 1);
          f.crew.push({ nr: x!.nr, as: x!.as, ma: x!.ma, fk: x!.fk });
        }
        f.besatzung = f.crew.length;
        const mindest = mindestBesatzung(f.typ);
        if (f.mindestSeit === undefined && f.crew.length >= mindest) f.mindestSeit = t;
        const seitMindest = f.mindestSeit !== undefined ? (t - f.mindestSeit) / MIN : undefined;
        if (ausrueckBereit(f.crew, ty.besatzung, mindest, seitMindest, minSeit, !!f.erzwungen)) {
          f.abfahrt = t;
          f.ankunft = t + (f.fahrzeitS ?? 0) * 1000;
          a.ausgerueckt ??= t;
        } else if (minSeit >= AUSRUECKEN.aufgebenMin) {
          // nach 20 min ohne ausreichende Besatzung: Fahrzeug bleibt, Mitglieder stehen als Reserve im Haus
          melde(t, `${f.name}: keine ausreichende Besatzung (${f.crew.length}) – bleibt im Feuerwehrhaus.`, f.eigen);
          freigeben(f, t);
        }
      }
    }
    if (a.ausgerueckt === undefined && !a.lwzGemeldet && minSeit >= AUSRUECKEN.lwzMin) {
      a.lwzGemeldet = true;
      e.lwzOffen.push(sid);
      const eigen = eigeneWache.some((f) => f.eigen);
      if (eigen) e.eigenerAusfall = true;
      melde(t, `LWZ: Keine Ausrückmeldung von ${a.name} – nächste Feuerwehr wird alarmiert.`, true);
    }
  }
}

/** Atemschutz-Sammelplatz: Trupps bilden, Flaschen tauschen, Erholung; Momentaufnahme für Planer/UI */
function atemschutzTakt(e: Einsatz, vorOrt: FahrzeugZustand[], t: number, melde: Melde) {
  const key = (f: FahrzeugZustand, c: Sitz) => `${f.stationId}:${c.nr}`;
  const traeger = vorOrt.flatMap((f) => (f.crew ?? []).filter((c) => c.as).map((c) => key(f, c)));
  const imEinsatz = new Set(vorOrt.flatMap((f) => (f.trupp && f.trupp.bis > t ? f.trupp.keys : [])));
  // Fahrzeuge ohne Mannschaftsmodell (alte Spielstände/Tests): Besatzung mit Atemschutz als Träger zählen
  for (const f of vorOrt)
    if (!f.crew && hat(f, 'atemschutz')) for (let i = 0; i < Math.min(f.besatzung, 4); i++) traeger.push(`${f.id}#${i}`);
  // Trupps, deren Flasche leer ist: Erholung beginnt
  for (const f of vorOrt)
    if (f.trupp && f.trupp.bis <= t) {
      for (const k of f.trupp.keys) {
        const st = (e.atemschutz[k] ??= { flaschen: 0, freiAb: 0 });
        st.freiAb = f.trupp.bis + ATEMSCHUTZ.erholungMin * MIN;
      }
      f.trupp = undefined;
    }
  const frisch = () =>
    traeger.filter((k) => {
      const st = e.atemschutz[k];
      return !imEinsatz.has(k) && (!st || (st.flaschen < ATEMSCHUTZ.flaschenMax && st.freiAb <= t));
    });
  const flaschen = () => vorOrt.reduce((s, f) => s + f.atemschutzVoll, 0);
  const brauchtTrupp = (f: FahrzeugZustand) =>
    f.aufgabe === 'innenangriff' || (f.aufgabe === 'menschenrettung' && (e.lage.art === 'brand' || e.lage.art === 'bma'));
  for (const f of vorOrt) {
    if (!brauchtTrupp(f) || f.trupp) continue;
    const fr = frisch();
    if (fr.length >= ATEMSCHUTZ.truppGroesse + ATEMSCHUTZ.sicherungstrupp && flaschen() >= ATEMSCHUTZ.truppGroesse) {
      const keys = fr.slice(0, ATEMSCHUTZ.truppGroesse);
      for (const k of keys) {
        const st = (e.atemschutz[k] ??= { flaschen: 0, freiAb: 0 });
        st.flaschen++;
        imEinsatz.add(k);
      }
      // Flaschen vom eigenen Fahrzeug, sonst vom Fahrzeug mit den meisten vollen Geräten
      for (let n = 0; n < ATEMSCHUTZ.truppGroesse; n++) {
        const quelle = f.atemschutzVoll > 0 ? f : vorOrt.reduce((b, x) => (x.atemschutzVoll > b.atemschutzVoll ? x : b));
        quelle.atemschutzVoll--;
        quelle.verbrauch.atemschutz++;
      }
      f.trupp = { keys, bis: t + WERTE.atemschutzMin * MIN };
    } else {
      const grund = fr.length < ATEMSCHUTZ.truppGroesse + ATEMSCHUTZ.sicherungstrupp ? 'kein einsatzbereiter Atemschutztrupp (inkl. Sicherungstrupp)' : 'keine vollen Atemschutzflaschen';
      melde(t, `${f.name}: ${grund} – ${f.aufgabe === 'innenangriff' ? 'Innenangriff' : 'Personensuche'} eingestellt. Atemschutz nachfordern.`, true);
      f.aufgabe = hat(f, 'pumpe') && e.lage.art === 'brand' && !e.lage.brandGeloescht ? 'aussenangriff' : 'bereitstellung';
      f.aufgabeSeit = t;
    }
  }
  const fr = frisch().length;
  const trupps = vorOrt.filter((f) => f.trupp && f.trupp.bis > t).length;
  e.asLage = { frisch: fr, flaschen: flaschen(), trupps };
}

const istVU = (e: Einsatz) => e.ereignis.stichwort === 'T-VU' || e.ereignis.stichwort === 'T-VU-P';

function npcMeldungen(e: Einsatz, t: number, melde: Melde) {
  const R = e.npc.rettung, P = e.npc.polizei;
  if (R && !R.gemeldet && t >= R.an) {
    R.gemeldet = true;
    melde(t, `Rettungsdienst (${R.name}) am Einsatzort.`);
  }
  if (P && !P.gemeldet && t >= P.an) {
    P.gemeldet = true;
    melde(t, `Polizei (${P.name}) am Einsatzort${istVU(e) ? ' – Unfallaufnahme läuft' : ''}.`);
  }
  if (P && istVU(e) && e.freigabeGemeldet && t === P.an + WERTE.unfallaufnahmeMin * MIN)
    melde(t, 'Polizei: Unfallaufnahme abgeschlossen – Bergung freigegeben.', true);
}

function uebergabe(e: Einsatz, t: number): string {
  const R = e.npc.rettung;
  if (R && t >= R.an) return 'an den Rettungsdienst übergeben';
  return 'Erstversorgung durch die Feuerwehr bis zum Eintreffen des Rettungsdienstes';
}

function wachse(L: LageWahr, min: number) {
  if (L.art !== 'brand' || L.brandGeloescht) return;
  const g = L.brandM2;
  L.brandM2 = Math.min(L.brandMaxM2, g + L.brandRate * g * (1 - g / L.brandMaxM2) * min);
  L.schaden += (L.brandM2 / Math.max(1, L.brandMaxM2)) * min;
}

function ersterEindruck(e: Einsatz): string {
  const L = e.lage;
  switch (L.art) {
    case 'brand':
      return L.brandM2 > 60 ? 'Erster Eindruck: starke Rauchentwicklung, Flammen sichtbar. Erkundung läuft.' : 'Erster Eindruck: Rauch sichtbar. Erkundung läuft.';
    case 'bma':
      return 'Erster Eindruck: keine äußeren Anzeichen eines Brandes. Erkundung an der Brandmeldezentrale.';
    case 'vu':
      return 'Erster Eindruck: Unfallfahrzeug(e) auf der Fahrbahn. Erkundung läuft.';
    case 'pumpen':
      return 'Erster Eindruck: Wasser im Gebäude. Erkundung läuft.';
    default:
      return 'Eingetroffen. Erkundung läuft.';
  }
}

/** Einsatz beenden: Fahrzeuge treten die Rückfahrt an (gleiche Fahrzeit wie Anfahrt, ohne Sondersignal ×1,3). */
export function beende(e: Einsatz, fz: Map<string, FahrzeugZustand>, t: number) {
  e.phase = 'beendet';
  e.ende = t;
  for (const id of e.fahrzeuge) {
    const f = fz.get(id);
    if (!f || f.einsatzId !== e.id) continue;
    if (f.status === 'ausrueckend' && f.abfahrt === undefined) freigeben(f, t);
    else if (f.status === 'vorOrt' || f.status === 'anfahrt' || f.status === 'ausrueckend') rueckfahrt(f, t);
  }
  e.meldungen.push({ t, text: 'Einsatz beendet. Fahrzeuge rücken ein.', wichtig: false });
}

export interface Einsatzbericht {
  stichwort: string;
  alarm: number;
  eintreffenMin?: number;
  dauerMin: number;
  schadenProzent: number;
  personenGerettet: number;
  personenVerletzt: number;
  wasserL: number;
  fahrzeuge: number;
  personalStunden: number;
  /** Alarm bis Ausrücken des ersten Fahrzeugs der eigenen Wache (min) */
  ausrueckMin?: number;
  absicherungVersaeumt: boolean;
  /** 1 (sehr gut) … 5 (ungenügend) – Bewertungsschema geschätzt (siehe BEWERTUNG) */
  note: number;
  anmerkungen: string[];
  /** ab M5: Punkte je Kriterium (0 = erfüllt, > 0 = Abzug) */
  bewertung?: { punkte: number; text: string }[];
  /** ab M5: Zeitstrahl in Minuten nach Alarm */
  zeitstrahl?: { min: number; text: string }[];
  /** ab M5: eingesetzte Fahrzeuge */
  einheiten?: { name: string; wache: string; besatzung: number; fahrzeitMin?: number; eigen: boolean }[];
  /** ab M5: Vergleich mit den Fahrzeit-Isochronen der Oö. APV 2026, Anlage 2 (Planungsgrößen, keine Einsatzvorgabe) */
  isochronen?: { was: string; sollMin: number; istMin?: number }[];
  alarmstufe?: number;
}

/**
 * Bewertungsschema (geschätzt, Spielregel): Note = 1 + Summe der Abzüge, gerundet, 1–5. Bewertet wird nur, was die
 * Einsatzleitung beeinflussen konnte – z. B. Schaden erst ab Eintreffen. Die APV-Isochronen werden nur angezeigt.
 */
export const BEWERTUNG = {
  eintreffenSpaetMin: 15,
  eintreffenSpaet: 1,
  keinEintreffen: 3,
  ausfall: 1.5,
  schadenHoch: 1.5,
  schadenMittel: 0.5,
  langeDauerMin: 240,
  langeDauer: 0.5,
  personVerletzt: 1.5,
  absicherung: 0.5,
  unvollstaendig: 1.5,
  ueberdimensioniert: 0.5,
};

/** APV 2026 Anlage 2: Fahrzeit-Isochronen (ohne Einrückezeit ins Feuerwehrhaus) */
export const APV_ISOCHRONEN = { wasser: 4, vuRettung: 8, hubrettung: 18, atemschutzfahrzeug: 36, srf: 36 };

export function bericht(e: Einsatz, fz: Map<string, FahrzeugZustand>, wacheName: (sid: string) => string = (x) => x): Einsatzbericht {
  const L = e.lage;
  const B = BEWERTUNG;
  const ende = e.ende ?? e.letzterSchritt;
  const dauerMin = (ende - e.start) / MIN;
  const nachAlarm = (t: number) => Math.round(((t - e.start) / MIN) * 10) / 10;
  const eintreffen = e.erstesEintreffen ? (e.erstesEintreffen - e.start) / MIN : undefined;
  const dauerBrand = Math.max(1, (e.unterKontrolle ?? ende) - e.start) / MIN;
  const schaden = L.art === 'brand' || L.brandMaxM2 > 0 ? Math.min(100, (L.schaden / dauerBrand) * 100) : 0;
  // Nur Fahrzeuge, die tatsächlich ausgerückt sind (nicht besetzte bleiben unberücksichtigt)
  const fahrzeuge = e.fahrzeuge
    .map((id) => fz.get(id))
    .filter((f): f is FahrzeugZustand => !!f && f.einsatzId === e.id && f.status !== 'bereit' && f.status !== 'ausrueckend');
  // Personalstunden: Besatzung × (Alarm bis Einsatzende + Rückfahrt)
  const personalStunden = fahrzeuge.reduce((s, f) => s + f.besatzung * (dauerMin / 60 + ((f.fahrzeitS ?? 0) * 1.3) / 3600), 0);
  const eigeneWache = fahrzeuge.find((f) => f.eigen)?.stationId ?? Object.keys(e.alarmierungen).find((sid) => e.fahrzeuge.some((id) => fz.get(id)?.eigen && fz.get(id)?.stationId === sid));
  const al = eigeneWache ? e.alarmierungen[eigeneWache] : undefined;
  const ausrueckMin = al?.ausgerueckt !== undefined ? (al.ausgerueckt - al.t0) / MIN : undefined;

  const bew: { punkte: number; text: string }[] = [];
  const pruefe = (abzug: number, fehler: string, gut?: string) => {
    if (abzug > 0) bew.push({ punkte: abzug, text: fehler });
    else if (gut) bew.push({ punkte: 0, text: gut });
  };
  pruefe(e.eigenerAusfall ? B.ausfall : 0, 'Eigene Feuerwehr ohne Ausrückmeldung – die LWZ musste eine andere Feuerwehr alarmieren.', ausrueckMin !== undefined ? `Eigene Feuerwehr nach ${Math.round(ausrueckMin)} min ausgerückt.` : undefined);
  if (eintreffen === undefined) pruefe(B.keinEintreffen, 'Kein Fahrzeug eingetroffen.');
  else pruefe(eintreffen > B.eintreffenSpaetMin ? B.eintreffenSpaet : 0, `Eintreffen erst nach ${Math.round(eintreffen)} min (Ziel ≤ ${B.eintreffenSpaetMin} min, geschätzt).`, `Erstes Fahrzeug nach ${Math.round(eintreffen)} min am Einsatzort.`);
  // Bewertet wird nur Schaden, der nach dem Eintreffen entstand (vorher hatte die Feuerwehr keinen Einfluss)
  const schadenNach = L.art === 'brand' || L.brandMaxM2 > 0 ? Math.min(100, (L.schadenNachEintreffen / dauerBrand) * 100) : 0;
  if (L.art === 'brand' || L.brandMaxM2 > 0)
    pruefe(
      schadenNach > 40 ? B.schadenHoch : schadenNach > 20 ? B.schadenMittel : 0,
      schadenNach > 40 ? 'Brand nach Eintreffen nicht rasch genug unter Kontrolle (hoher Folgeschaden).' : 'Brand hat sich nach Eintreffen weiter ausgebreitet.',
      'Brandausbreitung nach Eintreffen begrenzt.',
    );
  const kontrolleNachEintreffen = (e.unterKontrolle ?? ende) - (e.erstesEintreffen ?? e.start);
  if (eintreffen !== undefined) pruefe(kontrolleNachEintreffen > B.langeDauerMin * MIN ? B.langeDauer : 0, 'Sehr lange Einsatzdauer bis „unter Kontrolle“.');
  if (L.personenGefaehrdet > 0 || L.eingeklemmt > 0)
    pruefe(L.personenVerletzt > 0 ? B.personVerletzt : 0, 'Personenrettung zu spät.', 'Personen rechtzeitig gerettet.');
  if (L.absicherungNoetig) pruefe(L.absicherungVersaeumt ? B.absicherung : 0, 'Einsatzstelle zu spät abgesichert.', 'Einsatzstelle rechtzeitig abgesichert.');
  pruefe(!erledigt(L) ? B.unvollstaendig : 0, 'Einsatz vor Abschluss aller Aufgaben beendet.');
  pruefe(fahrzeuge.length > 4 && (L.art === 'bma' || e.ereignis.stichwort === 'B-KAMIN') ? B.ueberdimensioniert : 0, 'Viele Fahrzeuge für die Lage gebunden.');
  const punkte = bew.reduce((s, b) => s + b.punkte, 0);

  // Zeitstrahl
  const zs: { min: number; text: string }[] = [{ min: 0, text: 'Alarmierung' }];
  if (al?.ausgerueckt !== undefined) zs.push({ min: nachAlarm(al.ausgerueckt), text: 'Eigene Feuerwehr rückt aus' });
  if (e.erstesEintreffen) zs.push({ min: nachAlarm(e.erstesEintreffen), text: 'Erstes Fahrzeug am Einsatzort' });
  if (e.erkundungFertig) zs.push({ min: nachAlarm(e.erkundungFertig), text: 'Lage erkundet' });
  if (e.npc.rettung) zs.push({ min: nachAlarm(e.npc.rettung.an), text: 'Rettungsdienst am Einsatzort' });
  if (e.npc.polizei) zs.push({ min: nachAlarm(e.npc.polizei.an), text: 'Polizei am Einsatzort' });
  if (L.wasserversorgungAb) zs.push({ min: nachAlarm(L.wasserversorgungAb), text: 'Wasserversorgung hergestellt' });
  if (e.unterKontrolle) zs.push({ min: nachAlarm(e.unterKontrolle), text: 'Alle Aufgaben erledigt' });
  zs.push({ min: nachAlarm(ende), text: 'Einsatzende' });
  zs.sort((a, b) => a.min - b.min);

  // APV-Isochronen (Fahrzeit des ersten passenden Fahrzeugs)
  const fahrzeit = (pred: (f: FahrzeugZustand) => boolean) => {
    const z = fahrzeuge.filter(pred).map((f) => f.fahrzeitS).filter((x): x is number => x !== undefined);
    return z.length ? Math.round((Math.min(...z) / 60) * 10) / 10 : undefined;
  };
  const kat = STICHWORT_BY_ID.get(e.ereignis.stichwort)?.kategorie;
  const iso: { was: string; sollMin: number; istMin?: number }[] = [];
  if (kat === 'brand' || kat === 'bma') iso.push({ was: 'Wasserführendes Fahrzeug', sollMin: APV_ISOCHRONEN.wasser, istMin: fahrzeit((f) => hat(f, 'tank')) });
  if (e.ereignis.stichwort === 'T-VU-P') iso.push({ was: 'Ausrüstungspaket VU Menschenrettung', sollMin: APV_ISOCHRONEN.vuRettung, istMin: fahrzeit((f) => hat(f, 'hydraulik')) });
  if (fahrzeuge.some((f) => f.typ === 'HRF')) iso.push({ was: 'Hubrettungsfahrzeug', sollMin: APV_ISOCHRONEN.hubrettung, istMin: fahrzeit((f) => f.typ === 'HRF') });
  if (fahrzeuge.some((f) => f.typ === 'ASF')) iso.push({ was: 'Atemschutzfahrzeug', sollMin: APV_ISOCHRONEN.atemschutzfahrzeug, istMin: fahrzeit((f) => f.typ === 'ASF') });
  if (fahrzeuge.some((f) => f.typ === 'SRF')) iso.push({ was: 'Schweres Rüstfahrzeug', sollMin: APV_ISOCHRONEN.srf, istMin: fahrzeit((f) => f.typ === 'SRF') });

  return {
    stichwort: e.ereignis.stichwort,
    alarm: e.start,
    eintreffenMin: eintreffen,
    dauerMin,
    schadenProzent: Math.round(schaden),
    personenGerettet: L.personenGerettet,
    personenVerletzt: L.personenVerletzt,
    wasserL: Math.round(L.wasserVerbrauchtL),
    fahrzeuge: fahrzeuge.length,
    personalStunden: Math.round(personalStunden * 10) / 10,
    ausrueckMin: ausrueckMin !== undefined ? Math.round(ausrueckMin * 10) / 10 : undefined,
    absicherungVersaeumt: L.absicherungVersaeumt,
    note: Math.min(5, Math.max(1, Math.round(1 + punkte))),
    anmerkungen: bew.filter((b) => b.punkte > 0).map((b) => b.text),
    bewertung: bew,
    zeitstrahl: zs,
    einheiten: fahrzeuge.map((f) => ({
      name: f.name,
      wache: wacheName(f.stationId),
      besatzung: f.besatzung,
      fahrzeitMin: f.fahrzeitS !== undefined ? Math.round((f.fahrzeitS / 60) * 10) / 10 : undefined,
      eigen: f.eigen,
    })),
    isochronen: iso,
    alarmstufe: e.alarmstufe,
  };
}

/** Fahrzeugzustand aus Fuhrpark-Eintrag (voll einsatzbereit) */
export function neuesFahrzeug(id: string, typId: string, name: string, stationId: string, eigen: boolean): FahrzeugZustand {
  const t = TYP_BY_ID.get(typId) ?? TYP_BY_ID.get('KLF')!;
  return {
    id, typ: t.id, name, stationId, eigen, status: 'bereit', besatzung: t.besatzung, wasserL: t.wasserL,
    atemschutzVoll: t.atemschutzGeraete, zustand: 100, verbrauch: { wasserL: 0, schlaeuche: false, atemschutz: 0 },
  };
}

/** Ausrück-Vorschlag (AAO-artig) je Stichwort für die eigene FF – geschätzt */
export function ausrueckVorschlag(stichwort: string, eigene: FahrzeugZustand[]): string[] {
  const bereit = eigene.filter((f) => f.status === 'bereit');
  const mit = (x: Faehigkeit) => bereit.filter((f) => hat(f, x));
  const takt = bereit.filter((f) => typ(f).taktisch);
  const wahl = new Set<string>();
  const nimm = (fs: FahrzeugZustand[], n = 1) => fs.slice(0, n).forEach((f) => wahl.add(f.id));
  const kdo = bereit.filter((f) => f.typ === 'KDOF');
  switch (STICHWORT_BY_ID.get(stichwort)?.kategorie) {
    case 'brand':
    case 'bma':
      nimm(kdo);
      nimm(mit('tank'));
      nimm(takt.filter((f) => !hat(f, 'tank')));
      if (stichwort === 'B-WOHNHAUS' || stichwort === 'B-LANDW' || stichwort === 'B-GEWERBE') { nimm(takt, 3); nimm(bereit.filter((f) => f.typ === 'HRF')); }
      break;
    case 'vu':
      nimm(mit('hydraulik'));
      nimm(mit('tank'));
      nimm(kdo);
      break;
    case 'sturm':
      nimm(mit('motorsaege'));
      break;
    case 'ueberflutung':
      nimm(mit('tauchpumpe').length ? mit('tauchpumpe') : mit('pumpe'));
      break;
    case 'schadstoff':
      nimm(mit('oelwehr'));
      if (stichwort === 'S-STOFF') nimm(mit('atemschutz'));
      break;
    default:
      if (stichwort === 'T-BERGUNG') nimm(mit('seilwinde').length ? mit('seilwinde') : takt);
      else if (stichwort === 'T-NUTZWASSER') nimm(mit('tank'));
      else nimm(takt);
  }
  if (wahl.size === 0) nimm(takt.length ? takt : bereit);
  return [...wahl];
}
