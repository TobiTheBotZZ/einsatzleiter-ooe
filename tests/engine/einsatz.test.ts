import { describe, expect, it } from 'vitest';
import type { Ereignis } from '../../src/engine/incidents/generator';
import {
  ausruecken,
  ausrueckVorschlag,
  beende,
  bericht,
  erzeugeLage,
  MIN,
  neuesFahrzeug,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  WERTE,
  type FahrzeugZustand,
} from '../../src/engine/operation/einsatz';

const T0 = Date.UTC(2026, 5, 1, 10, 0);
const ev = (id: string, stichwort: string): Ereignis => ({
  id, t: T0, gebietId: 'x', stichwort, alarmstufe: 2, alarmiert: ['x'], meldung: 'Testmeldung',
});
/** erstes Ereignis-ID mit gewünschter Lage */
function finde(stichwort: string, bed: (l: ReturnType<typeof erzeugeLage>) => boolean): Ereignis {
  for (let i = 0; i < 5000; i++) {
    const e = ev(`t${i}`, stichwort);
    if (bed(erzeugeLage(e))) return e;
  }
  throw new Error('keine passende Lage');
}
function setup(e: Ereignis, typen: string[], fahrzeitS = 300) {
  const einsatz = starteEinsatz(e, [14, 48], true, T0);
  const fz = new Map<string, FahrzeugZustand>();
  typen.forEach((t, i) => {
    const f = neuesFahrzeug(`f${i}`, t, `${t} Test`, 'x', true);
    fz.set(f.id, f);
    ausruecken(einsatz, f, T0, 2 + i, fahrzeitS);
  });
  return { einsatz, fz };
}

describe('Lage', () => {
  it('ist deterministisch', () => {
    expect(erzeugeLage(ev('abc', 'B-WOHNHAUS'))).toEqual(erzeugeLage(ev('abc', 'B-WOHNHAUS')));
  });
  it('BMA: ≈ 82 % ohne Brand (BF Linz 2022–2024)', () => {
    let t = 0;
    for (let i = 0; i < 4000; i++) if (erzeugeLage(ev(`b${i}`, 'B-BMA')).bmaTaeuschung) t++;
    expect(t / 4000).toBeGreaterThan(WERTE.bmaOhneBrand - 0.03);
    expect(t / 4000).toBeLessThan(WERTE.bmaOhneBrand + 0.03);
  });
});

describe('Brandeinsatz', () => {
  const e = finde('B-WOHNHAUS', (l) => l.brandMaxM2 > 140 && l.personenGefaehrdet === 1 && l.hydrant);

  it('ohne Brandbekämpfung wächst der Brand Richtung Vollbrand', () => {
    const { einsatz, fz } = setup(e, ['KLF']);
    schritt(einsatz, fz, T0 + 60 * MIN);
    expect(einsatz.lage.brandM2).toBeGreaterThan(einsatz.lage.brandMaxM2 * 0.7);
    expect(einsatz.phase).toBe('massnahmen');
  });

  it('Innenangriff + Wasserversorgung + Menschenrettung → Brand aus, Person gerettet, Einsatz abschließbar', () => {
    const { einsatz, fz } = setup(e, ['TLF2000', 'LF', 'TLF2000']);
    schritt(einsatz, fz, T0 + 15 * MIN);
    const [a, b, c] = [fz.get('f0')!, fz.get('f1')!, fz.get('f2')!];
    expect(a.status).toBe('vorOrt');
    expect(setzeAufgabe(einsatz, a, 'menschenrettung', einsatz.letzterSchritt)).toBeNull();
    expect(setzeAufgabe(einsatz, b, 'wasserversorgung', einsatz.letzterSchritt)).toBeNull();
    expect(setzeAufgabe(einsatz, c, 'innenangriff', einsatz.letzterSchritt)).toBeNull();
    schritt(einsatz, fz, T0 + 25 * MIN);
    setzeAufgabe(einsatz, a, 'innenangriff', einsatz.letzterSchritt);
    schritt(einsatz, fz, T0 + 240 * MIN);
    expect(einsatz.lage.brandGeloescht).toBe(true);
    expect(einsatz.lage.personenGerettet + einsatz.lage.personenVerletzt).toBe(1);
    expect(einsatz.lage.wasserversorgungAb).toBeDefined();
    // Nachlöschen braucht zugewiesene Kräfte
    for (const f of [a, b, c]) setzeAufgabe(einsatz, f, 'technisch', einsatz.letzterSchritt);
    schritt(einsatz, fz, T0 + 300 * MIN);
    expect(einsatz.phase).toBe('abschluss');
    const rep = bericht(einsatz, fz);
    expect(rep.note).toBeLessThanOrEqual(3);
  });

  it('KLF ohne Atemschutz darf keinen Innenangriff; Tank leert sich ohne Wasserversorgung', () => {
    const { einsatz, fz } = setup(e, ['KLF', 'TLF1000']);
    schritt(einsatz, fz, T0 + 15 * MIN);
    expect(setzeAufgabe(einsatz, fz.get('f0')!, 'innenangriff', einsatz.letzterSchritt)).toBe('kein Atemschutz');
    expect(setzeAufgabe(einsatz, fz.get('f1')!, 'aussenangriff', einsatz.letzterSchritt)).toBeNull();
    const neu = schritt(einsatz, fz, T0 + 40 * MIN);
    expect(fz.get('f1')!.wasserL).toBe(0);
    expect(neu.some((m) => /Tank leer/.test(m.text))).toBe(true);
  });
});

describe('Verkehrsunfall mit eingeklemmter Person', () => {
  const e = finde('T-VU-P', (l) => l.eingeklemmt === 1);
  it('nur mit hydraulischem Rettungsgerät befreibar', () => {
    const { einsatz, fz } = setup(e, ['KLF', 'TLF-B2000']);
    schritt(einsatz, fz, T0 + 15 * MIN);
    expect(setzeAufgabe(einsatz, fz.get('f0')!, 'menschenrettung', einsatz.letzterSchritt)).toBe('kein hydraulisches Rettungsgerät');
    expect(setzeAufgabe(einsatz, fz.get('f0')!, 'absicherung', einsatz.letzterSchritt)).toBeNull();
    expect(setzeAufgabe(einsatz, fz.get('f1')!, 'menschenrettung', einsatz.letzterSchritt)).toBeNull();
    schritt(einsatz, fz, T0 + 15 * MIN + (einsatz.lage.befreiungPmin / WERTE.rettungsTrupp + 2) * MIN);
    expect(einsatz.lage.personenGerettet).toBe(1);
    expect(einsatz.lage.abgesichert).toBe(true);
  });
  it('Ausrückvorschlag enthält Fahrzeug mit Rettungssatz', () => {
    const fs = ['KLF', 'TLF-B2000', 'KDOF'].map((t, i) => neuesFahrzeug(`v${i}`, t, t, 'x', true));
    expect(ausrueckVorschlag('T-VU-P', fs)).toContain('v1');
  });
});

describe('Wiederherstellung der Einsatzbereitschaft', () => {
  it('nach Einsatzende: Rückfahrt → Wiederherstellung → einsatzbereit mit vollem Tank', () => {
    const e = finde('B-KLEIN', (l) => l.art === 'brand');
    const { einsatz, fz } = setup(e, ['TLF2000'], 240);
    schritt(einsatz, fz, T0 + 12 * MIN);
    const f = fz.get('f0')!;
    setzeAufgabe(einsatz, f, 'aussenangriff', einsatz.letzterSchritt);
    schritt(einsatz, fz, T0 + 40 * MIN);
    expect(f.wasserL).toBeLessThan(2000);
    beende(einsatz, fz, einsatz.letzterSchritt);
    expect(f.status).toBe('rueckfahrt');
    schritt(einsatz, fz, einsatz.letzterSchritt + 20 * MIN);
    expect(f.status).toBe('wiederherstellung');
    schritt(einsatz, fz, einsatz.letzterSchritt + 120 * MIN);
    expect(f.status).toBe('bereit');
    expect(f.wasserL).toBe(2000);
  });
});

import { fehlendeFaehigkeiten, planeAufgaben } from '../../src/engine/operation/einsatz';
describe('Aufgabenplanung und Nachalarmierung', () => {
  it('VU: Fahrzeug mit Ölbindemittel macht Technik, KDOF sichert ab', () => {
    const e = finde('T-VU', (l) => l.technikBenoetigt.includes('oelwehr') && l.absicherungNoetig);
    const { einsatz, fz } = setup(e, ['TLF-B2000', 'KDOF']);
    schritt(einsatz, fz, T0 + 25 * MIN);
    const plan = planeAufgaben(einsatz, [...fz.values()]);
    expect(plan.get('f0')).toBe('technisch');
    expect(plan.get('f1')).toBe('absicherung');
    for (const [id, a] of plan) setzeAufgabe(einsatz, fz.get(id)!, a, einsatz.letzterSchritt);
    schritt(einsatz, fz, T0 + 200 * MIN);
    expect(einsatz.phase).toBe('abschluss');
  });
  it('fehlende Seilwinde wird erkannt (→ Nachalarmierung)', () => {
    const e = finde('T-BERGUNG', (l) => l.technikBenoetigt.includes('seilwinde'));
    const { einsatz, fz } = setup(e, ['TLF2000']);
    schritt(einsatz, fz, T0 + 25 * MIN);
    expect(fehlendeFaehigkeiten(einsatz, [...fz.values()])).toEqual(['seilwinde']);
  });
});

describe('Regression: erneute Zuweisung derselben Aufgabe', () => {
  it('setzt den Fortschritt (Rettung, Wasserversorgung) nicht zurück', () => {
    const e = finde('B-WOHNHAUS', (l) => l.personenGefaehrdet >= 1 && l.hydrant);
    const { einsatz, fz } = setup(e, ['TLF2000', 'KLF']);
    schritt(einsatz, fz, T0 + 15 * MIN);
    const [a, b] = [fz.get('f0')!, fz.get('f1')!];
    setzeAufgabe(einsatz, a, 'menschenrettung', einsatz.letzterSchritt);
    setzeAufgabe(einsatz, b, 'wasserversorgung', einsatz.letzterSchritt);
    for (let k = 1; k <= 6; k++) {
      schritt(einsatz, fz, T0 + (15 + 3 * k) * MIN);
      setzeAufgabe(einsatz, a, 'menschenrettung', einsatz.letzterSchritt); // Spieler tippt erneut
      setzeAufgabe(einsatz, b, 'wasserversorgung', einsatz.letzterSchritt);
    }
    expect(einsatz.lage.personenGerettet + einsatz.lage.personenVerletzt).toBeGreaterThanOrEqual(1);
    expect(einsatz.lage.wasserversorgungAb).toBeDefined();
  });
});
