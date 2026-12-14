// Web Worker: Straßengraph laden und Routen berechnen (blockiert den UI-Thread nicht).
import { dekodiereGraph, type Graph } from '../engine/routing/graph';
import { aufStrasse, KnotenIndex, route } from '../engine/routing/route';

let bereit: Promise<{ g: Graph; idx: KnotenIndex }> | null = null;
function lade() {
  bereit ??= fetch(`${import.meta.env.BASE_URL}data/strassen.bin`)
    .then((r) => {
      if (!r.ok) throw new Error(`strassen.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => {
      const g = dekodiereGraph(b);
      return { g, idx: new KnotenIndex(g) };
    });
  return bereit;
}

export type Anfrage =
  | { id: number; typ: 'route'; von: [number, number]; nach: [number, number]; vmax: number; wetter: number }
  | { id: number; typ: 'strasse'; p: [number, number] };

self.onmessage = async (ev: MessageEvent<Anfrage>) => {
  const a = ev.data;
  try {
    const { g, idx } = await lade();
    if (a.typ === 'route') {
      const r = route(g, idx, a.von, a.nach, { vmax: a.vmax, wetter: a.wetter });
      postMessage({ id: a.id, ok: true, route: r ?? null });
    } else {
      postMessage({ id: a.id, ok: true, p: aufStrasse(g, idx, a.p) });
    }
  } catch (e) {
    postMessage({ id: a.id, ok: false, fehler: e instanceof Error ? e.message : String(e) });
  }
};
