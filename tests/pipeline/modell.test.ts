// Tests auf den echten Daten (public/data): Wetterquellen, λ-Modell, Generator, Simulation, Plausibilität.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STICHWORT_BY_ID } from '../../src/engine/incidents/catalog';
import { Generator } from '../../src/engine/incidents/generator';
import { neuerZustand, Simulation } from '../../src/engine/sim/simulation';
import { ortszeit, STUNDE_MS } from '../../src/engine/time/calendar';
import { GeneratorQuelle, HistorischeQuelle } from '../../src/engine/weather/source';
import { ladeBasis, ladeModell, ladeWetter } from '../../scripts/lib/engine-daten';

const vorhanden = existsSync(resolve(import.meta.dirname, '../../public/data/modell.json'));

describe.skipIf(!vorhanden)('Engine mit echten Daten', () => {
  const wetter = vorhanden ? ladeWetter() : [];
  const modell = vorhanden ? ladeModell() : (undefined as never);
  const { gebiete } = vorhanden ? ladeBasis() : { gebiete: [] };
  const hist = new HistorischeQuelle(wetter);
  const genQ = new GeneratorQuelle(wetter, 7);

  it('historische Quelle gibt echte Werte wieder (Hochwasser Sept. 2024: Hörsching > 60 mm in 72 h)', () => {
    const h = Date.UTC(2024, 8, 15, 6) / STUNDE_MS;
    expect(hist.lage('alpenvorland', h).ns72h).toBeGreaterThan(60);
  });

  it('Generator ist deterministisch, saisonal und regional konsistent', () => {
    const h = Date.UTC(2031, 6, 10, 14) / STUNDE_MS;
    expect(genQ.wetter('alpenvorland', h)).toEqual(new GeneratorQuelle(wetter, 7).wetter('alpenvorland', h));
    const mittel = (m: number) => {
      let s = 0;
      for (let d = 0; d < 28; d++) s += genQ.wetter('muehlviertel', Date.UTC(2031, m, d + 1, 12) / STUNDE_MS).t;
      return s / 28;
    };
    expect(mittel(6)).toBeGreaterThan(mittel(0) + 10); // Juli deutlich wärmer als Jänner
    // Mühlviertel im Jahresmittel kühler als Alpenvorland (Freistadt 539 m vs. Hörsching 298 m)
    let d = 0;
    for (let i = 0; i < 2000; i++) {
      const hh = Date.UTC(2031, 0, 1) / STUNDE_MS + i * 4;
      d += genQ.wetter('alpenvorland', hh).t - genQ.wetter('muehlviertel', hh).t;
    }
    expect(d / 2000).toBeGreaterThan(0.5);
  });

  it('λ-Faktoren multiplizieren sich zum λ, alle Raten endlich', () => {
    for (const r of Object.values(modell.p.raten)) expect(Number.isFinite(r) && r >= 0).toBe(true);
    const g = gebiete[100]!;
    const h = Date.UTC(2023, 6, 12, 17) / STUNDE_MS;
    for (let k = 0; k < modell.stichworte.length; k++) {
      const d = modell.detail(1, k, g, h, hist);
      expect(d.lambda).toBeCloseTo(d.basis * d.tageszeit * d.wochentag * d.saison * d.ferien * d.wetter * d.zelle, 12);
    }
  });

  it('Ereignisse hängen nicht davon ab, welche Gebiete mitsimuliert werden', () => {
    const gen = new Generator(modell, 99);
    const ziel = gebiete.find((g) => g.einwohner > 8000)!;
    const h0 = Date.UTC(2023, 7, 26) / STUNDE_MS;
    for (let h = h0; h < h0 + 48; h++) {
      const allein = gen.stunde(h, [ziel], hist);
      const alle = gen.stunde(h, gebiete, hist).filter((e) => e.gebietId === ziel.id);
      expect(allein).toEqual(alle);
    }
  });

  it('Simulation: Vorspulen in einem Schritt = in vielen kleinen Schritten', () => {
    const heim = gebiete.find((g) => g.einwohner > 5000)!.id;
    const start = Date.UTC(2023, 0, 1);
    const a = new Simulation(modell, hist, neuerZustand(heim, 5, start, 'historisch', 2023));
    const b = new Simulation(modell, hist, neuerZustand(heim, 5, start, 'historisch', 2023));
    a.vorwaerts(start + 30 * 24 * STUNDE_MS, false);
    for (let t = start; t < start + 30 * 24 * STUNDE_MS; t += 17 * 60_000) b.vorwaerts(t + 17 * 60_000, false);
    expect(a.z.alarme.map((e) => e.id)).toEqual(b.z.alarme.map((e) => e.id));
    expect(a.z.alarme.length).toBeGreaterThan(0);
  });

  it('Nachsimulation hält beim ersten Alarm an; „bis zum nächsten Einsatz“ findet denselben Alarm', () => {
    const heim = gebiete.find((g) => g.einwohner < 1500)!.id;
    const start = Date.UTC(2023, 2, 1);
    const s = new Simulation(modell, hist, neuerZustand(heim, 11, start, 'historisch', 2023));
    const naechster = s.naechsterAlarm()!;
    expect(naechster).toBeDefined();
    const r = s.vorwaerts(start + 365 * 24 * STUNDE_MS, true);
    expect(r.angehalten).toBe(true);
    expect(r.alarme[0]!.id).toBe(naechster.id);
    expect(s.z.spielzeit).toBe(naechster.t);
    expect(naechster.alarmiert).toContain(heim);
  });

  it('Plausibilität Bezirk Steyr-Land, Jahr 2023 (historisches Wetter): FF-Einsätze je Wache wie BFK-Bericht', () => {
    const gen = new Generator(modell, 2026);
    const bez = ladeBasis().stationen.filter((s) => s.bezirk === 'Steyr-Land').map((s) => s.id);
    const geb = gebiete.filter((g) => bez.includes(g.id));
    // Ereignisse aus dem Bezirk und dem Umfeld (Unterstützung durch Nachbarn zählt mit)
    const umfeldIds = new Set(geb.flatMap((g) => [g.id, ...gen.umfeld(g.id)]));
    const sim = gebiete.filter((g) => umfeldIds.has(g.id));
    const zaehler = new Map<string, number>();
    const stunden = Array(24).fill(0) as number[];
    for (let h = Date.UTC(2023, 0, 1) / STUNDE_MS; h < Date.UTC(2024, 0, 1) / STUNDE_MS; h++)
      for (const e of gen.stunde(h, sim, hist)) {
        for (const ff of e.alarmiert) if (bez.includes(ff)) zaehler.set(ff, (zaehler.get(ff) ?? 0) + 1);
        if (STICHWORT_BY_ID.get(e.stichwort)!.kategorie === 'vu') stunden[ortszeit(e.t).stunde]!++;
      }
    const mittel = [...zaehler.values()].reduce((a, b) => a + b, 0) / geb.length;
    // BFK Steyr-Land: 2.264 Einsätze / 44 FF ≈ 51 (2024); LFV 2023: 2.099 → ≈ 48. Toleranz ±50 %
    expect(mittel).toBeGreaterThan(48 * 0.5);
    expect(mittel).toBeLessThan(51 * 1.5);
    // VU: Spitze am Nachmittag, Minimum nachts
    expect(stunden.slice(14, 19).reduce((a, b) => a + b, 0)).toBeGreaterThan(stunden.slice(0, 5).reduce((a, b) => a + b, 0) * 3);
  }, 120_000);
});
