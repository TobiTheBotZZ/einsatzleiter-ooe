import { describe, expect, it } from 'vitest';
import type { Ereignis } from '../../src/engine/incidents/generator';
import { ausruecken, MIN, neuesFahrzeug, schritt, starteEinsatz, type Einsatz, type FahrzeugZustand } from '../../src/engine/operation/einsatz';
import { lesbarerSpielstand, migriere, neuerZustand, SPIELSTAND_VERSION, type SimZustand } from '../../src/engine/sim/simulation';

const T0 = Date.UTC(2026, 3, 1, 12);

/** Spielstand, wie ihn M2 gespeichert hat (vor Fahrzeugen/Einsätzen) */
const m2 = () =>
  ({
    version: 1, seed: 7, heimId: 'w1', wetterModus: 'generator', spielzeit: T0, rate: 1, echtzeitAnker: 0,
    alarme: [], quittiert: [],
  }) as unknown as SimZustand;

describe('Spielstand-Migration', () => {
  it('M2 (Version 1) → aktuelle Version mit leeren M3-Strukturen', () => {
    const z = migriere(m2());
    expect(z.version).toBe(SPIELSTAND_VERSION);
    expect(z.fahrzeuge).toEqual({});
    expect(z.einsaetze).toEqual([]);
    expect(z.routen).toEqual({});
    expect(z.berichte).toEqual([]);
  });
  it('M3-Einsatz ohne Mannschaftsfelder wird ergänzt und läuft weiter', () => {
    const ev: Ereignis = { id: 'e1', t: T0, gebietId: 'w1', stichwort: 'T-VU', alarmstufe: 1, alarmiert: ['w1'], meldung: '' };
    const e = starteEinsatz(ev, [14, 48], true, T0) as Partial<Einsatz>;
    // so sah ein Einsatz in M3 aus
    delete e.alarmstufe; delete e.alarmierungen; delete e.atemschutz; delete e.asLage; delete e.npc; delete e.lwzOffen;
    const z = { ...m2(), version: 2, fahrzeuge: {}, einsaetze: [e], routen: {}, berichte: [] } as unknown as SimZustand;
    migriere(z);
    const m = z.einsaetze[0]!;
    expect(m.alarmstufe).toBe(1);
    expect(m.alarmierungen).toEqual({});
    expect(m.npc).toEqual({});
    expect(m.lwzOffen).toEqual([]);
    const f = neuesFahrzeug('f1', 'TLF2000', 'TLF', 'w1', true);
    ausruecken(m, f, T0, 3, 300);
    expect(() => schritt(m, new Map([[f.id, f]]), T0 + 30 * MIN)).not.toThrow();
  });
  it('erkennt lesbare und unlesbare Stände', () => {
    expect(lesbarerSpielstand(m2())).toBe(true);
    const ohneVersion = m2() as Partial<SimZustand>;
    delete ohneVersion.version;
    expect(lesbarerSpielstand(ohneVersion)).toBe(true);
    expect(lesbarerSpielstand({ ...m2(), version: SPIELSTAND_VERSION + 1 })).toBe(false);
    expect(lesbarerSpielstand({ ...m2(), heimId: undefined })).toBe(false);
    expect(lesbarerSpielstand(null)).toBe(false);
    expect(lesbarerSpielstand('x')).toBe(false);
  });
  it('ist idempotent und neue Stände haben die aktuelle Version', () => {
    const a = migriere(m2());
    const b = migriere(JSON.parse(JSON.stringify(a)));
    expect(b).toEqual(a);
    expect(neuerZustand('w1', 1, T0).version).toBe(SPIELSTAND_VERSION);
  });
  it('laufender Einsatz übersteht JSON-Export/-Import', () => {
    const z = neuerZustand('w1', 1, T0);
    const ev: Ereignis = { id: 'e2', t: T0, gebietId: 'w1', stichwort: 'B-KUECHE', alarmstufe: 1, alarmiert: ['w1'], meldung: '' };
    const e = starteEinsatz(ev, [14, 48], true, T0);
    const f = neuesFahrzeug('f1', 'TLF2000', 'TLF', 'w1', true);
    z.fahrzeuge[f.id] = f;
    z.einsaetze.push(e);
    ausruecken(e, f, T0, 4, 300);
    schritt(e, new Map(Object.entries(z.fahrzeuge)), T0 + 12 * MIN);
    const kopie = migriere(JSON.parse(JSON.stringify(z)) as SimZustand);
    const fz = new Map<string, FahrzeugZustand>(Object.entries(kopie.fahrzeuge));
    schritt(kopie.einsaetze[0]!, fz, T0 + 40 * MIN);
    schritt(e, new Map(Object.entries(z.fahrzeuge)), T0 + 40 * MIN);
    // gleiche Fortsetzung wie ohne Export
    expect(kopie.einsaetze[0]!.lage).toEqual(e.lage);
    expect(kopie.einsaetze[0]!.phase).toBe(e.phase);
  });
});
