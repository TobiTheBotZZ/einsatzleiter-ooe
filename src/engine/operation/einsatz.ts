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
  };
}

/**
 * Ausrückzeit (min) – vereinfacht bis M4 (dort aus Mannschaftsverfügbarkeit):
 * werktags tagsüber länger (Pendler), nachts/Wochenende kürzer; weitere Fahrzeuge folgen gestaffelt. Geschätzt.
 */
export function ausrueckMin(tagsueberWerktag: boolean, nr: number, schluessel: string): number {
  const basis = tagsueberWerktag ? 7 : 5;
  return basis + nr * 1.5 + (uniform(strKey(schluessel), 0x617573) - 0.5) * 2;
}

export function ausruecken(e: Einsatz, f: FahrzeugZustand, t: number, ausrueckMinuten: number, fahrzeitS: number) {
  f.status = 'ausrueckend';
  f.einsatzId = e.id;
  f.abfahrt = t + ausrueckMinuten * MIN;
  f.fahrzeitS = fahrzeitS;
  f.ankunft = f.abfahrt + fahrzeitS * 1000;
  f.aufgabe = undefined;
  f.verbrauch = { wasserL: 0, schlaeuche: false, atemschutz: 0 };
  if (!e.fahrzeuge.includes(f.id)) e.fahrzeuge.push(f.id);
}

const hat = (f: FahrzeugZustand, x: Faehigkeit) => TYP_BY_ID.get(f.typ)?.faehigkeiten.includes(x) ?? false;
const typ = (f: FahrzeugZustand) => TYP_BY_ID.get(f.typ)!;

/** Kann das Fahrzeug die Aufgabe übernehmen? (Grund, falls nicht) */
export function aufgabeMoeglich(f: FahrzeugZustand, a: AufgabeTyp, e: Einsatz): string | null {
  const L = e.lage;
  switch (a) {
    case 'innenangriff':
      if (!hat(f, 'atemschutz')) return 'kein Atemschutz';
      if (f.atemschutzVoll < 2) return 'Atemschutz verbraucht';
      if (f.besatzung < 3) return 'zu wenig Besatzung';
      if (!hat(f, 'pumpe')) return 'keine Pumpe';
      return null;
    case 'aussenangriff':
      return hat(f, 'pumpe') ? null : 'keine Pumpe';
    case 'wasserversorgung':
      return hat(f, 'pumpe') ? null : 'keine Pumpe';
    case 'menschenrettung':
      if (L.eingeklemmt > 0) return hat(f, 'hydraulik') ? null : 'kein hydraulisches Rettungsgerät';
      if (L.art === 'brand' || L.art === 'bma') return hat(f, 'atemschutz') && f.atemschutzVoll >= 2 ? null : 'kein Atemschutz';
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
  const vergib = (a: AufgabeTyp, n: number) => {
    const k = frei().filter((f) => kann(f, a)).sort((x, y) => y.besatzung - x.besatzung);
    k.slice(0, n).forEach((f) => plan.set(f.id, a));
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
    if (L.personenGefaehrdet > L.personenGerettet + L.personenVerletzt || L.brandM2 > 20) noetig.add('atemschutz');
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
    // Bewegung
    for (const f of liste) {
      if (f.status === 'ausrueckend' && f.abfahrt !== undefined && t >= f.abfahrt) {
        f.status = 'anfahrt';
        melde(t, `${f.name} ausgerückt (Besatzung 1:${f.besatzung - 1}).`);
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
        f.status = 'bereit';
        f.wasserL = ty.wasserL;
        f.atemschutzVoll = ty.atemschutzGeraete;
        f.einsatzId = undefined;
        f.aufgabe = undefined;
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
    if (!e.erstesEintreffen) {
      // Vor Eintreffen entwickelt sich die Lage ungebremst
      wachse(L, 1);
      continue;
    }
    const vorOrt = liste.filter((f) => f.status === 'vorOrt');
    const mit = (a: AufgabeTyp) => vorOrt.filter((f) => f.aufgabe === a);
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
      if (f.aufgabe === 'innenangriff' && t - (f.aufgabeSeit ?? t) > 0 && (t - (f.aufgabeSeit ?? t)) % (WERTE.atemschutzMin * MIN) === 0) {
        f.atemschutzVoll = Math.max(0, f.atemschutzVoll - 2);
        f.verbrauch.atemschutz += 2;
        if (f.atemschutzVoll < 2) {
          melde(t, `${f.name}: Atemschutz verbraucht – Trupp muss abgelöst werden.`, true);
          f.aufgabe = 'aussenangriff';
        }
      }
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
      for (const f of mit('menschenrettung')) L.befreiungFortschritt += Math.min(f.besatzung, WERTE.rettungsTrupp);
      if (L.befreiungFortschritt >= L.befreiungPmin) {
        L.personenGerettet += L.eingeklemmt;
        melde(t, `Person${L.eingeklemmt > 1 ? 'en' : ''} befreit und an den Rettungsdienst übergeben.`, true);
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
          melde(t, spaet ? 'Person gerettet, mit Verletzungen an den Rettungsdienst übergeben.' : 'Person gerettet und an den Rettungsdienst übergeben.', true);
        }
      }
    }
    // Technik / Nachlöschen
    const technik = mit('technisch');
    const trupp = (f: FahrzeugZustand) => Math.min(f.besatzung, WERTE.truppGroesse);
    if (L.brandGeloescht && L.nachloeschenFortschritt < L.nachloeschenPmin)
      for (const f of [...technik, ...mit('aussenangriff'), ...mit('innenangriff')]) L.nachloeschenFortschritt += trupp(f);
    else if (L.technikFortschritt < L.technikPmin) {
      for (const f of technik) L.technikFortschritt += trupp(f);
      if (L.technikFortschritt >= L.technikPmin) melde(t, 'Technische Arbeiten abgeschlossen.');
    }
    // Auspumpen
    if (L.wasserM3 > 0) {
      for (const f of mit('auspumpen')) L.wasserM3 -= hat(f, 'tauchpumpe') ? WERTE.tauchpumpeM3Min : WERTE.tsAuspumpenM3Min;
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
    if (f.status === 'vorOrt' || f.status === 'anfahrt' || f.status === 'ausrueckend') {
      // Rückweg = bisher gefahrene Strecke; ohne Sondersignal langsamer (×1,3, geschätzt)
      const zurueckS =
        f.status === 'ausrueckend' ? 0 : f.status === 'anfahrt' && f.abfahrt !== undefined ? Math.max(0, (t - f.abfahrt) / 1000) : (f.fahrzeitS ?? 600);
      f.status = 'rueckfahrt';
      f.ankunft = t + Math.max(60, zurueckS * 1.3) * 1000;
      f.aufgabe = undefined;
    }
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
  absicherungVersaeumt: boolean;
  /** 1 (sehr gut) … 5 (ungenügend) – Bewertungsschema geschätzt, Verfeinerung in M5 */
  note: number;
  anmerkungen: string[];
}

export function bericht(e: Einsatz, fz: Map<string, FahrzeugZustand>): Einsatzbericht {
  const L = e.lage;
  const ende = e.ende ?? e.letzterSchritt;
  const dauerMin = (ende - e.start) / MIN;
  const eintreffen = e.erstesEintreffen ? (e.erstesEintreffen - e.start) / MIN : undefined;
  const dauerBrand = Math.max(1, (e.unterKontrolle ?? ende) - e.start) / MIN;
  const schaden = L.art === 'brand' || L.brandMaxM2 > 0 ? Math.min(100, (L.schaden / dauerBrand) * 100) : 0;
  const fahrzeuge = e.fahrzeuge.map((id) => fz.get(id)).filter((f): f is FahrzeugZustand => !!f);
  const personal = fahrzeuge.reduce((s, f) => s + f.besatzung, 0);
  const anm: string[] = [];
  let punkte = 0;
  if (eintreffen !== undefined) {
    if (eintreffen > 15) { punkte += 1; anm.push(`Eintreffen nach ${Math.round(eintreffen)} min (Ziel ≤ 15 min, geschätzt).`); }
  } else { punkte += 3; anm.push('Kein Fahrzeug eingetroffen.'); }
  // Bewertet wird nur Schaden, der nach dem Eintreffen entstand (vorher hatte die Feuerwehr keinen Einfluss)
  const schadenNach = L.art === 'brand' || L.brandMaxM2 > 0 ? Math.min(100, (L.schadenNachEintreffen / dauerBrand) * 100) : 0;
  if (schadenNach > 40) { punkte += 1.5; anm.push('Brand nach Eintreffen nicht rasch genug unter Kontrolle (hoher Folgeschaden).'); }
  else if (schadenNach > 20) { punkte += 0.5; anm.push('Brand hat sich nach Eintreffen weiter ausgebreitet.'); }
  if (dauerMin > 0 && eintreffen !== undefined && (e.unterKontrolle ?? ende) - (e.erstesEintreffen ?? e.start) > 4 * 60 * MIN) {
    punkte += 0.5;
    anm.push('Sehr lange Einsatzdauer.');
  }
  if (L.personenVerletzt > 0) { punkte += 1.5; anm.push('Personenrettung zu spät.'); }
  if (L.absicherungVersaeumt) { punkte += 0.5; anm.push('Einsatzstelle zu spät abgesichert.'); }
  if (!erledigt(L)) { punkte += 1.5; anm.push('Einsatz vor Abschluss aller Aufgaben beendet.'); }
  if (fahrzeuge.length > 4 && (L.art === 'bma' || e.ereignis.stichwort === 'B-KAMIN')) { punkte += 0.5; anm.push('Viele Fahrzeuge für die Lage gebunden.'); }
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
    personalStunden: Math.round(((personal * dauerMin) / 60) * 10) / 10,
    absicherungVersaeumt: L.absicherungVersaeumt,
    note: Math.min(5, Math.max(1, Math.round(1 + punkte))),
    anmerkungen: anm,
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
