import type { KlimaRegion } from '../weather/types';

/** Exposition eines Einsatzgebiets (aus OSM, scripts/build-features.ts). Alles Näherungen. */
export interface GebietsMerkmale {
  strassenKm: {
    autobahn: number;
    schnellstrasse: number;
    /** highway=primary – in AT überwiegend B-Straßen */
    bundesstrasse: number;
    /** highway=secondary – überwiegend L-Straßen */
    landesstrasse: number;
    /** tertiary + unclassified */
    gemeindestrasse: number;
    /** residential + living_street */
    ortsstrasse: number;
  };
  industrieKm2: number;
  gewerbeKm2: number;
  waldKm2: number;
  flussKm: number;
  /** Donau, Inn, Traun, Enns, Salzach, Steyr */
  grossflussKm: number;
  bahnKm: number;
  /** Objekte mit typischer Brandmeldeanlage: Schulen, Kindergärten, Heime, Spitäler, Hotels, Märkte */
  bmaObjekte: number;
  gewerbeBauten: number;
  landwBauten: number;
  region: KlimaRegion;
}

export interface MerkmaleFile {
  meta: { erzeugt: string; quelle: string; lizenz: string };
  gebiete: Record<string, GebietsMerkmale>;
  regionJeGemeinde: Record<string, KlimaRegion>;
}
