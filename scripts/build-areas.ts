// Einsatzgebiete: Voronoi der öffentlichen Stationen je Gemeinde, auf die Gemeindegrenze zugeschnitten.
// Gemeinden ohne Station werden der nächstgelegenen Station zugeschlagen (im Bericht gelistet).
// Einwohner: ganze Gemeinde → Statistik Austria; geteilte Gemeinde → Aufteilung nach Anteil der
// Wohngebäude aus OSM (als "geschätzt" gekennzeichnet).
//
// Ergebnis: public/data/areas.geojson
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AreaProps, GemeindeProps, StationsFile } from '../src/engine/data-types';
import {
  haversineM,
  multiPolygonAreaM2,
  pointOnSurface,
  PolygonIndex,
  toLocalM,
  toMultiPolygon,
  type LngLat,
  type MultiPolygon,
} from '../src/engine/geo/geo';
import { nachbarnUeberStuetzpunkte, union, voronoiInPolygon } from './lib/areas';
import {
  PUBLIC_DATA,
  RAW,
  readGeoJsonSeq,
  readJson,
  roundCoords,
  run,
  writeJson,
  type FeatureCollection,
} from './lib/common';

/** building=* Werte, die als Wohngebäude gezählt werden ("yes" ist mehrdeutig, aber dominant). */
const WOHNGEBAEUDE = new Set([
  'yes', 'house', 'residential', 'apartments', 'detached', 'semidetached_house', 'terrace',
  'farm', 'bungalow', 'dormitory', 'farmhouse',
]);

/** Gebäude-Schwerpunkte (nur Wohngebäude) als Float32-Paare, gecacht in data/raw/wohngebaeude.f32 */
async function wohngebaeude(): Promise<Float32Array> {
  const cache = resolve(RAW, 'wohngebaeude.f32');
  if (existsSync(cache)) {
    const b = readFileSync(cache);
    return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  }
  const pbf = resolve(RAW, 'oberosterreich-latest.osm.pbf');
  const filt = resolve(RAW, 'buildings.osm.pbf');
  const seq = resolve(RAW, 'buildings.geojsonseq');
  console.log('  extrahiere Gebäude (einmalig, dauert ~1 min)…');
  run('osmium', ['tags-filter', pbf, 'w/building', 'r/building', '-o', filt, '--overwrite']);
  run('osmium', ['export', filt, '-f', 'geojsonseq', '--geometry-types=polygon', '-o', seq, '--overwrite']);
  const out: number[] = [];
  let alle = 0;
  for await (const f of readGeoJsonSeq(seq)) {
    alle++;
    const b = String((f.properties as Record<string, unknown>).building ?? '');
    if (!WOHNGEBAEUDE.has(b)) continue;
    const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]) as LngLat[];
    let x = 0, y = 0;
    for (const p of ring) { x += p[0]; y += p[1]; }
    out.push(x / ring.length, y / ring.length);
  }
  console.log(`  ${alle} Gebäude, davon ${out.length / 2} als Wohngebäude gezählt`);
  const arr = new Float32Array(out);
  writeFileSync(cache, Buffer.from(arr.buffer));
  return arr;
}

async function main() {
  console.log('Einsatzgebiete');
  const gemFc = readJson<FeatureCollection<GemeindeProps>>(resolve(RAW, 'gemeinden-ooe.geojson'));
  const st = readJson<StationsFile>(resolve(PUBLIC_DATA, 'stations.json')).stationen;
  // BtF haben kein öffentliches Einsatzgebiet (nur ihr Werksgelände).
  const oeffentlich = st.filter((s) => s.typ !== 'BtF');

  const gemeinden = gemFc.features.map((f) => ({ ...f.properties, mp: toMultiPolygon(f.geometry) }));
  const gemIdx = new PolygonIndex<string>();
  for (const g of gemeinden) gemIdx.add(g.mp, g.gkz);

  // Wohngebäude je Gemeinde → Zuordnung zur nächsten Station der Gemeinde (= Voronoi-Zelle).
  const geb = await wohngebaeude();
  const gebJeStation = new Map<string, number>();
  const gebJeGemeinde = new Map<string, number>();
  const stJeGem = new Map<string, typeof oeffentlich>();
  for (const s of oeffentlich) stJeGem.set(s.gkz, [...(stJeGem.get(s.gkz) ?? []), s]);
  const stLocal = new Map(oeffentlich.map((s) => [s.id, toLocalM([s.lon, s.lat])]));
  for (let i = 0; i < geb.length; i += 2) {
    const p: LngLat = [geb[i]!, geb[i + 1]!];
    const gkz = gemIdx.find(p);
    if (!gkz) continue;
    gebJeGemeinde.set(gkz, (gebJeGemeinde.get(gkz) ?? 0) + 1);
    const kand = stJeGem.get(gkz);
    if (!kand?.length) continue;
    const [px, py] = toLocalM(p);
    let best = kand[0]!, bd = Infinity;
    for (const s of kand) {
      const [sx, sy] = stLocal.get(s.id)!;
      const d = (sx - px) ** 2 + (sy - py) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    gebJeStation.set(best.id, (gebJeStation.get(best.id) ?? 0) + 1);
  }

  // Teilgebiete je Station
  const teile = new Map<string, MultiPolygon[]>(oeffentlich.map((s) => [s.id, []]));
  const props = new Map<string, AreaProps>();
  for (const s of oeffentlich)
    props.set(s.id, {
      stationId: s.id, gkz: [], zugeschlageneGemeinden: [], flaecheKm2: 0, einwohner: 0,
      einwohnerQuelle: 'statistik-austria', gebaeude: 0, nachbarn: [],
    });

  for (const g of gemeinden) {
    const ss = stJeGem.get(g.gkz) ?? [];
    if (ss.length === 0) {
      // Gemeinde ohne Station → nächste öffentliche Station (vom inneren Punkt der Gemeinde)
      const c = pointOnSurface(g.mp);
      let best = oeffentlich[0]!, bd = Infinity;
      for (const s of oeffentlich) {
        const d = haversineM(c, [s.lon, s.lat]);
        if (d < bd) { bd = d; best = s; }
      }
      teile.get(best.id)!.push(g.mp);
      const p = props.get(best.id)!;
      p.gkz.push(g.gkz);
      p.zugeschlageneGemeinden.push(g.gkz);
      p.einwohner += g.einwohner;
      p.gebaeude += gebJeGemeinde.get(g.gkz) ?? 0;
      continue;
    }
    const zellen = voronoiInPolygon(ss.map((s) => [s.lon, s.lat] as LngLat), g.mp);
    const gebGesamt = ss.reduce((sum, s) => sum + (gebJeStation.get(s.id) ?? 0), 0);
    ss.forEach((s, i) => {
      teile.get(s.id)!.push(zellen[i]!);
      const p = props.get(s.id)!;
      p.gkz.push(g.gkz);
      const n = gebJeStation.get(s.id) ?? 0;
      p.gebaeude += n;
      if (ss.length === 1) p.einwohner += g.einwohner;
      else {
        // Anteil der Wohngebäude; ohne Gebäudedaten gleichmäßig
        const anteil = gebGesamt > 0 ? n / gebGesamt : 1 / ss.length;
        p.einwohner += g.einwohner * anteil;
        p.einwohnerQuelle = 'geschaetzt';
      }
    });
  }

  const gebiete = oeffentlich.map((s) => ({ id: s.id, mp: union(teile.get(s.id)!) }));
  const nachbarn = nachbarnUeberStuetzpunkte(gebiete);

  const fc: FeatureCollection<AreaProps> = {
    type: 'FeatureCollection',
    features: gebiete.map((g) => {
      const p = props.get(g.id)!;
      p.flaecheKm2 = Math.round(multiPolygonAreaM2(g.mp) / 1e4) / 100;
      p.einwohner = Math.round(p.einwohner);
      p.nachbarn = [...nachbarn.get(g.id)!].sort();
      return { type: 'Feature', id: g.id, properties: p, geometry: { type: 'MultiPolygon', coordinates: roundCoords(g.mp, 5) } };
    }),
  };
  writeJson(resolve(PUBLIC_DATA, 'areas.geojson'), fc);
  const ohneNachbarn = fc.features.filter((f) => f.properties.nachbarn.length === 0).length;
  const summeEw = fc.features.reduce((s, f) => s + f.properties.einwohner, 0);
  const summeKm2 = fc.features.reduce((s, f) => s + f.properties.flaecheKm2, 0);
  console.log(`  ${fc.features.length} Gebiete, ${summeKm2.toFixed(0)} km², ${summeEw} Einwohner, ohne Nachbarn: ${ohneNachbarn}`);
}

await main();
