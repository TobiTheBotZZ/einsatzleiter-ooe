// Wetter-Datentypen (Engine, ohne DOM)

/** Klimaregionen laut Spielkonzept. */
export type KlimaRegion = 'alpenvorland' | 'muehlviertel' | 'gebirge';
export const KLIMAREGIONEN: KlimaRegion[] = ['alpenvorland', 'muehlviertel', 'gebirge'];

export const REGION_NAME: Record<KlimaRegion, string> = {
  alpenvorland: 'Alpenvorland',
  muehlviertel: 'Mühlviertel',
  gebirge: 'Salzkammergut/Gebirge',
};

/** Repräsentative TAWES-Station (GeoSphere Austria) je Region – Quelle der Historie und Generator-Anpassung. */
export const REGIONEN_STATION: Record<KlimaRegion, { id: number; name: string; lat: number; lon: number; hoehe: number }> = {
  alpenvorland: { id: 5000, name: 'Linz Hörsching Flughafen', lat: 48.23528, lon: 14.18806, hoehe: 298 },
  muehlviertel: { id: 1602, name: 'Freistadt', lat: 48.49472, lon: 14.50639, hoehe: 539 },
  gebirge: { id: 9618, name: 'Bad Ischl', lat: 47.70619, lon: 13.64714, hoehe: 507 },
};

/** Stündliches Wetter einer Region (Engine-intern, physikalische Einheiten). */
export interface Wetter {
  /** Lufttemperatur 2 m, °C */
  t: number;
  /** Niederschlag der Stunde, mm */
  rr: number;
  /** Spitzenböe, m/s */
  ffx: number;
  /** Schneehöhe, cm */
  sh: number;
  /** relative Feuchte, % */
  rf: number;
  /** Sonnenscheindauer der Stunde, h (0–1) */
  so: number;
}

/** Abgeleitete Wetterlage für λ-Faktoren und Anzeige. */
export interface WetterLage {
  regen: boolean;
  starkregen: boolean; // ≥ 10 mm/h
  schneefall: boolean;
  glaette: boolean; // Glatteis/Reifglätte-Risiko
  nebel: boolean; // Heuristik aus Feuchte + Wind (keine Sichtweite in den Daten)
  sturm: boolean; // Böen ≥ 20 m/s (72 km/h)
  orkan: boolean; // Böen ≥ 28 m/s (≈100 km/h)
  gewitter: boolean; // Heuristik: Sommer, ≥ 8 mm/h
  hitze: boolean; // ≥ 30 °C
  frost: boolean; // ≤ 0 °C
  schneedecke: boolean; // ≥ 5 cm
  /** 0–1: Trockenheit (für Flur-/Waldbrand), aus Niederschlagsdefizit der letzten 21 Tage */
  trockenheit: number;
  /** mm Niederschlag der letzten 72 h (Hochwasser-/Überflutungsindex) */
  ns72h: number;
}

/** Kompakte Jahresreihe (public/data/wetter/hist-<jahr>.json). */
export interface WetterJahr {
  jahr: number;
  quelle: string;
  /** Multiplikator je Feld (Werte sind als ganze Zahlen gespeichert) */
  skala: { t: number; rr: number; ffx: number; sh: number; rf: number; so: number };
  regionen: Record<
    KlimaRegion,
    { station: string; fehlendAnteil: number; t: number[]; rr: number[]; ffx: number[]; sh: number[]; rf: number[]; so: number[] }
  >;
}
