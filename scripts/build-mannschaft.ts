// Mannschaft je Wache und Standorte von Rettung/Polizei.
//  - Aktivstand: APV-Anlage-4-Mindeststärke des (echten oder generierten) Fuhrparks × Kalibrierfaktor, sodass der
//    Mittelwert je Feuerwehr dem LFV-Wert entspricht (62.000 Aktive / 909 Feuerwehren); Streuung geschätzt.
//  - Qualifikationen: mindestens APV-Soll, sonst Anteil am Aktivstand (geschätzt).
//  - Erwerbstätigenquote und Auspendleranteil der Standortgemeinde: Statistik Austria, AEST 2024 (OGDEXT_AEST_GEMTAB_1).
//  - Echte Werte aus data/fleets.json (feuerwehren[id].mannschaft) haben Vorrang.
//  - Rettung/Polizei: OSM (emergency=ambulance_station, amenity=police) aus dem OÖ-Extrakt.
// Ergebnis: public/data/mannschaft.json, public/data/dienststellen.json, docs/mannschaft-bericht.md
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StationsFile } from '../src/engine/data-types';
import { APV_MINDEST, apvSoll, erwarteteMannschaft, mitglieder, type MannschaftDaten } from '../src/engine/crew/mannschaft';
import { strKey, uniform } from '../src/engine/rng';
import { DATA, DOCS, PUBLIC_DATA, RAW, download, readGeoJsonSeq, readJson, run, writeJson } from './lib/common';
import type { FuhrparkDatei } from './build-fleets';

const LFV_AKTIVE = 62_000;
const LFV_FEUERWEHREN = 909;
const AEST_URL = 'https://data.statistik.gv.at/data/OGDEXT_AEST_GEMTAB_1.csv';
const AEST_JAHR = '2024';
/** BF Linz: APV § 12 Abs. 10 – drei Züge (je 14) + 3 Nachrichtenpersonal ständig einsatzbereit; Aufteilung auf Wachen geschätzt */
const BF_STAENDIG = 45;

interface EchteMannschaft {
  feuerwehren: Record<string, { mannschaft?: { aktive: number; atemschutz?: number; maschinisten?: number; fuehrung?: number } }>;
}

function aest(): Map<string, { erwerbsquote: number; auspendler: number }> {
  const p = resolve(RAW, 'aest/aest_gem.csv');
  download(AEST_URL, p);
  const zeilen = readFileSync(p, 'latin1').split(/\r?\n/);
  const kopf = zeilen[0]!.split(';');
  const i = (n: string) => kopf.indexOf(n);
  const [iJ, iG, iE, iA] = [i('JAHR'), i('GCD'), i('EWTQ_15BIS64'), i('AUSPENDLER')];
  const m = new Map<string, { erwerbsquote: number; auspendler: number }>();
  for (const z of zeilen.slice(1)) {
    const c = z.split(';');
    if (c[iJ] !== AEST_JAHR || !c[iG]?.startsWith('4')) continue;
    const zahl = (s: string | undefined) => Number((s ?? '').replace(',', '.')) / 100;
    m.set(c[iG]!, { erwerbsquote: zahl(c[iE]), auspendler: zahl(c[iA]) });
  }
  return m;
}

interface Dienststelle { n: string; lon: number; lat: number }

async function dienststellen(): Promise<{ rettung: Dienststelle[]; polizei: Dienststelle[] }> {
  const pbf = resolve(RAW, 'npc.osm.pbf'), seq = resolve(RAW, 'npc.geojsonseq');
  if (!existsSync(seq)) {
    run('osmium', ['tags-filter', '-O', '-o', pbf, resolve(RAW, 'oberosterreich-latest.osm.pbf'), 'nwr/emergency=ambulance_station', 'nwr/amenity=police', 'nwr/amenity=ambulance_station']);
    run('osmium', ['export', '-O', '-f', 'geojsonseq', '-o', seq, pbf, '--geometry-types=point,polygon']);
  }
  const out = { rettung: [] as Dienststelle[], polizei: [] as Dienststelle[] };
  for await (const f of readGeoJsonSeq(seq)) {
    const p = f.properties as Record<string, string>;
    const g = f.geometry as { type: string; coordinates: unknown };
    let lon: number, lat: number;
    if (g.type === 'Point') [lon, lat] = g.coordinates as [number, number];
    else {
      const ring = (g.type === 'Polygon' ? (g.coordinates as number[][][])[0] : (g.coordinates as number[][][][])[0]![0])!;
      lon = ring.reduce((s, c) => s + c[0]!, 0) / ring.length;
      lat = ring.reduce((s, c) => s + c[1]!, 0) / ring.length;
    }
    const polizei = p.amenity === 'police';
    const liste = polizei ? out.polizei : out.rettung;
    // Doppelte (Knoten + Gebäude) innerhalb ~150 m zusammenfassen
    if (liste.some((d) => Math.abs(d.lon - lon) < 0.002 && Math.abs(d.lat - lat) < 0.0014)) continue;
    liste.push({ n: p.name || p.operator || (polizei ? 'Polizei' : 'Rettungsdienst'), lon: +lon.toFixed(5), lat: +lat.toFixed(5) });
  }
  return out;
}

async function main() {
  console.log('Mannschaft');
  const st = readJson<StationsFile>(resolve(PUBLIC_DATA, 'stations.json')).stationen;
  const fp = readJson<FuhrparkDatei>(resolve(PUBLIC_DATA, 'fuhrpark.json')).fuhrpark;
  const ae = aest();
  const echtPfad = resolve(DATA, 'fleets.json');
  const echt = existsSync(echtPfad) ? readJson<EchteMannschaft>(echtPfad) : { feuerwehren: {} };

  // 1. Rohwerte: APV-Soll × Streuung (0,75–1,35, geschätzt)
  const roh = st.map((s) => {
    const typen = (fp[s.id]?.fahrzeuge ?? []).map((f) => f.typ);
    const soll = apvSoll(typen);
    const streu = 0.75 + 0.6 * uniform(strKey(s.id), 0x6d616e);
    return { s, typen, soll, roh: soll.mannschaft * streu };
  });
  const ff = roh.filter((r) => r.s.typ === 'FF');
  const k = LFV_AKTIVE / LFV_FEUERWEHREN / (ff.reduce((a, r) => a + r.roh, 0) / ff.length);
  console.log(`  Kalibrierfaktor auf APV-Mindeststärke: ${k.toFixed(2)}`);

  const ergebnis: Record<string, MannschaftDaten> = {};
  const fehlendAest: string[] = [];
  const bf = roh.filter((r) => r.s.typ === 'BF');
  for (const r of roh) {
    const g = ae.get(r.s.gkz);
    if (!g) fehlendAest.push(r.s.gemeinde);
    const quote = g ?? { erwerbsquote: 0.75, auspendler: 0.6 };
    let aktive: number;
    if (r.s.typ === 'BF') aktive = Math.round(BF_STAENDIG * (bf.length > 1 ? (r.s.teilstandort ? 1 / 3 : 2 / 3) : 1));
    else if (r.s.typ === 'BtF') aktive = r.soll.mannschaft;
    else aktive = Math.max(APV_MINDEST, Math.round(r.roh * k));
    const hatAs = r.soll.atemschutz > 0;
    let d: MannschaftDaten = {
      art: r.s.typ as MannschaftDaten['art'],
      aktive,
      atemschutz: Math.min(aktive, hatAs ? Math.max(r.soll.atemschutz, Math.round(aktive * (r.s.typ === 'BF' ? 0.8 : 0.4))) : Math.round(aktive * 0.15)),
      maschinisten: Math.min(aktive, Math.max(r.soll.maschinisten, Math.round(aktive * (r.s.typ === 'BF' ? 0.35 : 0.22)))),
      fuehrung: Math.min(aktive, Math.max(2, r.soll.fuehrung, Math.round(aktive * 0.12))),
      erwerbsquote: quote.erwerbsquote,
      auspendler: quote.auspendler,
      quelle: 'geschätzt',
      soll: r.soll,
    };
    const e = echt.feuerwehren[r.s.id]?.mannschaft;
    if (e) {
      d = {
        ...d,
        aktive: e.aktive,
        atemschutz: e.atemschutz ?? Math.round(e.aktive * 0.4),
        maschinisten: e.maschinisten ?? Math.round(e.aktive * 0.22),
        fuehrung: e.fuehrung ?? Math.round(e.aktive * 0.12),
        quelle: 'real',
      };
    }
    ergebnis[r.s.id] = d;
  }

  writeJson(resolve(PUBLIC_DATA, 'mannschaft.json'), {
    meta: {
      erzeugt: new Date().toISOString(),
      quellen: [
        'Oö. APV 2026 (LGBl. Nr. 53/2026) Anlage 4: Mindestmannschaft, Ausbildungen, Atemschutzträger je Fahrzeug',
        'Oö. APV 2026 § 12 Abs. 10: BF ständig einsatzbereit (3 Züge + 3 Nachrichtenpersonal)',
        'Oö. LFV Jahresbilanz 2025: rund 62.000 aktive Mitglieder, 909 Feuerwehren',
        `Statistik Austria, Abgestimmte Erwerbsstatistik ${AEST_JAHR} (OGDEXT_AEST_GEMTAB_1), CC BY 4.0`,
        'Streuung des Aktivstands, Qualifikationsanteile über APV-Soll, Aufteilung BF auf Wachen: geschätzt',
      ],
    },
    mannschaft: ergebnis,
  });

  const ds = await dienststellen();
  writeJson(resolve(PUBLIC_DATA, 'dienststellen.json'), {
    meta: { quelle: '© OpenStreetMap-Mitwirkende (ODbL): emergency=ambulance_station, amenity=police', erzeugt: new Date().toISOString() },
    ...ds,
  });
  console.log(`  Rettung: ${ds.rettung.length}, Polizei: ${ds.polizei.length}`);

  // ------------------------------------------------------------------------ Bericht
  const werte = Object.values(ergebnis).filter((m) => m.art === 'FF');
  const sum = (f: (m: MannschaftDaten) => number) => werte.reduce((a, m) => a + f(m), 0);
  const q = (arr: number[], p: number) => [...arr].sort((a, b) => a - b)[Math.floor((arr.length - 1) * p)]!;
  const akt = werte.map((m) => m.aktive);
  const unterSoll = werte.filter((m) => m.aktive < m.soll.mannschaft).length;
  // Tagesalarmsicherheit: erwartete Mannschaft (Median-FF) über den Tag, Werktag vs. Sonntag (Februar, keine Ferien)
  const median = roh.filter((r) => r.s.typ === 'FF').sort((a, b) => ergebnis[a.s.id]!.aktive - ergebnis[b.s.id]!.aktive)[Math.floor(ff.length / 2)]!;
  const mm = mitglieder(median.s.id, ergebnis[median.s.id]!);
  const tag = (tagNr: number, h: number) => Date.UTC(2026, 1, tagNr, h - 1, 0); // 2.2.2026 = Montag, 8.2.2026 = Sonntag (UTC+1)
  const zeile = (h: number) => {
    const w = erwarteteMannschaft(mm, tag(2, h)), s = erwarteteMannschaft(mm, tag(8, h));
    return `| ${String(h).padStart(2, '0')}:00 | ${w.gesamt.toFixed(1)} | ${w.as.toFixed(1)} | ${s.gesamt.toFixed(1)} | ${s.as.toFixed(1)} |`;
  };
  const auspendler = werte.map((m) => m.auspendler);
  const L = [
    '# Mannschaft und Verfügbarkeit (M4)',
    '',
    `Erzeugt mit \`npm run data:crew\` am ${new Date().toISOString().slice(0, 10)}.`,
    '',
    '## Quellen',
    '',
    '| Größe | Quelle | Status |',
    '|---|---|---|',
    '| Mindestmannschaft 23, Grundstamm 12 + je Fahrzeug (KLF/LF 14, TLF/RLF 11, KDOF/HRF/ASF 6) | Oö. APV 2026, Anlage 4, Tab. 1 | amtlich |',
    '| Maschinisten / Führen I je Fahrzeug | Oö. APV 2026, Anlage 4, Tab. 2 | amtlich |',
    '| Atemschutzträger je AS-Fahrzeug 9/9/6/6/3 | Oö. APV 2026, Anlage 4, Tab. 3 | amtlich |',
    '| BF ständig einsatzbereit: 3 Züge + 3 Nachrichtenpersonal | Oö. APV 2026, § 12 Abs. 10 | amtlich (Aufteilung auf 2 Wachen geschätzt) |',
    `| rund ${LFV_AKTIVE.toLocaleString('de-AT')} Aktive bei ${LFV_FEUERWEHREN} Feuerwehren (Ø ${(LFV_AKTIVE / LFV_FEUERWEHREN).toFixed(1)}) | Oö. LFV Jahresbilanz 2025 | belegt |`,
    '| Kontrolle: Bezirk Steyr-Land 2.861 Aktive in 44 FF (Ø 65) | BFK Steyr-Land, Jahresbericht 2024 | belegt |',
    `| Erwerbstätigenquote 15–64 und Auspendleranteil je Gemeinde | Statistik Austria, AEST ${AEST_JAHR} | belegt |`,
    '| Einsatzstunden: 686.266 h bei 63.117 Einsätzen (2024), 540.184 h bei 46.711 (2025) → rund 11 Personenstunden je FF-Einsatz | Oö. LFV Jahresbilanzen | Kalibrierziel |',
    '| Antwortwahrscheinlichkeit nach Tageszeit/Erwerb, Eintreffzeiten, Ausrückregel, Erschöpfung, Atemschutz-Rotation | – | **geschätzt** (keine öffentliche Erhebung für Österreich gefunden) |',
    '',
    '## Ergebnis (öffentliche FF-Wachen)',
    '',
    `- Wachen: ${werte.length}, Aktive gesamt ${sum((m) => m.aktive).toLocaleString('de-AT')} (Ø ${(sum((m) => m.aktive) / werte.length).toFixed(1)}; Median ${q(akt, 0.5)}, 10–90 %: ${q(akt, 0.1)}–${q(akt, 0.9)})`,
    `- Kalibrierfaktor gegenüber APV-Mindeststärke: ${k.toFixed(2)}. Wachen unter APV-Soll (nach Streuung): ${unterSoll}`,
    `- Atemschutzträger gesamt ${sum((m) => m.atemschutz).toLocaleString('de-AT')}, Maschinisten ${sum((m) => m.maschinisten).toLocaleString('de-AT')}, Führungskräfte ${sum((m) => m.fuehrung).toLocaleString('de-AT')}`,
    `- Auspendleranteil der Standortgemeinden: Median ${(q(auspendler, 0.5) * 100).toFixed(0)} %, 10–90 %: ${(q(auspendler, 0.1) * 100).toFixed(0)}–${(q(auspendler, 0.9) * 100).toFixed(0)} %`,
    `- Gemeinden ohne AEST-Wert (Ersatz 75 % / 60 %): ${fehlendAest.length ? [...new Set(fehlendAest)].join(', ') : 'keine'}`,
    `- Echte Mannschaftsdaten aus \`data/fleets.json\`: ${Object.values(ergebnis).filter((m) => m.quelle === 'real').length}`,
    `- Rettungsdienststellen (OSM): ${ds.rettung.length}, Polizeidienststellen (OSM): ${ds.polizei.length}`,
    '',
    `## Tagesalarmsicherheit – Beispiel Median-FF (${median.s.name}, ${ergebnis[median.s.id]!.aktive} Aktive, Auspendler ${(ergebnis[median.s.id]!.auspendler * 100).toFixed(0)} %)`,
    '',
    'Erwartete Zahl der Mitglieder, die auf einen Alarm ins Feuerwehrhaus kommen (geschätztes Profil, Februar, keine Ferien):',
    '',
    '| Uhrzeit | Werktag gesamt | davon AS | Sonntag gesamt | davon AS |',
    '|---|---|---|---|---|',
    ...[3, 6, 8, 10, 12, 14, 16, 18, 20, 22].map(zeile),
    '',
    '## Was das Spiel daraus macht',
    '',
    '- Bei einer Alarmierung entscheidet der Zufall (deterministisch je Alarm) für jedes Mitglied, ob und wann es im Feuerwehrhaus eintrifft.',
    '- Fahrzeuge werden in der gewählten Reihenfolge besetzt (Maschinist, Gruppenkommandant, Atemschutzträger zuerst).',
    '- Ausrückregel (Spielregel, geschätzt): voll → sofort; Löschfahrzeug mit Staffel (1:5) nach 2 min Wartezeit; spätestens nach 10 min mit Trupp (1:2). Ohne Ausrückmeldung nach 10 min alarmiert die LWZ die nächste Feuerwehr.',
    '- Atemschutz: je Trupp 2 Geräteträger + einsatzbereiter Sicherungstrupp (2) an der Einsatzstelle, höchstens 2 Flaschen je Träger, 20 min Erholung (Annahme nach gängiger Praxis).',
    '- Erschöpfung: ab 2 h vor Ort sinkt die Leistung bis 60 % nach 6 h; Mitglieder nach langen Einsätzen sind 8 h lang seltener verfügbar.',
    '',
    'Echte Werte deiner Feuerwehr (Aktivstand, Atemschutzträger, Maschinisten) kannst du in `data/fleets.json` unter `feuerwehren.<Stations-ID>.mannschaft` eintragen.',
  ];
  writeFileSync(resolve(DOCS, 'mannschaft-bericht.md'), L.join('\n') + '\n');
  console.log('  → public/data/mannschaft.json, public/data/dienststellen.json, docs/mannschaft-bericht.md');
}

await main();
