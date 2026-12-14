// Headless-Simulation ganz OÖ: (A) historische Wetterjahre 2015–2025, (B) Generatorjahre.
// Vergleicht mit LFV-Statistik (docs/kalibrierung.md) und schreibt docs/sim-jahr.md + docs/sim-jahr.json.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STICHWORT_BY_ID, type Kategorie } from '../src/engine/incidents/catalog';
import { Generator, type Ereignis } from '../src/engine/incidents/generator';
import { ortszeit, STUNDE_MS, TAG_MS } from '../src/engine/time/calendar';
import { GeneratorQuelle, HistorischeQuelle, type WetterQuelle } from '../src/engine/weather/source';
import { DOCS } from './lib/common';
import { ladeBasis, ladeModell, ladeWetter, WETTERJAHRE } from './lib/engine-daten';

const SEED = 20261214;
const args = process.argv.slice(2);
const schnell = args.includes('--schnell'); // nur 2023 + 2 Generatorjahre (für Tests/CI)

// ------------------------------------------------------------------ Vergleichsdaten (Quellen: kalibrierung.md)
const LFV_GESAMT: Record<number, number> = {
  2014: 44326, 2015: 62073, 2016: 53456, 2017: 63205, 2018: 62634, 2019: 58952, 2020: 48927,
  2021: 51489, 2022: 48259, 2023: 59751, 2024: 63117, 2025: 46711,
};
/** Brandsicherheitswachen werden nicht simuliert (geplante Dienste) → Vergleich ohne BSW */
const LFV_BSW: Record<number, number> = { 2021: 1231, 2022: 2219, 2023: 2587, 2025: 2542 };
const BSW_MITTEL = 2145;
const LFV_KAT: Record<string, Record<number, number>> = {
  brand: { 2021: 6466, 2022: 7262, 2023: 6131, 2025: 5780 },
  bma: { 2021: 4863, 2022: 4982, 2023: 6459, 2025: 7075 },
  vu: { 2021: 2378, 2022: 3033, 2023: 3109, 2025: 2836 },
  sturm: { 2021: 10566, 2022: 4399, 2023: 8905, 2025: 2343 },
  ueberflutung: { 2023: 3766, 2025: 2627 },
  schadstoff: { 2023: 3597, 2025: 3266 },
};
const LWZ: Record<string, Record<number, number>> = {
  brand: { 2020: 2727, 2021: 2947, 2022: 3057, 2023: 3375, 2024: 3335, 2025: 3348 },
  vu: { 2020: 1632, 2021: 1778, 2022: 1999, 2023: 2080, 2024: 2242, 2025: 2199 },
  bma: { 2020: 1720, 2021: 1910, 2022: 1995, 2023: 2144, 2024: 2206, 2025: 2301 },
};
const BEZIRK_2023: Record<string, [number, number]> = {
  Braunau: [591, 3252], Ried: [510, 2733], Schärding: [359, 2926], Rohrbach: [300, 2074], Eferding: [158, 1307],
  'Urfahr-Umgebung': [419, 2571], Freistadt: [400, 2268], Perg: [359, 1369], 'Stadt Linz': [4396, 2404],
  Grieskirchen: [438, 1970], 'Linz-Land': [1218, 3438], 'Stadt Wels': [1873, 2831], 'Stadt Steyr': [634, 1096],
  'Wels-Land': [586, 2886], Vöcklabruck: [1362, 4667], Gmunden: [1114, 2929], Kirchdorf: [452, 1762], 'Steyr-Land': [401, 1698],
};
const LFV_MONAT = {
  brand: { 2023: [885, 883, 921, 923, 893, 1292, 1475, 985, 963, 1063, 915, 1031], 2025: [1046, 863, 1029, 1087, 1024, 1287, 1209, 977, 1045, 1007, 1055, 1007] },
  technisch: { 2023: [1508, 2884, 1686, 2116, 2354, 2827, 4602, 5659, 2851, 2065, 2063, 9509], 2025: [1508, 1132, 1538, 2014, 2098, 3212, 4099, 3323, 2486, 1853, 1951, 1613] },
};
const VU_STUNDE_STAT = [412, 289, 218, 189, 221, 487, 1029, 1932, 1464, 1612, 2012, 2301, 2447, 2774, 3000, 3091, 3404, 3222, 2462, 1751, 1252, 982, 755, 519];

// ------------------------------------------------------------------ Simulation
const { gebiete, stationen } = ladeBasis();
const modell = ladeModell();
const stBezirk = new Map(stationen.map((s) => [s.id, s.bezirk]));
const gen = new Generator(modell, SEED);

interface JahrStat {
  label: string;
  jahr: number;
  ereignisse: number;
  einsaetze: number;
  katEinsaetze: Record<string, number>;
  katEreignisse: Record<string, number>;
  proFF: Record<string, number>;
  tageMitEinsatz: Record<string, number>;
  bezirk: Record<string, [number, number]>;
  monat: { brand: number[]; technisch: number[] };
  vuStunde: number[];
  maxProStunde: number;
  maxGleichzeitigRegion: number;
  /** Großereignis-Fenster: [Ereignisse, FF-Einsätze, beteiligte FF, max. Ereignisse/Stunde] */
  fenster: Record<string, [number, number, number, number]>;
}

/** Großereignisse 2023 laut LFV-2023 S. 19 (Text) – Zeitfenster in UTC */
const GROSSEREIGNISSE: { name: string; von: number; bis: number; lfv: string }[] = [
  { name: 'Juli-Sturm (12.–13.7.2023)', von: Date.UTC(2023, 6, 12), bis: Date.UTC(2023, 6, 14), lfv: '„knapp 200 Feuerwehren zu über 400 Einsatzstellen“' },
  { name: 'Unwetter Ende August (26.–28.8.2023)', von: Date.UTC(2023, 7, 26), bis: Date.UTC(2023, 7, 29), lfv: '„in den Spitzenzeiten mehr als 500 Notrufe pro Stunde“' },
  { name: 'Schneewalze Anfang Dezember (1.–4.12.2023)', von: Date.UTC(2023, 11, 1), bis: Date.UTC(2023, 11, 5), lfv: '„über 430 Feuerwehren … über 790 Einsätze“' },
  { name: 'Sturm Zoltan (21.–23.12.2023)', von: Date.UTC(2023, 11, 21), bis: Date.UTC(2023, 11, 24), lfv: '„600 Feuerwehren … mehr als 2.100 Einsätze“; „300 Notrufe in der Stunde vor Mitternacht“' },
];

function simuliereJahr(label: string, jahr: number, q: WetterQuelle): JahrStat {
  const h0 = Date.UTC(jahr, 0, 1) / STUNDE_MS;
  const h1 = Date.UTC(jahr + 1, 0, 1) / STUNDE_MS;
  const s: JahrStat = {
    label, jahr, ereignisse: 0, einsaetze: 0, katEinsaetze: {}, katEreignisse: {}, proFF: {}, tageMitEinsatz: {},
    bezirk: {}, monat: { brand: Array(12).fill(0), technisch: Array(12).fill(0) }, vuStunde: Array(24).fill(0),
    maxProStunde: 0, maxGleichzeitigRegion: 0, fenster: {},
  };
  const fensterFF = new Map<string, Set<string>>();
  const tage = new Map<string, Set<number>>();
  for (let h = h0; h < h1; h++) {
    const ev: Ereignis[] = gen.stunde(h, gebiete, q);
    s.maxProStunde = Math.max(s.maxProStunde, ev.length);
    const proRegion = new Map<string, number>();
    for (const e of ev) {
      const sw = STICHWORT_BY_ID.get(e.stichwort)!;
      const kat: Kategorie = sw.kategorie;
      const o = ortszeit(e.t);
      s.ereignisse++;
      s.katEreignisse[kat] = (s.katEreignisse[kat] ?? 0) + 1;
      const reg = modell.gebietById.get(e.gebietId)!.region;
      proRegion.set(reg, (proRegion.get(reg) ?? 0) + 1);
      if (sw.kategorie === 'vu') s.vuStunde[o.stunde]!++;
      for (const ff of e.alarmiert) {
        s.einsaetze++;
        s.katEinsaetze[kat] = (s.katEinsaetze[kat] ?? 0) + 1;
        s.proFF[ff] = (s.proFF[ff] ?? 0) + 1;
        let t = tage.get(ff);
        if (!t) tage.set(ff, (t = new Set()));
        t.add(Math.floor((e.t + 3_600_000) / TAG_MS));
        const bz = stBezirk.get(ff) ?? '?';
        const b = (s.bezirk[bz] ??= [0, 0]);
        if (sw.art === 'Brand') b[0]++;
        else b[1]++;
        if (sw.art === 'Brand') s.monat.brand[o.monat - 1]!++;
        else s.monat.technisch[o.monat - 1]!++;
      }
    }
    for (const n of proRegion.values()) s.maxGleichzeitigRegion = Math.max(s.maxGleichzeitigRegion, n);
    for (const ge of GROSSEREIGNISSE) {
      if (h * STUNDE_MS < ge.von || h * STUNDE_MS >= ge.bis) continue;
      const f = (s.fenster[ge.name] ??= [0, 0, 0, 0]);
      let ffs = fensterFF.get(ge.name);
      if (!ffs) fensterFF.set(ge.name, (ffs = new Set()));
      f[0] += ev.length;
      f[3] = Math.max(f[3], ev.length);
      for (const e of ev) for (const ff of e.alarmiert) { f[1]++; ffs.add(ff); }
      f[2] = ffs.size;
    }
  }
  for (const g of gebiete) s.tageMitEinsatz[g.id] = tage.get(g.id)?.size ?? 0;
  return s;
}

const wetter = ladeWetter();
const hist = new HistorischeQuelle(wetter);
const histJahre = schnell ? [2023] : WETTERJAHRE;
const genJahre = schnell ? [2031, 2032] : Array.from({ length: 10 }, (_, i) => 2030 + i);
const ergebnisse: JahrStat[] = [];
const t0 = Date.now();
for (const j of histJahre) {
  ergebnisse.push(simuliereJahr(`hist-${j}`, j, hist));
  console.log(`  ${j} (historisch): ${ergebnisse.at(-1)!.einsaetze} FF-Einsätze, ${ergebnisse.at(-1)!.ereignisse} Ereignisse (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
const genQ = new GeneratorQuelle(wetter, SEED);
for (const j of genJahre) {
  ergebnisse.push(simuliereJahr(`gen-${j}`, j, genQ));
  console.log(`  ${j} (Generator): ${ergebnisse.at(-1)!.einsaetze} FF-Einsätze (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

// ------------------------------------------------------------------ Auswertung
const fmt = (n: number) => Math.round(n).toLocaleString('de-AT');
const pct = (a: number, b: number) => `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(0)} %`;
const mittel = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs: number[]) => Math.sqrt(mittel(xs.map((x) => (x - mittel(xs)) ** 2)));
const quantil = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))]!;
function korrelation(a: number[], b: number[]) {
  const ma = mittel(a), mb = mittel(b);
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < a.length; i++) { s += (a[i]! - ma) * (b[i]! - mb); sa += (a[i]! - ma) ** 2; sb += (b[i]! - mb) ** 2; }
  return s / Math.sqrt(sa * sb);
}

const H = ergebnisse.filter((e) => e.label.startsWith('hist'));
const G = ergebnisse.filter((e) => e.label.startsWith('gen'));
const L: string[] = [];
L.push('# Headless-Jahressimulation: Plausibilität gegen echte Zahlen', '');
L.push(
  `Erzeugt von \`npm run sim:jahr\` am ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Seed ${SEED}.`,
  `Simuliert werden ganz OÖ, ${gebiete.length} Gebiete und ${modell.stichworte.length} Stichworte.`,
  'Gezählt sind **FF-Einsätze**, also Beteiligungen je Feuerwehr, wie in der LFV-Statistik. Brandsicherheitswachen sind nicht simuliert.',
  '',
);

// 1. Jahre
L.push('## 1. Gesamteinsätze je Jahr: Modell mit historischem Wetter gegen LFV', '');
L.push('| Jahr | Modell | LFV (ohne BSW¹) | Abweichung |', '|---|---:|---:|---:|');
const paare: [number, number][] = [];
for (const e of H) {
  const lfv = LFV_GESAMT[e.jahr]! - (LFV_BSW[e.jahr] ?? BSW_MITTEL);
  paare.push([e.einsaetze, lfv]);
  L.push(`| ${e.jahr} | ${fmt(e.einsaetze)} | ${fmt(lfv)} | ${pct(e.einsaetze, lfv)} |`);
}
if (H.length > 2) {
  const mM = mittel(H.map((e) => e.einsaetze));
  const mL = mittel(paare.map((p) => p[1]));
  L.push('', `- **Mittel:** Modell ${fmt(mM)}, LFV ${fmt(mL)} (${pct(mM, mL)}).`);
  L.push(`- **Schwankung zwischen den Jahren (SD):** Modell ${fmt(sd(H.map((e) => e.einsaetze)))} (${((sd(H.map((e) => e.einsaetze)) / mM) * 100).toFixed(1)} %), LFV ${fmt(sd(paare.map((p) => p[1])))} (${((sd(paare.map((p) => p[1])) / mL) * 100).toFixed(1)} %).`);
  L.push(`- **Korrelation Modell–LFV über die Jahre:** r = ${korrelation(paare.map((p) => p[0]), paare.map((p) => p[1])).toFixed(2)}. Das misst, ob das echte Wetter die guten und schlechten Jahre trifft.`);
}
L.push('', '¹ BSW = Brandsicherheitswachen; für Jahre ohne Angabe ist das Mittel 2.145 abgezogen.', '');
if (G.length) {
  const xs = G.map((e) => e.einsaetze);
  L.push(`**Generatorjahre (${G.length}):** Mittel ${fmt(mittel(xs))}, SD ${fmt(sd(xs))} (${((sd(xs) / mittel(xs)) * 100).toFixed(1)} %), Spanne ${fmt(Math.min(...xs))}–${fmt(Math.max(...xs))}. Ein reiner Poisson-Prozess hätte SD ≈ ${fmt(Math.sqrt(mittel(xs)))}.`, '');
}

// 2. Kategorien
L.push('## 2. Kategorien (FF-Einsätze)', '');
L.push('| Kategorie | ' + H.map((e) => `${e.jahr}`).join(' | ') + ' | Modell-Mittel | LFV-Mittel |', '|---|' + H.map(() => '---:|').join('') + '---:|---:|');
for (const kat of ['brand', 'bma', 'vu', 'sturm', 'ueberflutung', 'schadstoff', 'technisch']) {
  const lfv = LFV_KAT[kat];
  const zellen = H.map((e) => {
    const m = e.katEinsaetze[kat] ?? 0;
    const l = lfv?.[e.jahr];
    return l ? `${fmt(m)} (LFV ${fmt(l)})` : fmt(m);
  });
  const lm = lfv ? fmt(mittel(Object.values(lfv))) : 'Rest ≈ 22.500²';
  L.push(`| ${kat} | ${zellen.join(' | ')} | ${fmt(mittel(H.map((e) => e.katEinsaetze[kat] ?? 0)))} | ${lm} |`);
}
L.push('', '² „Technisch, Rest“ hat keine LFV-Unterteilung; das Mittel 2023/2025 liegt bei 22.523 (siehe kalibrierung.md).', '');

// 3. LWZ
L.push('## 3. Ereignisse gegen LWZ-Alarmierungen (Untergrenze)', '');
L.push('Die Landeswarnzentrale alarmiert nicht jedes Ereignis. Das Modell muss daher **mindestens** so viele Ereignisse liefern wie die LWZ.', '');
L.push('| Kategorie | Modell-Ereignisse (Mittel) | LWZ 2020–2025 (Mittel) | Verhältnis |', '|---|---:|---:|---:|');
for (const kat of ['brand', 'vu', 'bma']) {
  const m = mittel(H.map((e) => e.katEreignisse[kat] ?? 0));
  const l = mittel(Object.values(LWZ[kat]!));
  L.push(`| ${kat} | ${fmt(m)} | ${fmt(l)} | ${(m / l).toFixed(2)} ${m >= l ? '✓' : '✗ zu wenig'} |`);
}
L.push('');

// 4. Feuerwehren
const ref = H.find((e) => e.jahr === 2023) ?? H[0]!;
const ffWerte = gebiete.map((g) => ref.proFF[g.id] ?? 0);
const tageOhne = gebiete.map((g) => 365 - (ref.tageMitEinsatz[g.id] ?? 0));
const klein = gebiete.filter((g) => g.einwohner < 1500);
L.push(`## 4. Einsätze je Feuerwehr (${ref.label})`, '');
L.push(`- **Median:** ${fmt(quantil(ffWerte, 0.5))} Einsätze/Jahr. P10 ${fmt(quantil(ffWerte, 0.1))}, P90 ${fmt(quantil(ffWerte, 0.9))}, Maximum ${fmt(Math.max(...ffWerte))}.`);
L.push(`- **Mittel:** ${fmt(mittel(ffWerte))}. Vergleich LFV: 906 Feuerwehren, ≈ 55.200 Einsätze → ≈ 61 je FF, inkl. BF und BtF mit sehr hohen Zahlen.`);
L.push(`- **Bezirk Steyr-Land:** Modell ${fmt(mittel(gebiete.filter((g) => stBezirk.get(g.id) === 'Steyr-Land').map((g) => ref.proFF[g.id] ?? 0)))} je Wache; BFK-Jahresbericht 2024: 2.264 Einsätze / 44 FF ≈ 51.`);
L.push(`- **Tage ohne Einsatz:** Median ${fmt(quantil(tageOhne, 0.5))} von 365.`);
if (klein.length) {
  const kl = klein.map((g) => ref.proFF[g.id] ?? 0);
  const klTage = klein.map((g) => 365 - (ref.tageMitEinsatz[g.id] ?? 0));
  L.push(`- **Kleine Gebiete (< 1.500 Einwohner, ${klein.length} Wachen):** Median ${fmt(quantil(kl, 0.5))} Einsätze/Jahr, Median ${fmt(quantil(klTage, 0.5))} Tage ohne Einsatz.`);
  L.push('  Wochen ohne Einsatz sind dort also normal.');
}
L.push('', '| Einsätze/Jahr | Wachen |', '|---|---:|');
for (const [a, b] of [[0, 10], [10, 20], [20, 40], [40, 80], [80, 160], [160, 400], [400, 100000]] as const)
  L.push(`| ${a}–${b === 100000 ? '…' : b - 1} | ${ffWerte.filter((x) => x >= a && x < b).length} |`);
L.push('');

// 5. Bezirke
L.push(`## 5. Bezirke (${ref.label}) gegen LFV 2023`, '');
L.push('LFV-Bezirkswerte enthalten auch BtF-Einsätze; diese sind nicht simuliert. Die Zuordnung Ried/Schärding und Wels/Wels-Land ist unsicher.', '');
L.push('| Bezirk | Modell Brand | LFV Brand | Modell Technik | LFV Technik | Summe Abw. |', '|---|---:|---:|---:|---:|---:|');
for (const [bz, [lb, lt]] of Object.entries(BEZIRK_2023)) {
  const m = ref.bezirk[bz] ?? [0, 0];
  L.push(`| ${bz} | ${fmt(m[0])} | ${fmt(lb)} | ${fmt(m[1])} | ${fmt(lt)} | ${pct(m[0] + m[1], lb + lt)} |`);
}
L.push('');

// 6. Monate
const monatsNamen = ['Jän', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
L.push('## 6. Monate (FF-Einsätze)', '');
for (const j of [2023, 2025]) {
  const e = H.find((x) => x.jahr === j);
  if (!e) continue;
  L.push(`**${j}** (LFV-Grafik; 2023 ohne BF Linz, BtF voestalpine und FF Wels):`, '');
  L.push('| | ' + monatsNamen.join(' | ') + ' |', '|---|' + monatsNamen.map(() => '---:|').join(''));
  L.push('| Modell Brand | ' + e.monat.brand.map(fmt).join(' | ') + ' |');
  L.push('| LFV Brand | ' + LFV_MONAT.brand[j as 2023].map(fmt).join(' | ') + ' |');
  L.push('| Modell Technik | ' + e.monat.technisch.map(fmt).join(' | ') + ' |');
  L.push('| LFV Technik | ' + LFV_MONAT.technisch[j as 2023].map(fmt).join(' | ') + ' |', '');
}

// 7. VU-Tagesgang
const vu = H.reduce((a, e) => a.map((x, i) => x + e.vuStunde[i]!), Array(24).fill(0) as number[]);
const sv = vu.reduce((a, b) => a + b, 0), ss = VU_STUNDE_STAT.reduce((a, b) => a + b, 0);
L.push('## 7. Tagesgang Verkehrsunfälle (Anteil je Stunde)', '');
L.push('| Stunde | ' + Array.from({ length: 24 }, (_, i) => i).join(' | ') + ' |', '|---|' + Array(24).fill('---:|').join(''));
L.push('| Modell % | ' + vu.map((x) => ((x / sv) * 100).toFixed(1)).join(' | ') + ' |');
L.push('| Stat. Austria % | ' + VU_STUNDE_STAT.map((x) => ((x / ss) * 100).toFixed(1)).join(' | ') + ' |', '');

// 7b. Großereignisse
const r23 = H.find((e) => e.jahr === 2023);
if (r23) {
  L.push('## 7b. Großereignisse 2023: Modell mit echtem Wetter gegen LFV-Bericht', '');
  L.push('| Ereignis | Modell: Ereignisse | FF-Einsätze | beteiligte FF | max. Ereignisse/Stunde | LFV-2023 |', '|---|---:|---:|---:|---:|---|');
  for (const ge of GROSSEREIGNISSE) {
    const f = r23.fenster[ge.name] ?? [0, 0, 0, 0];
    L.push(`| ${ge.name} | ${fmt(f[0])} | ${fmt(f[1])} | ${fmt(f[2])} | ${fmt(f[3])} | ${ge.lfv} |`);
  }
  L.push('', 'Notrufe sind nicht gleich Einsätze: Zu einem Ereignis gehen oft mehrere Notrufe ein.', '');
}

// 8. Gleichzeitigkeit
L.push('## 8. Unwetter-Häufung', '');
L.push('| Lauf | max. Ereignisse/Stunde in OÖ | max. in einer Region |', '|---|---:|---:|');
for (const e of ergebnisse) L.push(`| ${e.label} | ${e.maxProStunde} | ${e.maxGleichzeitigRegion} |`);
L.push('');

writeFileSync(resolve(DOCS, schnell ? 'sim-jahr-schnell.md' : 'sim-jahr.md'), L.join('\n'));
writeFileSync(
  resolve(DOCS, schnell ? 'sim-jahr-schnell.json' : 'sim-jahr.json'),
  JSON.stringify(ergebnisse.map(({ proFF, tageMitEinsatz, ...r }) => ({ ...r, proFF: undefined, tageMitEinsatz: undefined, ffMedian: quantil(Object.values(proFF), 0.5) })), null, 1),
);
console.log(`  geschrieben: docs/${schnell ? 'sim-jahr-schnell' : 'sim-jahr'}.md (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
