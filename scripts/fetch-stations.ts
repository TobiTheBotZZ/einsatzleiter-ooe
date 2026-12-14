// Feuerwehr-Standorte Oberösterreich aus OpenStreetMap (amenity=fire_station, building=fire_station).
// Quelle: OSM-Extrakt OÖ (download.openstreetmap.fr). Overpass (overpass-api.de) war aus dieser
// Umgebung nicht erreichbar (Verbindungsabbruch), die Daten sind inhaltlich identisch (OSM-Planet).
//
// Ergebnis: public/data/stations.json  +  data/raw/stations-ausgeschlossen.json (für den Bericht)
import { resolve } from 'node:path';
import type { FeuerwehrTyp, GemeindeProps, Station, StationsFile } from '../src/engine/data-types';
import {
  haversineM,
  pointOnSurface,
  PolygonIndex,
  toMultiPolygon,
  type LngLat,
} from '../src/engine/geo/geo';
import {
  download,
  osmStand,
  PUBLIC_DATA,
  QUELLEN,
  RAW,
  readGeoJsonSeq,
  readJson,
  run,
  writeJson,
  type FeatureCollection,
} from './lib/common';

const PBF = resolve(RAW, 'oberosterreich-latest.osm.pbf');

interface Kandidat {
  id: string;
  tags: Record<string, string>;
  pos: LngLat;
  amenity: boolean;
  /** Polygon-Fläche vorhanden (Gebäude/Grundstück) statt Punkt. */
  flaeche: boolean;
}

export interface Ausschluss {
  id: string;
  name: string;
  grund: string;
  lon: number;
  lat: number;
  bezugId?: string;
}

const RE_BF = /berufsfeuerwehr/i;
const RE_BTF = /betriebsfeuerwehr|betriebs-feuerwehr|\bbtf\b|werk(s)?feuerwehr|betriebsfw/i;
const RE_KEINE_WACHE =
  /feuerwehrschule|museum|landes-?feuerwehr(verband|kommando|zentrum)|bezirks-?feuerwehrkommando|abschnitts-?feuerwehrkommando|zivilschutz|übungsgelände|uebungsgelaende|übungsplatz|schulungszentrum|bezirkswarnstelle|landeswarnzentrale|boot(s)?haus|altes feuerwehr/i;
/** Gemeindekennziffer Linz (Statutarstadt mit Berufsfeuerwehr). */
const GKZ_LINZ = '40101';
const RE_TEIL = /löschzug|loeschzug|zeugstätte|zeugstaette|\bdepot\b|\bzug\b|wache|stützpunkt|stuetzpunkt/i;

export function anzeigeName(osmName: string): string {
  let n = osmName.replace(/\s+/g, ' ').trim();
  // inkl. häufiger Tippfehler in OSM: Freiwilige, Freiwillge, Freiwillege, Freiwilligen, Freiw.
  n = n.replace(/^einsatzzentrale\s+(freiwillige\s+)?feuerwehren\s+/i, 'FF ');
  n = n.replace(/^(freiw\w*\.?)\s+feuerwehr[\s-]+/i, 'FF ');
  n = n.replace(/^(f\.\s?f\.?|ffw|ff\.)\s*/i, 'FF ');
  n = n.replace(/^ff\s*-\s*/i, 'FF ');
  n = n.replace(/^feuerwehr(haus|zeughaus|depot)?\s+(?!$)/i, 'FF ');
  return n.replace(/\s+/g, ' ').trim();
}

export function klassifiziere(name: string, tags: Record<string, string>, gkz: string): FeuerwehrTyp {
  const text = `${name} ${tags.operator ?? ''} ${tags['operator:type'] ?? ''} ${tags.official_name ?? ''} ${tags['contact:email'] ?? ''}`;
  if (RE_BF.test(text) || (gkz === GKZ_LINZ && /feuerwache|mag\.linz\.at/i.test(text))) return 'BF';
  if (RE_BTF.test(text) || tags['fire_station:type'] === 'industrial') return 'BtF';
  // In OÖ gibt es nur FF, BtF und eine BF (Linz): alles Übrige ist eine Freiwillige Feuerwehr.
  return 'FF';
}

function hatEchtenNamen(tags: Record<string, string>): boolean {
  const n = (tags.name ?? tags.official_name ?? tags.short_name ?? '').trim();
  if (n === '' || /^[\d.\s]+$/.test(n) || /^feuerwehr\s*(,|und\s)/i.test(n)) return false;
  if (RE_BTF.test(n)) return true; // "Betriebsfeuerwehr" allein ist als Typ aussagekräftig
  return !/^(feuerwehr(haus|zeughaus)?|ff|(freiw\w*\.?|f\.\s?f\.?)\s*feuerwehr|zeugstätte)$/i.test(n);
}

function normName(n: string): string {
  return anzeigeName(n)
    .toLowerCase()
    .replace(/^ff\s+/, '')
    .replace(/[^a-zäöüß0-9]/g, '');
}

async function main() {
  console.log('Feuerwehr-Standorte (OSM)');
  download(QUELLEN.osm.url, PBF);
  const fireOsm = resolve(RAW, 'fire.osm.pbf');
  const fireSeq = resolve(RAW, 'fire.geojsonseq');
  run('osmium', ['tags-filter', PBF, 'nwr/amenity=fire_station', 'nwr/building=fire_station', '-o', fireOsm, '--overwrite']);
  run('osmium', ['export', fireOsm, '-f', 'geojsonseq', '-a', 'type,id', '-o', fireSeq, '--overwrite']);

  // 1) Kandidaten einlesen; geschlossene Wege exportiert osmium als Linie UND Fläche → Fläche bevorzugen.
  const byId = new Map<string, Kandidat>();
  for await (const f of readGeoJsonSeq(fireSeq)) {
    const p = f.properties as Record<string, string | number>;
    const tags: Record<string, string> = {};
    for (const [k, v] of Object.entries(p)) if (!k.startsWith('@')) tags[k] = String(v);
    const amenity = tags.amenity === 'fire_station';
    if (!amenity && tags.building !== 'fire_station') continue; // Wegknoten mit anderen Tags
    const id = `${String(p['@type'])[0]}${p['@id']}`;
    const g = f.geometry;
    let pos: LngLat;
    let flaeche = false;
    if (g.type === 'Point') pos = g.coordinates as LngLat;
    else if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      pos = pointOnSurface(toMultiPolygon(g));
      flaeche = true;
    } else if (g.type === 'LineString') {
      const cs = g.coordinates as LngLat[];
      pos = [cs.reduce((s, c) => s + c[0], 0) / cs.length, cs.reduce((s, c) => s + c[1], 0) / cs.length];
    } else continue;
    const prev = byId.get(id);
    if (!prev || (flaeche && !prev.flaeche)) byId.set(id, { id, tags, pos, amenity, flaeche });
  }
  const alle = [...byId.values()];
  console.log(`  ${alle.length} OSM-Objekte (${alle.filter((k) => k.amenity).length} amenity=fire_station)`);

  // 2) Gemeinde-Index
  const gem = readJson<FeatureCollection<GemeindeProps>>(resolve(RAW, 'gemeinden-ooe.geojson'));
  const idx = new PolygonIndex<GemeindeProps>();
  for (const f of gem.features) idx.add(toMultiPolygon(f.geometry), f.properties);

  const ausgeschlossen: Ausschluss[] = [];
  const aus = (k: Kandidat, grund: string, bezugId?: string) =>
    ausgeschlossen.push({ id: k.id, name: k.tags.name ?? '', grund, lon: k.pos[0], lat: k.pos[1], bezugId });

  // 3) Außerhalb OÖ und Nicht-Wachen entfernen
  let kandidaten = alle.filter((k) => {
    if (!idx.find(k.pos)) {
      aus(k, 'außerhalb Oberösterreichs (Extrakt-Puffer)');
      return false;
    }
    const text = `${k.tags.name ?? ''} ${k.tags.description ?? ''}`;
    if (RE_KEINE_WACHE.test(text)) {
      aus(k, 'keine Einsatzwache (Schule/Museum/Kommando o. Ä.)');
      return false;
    }
    if (k.tags.disused === 'yes' || k.tags['disused:amenity'] === 'fire_station') {
      aus(k, 'als aufgelassen markiert');
      return false;
    }
    return true;
  });

  // 4) Reine Gebäude (building=fire_station ohne amenity) in der Nähe einer Station → Duplikat
  const amen = kandidaten.filter((k) => k.amenity);
  kandidaten = kandidaten.filter((k) => {
    if (k.amenity) return true;
    const nah = amen.find((a) => haversineM(a.pos, k.pos) < 80);
    if (nah) {
      aus(k, 'Gebäude gehört zu Station (Duplikat)', nah.id);
      return false;
    }
    return true;
  });

  // 5) Station-Duplikate (Punkt + Fläche derselben Wache) zusammenführen: < 100 m und
  //    (einer ohne Namen ODER gleicher normalisierter Name).
  kandidaten.sort((a, b) => Number(hatEchtenNamen(b.tags)) - Number(hatEchtenNamen(a.tags)) || Number(b.flaeche) - Number(a.flaeche));
  const behalten: Kandidat[] = [];
  for (const k of kandidaten) {
    const dup = behalten.find((b) => {
      const d = haversineM(b.pos, k.pos);
      const einerOhneName = !hatEchtenNamen(k.tags) || !hatEchtenNamen(b.tags);
      const gleicherName = normName(b.tags.name ?? '') === normName(k.tags.name ?? '');
      // gleicher Name < 1,5 km: in OSM doppelt erfasst (z. B. altes und neues Feuerwehrhaus)
      return (einerOhneName && d < 200) || (gleicherName && d < 1500);
    });
    if (dup) {
      // Fehlende Tags vom Duplikat übernehmen (z. B. Name am Punkt, Geometrie an der Fläche)
      for (const [t, v] of Object.entries(k.tags)) if (!(t in dup.tags)) dup.tags[t] = v;
      const d = haversineM(dup.pos, k.pos);
      aus(k, d < 200 ? 'Doppelerfassung derselben Wache' : `gleicher Name ${Math.round(d)} m entfernt (Doppeleintrag?)`, dup.id);
      continue;
    }
    behalten.push(k);
  }

  // 6) Station-Datensätze bauen
  const stationen: (Station & { _place?: string })[] = behalten.map((k) => {
    const g = idx.find(k.pos)!;
    const echt = hatEchtenNamen(k.tags);
    const osmName = (k.tags.name ?? k.tags.official_name ?? k.tags.short_name ?? '').trim();
    const hinweise: string[] = [];
    let name = echt ? anzeigeName(osmName) : '';
    const typ = klassifiziere(name, k.tags, g.gkz);
    if (!k.amenity) hinweise.push('nur als Gebäude erfasst (building=fire_station)');
    if (!echt) hinweise.push('ohne Namen in OSM');
    if (echt && typ === 'BF') name = `BF Linz – ${osmName.replace(/\s*linz$/i, '')}`;
    else if (echt && typ === 'BtF' && /^(betriebsfeuerwehr|btf)$/i.test(osmName)) {
      name = `BtF ${g.name} (Name unbekannt)`;
      hinweise.push('Name unbekannt');
    } else if (echt && typ === 'FF' && /^(feuerwache|löschzug)\s/i.test(name)) {
      name = `FF ${g.name} – ${name}`;
      hinweise.push('Zuordnung zur FF der Gemeinde angenommen');
    } else if (echt && typ === 'FF' && !/^ff\s/i.test(name)) {
      name = `FF ${name}`;
      hinweise.push('Typ FF angenommen (Name ohne „FF“)');
    }
    return {
      id: k.id,
      name,
      osmName,
      typ,
      lon: Math.round(k.pos[0] * 1e6) / 1e6,
      lat: Math.round(k.pos[1] * 1e6) / 1e6,
      gkz: g.gkz,
      gemeinde: g.name,
      bezirk: g.bezirk,
      teilstandort: echt && RE_TEIL.test(osmName),
      hinweise,
      _place: k.tags['addr:place'] ?? '',
    };
  });

  // 7) Unbenannte Stationen benennen – immer als "geschätzt" gekennzeichnet:
  //    einzige Wache der Gemeinde → "FF <Gemeinde>"; sonst Ortschaft aus addr:place; sonst Platzhalter.
  for (const s of stationen) {
    const place = s._place;
    delete s._place;
    if (s.name) continue;
    if (s.typ === 'BtF') {
      s.name = `BtF ${s.gemeinde} (ohne Namen)`;
      continue;
    }
    const andere = stationen.filter((o) => o !== s && o.gkz === s.gkz && o.typ !== 'BtF');
    if (andere.length === 0) {
      s.name = `FF ${s.gemeinde}`;
      s.hinweise.push('Name geschätzt (einzige Wache der Gemeinde)');
    } else if (place && !/gewerbe|industrie|siedlung|stra(ß|ss)e|platz|park/i.test(place) && !stationen.some((o) => o.name.includes(place))) {
      s.name = `FF ${place}`;
      s.hinweise.push('Name geschätzt (aus Adresse addr:place)');
    } else {
      s.name = `FF ${s.gemeinde} (Wache ohne Namen)`;
      s.hinweise.push('Name unbekannt');
    }
  }

  // 8) Gleicher Name innerhalb 10 km → Hinweis (gleiche Namen in verschiedenen Gemeinden sind in OÖ normal)
  for (const s of stationen)
    for (const o of stationen) {
      if (s === o || s.hinweise.includes('ohne Namen in OSM') || o.hinweise.includes('ohne Namen in OSM')) continue;
      const d = haversineM([s.lon, s.lat], [o.lon, o.lat]);
      if (d < 10_000 && normName(s.osmName) === normName(o.osmName))
        s.hinweise.push(`gleicher Name wie ${o.id} (${(d / 1000).toFixed(1)} km entfernt)`);
    }

  stationen.sort((a, b) => a.gkz.localeCompare(b.gkz) || a.name.localeCompare(b.name, 'de'));
  const anzahl: Record<FeuerwehrTyp, number> = { FF: 0, BF: 0, BtF: 0, unbekannt: 0 };
  for (const s of stationen) anzahl[s.typ]++;

  const file: StationsFile = {
    meta: {
      erzeugt: new Date().toISOString(),
      quellen: [{ name: QUELLEN.osm.name, stand: osmStand(), lizenz: QUELLEN.osm.lizenz, url: QUELLEN.osm.url }],
      anzahl,
    },
    stationen,
  };
  writeJson(resolve(PUBLIC_DATA, 'stations.json'), file);
  writeJson(resolve(RAW, 'stations-ausgeschlossen.json'), ausgeschlossen, true);
  console.log(`  ${stationen.length} Stationen:`, anzahl, `| ausgeschlossen: ${ausgeschlossen.length}`);
}

await main();
