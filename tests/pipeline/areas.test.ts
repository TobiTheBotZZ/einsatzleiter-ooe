import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { intersection, nachbarnUeberStuetzpunkte, voronoiInPolygon } from '../../scripts/lib/areas';
import type { AreaProps, StationsFile } from '../../src/engine/data-types';
import { multiPolygonAreaM2, pointInMultiPolygon, toMultiPolygon, type MultiPolygon } from '../../src/engine/geo/geo';

const quadrat: MultiPolygon = [[[[14, 48], [14.1, 48], [14.1, 48.1], [14, 48.1], [14, 48]]]];

describe('voronoiInPolygon', () => {
  it('teilt ein Gebiet lückenlos und überlappungsfrei', () => {
    const pts: [number, number][] = [[14.02, 48.02], [14.08, 48.03], [14.05, 48.08]];
    const zellen = voronoiInPolygon(pts, quadrat);
    expect(zellen).toHaveLength(3);
    const summe = zellen.reduce((s, z) => s + multiPolygonAreaM2(z), 0);
    expect(summe / multiPolygonAreaM2(quadrat)).toBeCloseTo(1, 6);
    for (let i = 0; i < 3; i++) {
      expect(pointInMultiPolygon(pts[i]!, zellen[i]!)).toBe(true);
      for (let j = i + 1; j < 3; j++) expect(multiPolygonAreaM2(intersection(zellen[i]!, zellen[j]!))).toBeLessThan(1);
    }
    const nb = nachbarnUeberStuetzpunkte(zellen.map((mp, i) => ({ id: String(i), mp })));
    expect([...nb.get('0')!].sort()).toEqual(['1', '2']);
  });

  it('gibt bei nur einer Station das ganze Gebiet zurück', () => {
    expect(voronoiInPolygon([[14.05, 48.05]], quadrat)).toEqual([quadrat]);
  });

  it('vergibt auch bei identischen Koordinaten jeder Station eine Zelle', () => {
    const zellen = voronoiInPolygon([[14.05, 48.05], [14.05, 48.05]], quadrat);
    expect(zellen.every((z) => multiPolygonAreaM2(z) > 0)).toBe(true);
  });
});

const DATA = resolve(import.meta.dirname, '../../public/data');
const vorhanden = existsSync(resolve(DATA, 'areas.geojson')) && existsSync(resolve(DATA, 'stations.json'));

describe.skipIf(!vorhanden)('erzeugte Daten (public/data)', () => {
  const st = vorhanden ? (JSON.parse(readFileSync(resolve(DATA, 'stations.json'), 'utf8')) as StationsFile).stationen : [];
  const areas = vorhanden
    ? (JSON.parse(readFileSync(resolve(DATA, 'areas.geojson'), 'utf8')).features as { properties: AreaProps; geometry: { type: string; coordinates: unknown } }[])
    : [];
  const land = vorhanden
    ? toMultiPolygon(JSON.parse(readFileSync(resolve(DATA, 'ooe.geojson'), 'utf8')).features[0].geometry)
    : [];

  it('Stationen: eindeutige IDs, Namen vorhanden, plausible Anzahl', () => {
    expect(new Set(st.map((s) => s.id)).size).toBe(st.length);
    expect(st.every((s) => s.name.length > 0 && s.gkz.startsWith('4'))).toBe(true);
    expect(st.length).toBeGreaterThan(600);
    expect(st.length).toBeLessThan(1000);
  });

  it('jede öffentliche Wache hat genau ein Gebiet, BtF keines', () => {
    const ids = new Set(areas.map((a) => a.properties.stationId));
    for (const s of st) expect(ids.has(s.id), s.name).toBe(s.typ !== 'BtF');
    expect(ids.size).toBe(areas.length);
  });

  it('jede Wache liegt in ihrem eigenen Gebiet', () => {
    const byId = new Map(areas.map((a) => [a.properties.stationId, toMultiPolygon(a.geometry)]));
    const fehl = st.filter((s) => s.typ !== 'BtF' && !pointInMultiPolygon([s.lon, s.lat], byId.get(s.id)!));
    expect(fehl.map((s) => s.name)).toEqual([]);
  });

  it('Gebiete decken OÖ lückenlos und ohne Überlappung ab (Flächensumme = Landesfläche)', () => {
    const summe = areas.reduce((s, a) => s + multiPolygonAreaM2(toMultiPolygon(a.geometry)), 0);
    const landA = multiPolygonAreaM2(land);
    expect(Math.abs(summe - landA) / landA).toBeLessThan(0.0005);
  });

  it('Einwohnersumme entspricht Statistik Austria (±0,01 %) und Nachbarschaft ist symmetrisch', () => {
    const ew = areas.reduce((s, a) => s + a.properties.einwohner, 0);
    expect(Math.abs(ew - 1_537_159) / 1_537_159).toBeLessThan(0.0001);
    const nb = new Map(areas.map((a) => [a.properties.stationId, new Set(a.properties.nachbarn)]));
    for (const [id, ns] of nb) for (const n of ns) expect(nb.get(n)!.has(id)).toBe(true);
    expect(areas.every((a) => a.properties.nachbarn.length > 0)).toBe(true);
  });
});
