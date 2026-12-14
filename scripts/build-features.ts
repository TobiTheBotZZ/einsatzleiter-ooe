// Gebietsmerkmale (Exposition) je Einsatzgebiet aus OSM + Klimaregion.
// Zuordnung eines Punkts zum Gebiet = nächste öffentliche Wache innerhalb seiner Gemeinde
// (identisch mit der Voronoi-Konstruktion in build-areas.ts); Gemeinden ohne Wache → zugeschlagene Wache.
//
// Ergebnis: public/data/area-features.json
import { resolve } from 'node:path';
import type { AreaProps, GemeindeProps, StationsFile } from '../src/engine/data-types';
import type { GebietsMerkmale, MerkmaleFile } from '../src/engine/incidents/features';
import {
  haversineM,
  polygonAreaM2,
  pointInPolygon,
  pointOnSurface,
  PolygonIndex,
  toLocalM,
  toMultiPolygon,
  type LngLat,
  type Polygon,
} from '../src/engine/geo/geo';
import type { KlimaRegion } from '../src/engine/weather/types';
import { osmStand, PUBLIC_DATA, QUELLEN, RAW, readGeoJsonSeq, readJson, writeJson, type FeatureCollection } from './lib/common';

const STRASSE: Record<string, keyof GebietsMerkmale['strassenKm']> = {
  motorway: 'autobahn',
  motorway_link: 'autobahn',
  trunk: 'schnellstrasse',
  trunk_link: 'schnellstrasse',
  primary: 'bundesstrasse',
  primary_link: 'bundesstrasse',
  secondary: 'landesstrasse',
  tertiary: 'gemeindestrasse',
  unclassified: 'gemeindestrasse',
  residential: 'ortsstrasse',
  living_street: 'ortsstrasse',
};
/** Große Flüsse mit Hochwasserrelevanz (Donau, Inn, Traun, Enns, Salzach, Steyr) */
const GROSSE_FLUESSE = /^(donau|inn|traun|enns|salzach|steyr)$/i;
const BMA_AMENITY = /^(school|kindergarten|hospital|nursing_home|college|university|clinic)$/;
const LANDW = /^(farm|barn|farm_auxiliary|stable|cowshed)$/;
const GEWERBE_BAU = /^(industrial|warehouse|commercial|retail|office|manufacture)$/;

function leer(): GebietsMerkmale {
  return {
    strassenKm: { autobahn: 0, schnellstrasse: 0, bundesstrasse: 0, landesstrasse: 0, gemeindestrasse: 0, ortsstrasse: 0 },
    industrieKm2: 0,
    gewerbeKm2: 0,
    waldKm2: 0,
    flussKm: 0,
    grossflussKm: 0,
    bahnKm: 0,
    bmaObjekte: 0,
    gewerbeBauten: 0,
    landwBauten: 0,
    region: 'alpenvorland',
  };
}

async function main() {
  console.log('Gebietsmerkmale');
  const gem = readJson<FeatureCollection<GemeindeProps>>(resolve(RAW, 'gemeinden-ooe.geojson')).features;
  const st = readJson<StationsFile>(resolve(PUBLIC_DATA, 'stations.json')).stationen.filter((s) => s.typ !== 'BtF');
  const areas = readJson<FeatureCollection<AreaProps>>(resolve(PUBLIC_DATA, 'areas.geojson')).features.map((f) => f.properties);

  const gemIdx = new PolygonIndex<string>();
  for (const g of gem) gemIdx.add(toMultiPolygon(g.geometry), g.properties.gkz);
  const stJeGem = new Map<string, typeof st>();
  for (const s of st) stJeGem.set(s.gkz, [...(stJeGem.get(s.gkz) ?? []), s]);
  for (const a of areas)
    for (const gkz of a.zugeschlageneGemeinden) stJeGem.set(gkz, st.filter((s) => s.id === a.stationId));
  const stLocal = new Map(st.map((s) => [s.id, toLocalM([s.lon, s.lat])]));

  function gebiet(p: LngLat): string | undefined {
    const gkz = gemIdx.find(p);
    if (!gkz) return undefined;
    const k = stJeGem.get(gkz);
    if (!k?.length) return undefined;
    if (k.length === 1) return k[0]!.id;
    const [px, py] = toLocalM(p);
    let best = k[0]!.id, bd = Infinity;
    for (const s of k) {
      const [sx, sy] = stLocal.get(s.id)!;
      const d = (sx - px) ** 2 + (sy - py) ** 2;
      if (d < bd) { bd = d; best = s.id; }
    }
    return best;
  }

  const m = new Map<string, GebietsMerkmale>(st.map((s) => [s.id, leer()]));
  const addLinie = (coords: LngLat[], fn: (g: GebietsMerkmale, km: number) => void) => {
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1]!, b = coords[i]!;
      const id = gebiet([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      if (id) fn(m.get(id)!, haversineM(a, b) / 1000);
    }
  };
  /** Fläche auf Gebiete verteilen: große Polygone über Rasterpunkte, kleine über inneren Punkt. */
  const addFlaeche = (poly: Polygon, fn: (g: GebietsMerkmale, km2: number) => void) => {
    const km2 = polygonAreaM2(poly) / 1e6;
    if (km2 < 0.3) {
      const id = gebiet(pointOnSurface([poly]));
      if (id) fn(m.get(id)!, km2);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of poly[0]!) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const n = Math.min(60, Math.max(6, Math.round(Math.sqrt(km2) * 6)));
    const pts: LngLat[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const p: LngLat = [minX + ((i + 0.5) * (maxX - minX)) / n, minY + ((j + 0.5) * (maxY - minY)) / n];
        if (pointInPolygon(p, poly)) pts.push(p);
      }
    if (!pts.length) pts.push(pointOnSurface([poly]));
    for (const p of pts) {
      const id = gebiet(p);
      if (id) fn(m.get(id)!, km2 / pts.length);
    }
  };
  const punkt = (g: { type: string; coordinates: any }): LngLat =>
    g.type === 'Point' ? g.coordinates : pointOnSurface(g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

  const donau: LngLat[][] = [];
  let n = 0;
  for await (const f of readGeoJsonSeq(resolve(RAW, 'features.geojsonseq'))) {
    n++;
    const p = f.properties as Record<string, string>;
    const g = f.geometry;
    const linie = g.type === 'LineString' ? (g.coordinates as LngLat[]) : null;
    const flaechen: Polygon[] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    if (p.highway && linie && STRASSE[p.highway]) {
      const k = STRASSE[p.highway]!;
      addLinie(linie, (x, km) => (x.strassenKm[k] += km));
    } else if (p.waterway === 'river' && linie) {
      const gross = GROSSE_FLUESSE.test(p.name ?? '');
      if (/^donau$/i.test(p.name ?? '')) donau.push(linie);
      addLinie(linie, (x, km) => { x.flussKm += km; if (gross) x.grossflussKm += km; });
    } else if (p.railway === 'rail' && linie) {
      addLinie(linie, (x, km) => (x.bahnKm += km));
    } else if (flaechen.length && (p.landuse === 'industrial')) {
      for (const poly of flaechen) addFlaeche(poly, (x, a) => (x.industrieKm2 += a));
    } else if (flaechen.length && (p.landuse === 'commercial' || p.landuse === 'retail')) {
      for (const poly of flaechen) addFlaeche(poly, (x, a) => (x.gewerbeKm2 += a));
    } else if (flaechen.length && (p.landuse === 'forest' || p.natural === 'wood')) {
      for (const poly of flaechen) addFlaeche(poly, (x, a) => (x.waldKm2 += a));
    }
    // Objekte: geschlossene Wege exportiert osmium als Linie UND Fläche → Linien hier überspringen,
    // sonst würde doppelt gezählt.
    if (g.type === 'LineString') continue;
    if (BMA_AMENITY.test(p.amenity ?? '') || /nursing_home|assisted_living/.test(p.social_facility ?? '') || p.tourism === 'hotel' || /supermarket|mall|department_store|doityourself/.test(p.shop ?? '')) {
      const id = gebiet(punkt(g));
      if (id) m.get(id)!.bmaObjekte++;
    } else if (p.building && GEWERBE_BAU.test(p.building)) {
      const id = gebiet(punkt(g));
      if (id) m.get(id)!.gewerbeBauten++;
    } else if (p.building && LANDW.test(p.building)) {
      const id = gebiet(punkt(g));
      if (id) m.get(id)!.landwBauten++;
    } else if (p.building && /school|hospital|hotel/.test(p.building)) {
      const id = gebiet(punkt(g));
      if (id) m.get(id)!.bmaObjekte++;
    }
  }
  console.log(`  ${n} OSM-Objekte verarbeitet`);

  // Klimaregion je Gemeinde (Heuristik, siehe docs/kalibrierung.md):
  //   Mühlviertel = nördlich der Donau; Salzkammergut/Gebirge = Bezirke Gmunden, Kirchdorf, Steyr-Land,
  //   Vöcklabruck südlich 47,94° N; sonst Alpenvorland.
  const donauBreite = (lon: number): number | undefined => {
    let best: number | undefined, bd = Infinity;
    for (const l of donau)
      for (const [x, y] of l) {
        const d = Math.abs(x - lon);
        if (d < bd) { bd = d; best = y; }
      }
    return bd < 0.05 ? best : undefined;
  };
  const GEBIRGE_BEZ = new Set(['Gmunden', 'Kirchdorf', 'Steyr-Land', 'Vöcklabruck']);
  const regionGem = new Map<string, KlimaRegion>();
  for (const g of gem) {
    const c = pointOnSurface(toMultiPolygon(g.geometry));
    const db = donauBreite(c[0]);
    let r: KlimaRegion = 'alpenvorland';
    if (db !== undefined && c[1] > db + 0.005 && c[0] > 13.4) r = 'muehlviertel';
    else if (GEBIRGE_BEZ.has(g.properties.bezirk) && c[1] < 47.94) r = 'gebirge';
    regionGem.set(g.properties.gkz, r);
  }
  for (const s of st) m.get(s.id)!.region = regionGem.get(s.gkz)!;

  const runden = (x: GebietsMerkmale) => {
    for (const k of Object.keys(x.strassenKm) as (keyof GebietsMerkmale['strassenKm'])[]) x.strassenKm[k] = Math.round(x.strassenKm[k] * 100) / 100;
    for (const k of ['industrieKm2', 'gewerbeKm2', 'waldKm2', 'flussKm', 'grossflussKm', 'bahnKm'] as const) x[k] = Math.round(x[k] * 1000) / 1000;
    return x;
  };
  const out: MerkmaleFile = {
    meta: { erzeugt: new Date().toISOString(), quelle: `${QUELLEN.osm.name}, Stand ${osmStand()}`, lizenz: QUELLEN.osm.lizenz },
    gebiete: Object.fromEntries([...m].map(([id, x]) => [id, runden(x)])),
    regionJeGemeinde: Object.fromEntries(regionGem),
  };
  writeJson(resolve(PUBLIC_DATA, 'area-features.json'), out);
  const summe = (f: (x: GebietsMerkmale) => number) => Math.round([...m.values()].reduce((s, x) => s + f(x), 0));
  console.log('  Summen OÖ:', {
    autobahnKm: summe((x) => x.strassenKm.autobahn),
    bundesKm: summe((x) => x.strassenKm.bundesstrasse),
    landesKm: summe((x) => x.strassenKm.landesstrasse),
    gemeindeKm: summe((x) => x.strassenKm.gemeindestrasse),
    industrieKm2: summe((x) => x.industrieKm2),
    waldKm2: summe((x) => x.waldKm2),
    bmaObjekte: summe((x) => x.bmaObjekte),
    landwBauten: summe((x) => x.landwBauten),
    regionen: [...regionGem.values()].reduce((a, r) => ({ ...a, [r]: (a[r] ?? 0) + 1 }), {} as Record<string, number>),
  });
}

await main();
