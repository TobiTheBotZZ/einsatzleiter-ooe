import { describe, expect, it } from 'vitest';
import { hash, poisson, uniform } from '../../src/engine/rng';
import { feiertag, ferien, istSommerzeit, ortszeit, ostersonntag, tagesTyp } from '../../src/engine/time/calendar';
import { licht, sonnenhoehe } from '../../src/engine/time/sun';

describe('Zufall (zählerbasiert)', () => {
  it('ist deterministisch und schlüsselabhängig', () => {
    expect(hash(1, 2, 3)).toBe(hash(1, 2, 3));
    expect(hash(1, 2, 3)).not.toBe(hash(1, 2, 4));
    expect(uniform(42, 7)).toBe(uniform(42, 7));
  });
  it('liefert gleichverteilte Werte', () => {
    let s = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) s += uniform(9, i);
    expect(s / n).toBeGreaterThan(0.49);
    expect(s / n).toBeLessThan(0.51);
  });
  it('Poisson hat den richtigen Mittelwert (klein und groß)', () => {
    for (const l of [0.01, 0.7, 4, 50]) {
      let s = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) s += poisson(l, 3, i);
      expect(s / n).toBeGreaterThan(l * 0.93);
      expect(s / n).toBeLessThan(l * 1.07 + 0.002);
    }
  });
});

describe('Kalender OÖ', () => {
  it('Ostersonntag', () => {
    expect(new Date(ostersonntag(2024)).toISOString().slice(0, 10)).toBe('2024-03-31');
    expect(new Date(ostersonntag(2025)).toISOString().slice(0, 10)).toBe('2025-04-20');
    expect(new Date(ostersonntag(2026)).toISOString().slice(0, 10)).toBe('2026-04-05');
  });
  it('Sommerzeit-Umstellung (EU-Regel)', () => {
    expect(istSommerzeit(Date.UTC(2026, 2, 29, 0, 59))).toBe(false);
    expect(istSommerzeit(Date.UTC(2026, 2, 29, 1, 0))).toBe(true);
    expect(istSommerzeit(Date.UTC(2026, 9, 25, 0, 59))).toBe(true);
    expect(istSommerzeit(Date.UTC(2026, 9, 25, 1, 0))).toBe(false);
    expect(ortszeit(Date.UTC(2026, 6, 1, 10, 0)).stunde).toBe(12);
    expect(ortszeit(Date.UTC(2026, 0, 1, 10, 0)).stunde).toBe(11);
  });
  it('Feiertage und Tagestyp', () => {
    expect(feiertag(ortszeit(Date.UTC(2026, 9, 26, 10)))).toBe('Nationalfeiertag');
    expect(feiertag(ortszeit(Date.UTC(2026, 3, 6, 10)))).toBe('Ostermontag');
    expect(tagesTyp(ortszeit(Date.UTC(2026, 3, 6, 10)))).toBe('sonntag');
    expect(tagesTyp(ortszeit(Date.UTC(2026, 11, 12, 10)))).toBe('samstag');
    expect(tagesTyp(ortszeit(Date.UTC(2026, 11, 14, 10)))).toBe('werktag');
  });
  it('Sommerferien OÖ 2024 und 2025 wie amtlich', () => {
    expect(ferien(ortszeit(Date.UTC(2025, 6, 11, 10)))).toBeUndefined();
    expect(ferien(ortszeit(Date.UTC(2025, 6, 12, 10)))).toBe('Sommerferien');
    expect(ferien(ortszeit(Date.UTC(2025, 8, 14, 10)))).toBe('Sommerferien');
    expect(ferien(ortszeit(Date.UTC(2025, 8, 15, 10)))).toBeUndefined();
    expect(ferien(ortszeit(Date.UTC(2024, 6, 13, 10)))).toBe('Sommerferien');
    expect(ferien(ortszeit(Date.UTC(2024, 8, 9, 10)))).toBeUndefined();
  });
});

describe('Sonnenstand Linz', () => {
  it('Mittag zur Sommersonnenwende ≈ 65°, Mitternacht unter dem Horizont', () => {
    const mittag = sonnenhoehe(Date.UTC(2026, 5, 21, 11, 0), 48.3, 14.29);
    expect(mittag).toBeGreaterThan(63);
    expect(mittag).toBeLessThan(67);
    expect(sonnenhoehe(Date.UTC(2026, 5, 21, 23, 0), 48.3, 14.29)).toBeLessThan(-10);
    expect(licht(1)).toBe('daemmerung');
    expect(licht(-10)).toBe('nacht');
  });
});
