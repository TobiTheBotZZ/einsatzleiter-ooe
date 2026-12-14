// Routing-Graph aus OSM (Straßen motorway … living_street) → public/data/strassen.bin
// Knoten = Kreuzungen/Endpunkte (Grad-2-Knoten werden zu Kantengeometrie), größte Zusammenhangskomponente,
// Geometrie vereinfacht (Douglas-Peucker 12 m). Format: src/engine/routing/graph.ts
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { haversineM, toLocalM, type LngLat } from '../src/engine/geo/geo';
import { KLASSEN, kodiereGraph, type StrassenKlasse } from '../src/engine/routing/graph';
import { PUBLIC_DATA, RAW, rel } from './lib/common';

const PBF = resolve(RAW, 'oberosterreich-latest.osm.pbf');
const OPL = resolve(RAW, 'strassen-loc.opl');
const VEREINFACHUNG_M = 12;

const KLASSE_VON: Record<string, StrassenKlasse> = {
  motorway: 'autobahn', motorway_link: 'rampe', trunk: 'schnellstrasse', trunk_link: 'rampe',
  primary: 'bundesstrasse', primary_link: 'rampe', secondary: 'landesstrasse', secondary_link: 'rampe',
  tertiary: 'gemeindestrasse', tertiary_link: 'gemeindestrasse', unclassified: 'nebenstrasse',
  residential: 'ortsstrasse', living_street: 'wohnstrasse',
};

interface Weg {
  knoten: number[];
  coords: LngLat[];
  klasse: StrassenKlasse;
  einbahn: 0 | 1 | -1;
  maxspeed: number;
}

function decodeTag(s: string) {
  return s.replace(/%([0-9a-f]+)%/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));
}

async function leseWege(): Promise<Weg[]> {
  if (!existsSync(OPL)) {
    const filt = resolve(RAW, 'strassen.osm.pbf');
    execFileSync('osmium', ['tags-filter', PBF, `w/highway=${Object.keys(KLASSE_VON).join(',')}`, '-o', filt, '--overwrite']);
    execFileSync('osmium', ['add-locations-to-ways', '--ignore-missing-nodes', filt, '-o', OPL, '-f', 'opl', '--overwrite']);
  }
  const wege: Weg[] = [];
  const rl = createInterface({ input: createReadStream(OPL, 'utf8'), crlfDelay: Infinity });
  for await (const z of rl) {
    if (!z.startsWith('w')) continue;
    const tPos = z.indexOf(' T');
    const nPos = z.indexOf(' N');
    const tags: Record<string, string> = {};
    for (const kv of z.slice(tPos + 2, nPos).split(',')) {
      const i = kv.indexOf('=');
      if (i > 0) tags[kv.slice(0, i)] = decodeTag(kv.slice(i + 1));
    }
    const klasse = KLASSE_VON[tags.highway ?? ''];
    if (!klasse || tags.area === 'yes') continue;
    const knoten: number[] = [];
    const coords: LngLat[] = [];
    for (const n of z.slice(nPos + 2).split(',')) {
      const m = /^n(\d+)x([-\d.]+)y([-\d.]+)$/.exec(n);
      if (!m) continue; // Knoten ohne Lage (außerhalb des Extrakts)
      knoten.push(Number(m[1]));
      coords.push([Number(m[2]), Number(m[3])]);
    }
    if (knoten.length < 2) continue;
    const ow = tags.oneway;
    const einbahn = ow === 'yes' || ow === '1' || ow === 'true' || tags.junction === 'roundabout' || tags.highway === 'motorway' ? 1 : ow === '-1' ? -1 : 0;
    const ms = Number.parseInt(tags.maxspeed ?? '', 10);
    wege.push({ knoten, coords, klasse, einbahn, maxspeed: Number.isFinite(ms) && ms > 0 && ms < 200 ? ms : 0 });
  }
  return wege;
}

/** Douglas-Peucker in lokaler Projektion; gibt Indizes der behaltenen Punkte zurück */
function vereinfache(pts: LngLat[], tol: number): number[] {
  if (pts.length <= 2) return pts.map((_, i) => i);
  const loc = pts.map(toLocalM);
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = loc[a]!;
    const [bx, by] = loc[b]!;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = loc[i]!;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return [...keep.keys()].filter((i) => keep[i]);
}

async function main() {
  console.log('Routing-Graph');
  const wege = await leseWege();
  // Knotenverwendung: Kreuzung = in ≥ 2 Wegen oder Wegende
  const nutzung = new Map<number, number>();
  for (const w of wege)
    w.knoten.forEach((n, i) => nutzung.set(n, (nutzung.get(n) ?? 0) + (i === 0 || i === w.knoten.length - 1 ? 2 : 1)));
  const graphId = new Map<number, number>();
  const lon: number[] = [], lat: number[] = [];
  const knotenIdx = (osm: number, p: LngLat) => {
    let i = graphId.get(osm);
    if (i === undefined) {
      i = lon.length;
      graphId.set(osm, i);
      lon.push(p[0]);
      lat.push(p[1]);
    }
    return i;
  };
  interface Kante { von: number; nach: number; laenge: number; klasse: StrassenKlasse; einbahn: 0 | 1; maxspeed: number; geo: LngLat[] }
  const kanten: Kante[] = [];
  for (const w of wege) {
    let start = 0;
    for (let i = 1; i < w.knoten.length; i++) {
      if ((nutzung.get(w.knoten[i]!) ?? 0) < 2 && i < w.knoten.length - 1) continue;
      const seg = w.coords.slice(start, i + 1);
      let laenge = 0;
      for (let k = 1; k < seg.length; k++) laenge += haversineM(seg[k - 1]!, seg[k]!);
      let a = knotenIdx(w.knoten[start]!, seg[0]!);
      let b = knotenIdx(w.knoten[i]!, seg.at(-1)!);
      let geo = seg.slice(1, -1);
      if (w.einbahn === -1) { [a, b] = [b, a]; geo = geo.reverse(); }
      if (a !== b || laenge > 1) kanten.push({ von: a, nach: b, laenge, klasse: w.klasse, einbahn: w.einbahn !== 0 ? 1 : 0, maxspeed: w.maxspeed, geo });
      start = i;
    }
  }
  // größte Zusammenhangskomponente (ungerichtet)
  const adj: number[][] = lon.map(() => []);
  kanten.forEach((k) => { adj[k.von]!.push(k.nach); adj[k.nach]!.push(k.von); });
  const komp = new Int32Array(lon.length).fill(-1);
  let groesste = 0, groesse = 0, kid = 0;
  for (let s = 0; s < lon.length; s++) {
    if (komp[s] !== -1) continue;
    let n = 0;
    const st = [s];
    komp[s] = kid;
    while (st.length) {
      const x = st.pop()!;
      n++;
      for (const y of adj[x]!) if (komp[y] === -1) { komp[y] = kid; st.push(y); }
    }
    if (n > groesse) { groesse = n; groesste = kid; }
    kid++;
  }
  const neu = new Int32Array(lon.length).fill(-1);
  const nLon: number[] = [], nLat: number[] = [];
  for (let i = 0; i < lon.length; i++) if (komp[i] === groesste) { neu[i] = nLon.length; nLon.push(lon[i]!); nLat.push(lat[i]!); }
  const ks = kanten.filter((k) => neu[k.von]! >= 0 && neu[k.nach]! >= 0);
  let geoPunkte = 0;
  const kodiert = kodiereGraph({
    lon: nLon,
    lat: nLat,
    kanten: ks.map((k) => {
      const voll: LngLat[] = [[nLon[neu[k.von]!]!, nLat[neu[k.von]!]!], ...k.geo, [nLon[neu[k.nach]!]!, nLat[neu[k.nach]!]!]];
      const idx = vereinfache(voll, VEREINFACHUNG_M);
      const geo = idx.slice(1, -1).map((i) => voll[i]!);
      geoPunkte += geo.length;
      return { von: neu[k.von]!, nach: neu[k.nach]!, laenge: k.laenge, klasse: KLASSEN.indexOf(k.klasse), einbahn: k.einbahn, maxspeed: k.maxspeed, geo };
    }),
  });
  const out = resolve(PUBLIC_DATA, 'strassen.bin');
  writeFileSync(out, kodiert);
  const km = ks.reduce((s, k) => s + k.laenge, 0) / 1000;
  console.log(`  ${wege.length} Wege → ${nLon.length} Knoten, ${ks.length} Kanten, ${geoPunkte} Geometriepunkte, ${Math.round(km)} km (${kid} Komponenten, größte ${groesse})`);
  console.log(`  geschrieben: ${rel(out)} (${(kodiert.byteLength / 1024 / 1024).toFixed(1)} MiB)`);
}

await main();
