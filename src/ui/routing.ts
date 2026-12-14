// Promise-Schnittstelle zum Routing-Worker. Fallback ohne Straßengraph: Luftlinie × 1,4 bei 45 km/h (geschätzt).
import { haversineM, type LngLat } from '../engine/geo/geo';
import type { Route } from '../engine/routing/route';
import type { Anfrage } from './routing.worker';

let worker: Worker | null = null;
let naechsteId = 1;
const offen = new Map<number, (x: { ok: boolean; route?: Route | null; p?: LngLat; fehler?: string }) => void>();

function w(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./routing.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
      const cb = offen.get(ev.data.id);
      offen.delete(ev.data.id);
      cb?.(ev.data);
    };
  }
  return worker;
}

/** Omit über eine Union verteilen */
type OhneId<T> = T extends unknown ? Omit<T, 'id' | 'graphUrl'> : never;

/** absolute URL des Straßengraphen (gegen die Seite aufgelöst, nicht gegen den Worker) */
const GRAPH_URL = new URL(`${import.meta.env.BASE_URL}data/strassen.bin`, document.baseURI).href;

function frage<T>(a: OhneId<Anfrage>): Promise<T> {
  const id = naechsteId++;
  return new Promise((res) => {
    offen.set(id, res as never);
    w().postMessage({ ...a, id, graphUrl: GRAPH_URL } as Anfrage);
  });
}

export function luftlinienRoute(von: LngLat, nach: LngLat): Route {
  const d = haversineM(von, nach) * 1.4;
  const zeitS = d / (45 / 3.6);
  return { zeitS, laengeM: d, geo: [von, nach], zeitAn: [0, zeitS] };
}

export async function berechneRoute(von: LngLat, nach: LngLat, vmax: number, wetter: number): Promise<Route> {
  const r = await frage<{ ok: boolean; route?: Route | null; fehler?: string }>({ typ: 'route', von, nach, vmax, wetter });
  if (r.ok && r.route) return r.route;
  console.warn('Routing nicht möglich, Luftlinie verwendet', r.fehler);
  return luftlinienRoute(von, nach);
}

export async function aufStrasse(p: LngLat): Promise<LngLat> {
  const r = await frage<{ ok: boolean; p?: LngLat }>({ typ: 'strasse', p });
  return r.ok && r.p ? r.p : p;
}

/** Graph im Hintergrund vorladen */
export function routingVorwaermen() {
  void aufStrasse([14.0, 48.0]);
}
