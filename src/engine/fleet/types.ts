// Fahrzeugtypen der OÖ Feuerwehren.
// Quellen:
//  APV  = Oö. Feuerwehr-Ausrüstungs- und Planungsverordnung, LGBl. Nr. 53/2026, § 12 (Typen, Abkürzungen)
//  BRL  = Oö. LFV-RL FA 50 „Ausrüstung“ (Baurichtlinie, Ausgabe 01/22): Ausrüstungspakete je Fahrzeug
//  geschätzt = keine öffentliche Quelle gefunden (Besatzung, Pumpenleistung Einbaupumpe, Atemschutzgeräte,
//              Höchstgeschwindigkeit) – bitte bei Bedarf in data/fleets.json bzw. hier korrigieren.

export type Faehigkeit =
  | 'pumpe' // Löschwasserförderung (Tragkraftspritze oder Einbaupumpe)
  | 'tank' // wasserführend
  | 'atemschutz'
  | 'hydraulik' // BRL-Paket „VU Menschenrettung“ (Spreizer, Schere, Rettungszylinder)
  | 'tauchpumpe' // BRL-Paket „Starkregen“
  | 'motorsaege' // BRL-Paket „Sturmschaden“
  | 'stromerzeuger'
  | 'schaum'
  | 'oelwehr'
  | 'schadstoff'
  | 'seilwinde'
  | 'kran'
  | 'hubrettung'
  | 'absicherung'
  | 'fuehrung'
  | 'transport';

export interface FahrzeugTyp {
  id: string;
  name: string;
  /** Sitzplätze inkl. Fahrer:in (Trupp 1:2, Staffel 1:5, Gruppe 1:8 laut APV § 2/§ 3) */
  besatzung: number;
  wasserL: number;
  /** Pumpenleistung l/min (Tragkraftspritze PFPN 10-1000 laut BRL = 1000) */
  pumpeLmin: number;
  /** Pressluftatmer im Fahrzeug */
  atemschutzGeraete: number;
  faehigkeiten: Faehigkeit[];
  /** km/h */
  vmax: number;
  /** taktisches Fahrzeug im Sinne APV § 14 Abs. 1 */
  taktisch: boolean;
  quelle: string;
}

const BRL = 'Oö. LFV-RL FA 50 (Ausrüstungspakete)';
const GESCHAETZT = 'Besatzung, Atemschutzgeräte, vmax geschätzt';

export const FAHRZEUGTYPEN: FahrzeugTyp[] = [
  {
    id: 'KLF', name: 'Kleinlöschfahrzeug (Basisfahrzeug)', besatzung: 9, wasserL: 0, pumpeLmin: 1000, atemschutzGeraete: 0,
    faehigkeiten: ['pumpe', 'motorsaege', 'oelwehr', 'absicherung'], vmax: 110, taktisch: true,
    quelle: `${BRL}: Tragkraftspritze PFPN 10-1000, kein Atemschutzpaket, Sturmschaden; ${GESCHAETZT}`,
  },
  {
    id: 'KLF-L', name: 'Kleinlöschfahrzeug Logistik', besatzung: 9, wasserL: 0, pumpeLmin: 1000, atemschutzGeraete: 0,
    faehigkeiten: ['pumpe', 'motorsaege', 'oelwehr', 'absicherung', 'transport'], vmax: 110, taktisch: true,
    quelle: `${BRL}: wie KLF, Rollcontainer; ${GESCHAETZT}`,
  },
  {
    id: 'LF', name: 'Löschfahrzeug', besatzung: 9, wasserL: 0, pumpeLmin: 1000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'atemschutz', 'tauchpumpe', 'motorsaege', 'stromerzeuger', 'oelwehr', 'absicherung'], vmax: 100, taktisch: true,
    quelle: `${BRL}: Atemschutzpaket Pumpenfahrzeug, Starkregen, Technisch Klein; ${GESCHAETZT}`,
  },
  {
    id: 'LF-B', name: 'Löschfahrzeug mit Bergeausrüstung', besatzung: 9, wasserL: 0, pumpeLmin: 1000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'atemschutz', 'hydraulik', 'tauchpumpe', 'motorsaege', 'stromerzeuger', 'oelwehr', 'absicherung'], vmax: 100, taktisch: true,
    quelle: `${BRL}: wie LF + VU Menschenrettung; ${GESCHAETZT}`,
  },
  {
    id: 'TLF1000', name: 'Tanklöschfahrzeug 1000', besatzung: 9, wasserL: 1000, pumpeLmin: 1500, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'motorsaege', 'stromerzeuger', 'oelwehr', 'absicherung'], vmax: 100, taktisch: true,
    quelle: `${BRL}: Atemschutzpaket/Brandbekämpfung wasserführend, kein Starkregen; Pumpe ${GESCHAETZT}`,
  },
  {
    id: 'TLF2000', name: 'Tanklöschfahrzeug 2000', besatzung: 9, wasserL: 2000, pumpeLmin: 2000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'tauchpumpe', 'schaum', 'motorsaege', 'stromerzeuger', 'oelwehr', 'schadstoff', 'absicherung'], vmax: 95, taktisch: true,
    quelle: `${BRL}: + Starkregen, Pölzen, Schadstoff Basis, Schaum; Pumpe ${GESCHAETZT}`,
  },
  {
    id: 'TLF4000', name: 'Tanklöschfahrzeug 4000', besatzung: 6, wasserL: 4000, pumpeLmin: 2000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'tauchpumpe', 'schaum', 'motorsaege', 'stromerzeuger', 'oelwehr', 'schadstoff', 'absicherung'], vmax: 90, taktisch: true,
    quelle: `${BRL}: wie TLF 2000; Besatzung 1:5 und Pumpe ${GESCHAETZT}`,
  },
  {
    id: 'TLF-B2000', name: 'Tanklöschfahrzeug 2000 mit Bergeausrüstung', besatzung: 9, wasserL: 2000, pumpeLmin: 2000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'hydraulik', 'tauchpumpe', 'schaum', 'motorsaege', 'stromerzeuger', 'oelwehr', 'schadstoff', 'absicherung'], vmax: 95, taktisch: true,
    quelle: `${BRL}: TLF 2000 + VU Menschenrettung; ${GESCHAETZT}`,
  },
  {
    id: 'RLF2000', name: 'Rüstlöschfahrzeug 2000', besatzung: 9, wasserL: 2000, pumpeLmin: 2000, atemschutzGeraete: 4,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'hydraulik', 'tauchpumpe', 'schaum', 'seilwinde', 'motorsaege', 'stromerzeuger', 'oelwehr', 'schadstoff', 'absicherung'], vmax: 95, taktisch: true,
    quelle: `${BRL}: + Seilwinde, Greifzug, VU Menschenrettung; ${GESCHAETZT}`,
  },
  {
    id: 'GTLF', name: 'Großtanklöschfahrzeug', besatzung: 3, wasserL: 8000, pumpeLmin: 4000, atemschutzGeraete: 2,
    faehigkeiten: ['pumpe', 'tank', 'atemschutz', 'schaum'], vmax: 85, taktisch: true,
    quelle: `APV § 12 (Typ); Werte ${GESCHAETZT}`,
  },
  {
    id: 'KDOF', name: 'Kommandofahrzeug', besatzung: 4, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['fuehrung', 'absicherung'], vmax: 130, taktisch: false, quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'MTF', name: 'Mannschaftstransportfahrzeug', besatzung: 9, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['transport', 'absicherung'], vmax: 120, taktisch: false,
    quelle: `nicht Teil der APV-Mindestausrüstung; häufig vorhanden – ${GESCHAETZT}`,
  },
  {
    id: 'LAST', name: 'Lastfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['transport', 'oelwehr'], vmax: 85, taktisch: false, quelle: `APV § 12 (Typ, Ladefläche ab 12 t); ${GESCHAETZT}`,
  },
  {
    id: 'LOG', name: 'Logistikfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['transport', 'tauchpumpe', 'stromerzeuger'], vmax: 90, taktisch: false, quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'SRF', name: 'Schweres Rüstfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['hydraulik', 'seilwinde', 'kran', 'stromerzeuger', 'absicherung', 'oelwehr'], vmax: 90, taktisch: true,
    quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'HRF', name: 'Hubrettungsfahrzeug (Drehleiter/TMB)', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 2,
    faehigkeiten: ['hubrettung', 'atemschutz'], vmax: 90, taktisch: false,
    quelle: 'APV § 12 Abs. 3a; Atemschutz laut LFV-FAQ APV 2026; Rest geschätzt',
  },
  {
    id: 'OEF', name: 'Öleinsatzfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['oelwehr', 'schadstoff'], vmax: 90, taktisch: false, quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'ASF', name: 'Atemschutzfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 20,
    faehigkeiten: ['atemschutz', 'transport'], vmax: 100, taktisch: false, quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'SF', name: 'Schlauchfahrzeug', besatzung: 3, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['transport'], vmax: 90, taktisch: false, quelle: `APV § 12 (Typ); ${GESCHAETZT}`,
  },
  {
    id: 'KRAN', name: 'Kranfahrzeug', besatzung: 2, wasserL: 0, pumpeLmin: 0, atemschutzGeraete: 0,
    faehigkeiten: ['kran'], vmax: 80, taktisch: false, quelle: 'APV § 12 (Typ, Lastmoment ≥ 300 kNm); Rest geschätzt',
  },
];

export const TYP_BY_ID = new Map(FAHRZEUGTYPEN.map((t) => [t.id, t]));

export interface FahrzeugEintrag {
  /** stabile ID: <stationId>/<laufnummer> */
  id: string;
  typ: string;
  /** Anzeigename (Typbezeichnung + Ort) – keine erfundenen Funkrufnamen */
  name: string;
  baujahr?: number;
}

export interface Fuhrpark {
  quelle: 'real' | 'generiert';
  /** Begründung/Quelle (bei real: z. B. Homepage der FF) */
  hinweis: string;
  fahrzeuge: FahrzeugEintrag[];
}

/** Pflichtbereichsklassen laut APV § 11 Abs. 1 (Einwohner bzw. Wohngebäude, jeweils Obergrenze) */
export const PBK_GRENZEN: { klasse: number; einwohnerBis: number; gebaeudeBis: number }[] = [
  { klasse: 1, einwohnerBis: 1000, gebaeudeBis: 220 },
  { klasse: 2, einwohnerBis: 2500, gebaeudeBis: 550 },
  { klasse: 3, einwohnerBis: 5000, gebaeudeBis: 1100 },
  { klasse: 4, einwohnerBis: 10000, gebaeudeBis: 2200 },
  { klasse: 5, einwohnerBis: 20000, gebaeudeBis: 3300 },
  { klasse: 6, einwohnerBis: 30000, gebaeudeBis: 5500 },
  { klasse: 7, einwohnerBis: 40000, gebaeudeBis: 8000 },
  { klasse: 8, einwohnerBis: 100000, gebaeudeBis: 20000 },
  { klasse: 9, einwohnerBis: Infinity, gebaeudeBis: Infinity },
];

/** Nach APV § 11 Abs. 1: höhere der beiden Klassen */
export function pflichtbereichsklasse(einwohner: number, wohngebaeude: number): number {
  const k = (wert: number, f: (g: (typeof PBK_GRENZEN)[number]) => number) => PBK_GRENZEN.find((g) => wert <= f(g))!.klasse;
  return Math.max(k(einwohner, (g) => g.einwohnerBis), k(wohngebaeude, (g) => g.gebaeudeBis));
}

/**
 * Mindestausrüstung an Fahrzeugen je Pflichtbereich (APV § 12 Abs. 2, Tabelle).
 * B = Basisfahrzeug (KLF). Sonderfahrzeuge (Kl. 8/9) sind hier als LOG/OEF/ASF/SF verteilt (Annahme).
 */
export const MINDESTAUSRUESTUNG: Record<number, Record<string, number>> = {
  1: { B: 1 },
  2: { B: 1, TLF: 1 },
  3: { B: 2, TLF: 1, KDOF: 1 },
  4: { B: 3, TLF: 2, KDOF: 1 },
  5: { B: 3, TLF: 2, KDOF: 1, LAST: 1 },
  6: { B: 4, TLF: 3, KDOF: 1, LAST: 1, SRF: 1 },
  7: { B: 5, TLF: 3, KDOF: 1, LAST: 2, SRF: 1 },
  8: { B: 2, TLF: 5, KDOF: 2, LOG: 2, SRF: 1, SONDER: 4, HRF: 2 },
  9: { GTLF: 1, TLF: 6, KDOF: 4, LOG: 4, SRF: 1, SONDER: 8, LAST: 1, KRAN: 1, ASF: 1, OEF: 1, SF: 1, HRF: 3 },
};
