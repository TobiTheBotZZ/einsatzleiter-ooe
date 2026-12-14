// Fuhrpark je Wache: echte Daten aus data/fleets.json, sonst generiert nach APV 2026 (Pflichtbereichsklasse →
// Mindestausrüstung). Ergebnis: public/data/fuhrpark.json + docs/fuhrpark-bericht.md
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AreaProps, GemeindeProps, StationsFile } from '../src/engine/data-types';
import {
  FAHRZEUGTYPEN,
  MINDESTAUSRUESTUNG,
  pflichtbereichsklasse,
  TYP_BY_ID,
  type FahrzeugEintrag,
  type Fuhrpark,
} from '../src/engine/fleet/types';
import { uniform, strKey } from '../src/engine/rng';
import { DATA, DOCS, PUBLIC_DATA, RAW, readJson, writeJson, type FeatureCollection } from './lib/common';

export interface FuhrparkDatei {
  meta: { erzeugt: string; quellen: string[] };
  pflichtbereiche: Record<string, { klasse: number; einwohner: number; wohngebaeude: number }>;
  fuhrpark: Record<string, Fuhrpark>;
}

interface EchteFlotten {
  version: 1;
  feuerwehren: Record<string, { quelle: string; fahrzeuge: { typ: string; name?: string; baujahr?: number }[] }>;
}

const KURZ: Record<string, string> = {
  KLF: 'KLF', 'KLF-L': 'KLF-L', LF: 'LF', 'LF-B': 'LF-B', TLF1000: 'TLF 1000', TLF2000: 'TLF 2000', TLF4000: 'TLF 4000',
  'TLF-B2000': 'TLF-B 2000', RLF2000: 'RLF 2000', GTLF: 'GTLF', KDOF: 'KDOF', MTF: 'MTF', LAST: 'Last', LOG: 'Logistik',
  SRF: 'SRF', HRF: 'Hubrettung', OEF: 'ÖEF', ASF: 'ASF', SF: 'SF', KRAN: 'Kran',
};

function wohngebaeude(): Map<string, number> {
  const p = resolve(RAW, 'gwr/gem/daten_gwr.v_geb_gem_de.csv');
  const zeilen = readFileSync(p, 'utf8').split(/\r?\n/);
  const kopf = zeilen[0]!.split(';');
  const iId = kopf.indexOf('id'), iW = kopf.indexOf('wgeb');
  const m = new Map<string, number>();
  for (const z of zeilen.slice(1)) {
    const c = z.split(';');
    if (c[iId]) m.set(c[iId]!, Number(c[iW]));
  }
  return m;
}

function main() {
  console.log('Fuhrpark');
  const gem = readJson<FeatureCollection<GemeindeProps>>(resolve(RAW, 'gemeinden-ooe.geojson')).features.map((f) => f.properties);
  const st = readJson<StationsFile>(resolve(PUBLIC_DATA, 'stations.json')).stationen;
  const areas = new Map(
    readJson<FeatureCollection<AreaProps>>(resolve(PUBLIC_DATA, 'areas.geojson')).features.map((f) => [f.properties.stationId, f.properties]),
  );
  const wg = wohngebaeude();
  const echtPfad = resolve(DATA, 'fleets.json');
  const echt: EchteFlotten = existsSync(echtPfad) ? readJson<EchteFlotten>(echtPfad) : { version: 1, feuerwehren: {} };

  const out: FuhrparkDatei = {
    meta: {
      erzeugt: new Date().toISOString(),
      quellen: [
        'Oö. Feuerwehr-Ausrüstungs- und Planungsverordnung, LGBl. Nr. 53/2026, §§ 11, 12 (Pflichtbereichsklassen, Mindestausrüstung)',
        'Oö. LFV-RL FA 50 „Ausrüstung“ (Fahrzeugtypen/Ausrüstungspakete)',
        'Statistik Austria: Bevölkerung 1.1.2026; Gebäude- und Wohnungsregister 1.1.2025 (Wohngebäude, Spalte wgeb)',
        'Verteilung der Fahrzeuge auf die Wachen eines Pflichtbereichs, Fahrzeugvarianten, MTF und Hubrettungs-Standorte: geschätzt',
      ],
    },
    pflichtbereiche: {},
    fuhrpark: {},
  };

  const zaehler = new Map<string, number>();
  for (const g of gem) {
    const w = wg.get(g.gkz) ?? 0;
    const klasse = pflichtbereichsklasse(g.einwohner, w);
    out.pflichtbereiche[g.gkz] = { klasse, einwohner: g.einwohner, wohngebaeude: w };
    const wachen = st
      .filter((s) => s.gkz === g.gkz && s.typ !== 'BtF')
      .sort((a, b) => {
        // Hauptwache: BF vor FF, Name enthält Gemeindenamen, sonst größtes Gebiet
        const h = (s: typeof a) => (s.typ === 'BF' ? 2 : 0) + (s.name.includes(g.name) && !s.teilstandort ? 1 : 0);
        return h(b) - h(a) || (areas.get(b.id)?.einwohner ?? 0) - (areas.get(a.id)?.einwohner ?? 0);
      });
    if (wachen.length === 0) continue;
    const liste = new Map<string, { typ: string; hinweis?: string }[]>(wachen.map((s) => [s.id, []]));
    const add = (i: number, typ: string, hinweis?: string) => liste.get(wachen[i % wachen.length]!.id)!.push({ typ, hinweis });
    const soll = MINDESTAUSRUESTUNG[klasse]!;
    const u = (s: string, k: number) => uniform(strKey(s), k);
    // KDOF, TLF: ab Hauptwache verteilt
    for (let i = 0; i < (soll.KDOF ?? 0); i++) add(i, 'KDOF');
    for (let i = 0; i < (soll.TLF ?? 0); i++) add(i, 'TLF');
    if (soll.GTLF) add(0, 'GTLF');
    // Basisfahrzeuge zuerst an Wachen ohne taktisches Fahrzeug, dann ab der 2. Wache
    let b = soll.B ?? 0;
    for (let i = 0; i < wachen.length && b > 0; i++)
      if (!liste.get(wachen[i]!.id)!.some((x) => x.typ === 'TLF' || x.typ === 'GTLF')) { add(i, 'B'); b--; }
    for (let i = 1; b > 0; i++, b--) add(wachen.length > 1 ? i : 0, 'B');
    // APV § 12 Abs. 8: jede Feuerwehr des Pflichtbereichs mit taktischem Fahrzeug
    wachen.forEach((s, i) => {
      if (!liste.get(s.id)!.some((x) => ['TLF', 'GTLF', 'B'].includes(x.typ))) add(i, 'B', 'APV § 12 Abs. 8 (jede FF ein taktisches Fahrzeug)');
    });
    for (const t of ['LAST', 'SRF', 'KRAN', 'ASF', 'OEF', 'SF']) for (let i = 0; i < (soll[t] ?? 0); i++) add(0, t);
    for (let i = 0; i < (soll.LOG ?? 0); i++) add(i, 'LOG');
    for (let i = 0; i < (soll.SONDER ?? 0); i++) add(i, ['LOG', 'OEF', 'SF', 'ASF'][i % 4]!, 'Sonderfahrzeug (Art geschätzt)');
    // Hubrettung: Kl. 8/9 laut APV; sonst unbekannte Bestandsstandorte → Annahme: Hauptwache ab Klasse 5
    const hrf = soll.HRF ?? (klasse >= 5 ? 1 : 0);
    for (let i = 0; i < hrf; i++) add(i, 'HRF', soll.HRF ? undefined : 'Standort geschätzt (APV § 12 Abs. 3a: Bestandsstandorte)');
    // Hydraulischer Rettungssatz: ab Klasse 3 mindestens einer im Pflichtbereich (Annahme), sonst Nachalarmierung nötig
    const fpVarianten = (s: (typeof wachen)[number], i: number, typ: string): string => {
      if (typ === 'TLF') {
        if (klasse >= 4 && i === 0 && u(s.id, 1) < 0.35) return 'RLF2000'; // APV § 12 Abs. 5
        if (klasse <= 2 && u(s.id, 2) < 0.3) return 'TLF1000';
        if (u(s.id, 3) < 0.15) return 'TLF4000';
        return 'TLF2000';
      }
      if (typ === 'B') {
        const ew = areas.get(s.id)?.einwohner ?? 0;
        if (ew > 1500 && u(s.id, 4 + i) < 0.35) return 'LF';
        if (u(s.id, 5 + i) < 0.1) return 'KLF-L';
        return 'KLF';
      }
      return typ;
    };
    let hatHydraulik = false;
    const ergebnis = new Map<string, FahrzeugEintrag[]>();
    wachen.forEach((s) => {
      const ort = s.name.replace(/^(FF|BF|BtF)\s+/, '');
      ergebnis.set(
        s.id,
        liste.get(s.id)!.map((x, i) => {
          const typ = fpVarianten(s, i, x.typ);
          if (TYP_BY_ID.get(typ)?.faehigkeiten.includes('hydraulik')) hatHydraulik = true;
          return { id: `${s.id}/${i + 1}`, typ, name: `${KURZ[typ] ?? typ} ${ort}` };
        }),
      );
    });
    if (klasse >= 3 && !hatHydraulik) {
      const f = ergebnis.get(wachen[0]!.id)!.find((x) => x.typ.startsWith('TLF'));
      if (f) {
        f.typ = 'TLF-B2000';
        f.name = f.name.replace(/^TLF( \d+)?/, 'TLF-B 2000');
      }
    }
    // MTF (nicht Teil der Mindestausrüstung, aber verbreitet) – geschätzt
    wachen.forEach((s, i) => {
      const ew = areas.get(s.id)?.einwohner ?? 0;
      if ((i === 0 && klasse >= 2 && u(s.id, 9) < 0.7) || (i > 0 && ew > 1200 && u(s.id, 10) < 0.4)) {
        const e = ergebnis.get(s.id)!;
        e.push({ id: `${s.id}/${e.length + 1}`, typ: 'MTF', name: `MTF ${s.name.replace(/^(FF|BF)\s+/, '')}` });
      }
    });
    for (const s of wachen) {
      const r = echt.feuerwehren[s.id];
      out.fuhrpark[s.id] = r
        ? {
            quelle: 'real',
            hinweis: r.quelle,
            fahrzeuge: r.fahrzeuge.map((f, i) => ({ id: `${s.id}/${i + 1}`, typ: f.typ, name: f.name ?? `${KURZ[f.typ] ?? f.typ}`, baujahr: f.baujahr })),
          }
        : {
            quelle: 'generiert',
            hinweis: `Pflichtbereichsklasse ${klasse} (${g.einwohner} Ew., ${w} Wohngebäude) → Mindestausrüstung APV 2026; Verteilung geschätzt`,
            fahrzeuge: ergebnis.get(s.id)!,
          };
      for (const f of out.fuhrpark[s.id]!.fahrzeuge) zaehler.set(f.typ, (zaehler.get(f.typ) ?? 0) + 1);
    }
  }
  // BtF: kleiner generischer Fuhrpark (nachalarmierbar ab M4)
  for (const s of st.filter((x) => x.typ === 'BtF')) {
    const r = echt.feuerwehren[s.id];
    out.fuhrpark[s.id] = r
      ? { quelle: 'real', hinweis: r.quelle, fahrzeuge: r.fahrzeuge.map((f, i) => ({ id: `${s.id}/${i + 1}`, typ: f.typ, name: f.name ?? f.typ })) }
      : { quelle: 'generiert', hinweis: 'Betriebsfeuerwehr – Fuhrpark geschätzt', fahrzeuge: [{ id: `${s.id}/1`, typ: 'TLF2000', name: `TLF 2000 ${s.name}` }] };
  }
  writeJson(resolve(PUBLIC_DATA, 'fuhrpark.json'), out);

  // Bericht
  const klassen = new Map<number, number>();
  for (const p of Object.values(out.pflichtbereiche)) klassen.set(p.klasse, (klassen.get(p.klasse) ?? 0) + 1);
  const L = [
    '# Fuhrpark-Bericht (automatisch erzeugt)',
    '',
    `Erzeugt von \`scripts/build-fleets.ts\`. Quellen: ${out.meta.quellen.map((q) => `\n- ${q}`).join('')}`,
    '',
    `Echte Fuhrparks aus \`data/fleets.json\`: **${Object.keys(echt.feuerwehren).length}**. Alle anderen sind **generiert** und im Spiel als „Fuhrpark geschätzt“ markiert.`,
    '',
    '## Pflichtbereichsklassen der 438 Gemeinden (APV § 11)',
    '',
    '| Klasse | Gemeinden |',
    '|---:|---:|',
    ...[...klassen].sort((a, b) => a[0] - b[0]).map(([k, n]) => `| ${k} | ${n} |`),
    '',
    '## Fahrzeuge gesamt (alle Wachen)',
    '',
    '| Typ | Anzahl | Quelle Typdaten |',
    '|---|---:|---|',
    ...FAHRZEUGTYPEN.filter((t) => zaehler.has(t.id)).map((t) => `| ${t.name} | ${zaehler.get(t.id)} | ${t.quelle} |`),
    '',
    '## Was geschätzt ist',
    '',
    '- **Verteilung auf die Wachen eines Pflichtbereichs:** Hauptwache bekommt KDOF/1. TLF/Sonderfahrzeuge, Basisfahrzeuge gehen zuerst an Wachen ohne taktisches Fahrzeug (APV § 12 Abs. 8). Die echte Verteilung legt die Gefahrenabwehr- und Entwicklungsplanung fest.',
    '- **Varianten:** RLF statt TLF (APV § 12 Abs. 5) an 35 % der Hauptwachen ab Klasse 4; LF statt KLF an 35 % der größeren Wachen; TLF 4000/1000 vereinzelt.',
    '- **Hubrettung:** Klassen 8/9 laut APV; die Bestandsstandorte in kleineren Klassen sind nicht öffentlich. Annahme: Hauptwache ab Klasse 5.',
    '- **Hydraulischer Rettungssatz:** ab Klasse 3 mindestens einer im Pflichtbereich (Annahme). Kleinere Pflichtbereiche müssen bei eingeklemmten Personen nachalarmieren.',
    '- **MTF:** nicht Teil der Mindestausrüstung, aber verbreitet; ≈ 70 % der Hauptwachen ab Klasse 2.',
    '- **Besatzung, Pumpenleistung der Einbaupumpen, Atemschutzgeräte, Höchstgeschwindigkeit** je Typ (siehe Spalte Quelle).',
    '',
  ];
  writeFileSync(resolve(DOCS, 'fuhrpark-bericht.md'), L.join('\n'));
  console.log('  Klassen:', Object.fromEntries([...klassen].sort((a, b) => a[0] - b[0])), '| Fahrzeuge:', Object.fromEntries(zaehler));
}

main();
