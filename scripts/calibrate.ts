// Kalibrierung des λ-Modells (Ergebnis: public/data/modell.json, docs/modell-herleitung.md).
//  1. Straßengewichte: Unfallverteilung nach Straßenart (Statistik Austria 2025, Tab. 10) ÷ OSM-km in OÖ
//  2. VU-Wetter/Licht: Anteil der Unfälle unter Bedingung (Tab. 13) ÷ verkehrsgewichtete Häufigkeit (GeoSphere 2025)
//  3. Sturm- und Regenschwellen: an LFV-Jahreswerte angepasst (Gittersuche, log-Fehler)
//  4. Raten r_k: erwartete FF-Einsätze (über Wetterjahre) = Kalibrierziel
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROFILE, saettigung, STICHWORTE, sturmFaktor } from '../src/engine/incidents/catalog';
import { EinsatzModell, type ModellParameter } from '../src/engine/incidents/model';
import { ortszeit, STUNDE_MS, tagesTyp } from '../src/engine/time/calendar';
import { licht, sonnenhoehe } from '../src/engine/time/sun';
import { HistorischeQuelle, type JahresDaten } from '../src/engine/weather/source';
import { KLIMAREGIONEN, REGIONEN_STATION, type KlimaRegion } from '../src/engine/weather/types';
import { DOCS, PUBLIC_DATA, writeJson } from './lib/common';
import { ladeBasis, ladeWetter, WETTERJAHRE } from './lib/engine-daten';

const { gebiete } = ladeBasis();
const daten = ladeWetter();
const quelle = new HistorischeQuelle(daten);
const herleitung: Record<string, string> = {};
const f2 = (x: number) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- 1. Straßengewichte
// Statistik Austria 2025 Tab. 10 (Unfälle mit Personenschaden nach Straßenart, Österreich)
const UNFAELLE_STRASSENART = { autobahn: 1876, schnellstrasse: 261, bundesstrasse: 10702, landesstrasse: 7312, sonstige: 17674 };
const km = { autobahn: 0, schnellstrasse: 0, bundesstrasse: 0, landesstrasse: 0, gemeindestrasse: 0, ortsstrasse: 0 };
for (const g of gebiete) for (const k of Object.keys(km) as (keyof typeof km)[]) km[k] += g.merkmale.strassenKm[k];
const ges = Object.values(UNFAELLE_STRASSENART).reduce((a, b) => a + b, 0);
const sonstKm = km.gemeindestrasse + km.ortsstrasse;
const strassenGewichte = {
  autobahn: UNFAELLE_STRASSENART.autobahn / ges / km.autobahn,
  schnellstrasse: km.schnellstrasse > 0 ? UNFAELLE_STRASSENART.schnellstrasse / ges / km.schnellstrasse : 0,
  bundesstrasse: UNFAELLE_STRASSENART.bundesstrasse / ges / km.bundesstrasse,
  landesstrasse: UNFAELLE_STRASSENART.landesstrasse / ges / km.landesstrasse,
  gemeindestrasse: UNFAELLE_STRASSENART.sonstige / ges / sonstKm,
  ortsstrasse: UNFAELLE_STRASSENART.sonstige / ges / sonstKm,
};
// auf „Bundesstraße = 1“ normieren (lesbarer; r_k gleicht die Skala aus)
const bNorm = strassenGewichte.bundesstrasse;
for (const k of Object.keys(strassenGewichte) as (keyof typeof strassenGewichte)[]) strassenGewichte[k] = f2(strassenGewichte[k] / bNorm);
herleitung.strassenGewichte =
  `Anteil Unfälle mit Personenschaden nach Straßenart (Statistik Austria 2025, Tab. 10, Österreich) ÷ OSM-km in OÖ ` +
  `(Autobahn ${Math.round(km.autobahn)} km inkl. Richtungsfahrbahnen, B ${Math.round(km.bundesstrasse)}, L ${Math.round(km.landesstrasse)}, ` +
  `sonstige ${Math.round(sonstKm)}). Annahme: OÖ-Verteilung wie Österreich; OSM primary≈B, secondary≈L.`;

// ---------------------------------------------------------------- 2. VU-Wetter und Licht
// Statistik Austria 2025 Tab. 13 (Anteil an allen Unfällen mit Personenschaden, Österreich)
const VU_GESAMT = 37825;
const VU_ANTEIL = {
  regen: 3846 / VU_GESAMT,
  schnee: 354 / VU_GESAMT,
  glaette: 694 / VU_GESAMT, // „winterliche Bedingungen“ (Eis, Schnee/-matsch)
  nebel: 730 / VU_GESAMT,
  blendung: 1731 / VU_GESAMT,
  daemmerung: 2064 / VU_GESAMT,
  nacht: (6942 + 5645) / VU_GESAMT, // Dunkelheit + künstliche Beleuchtung
};
const profilVU = PROFILE.vu;
const WT = [5393, 5629, 5777, 5575, 6160, 5180, 4111];
let wSum = 0;
const exp = { regen: 0, schnee: 0, glaette: 0, nebel: 0, blendung: 0, daemmerung: 0, nacht: 0, tag: 0 };
const lichtProStunde = Array.from({ length: 24 }, () => ({ w: 0, tag: 0, daemmerung: 0, nacht: 0 }));
const jahrVU = daten.find((d) => d.jahr === 2025)!;
for (let i = 0; i < jahrVU.regionen.alpenvorland.t.length; i++) {
  const h = Math.floor(jahrVU.startUtc / STUNDE_MS) + i;
  const t = h * STUNDE_MS + 30 * 60_000;
  const o = ortszeit(t);
  const typ = tagesTyp(o);
  const w0 = (typ === 'werktag' ? profilVU.werktag : typ === 'samstag' ? profilVU.samstag : profilVU.sonntag)[o.stunde]! * WT[o.wochentag]!;
  for (const r of KLIMAREGIONEN) {
    const st = REGIONEN_STATION[r];
    const l = quelle.lage(r, h);
    const w = quelle.wetter(r, h);
    const hoehe = sonnenhoehe(t, st.lat, st.lon);
    const li = licht(hoehe);
    wSum += w0;
    if (l.schneefall) exp.schnee += w0;
    else if (l.regen) exp.regen += w0;
    if (l.glaette && !l.schneefall) exp.glaette += w0;
    if (l.nebel) exp.nebel += w0;
    if (hoehe > 3 && hoehe < 15 && w.so >= 0.5) exp.blendung += w0;
    exp[li] += w0;
    const ps = lichtProStunde[o.stunde]!;
    ps.w += w0;
    ps[li] += w0;
  }
}
const anteilVerkehr = Object.fromEntries(Object.entries(exp).map(([k, v]) => [k, v / wSum])) as Record<keyof typeof exp, number>;
const rrTag = (1 - VU_ANTEIL.daemmerung - VU_ANTEIL.nacht) / anteilVerkehr.tag;
const wetter: Record<string, number> = {
  rrRegen: f2(VU_ANTEIL.regen / anteilVerkehr.regen),
  rrSchnee: f2(VU_ANTEIL.schnee / anteilVerkehr.schnee),
  rrGlaette: f2(VU_ANTEIL.glaette / Math.max(1e-6, anteilVerkehr.glaette)),
  rrNebel: f2(VU_ANTEIL.nebel / Math.max(1e-6, anteilVerkehr.nebel)),
  rrBlendung: f2(VU_ANTEIL.blendung / anteilVerkehr.blendung),
  rrDaemmerung: f2(VU_ANTEIL.daemmerung / anteilVerkehr.daemmerung / rrTag),
  rrNacht: f2(VU_ANTEIL.nacht / anteilVerkehr.nacht / rrTag),
};
for (let s = 0; s < 24; s++) {
  const ps = lichtProStunde[s]!;
  wetter[`lichtNorm${s}`] = f2((ps.tag + ps.daemmerung * wetter.rrDaemmerung! + ps.nacht * wetter.rrNacht!) / ps.w);
}
// Plausibilitätsgrenzen: bei sehr seltenen Bedingungen ist das Verhältnis instabil
for (const k of ['rrRegen', 'rrSchnee', 'rrGlaette', 'rrNebel', 'rrBlendung', 'rrDaemmerung', 'rrNacht'])
  wetter[k] = Math.min(4, Math.max(0.3, wetter[k]!));
herleitung.vuWetter =
  `Relatives Risiko = Unfallanteil unter Bedingung (Statistik Austria 2025 Tab. 13) ÷ verkehrsgewichteter Zeitanteil der ` +
  `Bedingung 2025 (GeoSphere, 3 Stationen, gewichtet mit VU-Stundenprofil). Verkehrsanteile: ` +
  Object.entries(anteilVerkehr).map(([k, v]) => `${k} ${(v * 100).toFixed(1)} %`).join(', ') +
  `. Licht relativ zu Tag, je Tagesstunde auf Jahresmittel 1 normiert (das Stundenprofil enthält Dunkelheit bereits im Mittel).`;

// ---------------------------------------------------------------- 3./4. Raten und Wetterschwellen
type Param = ModellParameter;
function basisParam(w: Record<string, number>): Param {
  return { version: 1, erzeugt: new Date().toISOString(), raten: Object.fromEntries(STICHWORTE.map((s) => [s.id, 1])), strassenGewichte, wetter: w, herleitung };
}

/** Erwartete Ereignisse/Jahr je Stichwort bei r_k = 1, getrennt nach Wetterjahr */
function erwartung(params: Param, jahre: number[], nurK?: Set<string>): Map<string, Map<number, number>> {
  const m = new EinsatzModell(params, gebiete);
  const ks = STICHWORTE.map((s, k) => [s, k] as const).filter(([s]) => !nurK || nurK.has(s.id));
  const eRegion: Record<KlimaRegion, number[]> = { alpenvorland: [], muehlviertel: [], gebirge: [] };
  for (const r of KLIMAREGIONEN)
    eRegion[r] = STICHWORTE.map((_, k) => gebiete.filter((g) => g.region === r).reduce((s, g) => s + m.exposition(g.id, k), 0));
  const res = new Map<string, Map<number, number>>(ks.map(([s]) => [s.id, new Map()]));
  for (const jahr of jahre) {
    const d = daten.find((x) => x.jahr === jahr)!;
    const h0 = Math.floor(d.startUtc / STUNDE_MS);
    const n = d.regionen.alpenvorland.t.length;
    const sum = new Map<string, number>(ks.map(([s]) => [s.id, 0]));
    for (let i = 0; i < n; i++) {
      const h = h0 + i;
      const zf = ks.map(([, k]) => m.zeitFaktoren(k, h));
      for (const r of KLIMAREGIONEN) {
        const wf = m.wetterFaktoren(r, h, quelle);
        ks.forEach(([s, k], j) => {
          const z = zf[j]!;
          sum.set(s.id, sum.get(s.id)! + eRegion[r][k]! * z.tageszeit * z.wochentag * z.saison * z.ferien * wf[k]!);
        });
      }
    }
    for (const [id, v] of sum) res.get(id)!.set(jahr, v);
  }
  return res;
}

// Unwetter-Fits mit vorberechneten Reihen (schnell): erwartete Ereignisse je Jahr = Σ_R E_R · Σ_h f(Wetter)
const STURM_LFV = new Map([[2021, 10566], [2022, 4399], [2023, 8905], [2025, 2343]]);
const UEBERFL_LFV = new Map([[2023, 3766], [2025, 2627]]);
const mBasis = new EinsatzModell(basisParam(wetter), gebiete);
const kIdx = (id: string) => STICHWORTE.findIndex((s) => s.id === id);
const eReg = (id: string) =>
  Object.fromEntries(KLIMAREGIONEN.map((r) => [r, gebiete.filter((g) => g.region === r).reduce((s, g) => s + mBasis.exposition(g.id, kIdx(id)), 0)])) as Record<KlimaRegion, number>;
interface Std { boe: number; gewRr: number; rr: number; ns72: number }
const reihen = new Map<number, Record<KlimaRegion, Std[]>>();
for (const jahr of [...new Set([...STURM_LFV.keys(), ...UEBERFL_LFV.keys()])]) {
  const d = daten.find((x) => x.jahr === jahr)!;
  const h0 = Math.floor(d.startUtc / STUNDE_MS);
  const rec = {} as Record<KlimaRegion, Std[]>;
  for (const r of KLIMAREGIONEN)
    rec[r] = Array.from({ length: d.regionen.alpenvorland.t.length }, (_, i) => {
      const ctx = mBasis.wetterKontext(r, h0 + i, quelle);
      return { boe: ctx.boe, gewRr: ctx.l.gewitter ? ctx.w.rr : 0, rr: ctx.w.rr, ns72: ctx.l.ns72h };
    });
  reihen.set(jahr, rec);
}
/** Zeitfenster-Ziele (FF-Einsätze dieses Stichworts im Fenster), Fenster als [Jahr, Stunde ab, Stunde bis) im Jahr */
interface Fenster { name: string; jahr: number; von: number; bis: number; ziel: number }
function fitte(lfv: Map<number, number>, e: Record<KlimaRegion, number>, kandidaten: Record<string, number>[], f: (s: Std, p: Record<string, number>) => number, mehrfach: number, fenster: Fenster[] = []) {
  let best: { p: Record<string, number>; fehler: number; sim: Map<number, number>; fsim: number[] } | undefined;
  for (const kand of kandidaten) {
    const roh = new Map<number, number>();
    const froh = fenster.map(() => 0);
    for (const j of lfv.keys()) {
      let s = 0;
      for (const r of KLIMAREGIONEN) {
        const rs = reihen.get(j)![r];
        for (let i = 0; i < rs.length; i++) {
          const v = e[r] * f(rs[i]!, kand);
          s += v;
          fenster.forEach((fe, fi) => { if (fe.jahr === j && i >= fe.von && i < fe.bis) froh[fi]! += v; });
        }
      }
      roh.set(j, s);
    }
    const mSim = [...roh.values()].reduce((a, b) => a + b, 0) / roh.size;
    const mLfv = [...lfv.values()].reduce((a, b) => a + b, 0) / lfv.size;
    if (mSim <= 0) continue;
    const skala = mLfv / mSim;
    let fehler = 0;
    const sim = new Map<number, number>();
    for (const [j, v] of lfv) {
      const x = roh.get(j)! * skala;
      sim.set(j, x);
      fehler += Math.log(Math.max(1, x) / v) ** 2;
    }
    const fsim = froh.map((x) => x * skala);
    fenster.forEach((fe, fi) => (fehler += Math.log(Math.max(1, fsim[fi]!) / fe.ziel) ** 2));
    if (!best || fehler < best.fehler) best = { p: kand, fehler, sim, fsim };
  }
  void mehrfach;
  return best!;
}
const stdImJahr = (j: number, m: number, d: number) => Math.round((Date.UTC(j, m, d) - Date.UTC(j, 0, 1)) / STUNDE_MS);
// Großereignisse 2023 (LFV-2023 S. 19): Zoltan 2.100 Einsätze in 3 Tagen (davon geschätzt ~400 Alltagseinsätze),
// Juli-Sturm > 400 Einsatzstellen (≈ 450 FF-Einsätze, geschätzt)
const STURM_FENSTER: Fenster[] = [
  { name: 'Zoltan 21.–23.12.2023', jahr: 2023, von: stdImJahr(2023, 11, 21), bis: stdImJahr(2023, 11, 24), ziel: 1700 },
  { name: 'Juli-Sturm 12.–13.7.2023', jahr: 2023, von: stdImJahr(2023, 6, 12), bis: stdImJahr(2023, 6, 14), ziel: 450 },
];
const sturmKand: Record<string, number>[] = [];
for (const s of [8, 9, 10, 11, 12, 13, 14, 15, 16])
  for (const e of [1, 1.5, 2, 2.5, 3, 4])
    for (const g of [0, 0.5, 1, 3, 10]) for (const c of [3, 6, 10, 25, 60]) sturmKand.push({ sturmSchwelle: s, sturmExponent: e, gewitterSturm: g, saettigungSturm: c });
const sturm = fitte(STURM_LFV, eReg('T-STURM'), sturmKand, (x, p) => sturmFaktor(x.boe, x.gewRr, p), 1.05, STURM_FENSTER);
Object.assign(wetter, sturm.p);
herleitung.sturm =
  `Wetterfaktor = Sättigung_${sturm.p.saettigungSturm}( max(0, Böenindex − ${sturm.p.sturmSchwelle} m/s)^${sturm.p.sturmExponent} + ${sturm.p.gewitterSturm} × Gewitter-Stundenniederschlag ). ` +
  `Böenindex = max(eigene Station, Linz-Hörsching × Regionsfaktor). Gittersuche (log-Fehler ${sturm.fehler.toFixed(2)}) gegen LFV „Sturm“: ` +
  [...STURM_LFV].map(([j, v]) => `${j}: LFV ${v} / Modell ${Math.round(sturm.sim.get(j)!)}`).join('; ') +
  '. Zusätzliche Ziele (Großereignisse): ' + STURM_FENSTER.map((f, i) => `${f.name}: Ziel ≈ ${f.ziel} / Modell ${Math.round(sturm.fsim[i]!)}`).join('; ') + '.';
const regenKand = [3, 4, 5, 6, 8, 10].map((r) => ({ regenSchwelle: r }));
const regen = fitte(UEBERFL_LFV, eReg('T-WASSER-EIN'), regenKand, (x, p) => saettigung(Math.max(0, x.rr - p.regenSchwelle!) ** 1.5 + 0.05 * Math.max(0, x.ns72 - 40), 25) + 0.002, 1.05);
Object.assign(wetter, regen.p);
herleitung.ueberflutung =
  `Wetterfaktor = max(0, Stundenniederschlag − ${regen.p.regenSchwelle} mm)^1,5 + 0,05 × max(0, 72-h-Summe − 40 mm); Schwelle gegen LFV ` +
  [...UEBERFL_LFV].map(([j, v]) => `${j}: ${v} / Modell ${Math.round(regen.sim.get(j)!)}`).join('; ') + ' (nur 2 Jahre – unsicher).';

// Raten: Ziel / (mehrfach · mittlere Erwartung über die Kalibrierjahre)
const params = basisParam(wetter);
const alleErw = erwartung(params, WETTERJAHRE);
const sturmErw = erwartung(params, [...STURM_LFV.keys()], new Set(['T-STURM'])).get('T-STURM')!;
const uebErw = erwartung(params, [...UEBERFL_LFV.keys()], new Set(['T-WASSER-EIN'])).get('T-WASSER-EIN')!;
const zeilen: string[] = [];
for (const s of STICHWORTE) {
  const e = s.id === 'T-STURM' ? sturmErw : s.id === 'T-WASSER-EIN' ? uebErw : alleErw.get(s.id)!;
  const mittel = [...e.values()].reduce((a, b) => a + b, 0) / e.size;
  params.raten[s.id] = mittel > 0 ? s.ziel / (s.mehrfach * mittel) : 0;
  const jahre = [...alleErw.get(s.id)!.values()].map((v) => v * params.raten[s.id]! * s.mehrfach);
  zeilen.push(
    `| ${s.id} | ${s.name} | ${s.ziel} | ${s.mehrfach} | ${Math.round(s.ziel / s.mehrfach)} | ${Math.round(Math.min(...jahre))}–${Math.round(Math.max(...jahre))} | ${s.zielQuelle} |`,
  );
}
params.herleitung = herleitung;
writeJson(resolve(PUBLIC_DATA, 'modell.json'), params, true);

const md = [
  '# Modell-Herleitung (automatisch erzeugt)',
  '',
  `Erzeugt von \`scripts/calibrate.ts\` am ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Quellen: [kalibrierung.md](kalibrierung.md).`,
  '',
  '## Straßengewichte (VU-Exposition je OSM-km, Bundesstraße = 1)',
  '',
  herleitung.strassenGewichte!,
  '',
  '| Klasse | Gewicht |',
  '|---|---:|',
  ...Object.entries(strassenGewichte).map(([k, v]) => `| ${k} | ${v} |`),
  '',
  '## Verkehrsunfälle: Wetter und Licht (relative Risiken)',
  '',
  herleitung.vuWetter!,
  '',
  '| Faktor | Wert |',
  '|---|---:|',
  ...['rrRegen', 'rrSchnee', 'rrGlaette', 'rrNebel', 'rrBlendung', 'rrDaemmerung', 'rrNacht'].map((k) => `| ${k} | ${wetter[k]} |`),
  '',
  'Werte < 1 bedeuten: unter dieser Bedingung passieren *je Verkehrsstunde* weniger Unfälle **mit Personenschaden**, vermutlich wegen vorsichtigerer Fahrweise und weniger Zweiradverkehr.',
  'Fahrzeugbergungen ohne Verletzte (T-BERGUNG) bekommen bei Schnee und Glätte zusätzlich ×2 (**geschätzt**).',
  '',
  '## Unwetter',
  '',
  `- ${herleitung.sturm}`,
  `- ${herleitung.ueberflutung}`,
  '',
  '## Raten je Stichwort',
  '',
  'Ziel = FF-Einsätze/Jahr in OÖ. Ereignisse = Ziel ÷ mittlere Zahl alarmierter FF. Spanne = Modellerwartung je Wetterjahr 2015–2025.',
  '',
  '| ID | Stichwort | Ziel FF-Einsätze | FF je Ereignis | Ereignisse/Jahr | Spanne 2015–2025 | Ziel-Quelle |',
  '|---|---|---:|---:|---:|---|---|',
  ...zeilen,
  '',
];
writeFileSync(resolve(DOCS, 'modell-herleitung.md'), md.join('\n'));
console.log('  geschrieben: docs/modell-herleitung.md');
console.log('  Wetter:', Object.fromEntries(Object.entries(wetter).filter(([k]) => !k.startsWith('licht'))));
console.log('  Sturm:', herleitung.sturm);
console.log('  Überflutung:', herleitung.ueberflutung);
