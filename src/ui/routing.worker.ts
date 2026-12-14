// Web Worker: Straßengraph laden und Routen berechnen (blockiert den UI-Thread nicht).
import { dekodiereGraph, type Graph } from '../engine/routing/graph';
import { aufStrasse, KnotenIndex, route } from '../engine/routing/route';

let bereit: Promise<{ g: Graph; idx: KnotenIndex }> | null = null;
/**
 * Die Graph-URL kommt absolut vom Hauptthread: ein relativer Pfad (BASE_URL './') würde im Worker gegen dessen
 * eigene Adresse (…/assets/) aufgelöst und liefe ins Leere – dann gäbe es nur Luftlinien-Routen.
 */
function lade(url: string) {
  bereit ??= fetch(url)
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
  | { id: number; graphUrl: string; typ: 'route'; von: [number, number]; nach: [number, number]; vmax: number; wetter: number }
  | { id: number; graphUrl: string; typ: 'strasse'; p: [number, number] };

self.onmessage = async (ev: MessageEvent<Anfrage>) => {
  const a = ev.data;
  try {
    const { g, idx } = await lade(a.graphUrl);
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
