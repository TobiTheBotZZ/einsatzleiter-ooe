import type { Feature, FeatureCollection, MultiPolygon } from 'geojson';
import type { AreaProps, GemeindeProps, StationsFile } from '../engine/data-types';

const BASE = import.meta.env.BASE_URL;

async function getJson<T>(pfad: string): Promise<T> {
  const r = await fetch(`${BASE}data/${pfad}`);
  if (!r.ok) throw new Error(`Daten ${pfad} nicht ladbar (${r.status})`);
  return (await r.json()) as T;
}

export type AreaFeature = Feature<MultiPolygon, AreaProps>;
export type AreaCollection = FeatureCollection<MultiPolygon, AreaProps>;

export const ladeStationen = () => getJson<StationsFile>('stations.json');
export const ladeGebiete = () => getJson<AreaCollection>('areas.geojson');
export const ladeGemeinden = () => getJson<GemeindeProps[]>('gemeinden.json');
export const ladeBezirke = () => getJson<FeatureCollection>('bezirke.geojson');
export const ladeLand = () => getJson<FeatureCollection>('ooe.geojson');
