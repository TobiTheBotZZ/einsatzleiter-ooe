// Breitentest: viele zufällige Lagen je Stichwort, geführt vom Aufgabenplaner mit automatischer Nachalarmierung.
// Ziel: keine Sackgassen (jeder Einsatz wird abschließbar) und plausible Ergebnisse.
import { describe, expect, it } from 'vitest';
import { FAHRZEUGTYPEN } from '../../src/engine/fleet/types';
import { STICHWORTE } from '../../src/engine/incidents/catalog';
import type { Ereignis } from '../../src/engine/incidents/generator';
import {
  ausruecken,
  bericht,
  fehlendeFaehigkeiten,
  MIN,
  neuesFahrzeug,
  planeAufgaben,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  type FahrzeugZustand,
} from '../../src/engine/operation/einsatz';

const T0 = Date.UTC(2026, 3, 1, 12);

function fuehre(stichwort: string, i: number) {
  const ev: Ereignis = { id: `${stichwort}-${i}`, t: T0, gebietId: 'g', stichwort, alarmstufe: 1, alarmiert: ['g'], meldung: '' };
  const e = starteEinsatz(ev, [14, 48], true, T0);
  const fz = new Map<string, FahrzeugZustand>();
  // typischer Ersteinsatz einer mittleren FF: TLF 2000 + KLF + KDOF, 6–10 min Anfahrt
  ['TLF2000', 'KLF', 'KDOF'].forEach((t, k) => {
    const f = neuesFahrzeug(`f${k}`, t, t, 'g', true);
    fz.set(f.id, f);
    ausruecken(e, f, T0, 6 + k, 240 + k * 60);
  });
  let n = 0;
  for (let t = T0 + 5 * MIN; t <= T0 + 8 * 60 * MIN && e.phase !== 'abschluss'; t += 5 * MIN) {
    schritt(e, fz, t);
    if (!e.bekannt.lage) continue;
    // Nachalarmierung fehlender Fähigkeiten (Eintreffen nach 15 min)
    for (const x of fehlendeFaehigkeiten(e, [...fz.values()].filter((f) => f.status !== 'bereit'))) {
      const typ = FAHRZEUGTYPEN.find((ty) => ty.faehigkeiten.includes(x) && ty.taktisch) ?? FAHRZEUGTYPEN.find((ty) => ty.faehigkeiten.includes(x))!;
      const f = neuesFahrzeug(`n${n++}`, typ.id, typ.id, 'h', false);
      fz.set(f.id, f);
      ausruecken(e, f, t, 0, 15 * 60);
    }
    // wächst der Brand trotz Angriff weiter → weiteres TLF nachalarmieren (höchstens 4)
    if (e.lage.art === 'brand' && !e.lage.brandGeloescht && e.lage.brandTrend > 0 && t - (e.erstesEintreffen ?? t) > 15 * MIN && n < 4) {
      const f = neuesFahrzeug(`n${n++}`, 'TLF2000', 'TLF2000', 'h', false);
      fz.set(f.id, f);
      ausruecken(e, f, t, 0, 900);
    }
    const vorOrt = [...fz.values()].filter((f) => f.status === 'vorOrt');
    for (const [id, a] of planeAufgaben(e, vorOrt)) setzeAufgabe(e, fz.get(id)!, a, e.letzterSchritt);
  }
  return { e, rep: bericht(e, fz), nachalarm: n };
}

describe('Breitentest Einsatzablauf', () => {
  for (const sw of STICHWORTE) {
    it(`${sw.id}: 200 Lagen werden abschließbar`, () => {
      let fertig = 0, nach = 0, noten = 0, verletzt = 0, personen = 0;
      for (let i = 0; i < 200; i++) {
        const { e, rep, nachalarm } = fuehre(sw.id, i);
        if (e.phase === 'abschluss') fertig++;
        nach += nachalarm > 0 ? 1 : 0;
        noten += rep.note;
        verletzt += e.lage.personenVerletzt;
        personen += e.lage.personenGefaehrdet;
      }
      // keine Sackgassen
      expect(fertig).toBe(200);
      // Note im Mittel nicht schlechter als 3 bei vernünftiger Führung
      expect(noten / 200).toBeLessThanOrEqual(3);
      if (personen > 0) expect(verletzt / personen).toBeLessThan(0.5);
      void nach;
    });
  }
});
