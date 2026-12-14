// A*-Routing auf dem Straßengraph (Fahrzeit), nächster Knoten über Rasterindex.
import { haversineM, type LngLat } from '../geo/geo';
import { kantenZeit, type FahrtBedingungen, type Graph } from './graph';

export interface Route {
  /** Fahrzeit in Sekunden */
  zeitS: number;
  laengeM: number;
  /** Polylinie [lon, lat] von Start bis Ziel (inkl. Anbindung vom/zum Graphknoten) */
  geo: LngLat[];
  /** kumulierte Zeit (s) je Punkt der Polylinie – für Positionsinterpolation */
  zeitAn: number[];
}

/** Rasterindex für „nächster Knoten“ (≈ 1 km Zellen) */
export class KnotenIndex {
  private zellen = new Map<number, number[]>();
  constructor(private g: Graph, private zelle = 0.01) {
    for (let i = 0; i < g.n; i++) {
      const k = this.key(g.lon[i]!, g.lat[i]!);
      const a = this.zellen.get(k);
      if (a) a.push(i);
      else this.zellen.set(k, [i]);
    }
  }
  private key(x: number, y: number) {
    return Math.floor(x / this.zelle) * 100000 + Math.floor(y / this.zelle);
  }
  naechster(p: LngLat): number {
    const cx = Math.floor(p[0] / this.zelle), cy = Math.floor(p[1] / this.zelle);
    let best = -1, bd = Infinity;
    for (let r = 0; r < 30 && (best < 0 || r < 2); r++)
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          for (const i of this.zellen.get((cx + dx) * 100000 + (cy + dy)) ?? []) {
            const d = (this.g.lon[i]! - p[0]) ** 2 * 0.444 + (this.g.lat[i]! - p[1]) ** 2;
            if (d < bd) { bd = d; best = i; }
          }
        }
    return best;
  }
}

/** Binärer Min-Heap über (Priorität, Knoten) */
class Heap {
  private p: number[] = [];
  private v: number[] = [];
  get size() { return this.p.length; }
  push(prio: number, val: number) {
    const p = this.p, v = this.v;
    let i = p.length;
    p.push(prio); v.push(val);
    while (i > 0) {
      const e = (i - 1) >> 1;
      if (p[e]! <= prio) break;
      p[i] = p[e]!; v[i] = v[e]!; i = e;
    }
    p[i] = prio; v[i] = val;
  }
  pop(): number {
    const p = this.p, v = this.v;
    const top = v[0]!;
    const lp = p.pop()!, lv = v.pop()!;
    if (p.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= p.length) break;
        if (c + 1 < p.length && p[c + 1]! < p[c]!) c++;
        if (p[c]! >= lp) break;
        p[i] = p[c]!; v[i] = v[c]!; i = c;
      }
      p[i] = lp; v[i] = lv;
    }
    return top;
  }
}

/** Anbindung Punkt ↔ Graphknoten (Luftlinie × 1,3 mit 15 km/h – Zufahrt, Hofeinfahrt) – geschätzt */
const ANBINDUNG_KMH = 15;

export function route(g: Graph, idx: KnotenIndex, von: LngLat, nach: LngLat, b: FahrtBedingungen): Route | undefined {
  const s = idx.naechster(von), z = idx.naechster(nach);
  if (s < 0 || z < 0) return undefined;
  const n = g.n;
  const dist = new Float64Array(n).fill(Infinity);
  const vorKante = new Int32Array(n).fill(-1);
  const vorKnoten = new Int32Array(n).fill(-1);
  const fertig = new Uint8Array(n);
  const vMax = Math.min(100, b.vmax) / 3.6; // zulässige Heuristik (nie schneller als Klassenmaximum)
  const ziel: LngLat = [g.lon[z]!, g.lat[z]!];
  const h = (i: number) => haversineM([g.lon[i]!, g.lat[i]!], ziel) / vMax;
  const heap = new Heap();
  dist[s] = 0;
  heap.push(h(s), s);
  while (heap.size) {
    const u = heap.pop();
    if (fertig[u]) continue;
    fertig[u] = 1;
    if (u === z) break;
    for (let j = g.adjStart[u]!; j < g.adjStart[u + 1]!; j++) {
      const k = g.adjKante[j]!;
      const w = g.adjRueck[j] ? g.von[k]! : g.nach[k]!;
      const nd = dist[u]! + kantenZeit(g, k, b);
      if (nd < dist[w]!) {
        dist[w] = nd;
        vorKante[w] = k;
        vorKnoten[w] = u;
        heap.push(nd + h(w), w);
      }
    }
  }
  if (!Number.isFinite(dist[z]!)) return undefined;
  // Pfad rekonstruieren
  const geo: LngLat[] = [];
  const zeitAn: number[] = [];
  const kanten: [number, number][] = [];
  for (let x = z; x !== s; x = vorKnoten[x]!) kanten.push([vorKante[x]!, x]);
  kanten.reverse();
  const anb = (a: LngLat, c: LngLat) => (haversineM(a, c) * 1.3) / (ANBINDUNG_KMH / 3.6);
  let t = 0, laenge = 0;
  geo.push(von); zeitAn.push(0);
  const startPkt: LngLat = [g.lon[s]!, g.lat[s]!];
  t += anb(von, startPkt);
  laenge += haversineM(von, startPkt);
  geo.push(startPkt); zeitAn.push(t);
  let cur = s;
  for (const [k, nachKnoten] of kanten) {
    const vorwaerts = g.von[k] === cur;
    const pts: LngLat[] = [];
    for (let i = g.geoStart[k]!; i < g.geoStart[k + 1]!; i++) pts.push([g.geoLon[i]!, g.geoLat[i]!]);
    if (!vorwaerts) pts.reverse();
    pts.push([g.lon[nachKnoten]!, g.lat[nachKnoten]!]);
    const kt = kantenZeit(g, k, b);
    const kl = g.laenge[k]!;
    // Zeit entlang der Geometrie proportional zur Teillänge verteilen
    let prev = geo.at(-1)!;
    const teil = pts.map((p) => { const d = haversineM(prev, p); prev = p; return d; });
    const summe = teil.reduce((a, c) => a + c, 0) || 1;
    pts.forEach((p, i) => { t += (kt * teil[i]!) / summe; geo.push(p); zeitAn.push(t); });
    laenge += kl;
    cur = nachKnoten;
  }
  t += anb([g.lon[z]!, g.lat[z]!], nach);
  laenge += haversineM([g.lon[z]!, g.lat[z]!], nach);
  geo.push(nach); zeitAn.push(t);
  return { zeitS: t, laengeM: laenge, geo, zeitAn };
}

/** Position entlang einer Route nach `sek` Sekunden Fahrt */
export function positionAuf(r: Route, sek: number): LngLat {
  if (sek <= 0) return r.geo[0]!;
  if (sek >= r.zeitS) return r.geo.at(-1)!;
  let lo = 0, hi = r.zeitAn.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.zeitAn[m]! <= sek) lo = m; else hi = m; }
  const a = r.geo[lo]!, b = r.geo[hi]!;
  const f = (sek - r.zeitAn[lo]!) / Math.max(1e-9, r.zeitAn[hi]! - r.zeitAn[lo]!);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** Punkt auf die Straße setzen (Einsatzort an der nächsten Straße) */
export function aufStrasse(g: Graph, idx: KnotenIndex, p: LngLat): LngLat {
  const i = idx.naechster(p);
  return i >= 0 ? [g.lon[i]!, g.lat[i]!] : p;
}
