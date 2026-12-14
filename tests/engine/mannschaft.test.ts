import { describe, expect, it } from 'vitest';
import {
  alarmiereMannschaft,
  antwortWahrscheinlichkeit,
  apvSoll,
  ATEMSCHUTZ,
  AUSRUECKEN,
  erwarteteMannschaft,
  leistung,
  mitglieder,
  type Ankunft,
  type MannschaftDaten,
} from '../../src/engine/crew/mannschaft';
import type { Ereignis } from '../../src/engine/incidents/generator';
import {
  alarmiereWache,
  ausruecken,
  bericht,
  beende,
  erzeugeLage,
  fehlendeFaehigkeiten,
  jetztAusruecken,
  MIN,
  neuesFahrzeug,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  WERTE,
  type FahrzeugZustand,
} from '../../src/engine/operation/einsatz';

const ff = (over: Partial<MannschaftDaten> = {}): MannschaftDaten => ({
  art: 'FF', aktive: 60, atemschutz: 24, maschinisten: 13, fuehrung: 8, erwerbsquote: 0.8, auspendler: 0.8,
  quelle: 'geschätzt', soll: apvSoll(['KLF', 'TLF2000', 'KDOF']), ...over,
});
// 2.2.2026 = Montag; 8.2.2026 = Sonntag (MEZ = UTC+1)
const montag = (h: number) => Date.UTC(2026, 1, 2, h - 1);
const sonntag = (h: number) => Date.UTC(2026, 1, 8, h - 1);

describe('APV Anlage 4', () => {
  it('Grundstamm 12 + KLF 14 + TLF 11 + KDOF 6; AS 9 für das einzige AS-Fahrzeug', () => {
    expect(apvSoll(['KLF', 'TLF2000', 'KDOF'])).toEqual({ mannschaft: 43, atemschutz: 9, maschinisten: 8, fuehrung: 6 });
  });
  it('Mindeststärke 23 auch bei kleinem Fuhrpark; AS-Staffel 9/9/6/6/3', () => {
    expect(apvSoll(['MTF']).mannschaft).toBe(23);
    expect(apvSoll(['TLF2000', 'TLF2000', 'LF', 'LF', 'RLF2000', 'LF-B']).atemschutz).toBe(9 + 9 + 6 + 6 + 3 + 3);
  });
});

describe('Mitglieder und Verfügbarkeit', () => {
  const m = ff();
  const ms = mitglieder('w1', m);
  it('deterministisch, Qualifikationen in der vorgegebenen Zahl', () => {
    expect(mitglieder('w1', m)).toEqual(ms);
    expect(ms.length).toBe(60);
    expect(ms.filter((x) => x.as).length).toBe(24);
    expect(ms.filter((x) => x.ma).length).toBe(13);
    const pendler = ms.filter((x) => x.erwerb === 'pendler').length / ms.length;
    expect(pendler).toBeGreaterThan(0.45);
    expect(pendler).toBeLessThan(0.85);
  });
  it('werktags tagsüber deutlich weniger erreichbar als nachts und am Sonntag (Pendler)', () => {
    const tag = erwarteteMannschaft(ms, montag(10)).gesamt;
    expect(tag).toBeLessThan(erwarteteMannschaft(ms, montag(3)).gesamt * 0.6);
    expect(tag).toBeLessThan(erwarteteMannschaft(ms, sonntag(10)).gesamt * 0.7);
  });
  it('Gemeinde mit wenig Auspendlern hat tagsüber mehr Mannschaft', () => {
    const wenig = mitglieder('w1', ff({ auspendler: 0.35 }));
    expect(erwarteteMannschaft(wenig, montag(10)).gesamt).toBeGreaterThan(erwarteteMannschaft(ms, montag(10)).gesamt * 1.5);
  });
  it('Pendler sind während der Arbeitszeit fast nie verfügbar', () => {
    const p = ms.find((x) => x.erwerb === 'pendler')!;
    expect(antwortWahrscheinlichkeit(p, montag(10))).toBeLessThan(0.1);
    expect(antwortWahrscheinlichkeit(p, montag(21))).toBeGreaterThan(0.3);
  });
  it('Alarmierung: deterministisch, sortiert, gebundene Mitglieder fehlen; BF sofort', () => {
    const a = alarmiereMannschaft('w1', m, ms, montag(21), 'e1');
    expect(alarmiereMannschaft('w1', m, ms, montag(21), 'e1')).toEqual(a);
    expect(a.length).toBeGreaterThan(10);
    for (let i = 1; i < a.length; i++) expect(a[i]!.min).toBeGreaterThanOrEqual(a[i - 1]!.min);
    const ohne = alarmiereMannschaft('w1', m, ms, montag(21), 'e1', new Set(a.slice(0, 5).map((x) => x.nr)));
    expect(ohne.some((x) => a.slice(0, 5).some((y) => y.nr === x.nr))).toBe(false);
    const bf = ff({ art: 'BF', aktive: 30, atemschutz: 24, maschinisten: 10 });
    const b = alarmiereMannschaft('bf', bf, mitglieder('bf', bf), montag(10), 'e1');
    expect(b.length).toBe(30);
    expect(Math.max(...b.map((x) => x.min))).toBeLessThan(1);
  });
  it('Leistung sinkt erst nach 2 h und höchstens auf 60 %', () => {
    expect(leistung(100)).toBe(1);
    expect(leistung(240)).toBeCloseTo(0.8, 5);
    expect(leistung(600)).toBeCloseTo(0.6, 5);
  });
});

// ---------------------------------------------------------------------------------------- im Einsatz
const T0 = Date.UTC(2026, 5, 1, 10, 0);
const ev = (id: string, stichwort: string): Ereignis => ({ id, t: T0, gebietId: 'x', stichwort, alarmstufe: 1, alarmiert: ['x'], meldung: 'Test' });
function finde(stichwort: string, bed: (l: ReturnType<typeof erzeugeLage>) => boolean): Ereignis {
  for (let i = 0; i < 5000; i++) {
    const e = ev(`m${i}`, stichwort);
    if (bed(erzeugeLage(e))) return e;
  }
  throw new Error('keine passende Lage');
}
const ank = (n: number, opt: { as?: number; ma?: number; ab?: number; takt?: number } = {}): Ankunft[] =>
  [...Array(n).keys()].map((i) => ({ nr: i, min: (opt.ab ?? 2) + i * (opt.takt ?? 0.5), as: i < (opt.as ?? 0), ma: i < (opt.ma ?? 2), fk: i === 1 }));

function setup(stichwort: string, bed: (l: ReturnType<typeof erzeugeLage>) => boolean, typen: string[], ankunft: Ankunft[], fahrzeitS = 300) {
  const einsatz = starteEinsatz(finde(stichwort, bed), [14, 48], true, T0);
  alarmiereWache(einsatz, 'x', 'FF Test', T0, ankunft);
  const fz = new Map<string, FahrzeugZustand>();
  typen.forEach((t, i) => {
    const f = neuesFahrzeug(`f${i}`, t, `${t} Test`, 'x', true);
    fz.set(f.id, f);
    ausruecken(einsatz, f, T0, null, fahrzeitS);
  });
  return { einsatz, fz };
}

describe('Besetzen und Ausrücken', () => {
  it('Fahrzeug fährt erst mit Besatzung; voll besetzt sofort', () => {
    const { einsatz, fz } = setup('T-VU', () => true, ['TLF2000'], ank(12, { as: 4 }));
    const f = fz.get('f0')!;
    schritt(einsatz, fz, T0 + 2 * MIN);
    expect(f.status).toBe('ausrueckend');
    expect(f.crew!.length).toBeLessThan(9);
    schritt(einsatz, fz, T0 + 7 * MIN);
    expect(f.status).toBe('anfahrt');
    expect(f.besatzung).toBe(9);
    expect(f.crew!.some((c) => c.ma)).toBe(true);
    expect(einsatz.alarmierungen.x!.ausgerueckt).toBeLessThanOrEqual(T0 + 6 * MIN);
  });
  it('mit Staffel nach 2 min Wartezeit; zweites Fahrzeug bekommt die Nachzügler', () => {
    const { einsatz, fz } = setup('T-VU', () => true, ['TLF2000', 'KLF'], [...ank(6, { as: 2 }), ...ank(4, { ab: 14 }).map((x) => ({ ...x, nr: x.nr + 6, ma: x.nr === 0, fk: false }))]);
    schritt(einsatz, fz, T0 + 10 * MIN);
    expect(fz.get('f0')!.status).toBe('anfahrt');
    expect(fz.get('f0')!.besatzung).toBe(6);
    expect(fz.get('f1')!.status).toBe('ausrueckend');
    schritt(einsatz, fz, T0 + 30 * MIN);
    expect(['anfahrt', 'vorOrt']).toContain(fz.get('f1')!.status);
    // spätestens nach 10 min mit Truppstärke (1:2)
    expect(fz.get('f1')!.besatzung).toBeGreaterThanOrEqual(3);
  });
  it('zu wenig Mannschaft: LWZ alarmiert nach 10 min nach; „Jetzt ausrücken“ ab 2 Personen', () => {
    const { einsatz, fz } = setup('T-VU', () => true, ['TLF2000'], ank(2, { ma: 1 }));
    schritt(einsatz, fz, T0 + (AUSRUECKEN.lwzMin + 1) * MIN);
    expect(fz.get('f0')!.status).toBe('ausrueckend');
    expect(einsatz.lwzOffen).toEqual(['x']);
    expect(einsatz.eigenerAusfall).toBe(true);
    expect(jetztAusruecken(fz.get('f0')!)).toBeNull();
    schritt(einsatz, fz, T0 + (AUSRUECKEN.lwzMin + 2) * MIN);
    expect(fz.get('f0')!.status).toBe('anfahrt');
    expect(fz.get('f0')!.besatzung).toBe(2);
  });
  it('niemand kommt: Fahrzeug bleibt nach 20 min im Feuerwehrhaus', () => {
    const { einsatz, fz } = setup('T-VU', () => true, ['TLF2000'], []);
    schritt(einsatz, fz, T0 + (AUSRUECKEN.aufgebenMin + 1) * MIN);
    expect(fz.get('f0')!.status).toBe('bereit');
    expect(fz.get('f0')!.crew).toBeUndefined();
  });
});

describe('Atemschutz-Sammelplatz', () => {
  const brand = (l: ReturnType<typeof erzeugeLage>) => l.art === 'brand' && l.brandMaxM2 > 140 && l.hydrant && l.personenGefaehrdet === 0;
  it('ohne Sicherungstrupp kein Innenangriff (3 AS-Träger reichen nicht)', () => {
    const { einsatz, fz } = setup('B-WOHNHAUS', brand, ['TLF2000'], ank(9, { as: 3 }), 120);
    schritt(einsatz, fz, T0 + 20 * MIN);
    const f = fz.get('f0')!;
    expect(f.status).toBe('vorOrt');
    expect(setzeAufgabe(einsatz, f, 'innenangriff', T0 + 20 * MIN)).toMatch(/Sicherungstrupp/);
    expect(fehlendeFaehigkeiten(einsatz, [...fz.values()])).toContain('atemschutz');
  });
  it('Trupps rotieren; jede:r Träger:in höchstens 2 Flaschen; danach wird der Innenangriff eingestellt', () => {
    const { einsatz, fz } = setup('B-WOHNHAUS', brand, ['TLF2000'], ank(9, { as: 4 }), 120);
    schritt(einsatz, fz, T0 + 20 * MIN);
    const f = fz.get('f0')!;
    expect(setzeAufgabe(einsatz, f, 'innenangriff', T0 + 20 * MIN)).toBeNull();
    schritt(einsatz, fz, T0 + 21 * MIN);
    expect(f.trupp).toBeDefined();
    expect(f.atemschutzVoll).toBe(2);
    // 4 Träger, aber immer 2 als Sicherungstrupp frei: höchstens 4 Flaschen (Fahrzeug hat 4) → spätestens nach
    // 2 Zyklen ist Schluss
    schritt(einsatz, fz, T0 + 120 * MIN);
    const flaschen = Object.values(einsatz.atemschutz).reduce((s, x) => s + x.flaschen, 0);
    expect(flaschen).toBeLessThanOrEqual(4);
    for (const x of Object.values(einsatz.atemschutz)) expect(x.flaschen).toBeLessThanOrEqual(ATEMSCHUTZ.flaschenMax);
    if (!einsatz.lage.brandGeloescht) expect(f.aufgabe).not.toBe('innenangriff');
  });
});

describe('Rettung und Polizei', () => {
  it('VU: Bergung erst nach Unfallaufnahme der Polizei', () => {
    const { einsatz, fz } = setup('T-VU', (l) => l.technikPmin > 30 && l.eingeklemmt === 0, ['RLF2000'], ank(12, { as: 4 }), 120);
    einsatz.npc.polizei = { name: 'PI Test', ab: T0, an: T0 + 30 * MIN };
    schritt(einsatz, fz, T0 + 15 * MIN);
    const f = fz.get('f0')!;
    expect(setzeAufgabe(einsatz, f, 'technisch', T0 + 15 * MIN)).toBeNull();
    schritt(einsatz, fz, T0 + 45 * MIN);
    expect(einsatz.lage.technikFortschritt).toBe(0);
    schritt(einsatz, fz, T0 + (50 + 5) * MIN);
    expect(einsatz.lage.technikFortschritt).toBeGreaterThan(0);
    expect(einsatz.meldungen.some((m) => m.text.includes('Unfallaufnahme abgeschlossen'))).toBe(true);
  });
  it('Bericht: Ausrückzeit der eigenen Wache und Personalstunden', () => {
    const { einsatz, fz } = setup('T-VU', () => true, ['TLF2000'], ank(12, { as: 4 }), 120);
    schritt(einsatz, fz, T0 + 60 * MIN);
    beende(einsatz, fz, T0 + 60 * MIN);
    const b = bericht(einsatz, fz);
    expect(b.ausrueckMin).toBeGreaterThan(2);
    expect(b.ausrueckMin).toBeLessThan(8);
    expect(b.personalStunden).toBeGreaterThan(8);
    expect(b.personalStunden).toBeLessThan(12);
    void WERTE;
  });
});
