import type { AreaProps, Station } from '../data-types';
import type { MerkmaleFile } from './features';
import type { Gebiet } from './model';

/** Gebiete für das Modell aus den statischen Daten zusammensetzen (App und Skripte). */
export function baueGebiete(stationen: Station[], areas: { properties: AreaProps }[], merkmale: MerkmaleFile): Gebiet[] {
  const st = new Map(stationen.map((s) => [s.id, s]));
  return areas
    .map(({ properties: a }) => {
      const s = st.get(a.stationId);
      const m = merkmale.gebiete[a.stationId];
      if (!s || !m) return undefined;
      return {
        id: s.id,
        name: s.name,
        lon: s.lon,
        lat: s.lat,
        region: m.region,
        nachbarn: a.nachbarn,
        einwohner: a.einwohner,
        flaecheKm2: a.flaecheKm2,
        merkmale: m,
      } satisfies Gebiet;
    })
    .filter((g): g is Gebiet => !!g);
}
