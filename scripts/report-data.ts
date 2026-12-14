// Datenbericht: Anzahl, Lücken und Qualitätshinweise → docs/daten-bericht.md
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AreaProps, GemeindeProps, StationsFile } from '../src/engine/data-types';
import type { Ausschluss } from './fetch-stations';
import { DOCS, ensureDir, osmStand, PUBLIC_DATA, QUELLEN, RAW, readJson, rel, type FeatureCollection } from './lib/common';

/** Offizielle Vergleichszahlen – nur belegte Werte, mit Fundstelle. */
const OFFIZIELL = [
  {
    wert: 906,
    was: 'Feuerwehren in OÖ gesamt',
    quelle: 'OÖ LFV, PK-Unterlage Jahresbilanz 2024 („906 Feuerwehren in OÖ mit den insgesamt 95.000 Mitgliedern“)',
    url: 'https://www.ooelfv.at/fileadmin/ooelfv/2025_News/2025-03-03_Jahres_PK_-_Ooe._LFV/OOELFV_Jahresbilanz_PK-Unterlage_2024.pdf.docx',
  },
  {
    wert: 905,
    was: 'Feuerwehren in OÖ gesamt (Stand 2025)',
    quelle: 'ÖBFV, „Feuerwehr in Österreich 2025“ (Statistik_2025.pdf, S. 1: „Oberösterreich 905 Fw.“)',
    url: 'https://www.bundesfeuerwehrverband.at/wp-content/uploads/2026/02/Statistik_2025.pdf',
  },
];

const fmt = (n: number) => n.toLocaleString('de-AT');
const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)} %`;
function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

function main() {
  const stFile = readJson<StationsFile>(resolve(PUBLIC_DATA, 'stations.json'));
  const st = stFile.stationen;
  const aus = readJson<Ausschluss[]>(resolve(RAW, 'stations-ausgeschlossen.json'));
  const gem = readJson<FeatureCollection<GemeindeProps>>(resolve(RAW, 'gemeinden-ooe.geojson')).features.map((f) => f.properties);
  const areas = readJson<FeatureCollection<AreaProps>>(resolve(PUBLIC_DATA, 'areas.geojson')).features.map((f) => f.properties);
  const stById = new Map(st.map((s) => [s.id, s]));
  const gemByGkz = new Map(gem.map((g) => [g.gkz, g]));

  const ff = st.filter((s) => s.typ === 'FF');
  const ffHaupt = ff.filter((s) => !s.teilstandort);
  const bf = st.filter((s) => s.typ === 'BF');
  const btf = st.filter((s) => s.typ === 'BtF');
  const organisationen = ffHaupt.length + (bf.length ? 1 : 0) + btf.length;

  const L: string[] = [];
  L.push('# Datenbericht Meilenstein 1: Standorte und Einsatzgebiete', '');
  L.push(`Erzeugt: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC von \`scripts/report-data.ts\`.`, '');
  L.push('## Quellen', '');
  L.push('| Daten | Quelle | Stand | Lizenz |', '|---|---|---|---|');
  L.push(`| Feuerwehr-Standorte, Gebäude | ${QUELLEN.osm.name} | ${osmStand()} | ${QUELLEN.osm.lizenz} |`);
  L.push(`| Gemeindegrenzen | ${QUELLEN.gemeinden.name} | ${QUELLEN.gemeinden.stand} | ${QUELLEN.gemeinden.lizenz} |`);
  L.push(`| Bezirksgrenzen | ${QUELLEN.bezirke.name} | ${QUELLEN.bezirke.stand} | ${QUELLEN.bezirke.lizenz} |`);
  L.push(`| Einwohner je Gemeinde | ${QUELLEN.bevoelkerung.name} | ${QUELLEN.bevoelkerung.stand} | ${QUELLEN.bevoelkerung.lizenz} |`, '');
  L.push(
    '> **Abweichung vom Plan:** Overpass (overpass-api.de) und zwei Spiegel waren aus der Build-Umgebung nicht nutzbar (Verbindungsabbruch bzw. Serverfehler).',
    '> Die Standorte stammen daher aus dem tagesaktuellen OSM-Extrakt für OÖ, mit demselben Filter (`amenity=fire_station`, zusätzlich `building=fire_station`).',
    '> Inhaltlich ist das dieselbe OSM-Datenbasis.',
    '',
  );

  L.push('## 1. Anzahl im Vergleich zu offiziellen Zahlen', '');
  L.push('| | Anzahl |', '|---|---:|');
  L.push(`| OSM-Objekte mit amenity/building=fire_station (inkl. Puffer außerhalb OÖ) | ${fmt(st.length + aus.length)} |`);
  L.push(`| davon ausgeschlossen (Duplikate, außerhalb OÖ, keine Wache) | ${fmt(aus.length)} |`);
  L.push(`| **Wachen nach Bereinigung** | **${fmt(st.length)}** |`);
  L.push(`| – Freiwillige Feuerwehren (Wachen) | ${fmt(ff.length)} |`);
  L.push(`| &nbsp;&nbsp;davon Teilstandorte (Löschzug/Feuerwache einer FF) | ${fmt(ff.length - ffHaupt.length)} |`);
  L.push(`| – Berufsfeuerwehr Linz (Wachen) | ${fmt(bf.length)} |`);
  L.push(`| – Betriebsfeuerwehren | ${fmt(btf.length)} |`);
  L.push(`| **Feuerwehren (Organisationen) in OSM, geschätzt** | **${fmt(organisationen)}** |`, '');
  for (const o of OFFIZIELL) L.push(`- Offiziell: **${fmt(o.wert)}** ${o.was}. Quelle: [${o.quelle}](${o.url})`);
  const off = OFFIZIELL[0]!.wert;
  L.push('', `**Abdeckung:** ${fmt(organisationen)} von ${fmt(off)} ≈ **${pct(organisationen, off)}**. Es fehlen grob **${fmt(off - organisationen)} Feuerwehren** in OSM.`, '');
  L.push(
    '- **Nicht belegt:** Die Aufteilung „873 FF / 32 BtF / 1 BF“ stammt aus einem Suchtreffer zur LFV-Jahresbilanz 2023.',
    '  Im Text des Originaldokuments habe ich sie nicht gefunden (evtl. nur in einer Grafik). Sie gilt hier als **unverifiziert**.',
    `- **Größte Lücke Betriebsfeuerwehren:** In OSM sind nur ${btf.length} BtF erfasst (unverifizierte Vergleichszahl: 32). BtF haben kein öffentliches Einsatzgebiet, im Spiel sind sie nur nachalarmierbar.`,
    '- **Freiwillige Feuerwehren:** Teilstandorte zählen als eigene Wache mit eigenem Gebiet. Wo eine FF fehlt, übernimmt die Nachbarwache deren Bereich. Das Gebiet ist dann zu groß, die Einsatzlast zu hoch.',
    '',
  );

  // Je Bezirk
  L.push('## 2. Je Bezirk', '');
  L.push('| Bezirk | Gemeinden | ohne Station | Wachen (FF/BF) | BtF | Einwohner | Ew./Wache |', '|---|---:|---:|---:|---:|---:|---:|');
  const bezirke = [...new Set(gem.map((g) => g.bezirk))].sort((a, b) => a.localeCompare(b, 'de'));
  for (const b of bezirke) {
    const gs = gem.filter((g) => g.bezirk === b);
    const ss = st.filter((s) => s.bezirk === b);
    const pub = ss.filter((s) => s.typ !== 'BtF').length;
    const ohne = gs.filter((g) => !ss.some((s) => s.gkz === g.gkz && s.typ !== 'BtF')).length;
    const ew = gs.reduce((s, g) => s + g.einwohner, 0);
    L.push(`| ${b} | ${gs.length} | ${ohne} | ${pub} | ${ss.length - pub} | ${fmt(ew)} | ${fmt(Math.round(ew / Math.max(1, pub)))} |`);
  }
  L.push('');

  // Gemeinden ohne Station
  const zug = areas.filter((a) => a.zugeschlageneGemeinden.length > 0);
  const anzahlOhne = zug.reduce((s, a) => s + a.zugeschlageneGemeinden.length, 0);
  L.push(`## 3. Gemeinden ohne Feuerwehr-Standort in OSM (${anzahlOhne} von ${gem.length})`, '');
  L.push('Annahme (nicht einzeln geprüft): Jede OÖ-Gemeinde ist Pflichtbereich mindestens einer eigenen Feuerwehr. Diese Fälle sind daher sehr wahrscheinlich **Lücken in OSM**.');
  L.push('Die Gemeinde wurde der nächstgelegenen Wache zugeschlagen. Bitte in OSM ergänzen oder mir melden.', '');
  L.push('| Gemeinde (GKZ) | Bezirk | Einwohner | zugeschlagen an |', '|---|---|---:|---|');
  for (const a of zug)
    for (const gkz of a.zugeschlageneGemeinden) {
      const g = gemByGkz.get(gkz)!;
      const s = stById.get(a.stationId)!;
      L.push(`| ${g.name} (${gkz}) | ${g.bezirk} | ${fmt(g.einwohner)} | ${s.name} (${s.gemeinde}) |`);
    }
  L.push('');

  // Namen
  const geschaetzt = st.filter((s) => s.hinweise.some((h) => h.startsWith('Name geschätzt')));
  const unbekannt = st.filter((s) => s.hinweise.includes('Name unbekannt'));
  L.push(`## 4. Namen: geschätzt (${geschaetzt.length}) bzw. unbekannt (${unbekannt.length})`, '');
  L.push('Im Spiel tragen diese Wachen den Hinweis „Name geschätzt“ bzw. „Name unbekannt“.', '');
  L.push('| OSM-ID | angezeigter Name | Gemeinde | Grund |', '|---|---|---|---|');
  for (const s of [...geschaetzt, ...unbekannt])
    L.push(`| [${s.id}](https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[s.id[0] as 'n']}/${s.id.slice(1)}) | ${s.name} | ${s.gemeinde} | ${s.hinweise.filter((h) => h.startsWith('Name')).join('; ')} |`);
  L.push('');

  const angenommen = st.filter((s) => s.hinweise.some((h) => /angenommen/.test(h)));
  L.push(`## 5. Typ/Zuordnung angenommen (${angenommen.length})`, '');
  for (const s of angenommen) L.push(`- ${s.name} (${s.gemeinde}, OSM-Name „${s.osmName}“): ${s.hinweise.filter((h) => /angenommen/.test(h)).join('; ')}`);
  L.push('');

  L.push(`## 6. Betriebsfeuerwehren (${btf.length}) und Berufsfeuerwehr (${bf.length} Wachen)`, '');
  for (const s of [...bf, ...btf]) L.push(`- ${s.name} – ${s.gemeinde} (${s.id})`);
  L.push('');

  L.push(`## 7. Ausgeschlossene OSM-Objekte (${aus.length})`, '');
  const gruende = new Map<string, Ausschluss[]>();
  for (const a of aus) {
    const k = a.grund.replace(/\d+ m/, 'x m');
    gruende.set(k, [...(gruende.get(k) ?? []), a]);
  }
  L.push('| Grund | Anzahl |', '|---|---:|');
  for (const [g, xs] of gruende) L.push(`| ${g} | ${xs.length} |`);
  L.push('');
  for (const a of aus.filter((x) => !x.grund.startsWith('außerhalb') && !x.grund.startsWith('Doppelerfassung') && !x.grund.startsWith('Gebäude')))
    L.push(`- ${a.name || '(ohne Namen)'} (${a.id}): ${a.grund}${a.bezugId ? ` → behalten: ${a.bezugId}` : ''}`);
  L.push('');

  // Gebiete
  const km2 = areas.map((a) => a.flaecheKm2);
  const ew = areas.map((a) => a.einwohner);
  const geschaetztEw = areas.filter((a) => a.einwohnerQuelle === 'geschaetzt').length;
  L.push('## 8. Einsatzgebiete', '');
  L.push(`- ${areas.length} Gebiete mit zusammen ${fmt(Math.round(km2.reduce((a, b) => a + b, 0)))} km² und ${fmt(ew.reduce((a, b) => a + b, 0))} Einwohnern.`);
  L.push('  Die Fläche ist leicht kleiner als die amtliche, weil die Grenzen auf 25 m vereinfacht sind.');
  L.push(`- Fläche je Gebiet: min ${Math.min(...km2)} km², Median ${median(km2)} km², max ${Math.max(...km2)} km².`);
  L.push(`- Einwohner je Gebiet: min ${fmt(Math.min(...ew))}, Median ${fmt(median(ew))}, max ${fmt(Math.max(...ew))}.`);
  L.push(`- **Einwohner geschätzt** bei ${geschaetztEw} Gebieten: Die Gemeinde hat mehrere Wachen, die Aufteilung erfolgt über den Anteil der Wohngebäude in OSM.`);
  L.push('- Methode: Voronoi der Wachen **innerhalb jeder Gemeinde**, auf die Gemeindegrenze zugeschnitten.');
  L.push('  Die Distanz ist euklidisch und berücksichtigt weder Straßen noch Flüsse oder Berge. Echte Pflichtbereichsgrenzen (Ortschaften) weichen ab.');
  L.push('');

  ensureDir(DOCS);
  const out = resolve(DOCS, 'daten-bericht.md');
  writeFileSync(out, L.join('\n'));
  console.log(`  geschrieben: ${rel(out)}`);
}

main();
