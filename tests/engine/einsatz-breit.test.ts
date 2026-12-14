// Breitentest: viele zufällige Lagen je Stichwort, geführt vom Aufgabenplaner mit automatischer Nachalarmierung.
// Ziel: keine Sackgassen (jeder Einsatz wird abschließbar) und plausible Ergebnisse.
import { describe, expect, it } from 'vitest';
import { FAHRZEUGTYPEN } from '../../src/engine/fleet/types';
import { STICHWORTE } from '../../src/engine/incidents/catalog';
import type { Ereignis } from '../../src/engine/incidents/generator';
import { alarmiereMannschaft, apvSoll, mitglieder, type MannschaftDaten } from '../../src/engine/crew/mannschaft';
import {
  alarmiereWache,
  ausruecken,
  bericht,
  fehlendeFaehigkeiten,
  MIN,
  neuesFahrzeug,
  planeAufgaben,
  restdauerMin,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  type FahrzeugZustand,
} from '../../src/engine/operation/einsatz';

const T0 = Date.UTC(2026, 3, 1, 12);

// Median-FF für den Mannschaftslauf (60 Aktive, Auspendler 77 % wie Median der OÖ-Standortgemeinden)
const MS: MannschaftDaten = {
  art: 'FF', aktive: 60, atemschutz: 24, maschinisten: 13, fuehrung: 8, erwerbsquote: 0.8, auspendler: 0.77,
  quelle: 'geschätzt', soll: apvSoll(['TLF2000', 'KLF', 'KDOF']),
};
const MITGLIEDER = mitglieder('g', MS);

function fuehre(stichwort: string, i: number, mitMannschaft?: number) {
  const t0 = mitMannschaft ?? T0;
  const ev: Ereignis = { id: `${stichwort}-${i}`, t: t0, gebietId: 'g', stichwort, alarmstufe: 1, alarmiert: ['g'], meldung: '' };
  const e = starteEinsatz(ev, [14, 48], true, t0);
  const fz = new Map<string, FahrzeugZustand>();
  if (mitMannschaft !== undefined) alarmiereWache(e, 'g', 'FF Test', t0, alarmiereMannschaft('g', MS, MITGLIEDER, t0, ev.id));
  // typischer Ersteinsatz einer mittleren FF: TLF 2000 + KLF + KDOF, 6–10 min Anfahrt
  ['TLF2000', 'KLF', 'KDOF'].forEach((t, k) => {
    const f = neuesFahrzeug(`f${k}`, t, t, 'g', true);
    fz.set(f.id, f);
    ausruecken(e, f, t0, mitMannschaft !== undefined ? null : 6 + k, 240 + k * 60);
  });
  let n = 0;
  for (let t = t0 + 5 * MIN; t <= t0 + 8 * 60 * MIN && e.phase !== 'abschluss'; t += 5 * MIN) {
    schritt(e, fz, t);
    // LWZ: Wache ohne Ausrückmeldung → Ersatz-FF (TLF, 12 min)
    while (e.lwzOffen.length) {
      e.lwzOffen.shift();
      const f = neuesFahrzeug(`n${n++}`, 'TLF2000', 'TLF2000', 'h', false);
      fz.set(f.id, f);
      ausruecken(e, f, t, 0, 12 * 60);
    }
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
    // Arbeiten dauern mit den vorhandenen Kräften zu lange → TLF nachalarmieren (höchstens 4 Nachalarmierungen)
    const vorOrtJetzt = [...fz.values()].filter((f) => f.status === 'vorOrt');
    const unterwegs = [...fz.values()].some((f) => f.status === 'anfahrt' || f.status === 'ausrueckend');
    if (!unterwegs && n < 4 && vorOrtJetzt.length && restdauerMin(e, vorOrtJetzt, t) > 120) {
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

// Mit Mannschaftsmodell: werktags 10 Uhr (Pendler fehlen) und nachts 3 Uhr. Kalibrierung: Personalstunden je
// FF-Einsatz (LFV 2024: 686.266 h / 63.117 = 10,9 h; 2025: 540.184 h / 46.711 = 11,6 h).
describe('Breitentest mit Mannschaft', () => {
  const zeiten = { 'werktags 10 Uhr': Date.UTC(2026, 1, 3, 9), 'nachts 3 Uhr': Date.UTC(2026, 1, 3, 2) };
  let stunden = 0, gewicht = 0;
  for (const [name, t0] of Object.entries(zeiten))
    it(`${name}: alle Stichworte abschließbar, Ausrückzeiten plausibel`, () => {
      const ausrueck: number[] = [];
      for (const sw of STICHWORTE)
        for (let i = 0; i < 40; i++) {
          const { e, rep, nachalarm } = fuehre(sw.id, i, t0);
          expect(e.phase, `${sw.id}-${i}`).toBe('abschluss');
          if (rep.ausrueckMin !== undefined) ausrueck.push(rep.ausrueckMin);
          stunden += (rep.personalStunden / (1 + nachalarm)) * sw.ziel;
          gewicht += sw.ziel;
        }
      ausrueck.sort((a, b) => a - b);
      const median = ausrueck[Math.floor(ausrueck.length / 2)]!;
      console.log(`${name}: Ausrückzeit Median ${median.toFixed(1)} min, 90 % ${ausrueck[Math.floor(ausrueck.length * 0.9)]!.toFixed(1)} min`);
      expect(median).toBeGreaterThan(2);
      expect(median).toBeLessThan(12);
    });
  it('Personalstunden je FF-Einsatz in plausibler Größenordnung (LFV ≈ 11 h)', () => {
    const je = stunden / gewicht;
    console.log(`Personalstunden je FF-Einsatz (gewichtet nach LFV-Häufigkeit): ${je.toFixed(1)} h`);
    expect(je).toBeGreaterThan(5);
    expect(je).toBeLessThan(20);
  });
});
