// Kompakter Straßengraph (Binärformat strassen.bin) + Fahrzeitmodell.
// Format (little endian): "OOEG", u32 Version, u32 Knoten, u32 Kanten, u32 Geometriepunkte,
//   i32 lon[n], i32 lat[n] (Mikrograd), u32 von[m], u32 nach[m], f32 länge[m],
//   u8 klasse[m], u8 einbahn[m], u8 maxspeed[m], (Padding), u32 geoStart[m+1], i32 geoLon[g], i32 geoLat[g]

export const KLASSEN = [
  'autobahn', 'schnellstrasse', 'rampe', 'bundesstrasse', 'landesstrasse', 'gemeindestrasse',
  'nebenstrasse', 'ortsstrasse', 'wohnstrasse',
] as const;
export type StrassenKlasse = (typeof KLASSEN)[number];

export interface Graph {
  n: number;
  m: number;
  lon: Float64Array;
  lat: Float64Array;
  von: Uint32Array;
  nach: Uint32Array;
  laenge: Float32Array;
  klasse: Uint8Array;
  einbahn: Uint8Array;
  maxspeed: Uint8Array;
  geoStart: Uint32Array;
  geoLon: Float64Array;
  geoLat: Float64Array;
  /** Ausgehende Kanten je Knoten (CSR): adjStart[n+1], adjKante[], adjRichtung[] (0 = vorwärts, 1 = rückwärts) */
  adjStart: Uint32Array;
  adjKante: Uint32Array;
  adjRueck: Uint8Array;
}

const MAGIC = 0x4745_4f4f; // "OOEG"

export function kodiereGraph(g: {
  lon: number[];
  lat: number[];
  kanten: { von: number; nach: number; laenge: number; klasse: number; einbahn: number; maxspeed: number; geo: [number, number][] }[];
}): Uint8Array {
  const n = g.lon.length, m = g.kanten.length;
  const gAnz = g.kanten.reduce((s, k) => s + k.geo.length, 0);
  const pad = (x: number) => (x + 3) & ~3;
  const groesse = 20 + 8 * n + 12 * m + pad(3 * m) + 4 * (m + 1) + 8 * gAnz;
  const buf = new ArrayBuffer(groesse);
  const dv = new DataView(buf);
  let o = 0;
  const u32 = (v: number) => { dv.setUint32(o, v, true); o += 4; };
  const i32 = (v: number) => { dv.setInt32(o, v, true); o += 4; };
  u32(MAGIC); u32(1); u32(n); u32(m); u32(gAnz);
  for (const x of g.lon) i32(Math.round(x * 1e6));
  for (const y of g.lat) i32(Math.round(y * 1e6));
  for (const k of g.kanten) u32(k.von);
  for (const k of g.kanten) u32(k.nach);
  for (const k of g.kanten) { dv.setFloat32(o, k.laenge, true); o += 4; }
  for (const k of g.kanten) dv.setUint8(o++, k.klasse);
  for (const k of g.kanten) dv.setUint8(o++, k.einbahn);
  for (const k of g.kanten) dv.setUint8(o++, Math.min(255, k.maxspeed));
  o = 20 + 8 * n + 12 * m + pad(3 * m);
  let s = 0;
  for (const k of g.kanten) { u32(s); s += k.geo.length; }
  u32(s);
  for (const k of g.kanten) for (const p of k.geo) i32(Math.round(p[0] * 1e6));
  for (const k of g.kanten) for (const p of k.geo) i32(Math.round(p[1] * 1e6));
  return new Uint8Array(buf);
}

export function dekodiereGraph(buf: ArrayBuffer): Graph {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('strassen.bin: falsches Format');
  const n = dv.getUint32(8, true), m = dv.getUint32(12, true), gAnz = dv.getUint32(16, true);
  let o = 20;
  const i32a = (len: number) => { const a = new Int32Array(len); for (let i = 0; i < len; i++) { a[i] = dv.getInt32(o, true); o += 4; } return a; };
  const u32a = (len: number) => { const a = new Uint32Array(len); for (let i = 0; i < len; i++) { a[i] = dv.getUint32(o, true); o += 4; } return a; };
  const zuGrad = (a: Int32Array) => Float64Array.from(a, (v) => v / 1e6);
  const lon = zuGrad(i32a(n)), lat = zuGrad(i32a(n));
  const von = u32a(m), nach = u32a(m);
  const laenge = new Float32Array(m);
  for (let i = 0; i < m; i++) { laenge[i] = dv.getFloat32(o, true); o += 4; }
  const klasse = new Uint8Array(buf, o, m).slice(); o += m;
  const einbahn = new Uint8Array(buf, o, m).slice(); o += m;
  const maxspeed = new Uint8Array(buf, o, m).slice(); o += m;
  o = 20 + 8 * n + 12 * m + ((3 * m + 3) & ~3);
  const geoStart = u32a(m + 1);
  const geoLon = zuGrad(i32a(gAnz)), geoLat = zuGrad(i32a(gAnz));
  // Adjazenz (CSR)
  const grad = new Uint32Array(n + 1);
  for (let k = 0; k < m; k++) { grad[von[k]!]!++; if (!einbahn[k]) grad[nach[k]!]!++; }
  const adjStart = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) adjStart[i + 1] = adjStart[i]! + grad[i]!;
  const fill = adjStart.slice(0, n);
  const adjKante = new Uint32Array(adjStart[n]!);
  const adjRueck = new Uint8Array(adjStart[n]!);
  for (let k = 0; k < m; k++) {
    const a = von[k]!, b = nach[k]!;
    adjKante[fill[a]!] = k; adjRueck[fill[a]!] = 0; fill[a]!++;
    if (!einbahn[k]) { adjKante[fill[b]!] = k; adjRueck[fill[b]!] = 1; fill[b]!++; }
  }
  return { n, m, lon, lat, von, nach, laenge, klasse, einbahn, maxspeed, geoStart, geoLon, geoLat, adjStart, adjKante, adjRueck };
}

/**
 * Geschwindigkeit bei Einsatzfahrt mit Sondersignal je Straßenklasse (km/h) – geschätzt
 * (keine öffentliche Statistik; orientiert an üblichen Durchschnittsgeschwindigkeiten schwerer Fahrzeuge).
 */
export const EINSATZ_KMH: Record<StrassenKlasse, number> = {
  autobahn: 95, schnellstrasse: 85, rampe: 50, bundesstrasse: 70, landesstrasse: 60,
  gemeindestrasse: 50, nebenstrasse: 40, ortsstrasse: 28, wohnstrasse: 12,
};

export interface FahrtBedingungen {
  /** Höchstgeschwindigkeit des Fahrzeugs (km/h) */
  vmax: number;
  /** Wetterfaktor 0–1 (Regen, Schnee, Glätte, Nebel) */
  wetter: number;
}

/** Fahrzeit einer Kante in Sekunden */
export function kantenZeit(g: Graph, k: number, b: FahrtBedingungen): number {
  let v = EINSATZ_KMH[KLASSEN[g.klasse[k]!]!];
  const ms = g.maxspeed[k]!;
  // Ortsgebiet/Beschränkung: mit Sondersignal moderat darüber (+15 %), aber nicht über Klassenwert
  if (ms > 0) v = Math.min(v, ms * 1.15);
  v = Math.min(v, b.vmax) * b.wetter;
  return g.laenge[k]! / (v / 3.6);
}

/** Wetterfaktor für Einsatzfahrten – geschätzt */
export function wetterFahrfaktor(l: { regen: boolean; schneefall: boolean; glaette: boolean; nebel: boolean; schneedecke: boolean }): number {
  let f = 1;
  if (l.regen) f *= 0.92;
  if (l.nebel) f *= 0.85;
  if (l.schneefall || l.schneedecke) f *= 0.75;
  if (l.glaette) f *= 0.75;
  return Math.max(0.45, f);
}
