// Gebietsteilung: Voronoi-Zellen der Stationen innerhalb einer Gemeinde, auf die Gemeindegrenze zugeschnitten.
import { Delaunay } from 'd3-delaunay';
import polygonClipping from 'polygon-clipping';
import {
  bboxOfMultiPolygon,
  fromLocalM,
  toLocalM,
  type LngLat,
  type MultiPolygon,
} from '../../src/engine/geo/geo';

type PCGeom = Parameters<typeof polygonClipping.intersection>[0];

/**
 * Teilt `gebiet` in Zellen: Zelle i = alle Punkte des Gebiets, die (in lokaler metrischer Projektion)
 * näher an `punkte[i]` liegen als an allen anderen. Ergebnis hat dieselbe Länge wie `punkte`;
 * eine Zelle kann leer sein (z. B. bei identischen Koordinaten).
 */
export function voronoiInPolygon(punkte: LngLat[], gebiet: MultiPolygon): MultiPolygon[] {
  if (punkte.length === 0) return [];
  if (punkte.length === 1) return [gebiet];
  const local = punkte.map(toLocalM);
  // Identische Punkte minimal auseinanderschieben (1 m), damit jede Station eine Zelle erhält.
  const seen = new Set<string>();
  local.forEach((p, i) => {
    let k = `${p[0].toFixed(1)}:${p[1].toFixed(1)}`;
    while (seen.has(k)) {
      p[0] += 1;
      k = `${p[0].toFixed(1)}:${p[1].toFixed(1)}`;
      local[i] = p;
    }
    seen.add(k);
  });
  const bb = bboxOfMultiPolygon(gebiet);
  const [x0, y0] = toLocalM([bb[0], bb[1]]);
  const [x1, y1] = toLocalM([bb[2], bb[3]]);
  const pad = 1000;
  const vor = Delaunay.from(local).voronoi([
    Math.min(x0, ...local.map((p) => p[0])) - pad,
    Math.min(y0, ...local.map((p) => p[1])) - pad,
    Math.max(x1, ...local.map((p) => p[0])) + pad,
    Math.max(y1, ...local.map((p) => p[1])) + pad,
  ]);
  return local.map((_, i) => {
    const cell = vor.cellPolygon(i);
    if (!cell) return [];
    const ring = cell.map(([x, y]) => fromLocalM(x!, y!));
    return polygonClipping.intersection([ring] as PCGeom, gebiet as PCGeom) as MultiPolygon;
  });
}

export function union(parts: MultiPolygon[]): MultiPolygon {
  const nonEmpty = parts.filter((p) => p.length > 0);
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) return nonEmpty[0]!;
  return polygonClipping.union(nonEmpty[0] as PCGeom, ...(nonEmpty.slice(1) as PCGeom[])) as MultiPolygon;
}

export function intersection(a: MultiPolygon, b: MultiPolygon): MultiPolygon {
  return polygonClipping.intersection(a as PCGeom, b as PCGeom) as MultiPolygon;
}

/**
 * Nachbarschaft über gemeinsame Stützpunkte (auf ~1 m gerundet). Gemeindegrenzen stammen aus
 * topologieerhaltend vereinfachten Daten, Voronoi-Kanten teilen sich ihre Eckpunkte –
 * aneinandergrenzende Gebiete haben daher identische Stützpunkte.
 */
export function nachbarnUeberStuetzpunkte(gebiete: { id: string; mp: MultiPolygon }[]): Map<string, Set<string>> {
  const vertexOwner = new Map<string, Set<string>>();
  for (const g of gebiete)
    for (const poly of g.mp)
      for (const ring of poly)
        for (const [x, y] of ring) {
          const k = `${x.toFixed(5)}:${y.toFixed(5)}`;
          let s = vertexOwner.get(k);
          if (!s) vertexOwner.set(k, (s = new Set()));
          s.add(g.id);
        }
  const res = new Map<string, Set<string>>(gebiete.map((g) => [g.id, new Set()]));
  for (const owners of vertexOwner.values()) {
    if (owners.size < 2) continue;
    for (const a of owners) for (const b of owners) if (a !== b) res.get(a)!.add(b);
  }
  return res;
}
