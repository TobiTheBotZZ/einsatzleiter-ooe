// Gemeinden, Bezirke und Einwohner für Oberösterreich (Statistik Austria, OGD, CC BY 4.0).
// Ergebnis:
//   data/raw/gemeinden-ooe.geojson   – vereinfachte Gemeindegrenzen (Topologie erhalten) + Einwohner
//   public/data/gemeinden.json       – Gemeinde-Attribute (GKZ, Name, Bezirk, Einwohner) für die App
//   public/data/bezirke.geojson      – Bezirksgrenzen (stärker vereinfacht)
//   public/data/ooe.geojson          – Landesgrenze (Dissolve der Gemeinden)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GemeindeProps } from '../src/engine/data-types';
import {
  download,
  ensureDir,
  PUBLIC_DATA,
  QUELLEN,
  RAW,
  readJson,
  roundCoords,
  run,
  writeJson,
  type FeatureCollection,
} from './lib/common';

const MAPSHAPER = resolve(import.meta.dirname, '../node_modules/.bin/mapshaper');
/** Vereinfachungstoleranz in Metern (in Lambert-Projektion, vor Umprojektion). */
const SIMPLIFY_GEM_M = 25;
const SIMPLIFY_BEZ_M = 150;

function unzip(zip: string, dir: string) {
  ensureDir(dir);
  run('unzip', ['-o', '-q', zip, '-d', dir]);
}

function einwohnerJeGemeinde(csvPath: string): Map<string, number> {
  // Format: C-A10-0;C-C11-0;C-GRGEMAKT-0;C-GALTEJ112-0;F-ISIS-1  (Jahr;Geschlecht;Gemeinde;Alter;Anzahl)
  const lines = readFileSync(csvPath, 'utf8').split(/\r?\n/);
  const header = lines[0]!.split(';');
  const iGem = header.indexOf('C-GRGEMAKT-0');
  const iN = header.indexOf('F-ISIS-1');
  if (iGem < 0 || iN < 0) throw new Error('Unerwartetes CSV-Format: ' + lines[0]);
  const m = new Map<string, number>();
  for (const l of lines.slice(1)) {
    if (!l) continue;
    const c = l.split(';');
    const gkz = c[iGem]!.replace('GRGEMAKT-', '');
    m.set(gkz, (m.get(gkz) ?? 0) + Number(c[iN]));
  }
  return m;
}

async function main() {
  console.log('Gemeinden/Bezirke/Einwohner (Statistik Austria)');
  const gemZip = resolve(RAW, 'gem_20260101.zip');
  const bezZip = resolve(RAW, 'polbez_20260101.zip');
  const bevCsv = resolve(RAW, 'OGD_bevstandjbab2002_BevStand_2026.csv');
  download(QUELLEN.gemeinden.url, gemZip);
  download(QUELLEN.bezirke.url, bezZip);
  download(QUELLEN.bevoelkerung.url, bevCsv);

  unzip(gemZip, resolve(RAW, 'gem'));
  unzip(bezZip, resolve(RAW, 'polbez'));

  // Gemeinden OÖ (GKZ beginnt mit 4), topologieerhaltend vereinfacht, nach WGS84.
  const gemOut = resolve(RAW, 'gemeinden-ooe.raw.geojson');
  run(MAPSHAPER, [
    resolve(RAW, 'gem/STATISTIK_AUSTRIA_GEM_20260101.shp'),
    '-filter', 'g_id.charAt(0) === "4"',
    '-simplify', `interval=${SIMPLIFY_GEM_M}`, 'keep-shapes',
    '-clean',
    '-proj', 'wgs84',
    '-o', gemOut, 'format=geojson', 'precision=0.000001', 'force',
  ]);
  const bezOut = resolve(RAW, 'bezirke-ooe.raw.geojson');
  run(MAPSHAPER, [
    resolve(RAW, 'polbez/STATISTIK_AUSTRIA_POLBEZ_20260101.shp'),
    '-filter', 'g_id.charAt(0) === "4"',
    '-simplify', `interval=${SIMPLIFY_BEZ_M}`, 'keep-shapes',
    '-proj', 'wgs84',
    '-o', bezOut, 'format=geojson', 'precision=0.00001', 'force',
  ]);
  const landRaw = resolve(RAW, 'ooe.raw.geojson');
  run(MAPSHAPER, [gemOut, '-dissolve', '-o', landRaw, 'format=geojson', 'precision=0.00001', 'force']);
  const land = readJson<{ geometries: { type: string; coordinates: unknown }[] }>(landRaw);
  writeJson(resolve(PUBLIC_DATA, 'ooe.geojson'), {
    type: 'FeatureCollection',
    features: land.geometries.map((geometry) => ({ type: 'Feature', properties: { name: 'Oberösterreich' }, geometry })),
  });

  const bez = readJson<FeatureCollection<{ g_id: string; g_name: string }>>(bezOut);
  const bezName = new Map(bez.features.map((f) => [f.properties.g_id, f.properties.g_name]));
  const einwohner = einwohnerJeGemeinde(bevCsv);

  const gem = readJson<FeatureCollection<{ g_id: string; g_name: string }>>(gemOut);
  const fehlend: string[] = [];
  const out: FeatureCollection<GemeindeProps> = {
    type: 'FeatureCollection',
    features: gem.features.map((f) => {
      const gkz = f.properties.g_id;
      const ew = einwohner.get(gkz);
      if (ew === undefined) fehlend.push(`${gkz} ${f.properties.g_name}`);
      const bezirkGkz = gkz.slice(0, 3);
      return {
        type: 'Feature',
        properties: {
          gkz,
          name: f.properties.g_name,
          bezirkGkz,
          bezirk: bezName.get(bezirkGkz) ?? `Bezirk ${bezirkGkz}`,
          einwohner: ew ?? 0,
          einwohnerStand: QUELLEN.bevoelkerung.stand,
        },
        geometry: { type: f.geometry.type, coordinates: roundCoords(f.geometry.coordinates) },
      };
    }),
  };
  out.features.sort((a, b) => a.properties.gkz.localeCompare(b.properties.gkz));
  if (fehlend.length) console.warn('  WARNUNG: keine Einwohnerzahl für', fehlend);

  writeJson(resolve(RAW, 'gemeinden-ooe.geojson'), out);
  // App braucht nur die Attribute; die Grenzen stecken in den Einsatzgebieten (areas.geojson).
  writeJson(resolve(PUBLIC_DATA, 'gemeinden.json'), out.features.map((f) => f.properties));
  writeJson(resolve(PUBLIC_DATA, 'bezirke.geojson'), {
    type: 'FeatureCollection',
    features: bez.features.map((f) => ({
      type: 'Feature',
      properties: { bezirkGkz: f.properties.g_id, name: f.properties.g_name },
      geometry: f.geometry,
    })),
  });
  const summe = out.features.reduce((s, f) => s + f.properties.einwohner, 0);
  console.log(`  ${out.features.length} Gemeinden, ${bez.features.length} Bezirke, ${summe} Einwohner (1.1.2026)`);
}

await main();
