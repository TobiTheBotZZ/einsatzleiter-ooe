import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { haversineM } from '../../src/engine/geo/geo';
import { dekodiereGraph, kodiereGraph, kantenZeit } from '../../src/engine/routing/graph';
import { KnotenIndex, positionAuf, route } from '../../src/engine/routing/route';

describe('Routing auf Mini-Graph', () => {
  // Quadrat A(0)–B(1)–C(2) mit Abkürzung A–C über Ortsstraße
  const g = dekodiereGraph(
    kodiereGraph({
      lon: [14.0, 14.01, 14.02],
      lat: [48.0, 48.0, 48.0],
      kanten: [
        { von: 0, nach: 1, laenge: 744, klasse: 3, einbahn: 0, maxspeed: 0, geo: [] }, // Bundesstraße
        { von: 1, nach: 2, laenge: 744, klasse: 3, einbahn: 0, maxspeed: 0, geo: [] },
        { von: 0, nach: 2, laenge: 1700, klasse: 8, einbahn: 0, maxspeed: 0, geo: [[14.01, 48.001]] }, // Wohnstraße, langsam
        { von: 2, nach: 0, laenge: 100, klasse: 3, einbahn: 1, maxspeed: 0, geo: [] }, // Einbahn nur C→A
      ],
    }).buffer as ArrayBuffer,
  );
  const idx = new KnotenIndex(g);
  const b = { vmax: 100, wetter: 1 };

  it('wählt den schnellsten Weg und beachtet Einbahnen', () => {
    const r = route(g, idx, [14.0, 48.0], [14.02, 48.0], b)!;
    expect(r.zeitS).toBeCloseTo(kantenZeit(g, 0, b) + kantenZeit(g, 1, b), 3);
    const zurueck = route(g, idx, [14.02, 48.0], [14.0, 48.0], b)!;
    expect(zurueck.zeitS).toBeCloseTo(kantenZeit(g, 3, b), 3); // Einbahn C→A erlaubt
  });
  it('Wetterfaktor verlängert die Fahrzeit', () => {
    const a = route(g, idx, [14.0, 48.0], [14.02, 48.0], b)!;
    const s = route(g, idx, [14.0, 48.0], [14.02, 48.0], { vmax: 100, wetter: 0.75 })!;
    expect(s.zeitS / a.zeitS).toBeCloseTo(1 / 0.75, 2);
  });
  it('Position wird entlang der Route interpoliert', () => {
    const r = route(g, idx, [14.0, 48.0], [14.02, 48.0], b)!;
    const p = positionAuf(r, r.zeitS / 2);
    expect(p[0]).toBeCloseTo(14.01, 3);
  });
});

const BIN = resolve(import.meta.dirname, '../../public/data/strassen.bin');
describe.skipIf(!existsSync(BIN))('Routing auf echtem OÖ-Graph', () => {
  const buf = existsSync(BIN) ? readFileSync(BIN) : Buffer.alloc(0);
  const g = existsSync(BIN) ? dekodiereGraph(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer) : (undefined as never);
  const idx = existsSync(BIN) ? new KnotenIndex(g) : (undefined as never);

  it('Linz Hauptplatz → Wels Stadtplatz: plausible Einsatzfahrt (≈ 25–40 min)', () => {
    const r = route(g, idx, [14.2862, 48.3059], [14.0277, 48.1575], { vmax: 95, wetter: 1 })!;
    expect(r).toBeDefined();
    const luft = haversineM([14.2862, 48.3059], [14.0277, 48.1575]);
    expect(r.laengeM).toBeGreaterThan(luft);
    expect(r.laengeM).toBeLessThan(luft * 1.8);
    expect(r.zeitS / 60).toBeGreaterThan(18);
    expect(r.zeitS / 60).toBeLessThan(40);
  });
});
