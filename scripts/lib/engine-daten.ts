// Lädt die statischen Daten für Engine-Läufe in Node (Kalibrierung, Headless-Simulation, Tests).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AreaProps, StationsFile } from '../../src/engine/data-types';
import type { MerkmaleFile } from '../../src/engine/incidents/features';
import { baueGebiete } from '../../src/engine/incidents/gebiete';
import { EinsatzModell, type ModellParameter } from '../../src/engine/incidents/model';
import { dekodiere, type JahresDaten } from '../../src/engine/weather/source';
import type { WetterJahr } from '../../src/engine/weather/types';

const ROOT = resolve(import.meta.dirname, '../..');
const PD = resolve(ROOT, 'public/data');
const json = <T>(p: string): T => JSON.parse(readFileSync(resolve(PD, p), 'utf8')) as T;

export const WETTERJAHRE = Array.from({ length: 11 }, (_, i) => 2015 + i);

export function ladeBasis() {
  const stationen = json<StationsFile>('stations.json').stationen;
  const areas = json<{ features: { properties: AreaProps }[] }>('areas.geojson').features;
  const merkmale = json<MerkmaleFile>('area-features.json');
  const gebiete = baueGebiete(stationen, areas, merkmale);
  return { stationen, areas, merkmale, gebiete };
}

export function ladeWetter(jahre = WETTERJAHRE): JahresDaten[] {
  return jahre.map((j) => dekodiere(json<WetterJahr>(`wetter/hist-${j}.json`)));
}

export function ladeModell(): EinsatzModell {
  const p = resolve(PD, 'modell.json');
  if (!existsSync(p)) throw new Error('public/data/modell.json fehlt – zuerst npm run data:calibrate');
  const params = JSON.parse(readFileSync(p, 'utf8')) as ModellParameter;
  return new EinsatzModell(params, ladeBasis().gebiete);
}
