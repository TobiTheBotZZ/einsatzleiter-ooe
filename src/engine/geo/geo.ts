// Reine Geometrie-Hilfsfunktionen (WGS84, lon/lat). Keine DOM- oder Bibliotheks-Abhängigkeit,
// damit Engine, Pipeline-Skripte und UI dieselbe Logik verwenden.

export type LngLat = [number, number];
export type Ring = LngLat[];
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];
export type BBox = [minLon: number, minLat: number, maxLon: number, maxLat: number];

const EARTH_RADIUS_M = 6_371_008.8;
const DEG = Math.PI / 180;

/** Referenzbreite für die lokale Projektion (Mitte Oberösterreich). */
export const OOE_REF_LAT = 48.1;
const COS_REF = Math.cos(OOE_REF_LAT * DEG);

/** Großkreisdistanz in Metern. */
export function haversineM(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * DEG;
  const dLon = (b[0] - a[0]) * DEG;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Lokale äquirektanguläre Projektion in Meter (für Voronoi, Flächen, Distanzen innerhalb OÖ).
 * Verzerrung über die Ausdehnung OÖ (~47.4°–48.8°) < 2 %, für Gebietsteilung ausreichend.
 */
export function toLocalM(p: LngLat): [number, number] {
  return [p[0] * DEG * EARTH_RADIUS_M * COS_REF, p[1] * DEG * EARTH_RADIUS_M];
}

export function fromLocalM(x: number, y: number): LngLat {
  return [x / (DEG * EARTH_RADIUS_M * COS_REF), y / (DEG * EARTH_RADIUS_M)];
}

/**
 * Ring-Fläche in m² auf der Kugel (Chamberlain & Duquette 2007, wie in turf/d3-geo).
 * Additiv: die Summe der Flächen einer lückenlosen Zerlegung ergibt die Gesamtfläche.
 * Vorzeichen: positiv für gegen den Uhrzeigersinn orientierte Ringe.
 */
export function ringAreaM2Signed(ring: Ring): number {
  const n = ring.length;
  if (n < 3) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    s += (b[0] - a[0]) * DEG * (2 + Math.sin(a[1] * DEG) + Math.sin(b[1] * DEG));
  }
  return (-s * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2;
}

export function polygonAreaM2(poly: Polygon): number {
  let a = 0;
  poly.forEach((ring, i) => {
    const r = Math.abs(ringAreaM2Signed(ring));
    a += i === 0 ? r : -r;
  });
  return Math.max(0, a);
}

export function multiPolygonAreaM2(mp: MultiPolygon): number {
  return mp.reduce((s, p) => s + polygonAreaM2(p), 0);
}

export function pointInRing(p: LngLat, ring: Ring): boolean {
  let inside = false;
  const [x, y] = p;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(p: LngLat, poly: Polygon): boolean {
  if (poly.length === 0 || !pointInRing(p, poly[0]!)) return false;
  for (let i = 1; i < poly.length; i++) if (pointInRing(p, poly[i]!)) return false;
  return true;
}

export function pointInMultiPolygon(p: LngLat, mp: MultiPolygon): boolean {
  return mp.some((poly) => pointInPolygon(p, poly));
}

export function bboxOfRings(rings: Iterable<Ring>): BBox {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  return [minX, minY, maxX, maxY];
}

export function bboxOfMultiPolygon(mp: MultiPolygon): BBox {
  return bboxOfRings(mp.flat());
}

export function bboxContains(b: BBox, p: LngLat): boolean {
  return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/** Flächenschwerpunkt eines Rings (lokal projiziert). */
export function ringCentroid(ring: Ring): LngLat {
  const pts = ring.map(toLocalM);
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    const f = xj * yi - xi * yj;
    a += f;
    cx += (xj + xi) * f;
    cy += (yj + yi) * f;
  }
  if (Math.abs(a) < 1e-9) {
    // degeneriert: Mittelwert der Stützpunkte
    const m = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
    return fromLocalM(m[0] / pts.length, m[1] / pts.length);
  }
  return fromLocalM(cx / (3 * a), cy / (3 * a));
}

/**
 * Ein Punkt, der garantiert im (Multi-)Polygon liegt: Schwerpunkt des größten Teils, falls innen,
 * sonst Mittelpunkt der breitesten horizontalen Sehne durch den Schwerpunkt.
 */
export function pointOnSurface(mp: MultiPolygon): LngLat {
  let best: Polygon | undefined;
  let bestA = -1;
  for (const p of mp) {
    const a = polygonAreaM2(p);
    if (a > bestA) {
      bestA = a;
      best = p;
    }
  }
  if (!best) throw new Error('leeres Polygon');
  const c = ringCentroid(best[0]!);
  if (pointInPolygon(c, best)) return c;
  const y = c[1];
  const xs: number[] = [];
  for (const ring of best)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
  xs.sort((a, b) => a - b);
  let bx = c[0],
    bw = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const w = xs[i + 1]! - xs[i]!;
    if (w > bw) {
      bw = w;
      bx = (xs[i]! + xs[i + 1]!) / 2;
    }
  }
  return [bx, y];
}

/** GeoJSON-Geometrie (Polygon | MultiPolygon) in MultiPolygon normalisieren. */
export function toMultiPolygon(g: { type: string; coordinates: unknown }): MultiPolygon {
  if (g.type === 'Polygon') return [g.coordinates as Polygon];
  if (g.type === 'MultiPolygon') return g.coordinates as MultiPolygon;
  throw new Error(`Geometrietyp ${g.type} nicht unterstützt`);
}

/** Einfacher Raster-Index für Punkt-in-Polygon-Abfragen gegen viele Polygone. */
export class PolygonIndex<T> {
  private cells = new Map<string, number[]>();
  private items: { bbox: BBox; mp: MultiPolygon; value: T }[] = [];
  constructor(private readonly cellDeg = 0.05) {}

  add(mp: MultiPolygon, value: T): void {
    const bbox = bboxOfMultiPolygon(mp);
    const idx = this.items.push({ bbox, mp, value }) - 1;
    for (let x = Math.floor(bbox[0] / this.cellDeg); x <= Math.floor(bbox[2] / this.cellDeg); x++)
      for (let y = Math.floor(bbox[1] / this.cellDeg); y <= Math.floor(bbox[3] / this.cellDeg); y++) {
        const k = `${x}:${y}`;
        const arr = this.cells.get(k);
        if (arr) arr.push(idx);
        else this.cells.set(k, [idx]);
      }
  }

  find(p: LngLat): T | undefined {
    const k = `${Math.floor(p[0] / this.cellDeg)}:${Math.floor(p[1] / this.cellDeg)}`;
    for (const i of this.cells.get(k) ?? []) {
      const it = this.items[i]!;
      if (bboxContains(it.bbox, p) && pointInMultiPolygon(p, it.mp)) return it.value;
    }
    return undefined;
  }
}
