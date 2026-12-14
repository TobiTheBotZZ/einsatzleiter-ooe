// Einsatzstichworte mit Kalibrierziel, Exposition, Zeit- und Wetterprofilen.
// Quellen und Begründungen: docs/kalibrierung.md. „geschätzt“ = keine öffentliche Statistik verfügbar.
import type { Licht } from '../time/sun';
import type { Wetter, WetterLage } from '../weather/types';
import type { GebietsMerkmale } from './features';

export type Einsatzart = 'Brand' | 'Technisch' | 'Schadstoff';
/** LFV-Kategorien (Kalibrierziele, siehe docs/kalibrierung.md Abschnitt 3) */
export type Kategorie = 'brand' | 'bma' | 'vu' | 'sturm' | 'ueberflutung' | 'schadstoff' | 'technisch';

export interface GebietBasis {
  einwohner: number;
  flaecheKm2: number;
  merkmale: GebietsMerkmale;
}

export type Profil = 'vu' | 'wohnen' | 'heizen' | 'gewerbe' | 'tagsueber' | 'freizeit' | 'wetter';

export interface WetterKontext {
  w: Wetter;
  l: WetterLage;
  licht: Licht;
  /** Sonne tief (3–15°) und Sonnenschein → Blendung */
  blendung: boolean;
  monat: number;
  /** Ortszeit-Stunde 0–23 */
  stunde: number;
  /**
   * Regionaler Böenindex (m/s): max(eigene Station, Linz-Hörsching × Regionsfaktor). Freistadt und Bad Ischl
   * stehen windgeschützt und unterschätzen flächige Sturmlagen (siehe docs/modell-herleitung.md).
   */
  boe: number;
}

export interface Stichwort {
  id: string;
  name: string;
  art: Einsatzart;
  kategorie: Kategorie;
  alarmstufe: 1 | 2 | 3;
  /** Mittlere Zahl alarmierter Feuerwehren je Ereignis (geschätzt, Anker: LWZ/LFV-Verhältnis) */
  mehrfach: number;
  /** Ziel: FF-Einsätze/Jahr in OÖ (LFV-Mittel bzw. geschätzter Anteil) */
  ziel: number;
  zielQuelle: string;
  exposition: (g: GebietBasis, strassenGewicht: number) => number;
  profil: Profil;
  /** 12 Monatsfaktoren (Mittel 1) oder undefined = flach */
  saison?: number[];
  /** Wetterfaktor (≥ 0); Parameter p aus modell.json (z. B. angepasste Schwellen) */
  wetter: (k: WetterKontext, p: Record<string, number>) => number;
  /** Kurzbeschreibung der Lage für die Alarmierung (generisch, keine Adressen) */
  meldung: string[];
}

const ew = (g: GebietBasis) => g.einwohner / 1000;
/** Trockenheit wirkt nur bei Wärme (Verdunstung, Vegetation): bei ≤ 5 °C kaum, ab 25 °C voll – geschätzt */
const trockenWarm = (k: WetterKontext) => k.l.trockenheit * Math.min(1, Math.max(0, (k.w.t - 5) / 20));
const dichte = (g: GebietBasis) => g.einwohner / Math.max(0.5, g.flaecheKm2);
const norm12 = (a: number[]) => {
  const m = a.reduce((s, x) => s + x, 0) / 12;
  return a.map((x) => x / m);
};

/** LFV-Monatsverteilung Brandeinsätze, Mittel 2023+2025 (docs/kalibrierung.md Abschnitt 8) */
const SAISON_BRAND = norm12([965.5, 873, 975, 1005, 958.5, 1289.5, 1342, 981, 1004, 1035, 985, 1019]);
/** Statistik Austria: Unfälle mit Personenschaden OÖ 2025 nach Monat (Tab. 8), gedämpft (√), da FF-VU weniger saisonal (geschätzt) */
const SAISON_VU = norm12([367, 267, 430, 595, 632, 793, 737, 784, 670, 493, 441, 400].map(Math.sqrt));
const HEIZPERIODE = norm12([1.6, 1.6, 1.4, 1.0, 0.4, 0.15, 0.1, 0.1, 0.3, 1.0, 1.5, 1.7]);
const INSEKTEN = norm12([0.02, 0.02, 0.05, 0.2, 0.5, 1.4, 3.6, 4.2, 1.6, 0.3, 0.05, 0.02]);
const FLUR = norm12([0.3, 0.5, 1.6, 1.9, 1.1, 1.0, 1.4, 1.4, 0.9, 0.7, 0.4, 0.3]);
const TIER = norm12([0.8, 0.8, 0.9, 1.0, 1.1, 1.2, 1.2, 1.2, 1.1, 1.0, 0.9, 0.8]);

export const STICHWORTE: Stichwort[] = [
  // ------------------------------------------------------------------ Brand
  {
    id: 'B-KAMIN', name: 'Brand Rauchfang', art: 'Brand', kategorie: 'brand', alarmstufe: 1, mehrfach: 1.6,
    ziel: 324, zielQuelle: 'Teil „Brand in Wohngebäuden“ (LFV, Mittel 1.424) – Aufteilung geschätzt',
    exposition: (g) => ew(g) * (dichte(g) < 150 ? 1.4 : 1), profil: 'heizen', saison: HEIZPERIODE,
    wetter: (k) => (k.w.t < -5 ? 1.8 : k.w.t < 0 ? 1.4 : k.w.t > 15 ? 0.5 : 1),
    meldung: ['Funkenflug aus Rauchfang', 'Rauchfangbrand, Bewohner im Freien'],
  },
  {
    id: 'B-KUECHE', name: 'Brand Wohnung (Küche)', art: 'Brand', kategorie: 'brand', alarmstufe: 1, mehrfach: 1.8,
    ziel: 400, zielQuelle: 'Teil „Brand in Wohngebäuden“ – Aufteilung geschätzt',
    exposition: (g) => ew(g), profil: 'wohnen', saison: SAISON_BRAND, wetter: () => 1,
    meldung: ['Rauch aus Küchenfenster', 'Brand am Herd, Rauchentwicklung'],
  },
  {
    id: 'B-WOHNHAUS', name: 'Brand Wohnhaus', art: 'Brand', kategorie: 'brand', alarmstufe: 2, mehrfach: 3.5,
    ziel: 700, zielQuelle: 'Teil „Brand in Wohngebäuden“ – Aufteilung geschätzt',
    exposition: (g) => ew(g), profil: 'wohnen', saison: SAISON_BRAND, wetter: (k) => (k.l.gewitter ? 2 : 1),
    meldung: ['Starke Rauchentwicklung aus Wohnhaus', 'Flammen aus Dachstuhl sichtbar', 'Brand im Wohnhaus, Personen möglicherweise im Gebäude'],
  },
  {
    id: 'B-LANDW', name: 'Brand landwirtschaftliches Objekt', art: 'Brand', kategorie: 'brand', alarmstufe: 2, mehrfach: 4,
    ziel: 448, zielQuelle: 'LFV „Brand landwirtschaftliches Objekt“, Mittel 2021–2025',
    exposition: (g) => g.merkmale.landwBauten / 10 + ew(g) * 0.05, profil: 'tagsueber', saison: SAISON_BRAND,
    wetter: (k) => (k.l.gewitter ? 3 : 1) * (k.l.hitze ? 1.3 : 1),
    meldung: ['Rauch aus Stadel', 'Brand in landwirtschaftlichem Nebengebäude', 'Heustock raucht'],
  },
  {
    id: 'B-FLUR', name: 'Flurbrand / Waldbrand', art: 'Brand', kategorie: 'brand', alarmstufe: 1, mehrfach: 1.8,
    ziel: 401, zielQuelle: 'LFV „Brand Wald/Feld/Wiese“, Mittel 2021–2025',
    exposition: (g) => (g.merkmale.waldKm2 + 0.5 * Math.max(0, g.flaecheKm2 - g.merkmale.waldKm2)) / 10,
    profil: 'freizeit', saison: FLUR,
    wetter: (k) => (k.l.regen || k.l.schneedecke ? 0.1 : 1) * (0.15 + 3 * Math.max(trockenWarm(k), 0.5 * k.l.trockenheit) ** 2) * (k.l.hitze ? 1.5 : 1),
    meldung: ['Rauchentwicklung am Waldrand', 'Wiesenbrand, Ausbreitung Richtung Wald', 'Flurbrand an Böschung'],
  },
  {
    id: 'B-GEWERBE', name: 'Brand Gewerbe/Industrie', art: 'Brand', kategorie: 'brand', alarmstufe: 2, mehrfach: 2.5,
    ziel: 1400, zielQuelle: 'LFV Örtlichkeit Gewerbe/öffentlich abzüglich BMA – geschätzt',
    exposition: (g) => g.merkmale.gewerbeBauten / 10 + g.merkmale.industrieKm2 * 5 + g.merkmale.gewerbeKm2 * 3,
    profil: 'gewerbe', saison: SAISON_BRAND, wetter: () => 1,
    meldung: ['Rauch aus Betriebshalle', 'Brand in Werkstatt', 'Brand in Lagerhalle'],
  },
  {
    id: 'B-FAHRZEUG', name: 'Fahrzeugbrand', art: 'Brand', kategorie: 'brand', alarmstufe: 1, mehrfach: 1.2,
    ziel: 900, zielQuelle: 'Rest „echte Brände“ – geschätzt',
    exposition: (g, sg) => 0.5 * sg + 0.5 * ew(g), profil: 'vu', saison: SAISON_BRAND, wetter: (k) => (k.l.hitze ? 1.3 : 1),
    meldung: ['Pkw brennt am Fahrbahnrand', 'Rauch aus Motorraum'],
  },
  {
    id: 'B-KLEIN', name: 'Kleinbrand im Freien', art: 'Brand', kategorie: 'brand', alarmstufe: 1, mehrfach: 1.1,
    ziel: 1837, zielQuelle: 'Rest „echte Brände“ (Müll, Container, Sonstiges) – geschätzt',
    exposition: (g) => ew(g), profil: 'freizeit', saison: SAISON_BRAND,
    wetter: (k) => (k.l.regen ? 0.5 : 1) * (0.7 + trockenWarm(k)),
    meldung: ['Containerbrand', 'Brennende Mülltonne', 'Brand Hecke'],
  },
  {
    id: 'B-BMA', name: 'Brandmeldealarm', art: 'Brand', kategorie: 'bma', alarmstufe: 1, mehrfach: 2,
    ziel: 6767, zielQuelle: 'LFV „Brandmelder inkl. Fehl-/Täuschungsalarme“, Mittel 2023+2025 (steigender Trend)',
    exposition: (g) => g.merkmale.bmaObjekte + g.merkmale.gewerbeBauten * 0.1 + g.merkmale.industrieKm2 * 5,
    profil: 'gewerbe', wetter: (k) => (k.l.gewitter ? 2 : 1),
    meldung: ['Brandmeldeanlage ausgelöst', 'Automatischer Brandalarm (BMA)'],
  },
  // ------------------------------------------------------------------ Verkehr
  {
    id: 'T-VU-P', name: 'Verkehrsunfall – eingeklemmte Person', art: 'Technisch', kategorie: 'vu', alarmstufe: 2, mehrfach: 2,
    ziel: 900, zielQuelle: 'Anteil an LFV „Verkehrsunfall“ (Mittel 2.839) – geschätzt',
    exposition: (_g, sg) => sg, profil: 'vu', saison: SAISON_VU, wetter: (k, p) => vuWetter(k, p),
    meldung: ['VU mit eingeklemmter Person', 'Pkw von Fahrbahn abgekommen, Lenker eingeklemmt', 'Frontalkollision, Person eingeklemmt'],
  },
  {
    id: 'T-VU', name: 'Verkehrsunfall – Aufräumarbeiten', art: 'Technisch', kategorie: 'vu', alarmstufe: 1, mehrfach: 1.1,
    ziel: 1939, zielQuelle: 'Rest LFV „Verkehrsunfall“',
    exposition: (_g, sg) => sg, profil: 'vu', saison: SAISON_VU, wetter: (k, p) => vuWetter(k, p),
    meldung: ['Verkehrsunfall, Fahrzeuge blockieren Fahrbahn', 'Auffahrunfall, ausgetretene Betriebsmittel'],
  },
  {
    id: 'T-BERGUNG', name: 'Fahrzeugbergung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 2600, zielQuelle: 'Anteil „Technisch, Rest“ – geschätzt',
    exposition: (_g, sg) => sg, profil: 'vu', saison: SAISON_VU,
    wetter: (k, p) => vuWetter(k, p) * (k.l.schneefall || k.l.glaette ? 2 : 1),
    meldung: ['Pkw im Straßengraben', 'Lkw hängt fest', 'Fahrzeug von Fahrbahn abgekommen, niemand verletzt'],
  },
  {
    id: 'S-OEL', name: 'Ölspur / Betriebsmittel', art: 'Schadstoff', kategorie: 'schadstoff', alarmstufe: 1, mehrfach: 1,
    ziel: 2700, zielQuelle: 'Anteil LFV „Schadstoffaustritt“ (Mittel 3.432) – geschätzt',
    exposition: (g, sg) => sg + g.merkmale.industrieKm2, profil: 'tagsueber', wetter: (k) => (k.l.regen ? 1.3 : 1),
    meldung: ['Ölspur auf Fahrbahn', 'Dieselaustritt nach Defekt'],
  },
  {
    id: 'S-STOFF', name: 'Schadstoffaustritt', art: 'Schadstoff', kategorie: 'schadstoff', alarmstufe: 2, mehrfach: 2,
    ziel: 732, zielQuelle: 'Rest LFV „Schadstoffaustritt“ – geschätzt',
    exposition: (g) => g.merkmale.industrieKm2 * 5 + g.merkmale.gewerbeKm2 + ew(g) * 0.3, profil: 'gewerbe', wetter: () => 1,
    meldung: ['Unbekannter Stoff ausgetreten', 'Gasgeruch in Gebäude', 'Gewässerverunreinigung gemeldet'],
  },
  // ------------------------------------------------------------------ Unwetter
  {
    id: 'T-STURM', name: 'Sturmschaden', art: 'Technisch', kategorie: 'sturm', alarmstufe: 1, mehrfach: 1.05,
    ziel: 6553, zielQuelle: 'LFV „Sturm“, Mittel 2021/22/23/25 (Schwelle/Exponent an diesen Jahren angepasst)',
    exposition: (g) => ew(g) + 0.15 * (g.merkmale.strassenKm.bundesstrasse + g.merkmale.strassenKm.landesstrasse + g.merkmale.strassenKm.gemeindestrasse) + 0.05 * g.merkmale.waldKm2,
    profil: 'wetter',
    wetter: (k, p) => sturmFaktor(k.boe, k.l.gewitter ? k.w.rr : 0, p),
    meldung: ['Baum auf Fahrbahn nach Sturm', 'Dach abgedeckt', 'Äste auf Stromleitung', 'Baum droht auf Haus zu stürzen'],
  },
  {
    id: 'T-WASSER-EIN', name: 'Überflutung / Keller auspumpen', art: 'Technisch', kategorie: 'ueberflutung', alarmstufe: 1, mehrfach: 1.05,
    ziel: 2800, zielQuelle: 'LFV „Überflutungen/Auspumparbeiten“ (Mittel 2023/25: 3.197) abzüglich Hochwasser/Mure – geschätzt',
    exposition: (g) => ew(g) + 0.2 * g.merkmale.flussKm, profil: 'wetter',
    wetter: (k, p) => saettigung(Math.max(0, k.w.rr - (p.regenSchwelle ?? 4)) ** 1.5 + 0.05 * Math.max(0, k.l.ns72h - 40), 25) + 0.002,
    meldung: ['Wassereintritt in Keller', 'Keller unter Wasser', 'Straße überflutet'],
  },
  {
    id: 'T-HOCHWASSER', name: 'Hochwasser', art: 'Technisch', kategorie: 'ueberflutung', alarmstufe: 2, mehrfach: 1.5,
    ziel: 300, zielQuelle: 'Anteil Überflutung – geschätzt (Großereignisse wie Sept. 2024 über Niederschlag 72 h)',
    exposition: (g) => g.merkmale.grossflussKm + 0.2 * g.merkmale.flussKm, profil: 'wetter',
    wetter: (k) => (Math.max(0, k.l.ns72h - 60) / 10) ** 2,
    meldung: ['Bach tritt über die Ufer', 'Hochwasserschutz aufbauen', 'Pegel steigt, Objekte gefährdet'],
  },
  {
    id: 'T-MURE', name: 'Mure / Hangrutschung', art: 'Technisch', kategorie: 'ueberflutung', alarmstufe: 2, mehrfach: 1.5,
    ziel: 97, zielQuelle: 'Rest Überflutung – geschätzt, nur Salzkammergut/Gebirge',
    exposition: (g) => (g.merkmale.region === 'gebirge' ? g.flaecheKm2 / 10 : 0), profil: 'wetter',
    wetter: (k) => (Math.max(0, k.l.ns72h - 50) / 10) ** 2 + (k.w.rr > 15 ? 5 : 0),
    meldung: ['Mure auf Gemeindestraße', 'Hang rutscht, Weg verlegt'],
  },
  {
    id: 'T-SCHNEE', name: 'Schneedruck / Dachlawine', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 1400, zielQuelle: 'Anteil „Technisch, Rest“ – geschätzt',
    exposition: (g, sg) => ew(g) + 0.3 * sg, profil: 'wetter',
    wetter: (k) =>
      (k.l.schneefall ? 1 + 3 * Math.min(3, k.w.rr) * (k.w.t > -1 ? 2 : 1) : 0) + (k.l.schneedecke && k.w.t > 2 ? 0.5 : 0) + (k.l.glaette ? 0.3 : 0),
    meldung: ['Baum unter Schneelast auf Straße', 'Dachlawine gefährdet Gehweg', 'Lkw steckt im Schnee fest'],
  },
  // ------------------------------------------------------------------ Technisch sonstige
  {
    id: 'T-BAUM', name: 'Baum über Straße', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 2600, zielQuelle: 'Anteil „Technisch, Rest“ – geschätzt',
    exposition: (g) => 0.15 * (g.merkmale.strassenKm.landesstrasse + g.merkmale.strassenKm.gemeindestrasse) + 0.1 * g.merkmale.waldKm2,
    profil: 'tagsueber', wetter: (k) => 1 + (k.w.ffx > 12 ? 1 : 0) + (k.l.regen ? 0.3 : 0) + (k.l.schneefall ? 2 : 0),
    meldung: ['Baum liegt über Fahrbahn', 'Ast blockiert Straße'],
  },
  {
    id: 'T-TUER', name: 'Türöffnung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 2600, zielQuelle: 'Anteil „Technisch, Rest“ – geschätzt',
    exposition: (g) => ew(g) * (dichte(g) > 500 ? 1.3 : 1), profil: 'tagsueber', wetter: () => 1,
    meldung: ['Türöffnung, Person reagiert nicht', 'Türöffnung für Rettungsdienst'],
  },
  {
    id: 'T-PERSON', name: 'Personenrettung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1.1,
    ziel: 2400, zielQuelle: 'Anteil „Technisch, Rest“ (LFV „Befreien von Menschen“ als Anker) – geschätzt',
    exposition: (g) => ew(g), profil: 'tagsueber', wetter: () => 1,
    meldung: ['Person in Notlage', 'Tragehilfe für Rettungsdienst', 'Person im Lift eingeschlossen'],
  },
  {
    id: 'T-TIER', name: 'Tierrettung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 2700, zielQuelle: 'LFV „Retten von Tieren“, Mittel 2021–2025',
    exposition: (g) => ew(g) + g.merkmale.landwBauten / 20, profil: 'tagsueber', saison: TIER, wetter: () => 1,
    meldung: ['Katze auf Baum', 'Rind in Güllegrube', 'Reh im Bach eingeklemmt', 'Hund in Notlage'],
  },
  {
    id: 'T-INSEKT', name: 'Insektenbekämpfung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 1800, zielQuelle: 'Anteil „Technisch, Rest“ – geschätzt (Saison nach BF Linz / Erfahrung)',
    exposition: (g) => ew(g), profil: 'tagsueber', saison: INSEKTEN,
    wetter: (k) => (k.l.hitze ? 1.5 : 1) * (k.l.regen ? 0.3 : 1),
    meldung: ['Wespennest an Hauseingang', 'Wespennest im Kindergarten'],
  },
  {
    id: 'T-NUTZWASSER', name: 'Wasserversorgung', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 1400, zielQuelle: 'LFV „Nutzwasser-/Wasserversorgungen“ 2021/22 (1.323/1.545)',
    exposition: (g) => ew(g) + g.merkmale.landwBauten / 20, profil: 'tagsueber',
    wetter: (k) => 0.3 + 2.5 * trockenWarm(k) + (k.l.hitze ? 1 : 0),
    meldung: ['Wasserversorgung für Hof (Brunnen trocken)', 'Trinkwassertransport'],
  },
  {
    id: 'T-ASSIST', name: 'Assistenz / Sicherungsdienst', art: 'Technisch', kategorie: 'technisch', alarmstufe: 1, mehrfach: 1,
    ziel: 5000, zielQuelle: 'Rest „Technisch, Rest“ – geschätzt',
    exposition: (g, sg) => ew(g) + 0.2 * sg, profil: 'tagsueber', wetter: (k) => (k.l.sturm ? 1.5 : 1),
    meldung: ['Assistenzleistung für Polizei', 'Absicherung einer Gefahrenstelle', 'Ausleuchten für Rettungsdienst'],
  },
];

/** Sturmschäden: flächig über Böenindex, lokal über Gewitter (Niederschlagsintensität als Stärke-Proxy) */
export function sturmFaktor(boe: number, gewitterRr: number, p: Record<string, number>): number {
  const flaechig = Math.max(0, boe - (p.sturmSchwelle ?? 15)) ** (p.sturmExponent ?? 2.5);
  return saettigung(flaechig + (p.gewitterSturm ?? 0) * Math.min(gewitterRr, 20), p.saettigungSturm ?? 25);
}

/**
 * Weiche Sättigung: ≈ x für kleine Werte, höchstens c. Begründung: Bei Extremlagen begrenzen Notruf-
 * und Alarmierungskapazität sowie die Zahl beschädigter Objekte die Einsätze je Stunde
 * (LFV 2023: Spitze „mehr als 500 Notrufe pro Stunde“ in ganz OÖ).
 */
export function saettigung(x: number, c: number): number {
  return c * (1 - Math.exp(-x / c));
}

/**
 * Wettereinfluss auf Verkehrsunfälle: relative Risiken aus Statistik Austria (Anteil der Unfälle unter
 * Bedingung) ÷ verkehrsgewichteter Häufigkeit der Bedingung (GeoSphere) – berechnet in scripts/calibrate.ts.
 * Licht: normiert je Tagesstunde, damit das Stundenprofil (das Dunkelheit im Jahresmittel bereits enthält)
 * nicht doppelt zählt.
 */
export function vuWetter(k: WetterKontext, p: Record<string, number>): number {
  let f = 1;
  if (k.l.schneefall) f *= p.rrSchnee ?? 1;
  else if (k.l.regen) f *= p.rrRegen ?? 1;
  if (k.l.glaette && !k.l.schneefall) f *= p.rrGlaette ?? 1;
  if (k.l.nebel) f *= p.rrNebel ?? 1;
  if (k.blendung) f *= p.rrBlendung ?? 1;
  if (k.licht === 'daemmerung') f *= p.rrDaemmerung ?? 1;
  else if (k.licht === 'nacht') f *= p.rrNacht ?? 1;
  // Normierung je Tagesstunde: Jahresmittel des Lichtfaktors zu dieser Stunde = 1 (kein Doppelzählen)
  return f / (p[`lichtNorm${k.stunde}`] ?? 1);
}

/** Tageszeitprofile: 24 Werte je Tagestyp (Mittel über die Woche ≈ 1). */
export const PROFILE: Record<Exclude<Profil, 'wetter'>, { werktag: number[]; samstag: number[]; sonntag: number[]; quelle: string }> = {
  // Statistik Austria 2025, Tab. 9: Unfälle nach Tagesstunde (Österreich). Wochenendnächte geschätzt angehoben,
  // Pendlerspitzen am Wochenende geschätzt abgesenkt (Tabelle liefert nur Randverteilungen).
  vu: (() => {
    const h = [412, 289, 218, 189, 221, 487, 1029, 1932, 1464, 1612, 2012, 2301, 2447, 2774, 3000, 3091, 3404, 3222, 2462, 1751, 1252, 982, 755, 519];
    const m = h.reduce((s, x) => s + x, 0) / 24;
    const wt = h.map((x) => x / m);
    const sa = wt.map((x, i) => x * (i < 5 ? 1.8 : i >= 6 && i <= 8 ? 0.5 : i >= 22 ? 1.4 : 0.95));
    const so = wt.map((x, i) => x * (i < 5 ? 2.0 : i >= 6 && i <= 9 ? 0.4 : 0.85));
    return { werktag: wt, samstag: sa, sonntag: so, quelle: 'Statistik Austria 2025 Tab. 9; Wochenende geschätzt' };
  })(),
  wohnen: {
    werktag: [0.5, 0.4, 0.35, 0.3, 0.3, 0.4, 0.7, 0.9, 0.9, 1.0, 1.1, 1.4, 1.5, 1.3, 1.1, 1.1, 1.3, 1.6, 1.8, 1.7, 1.5, 1.2, 0.9, 0.7],
    samstag: [0.6, 0.5, 0.4, 0.35, 0.3, 0.35, 0.5, 0.8, 1.0, 1.1, 1.2, 1.5, 1.6, 1.4, 1.2, 1.1, 1.2, 1.5, 1.7, 1.7, 1.5, 1.3, 1.0, 0.8],
    sonntag: [0.7, 0.55, 0.45, 0.35, 0.3, 0.3, 0.4, 0.6, 0.9, 1.1, 1.3, 1.6, 1.7, 1.4, 1.2, 1.1, 1.2, 1.5, 1.7, 1.6, 1.4, 1.2, 0.9, 0.7],
    quelle: 'geschätzt: Küchenbrände mittags/abends, nachts wenige Meldungen',
  },
  heizen: {
    werktag: [0.6, 0.5, 0.4, 0.4, 0.5, 0.9, 1.4, 1.5, 1.2, 1.0, 0.9, 0.9, 0.9, 0.9, 0.9, 1.0, 1.3, 1.6, 1.8, 1.7, 1.5, 1.2, 0.9, 0.7],
    samstag: [0.6, 0.5, 0.4, 0.4, 0.4, 0.6, 1.0, 1.3, 1.3, 1.2, 1.1, 1.0, 1.0, 1.0, 1.0, 1.1, 1.3, 1.6, 1.8, 1.7, 1.5, 1.2, 0.9, 0.7],
    sonntag: [0.6, 0.5, 0.4, 0.4, 0.4, 0.5, 0.8, 1.2, 1.3, 1.3, 1.2, 1.1, 1.0, 1.0, 1.0, 1.1, 1.3, 1.6, 1.8, 1.7, 1.5, 1.2, 0.9, 0.7],
    quelle: 'geschätzt: Anheizen morgens und abends',
  },
  gewerbe: {
    werktag: [0.4, 0.35, 0.35, 0.35, 0.4, 0.6, 1.2, 2.0, 2.3, 2.3, 2.2, 2.1, 1.9, 2.0, 2.1, 1.9, 1.5, 1.1, 0.8, 0.6, 0.5, 0.5, 0.45, 0.4],
    samstag: [0.4, 0.35, 0.35, 0.35, 0.35, 0.4, 0.6, 0.8, 1.0, 1.0, 1.0, 0.9, 0.8, 0.7, 0.6, 0.6, 0.6, 0.6, 0.6, 0.5, 0.5, 0.45, 0.4, 0.4],
    sonntag: [0.4, 0.35, 0.35, 0.35, 0.35, 0.35, 0.4, 0.5, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.55, 0.5, 0.5, 0.45, 0.45, 0.4, 0.4],
    quelle: 'geschätzt: BMA/Gewerbe überwiegend während Betriebszeiten (Arbeiten, Kochen, Staub, Dampf)',
  },
  tagsueber: {
    werktag: [0.3, 0.2, 0.15, 0.15, 0.2, 0.4, 0.8, 1.2, 1.4, 1.5, 1.6, 1.6, 1.5, 1.5, 1.6, 1.6, 1.6, 1.5, 1.4, 1.2, 1.0, 0.7, 0.5, 0.4],
    samstag: [0.4, 0.3, 0.2, 0.2, 0.2, 0.3, 0.6, 1.0, 1.3, 1.5, 1.6, 1.6, 1.5, 1.5, 1.5, 1.5, 1.5, 1.4, 1.3, 1.2, 1.0, 0.8, 0.6, 0.5],
    sonntag: [0.45, 0.35, 0.25, 0.2, 0.2, 0.25, 0.5, 0.8, 1.1, 1.3, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.4, 1.4, 1.3, 1.2, 1.0, 0.8, 0.6, 0.5],
    quelle: 'geschätzt: Meldungen überwiegend tagsüber',
  },
  freizeit: {
    werktag: [0.6, 0.5, 0.4, 0.3, 0.3, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.8, 1.7, 1.5, 1.2, 0.9, 0.7],
    samstag: [0.9, 0.7, 0.5, 0.4, 0.3, 0.3, 0.4, 0.5, 0.7, 0.9, 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 1.7, 1.8, 1.8, 1.7, 1.6, 1.4, 1.2, 1.0],
    sonntag: [1.0, 0.8, 0.6, 0.4, 0.3, 0.3, 0.4, 0.5, 0.7, 0.9, 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 1.7, 1.7, 1.6, 1.5, 1.4, 1.2, 1.0, 0.8],
    quelle: 'geschätzt: Kleinbrände/Flurbrände nachmittags und abends',
  },
};

/** Wochentagsfaktor (0 = Mo … 6 = So) für das VU-Profil: Statistik Austria 2025 Tab. 9 */
export const VU_WOCHENTAG = (() => {
  const w = [5393, 5629, 5777, 5575, 6160, 5180, 4111];
  const m = w.reduce((s, x) => s + x, 0) / 7;
  return w.map((x) => x / m);
})();

export const STICHWORT_BY_ID = new Map(STICHWORTE.map((s) => [s.id, s]));
