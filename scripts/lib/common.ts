import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const RAW = resolve(ROOT, 'data/raw');
export const DATA = resolve(ROOT, 'data');
export const PUBLIC_DATA = resolve(ROOT, 'public/data');
export const DOCS = resolve(ROOT, 'docs');

/** Stichtage/Quellen der Pipeline – an einer Stelle, damit Bericht und Daten konsistent sind. */
export const QUELLEN = {
  osm: {
    name: 'OpenStreetMap-Extrakt Oberösterreich (download.openstreetmap.fr)',
    url: 'https://download.openstreetmap.fr/extracts/europe/austria/oberosterreich-latest.osm.pbf',
    lizenz: 'ODbL 1.0, © OpenStreetMap-Mitwirkende',
  },
  gemeinden: {
    name: 'Statistik Austria – Gemeindegrenzen 1.1.2026',
    url: 'https://www.statistik.gv.at/gs-open/GEODATA/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=GEODATA:STATISTIK_AUSTRIA_GEM_20260101&outputFormat=SHAPE-ZIP&format_options=CHARSET:UTF-8',
    lizenz: 'CC BY 4.0, Statistik Austria',
    stand: '2026-01-01',
  },
  bezirke: {
    name: 'Statistik Austria – Politische Bezirke 1.1.2026',
    url: 'https://www.statistik.gv.at/gs-open/GEODATA/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=GEODATA:STATISTIK_AUSTRIA_POLBEZ_20260101&outputFormat=SHAPE-ZIP&format_options=CHARSET:UTF-8',
    lizenz: 'CC BY 4.0, Statistik Austria',
    stand: '2026-01-01',
  },
  bevoelkerung: {
    name: 'Statistik Austria – Bevölkerung zu Jahresbeginn 2026 nach Gemeinden',
    url: 'https://data.statistik.gv.at/data/OGD_bevstandjbab2002_BevStand_2026.csv',
    lizenz: 'CC BY 4.0, Statistik Austria',
    stand: '2026-01-01',
  },
} as const;

export function ensureDir(p: string): void {
  mkdirSync(p, { recursive: true });
}

/** Download über curl (respektiert HTTPS_PROXY und CA-Bundle der Umgebung). */
export function download(url: string, dest: string, { force = false } = {}): void {
  if (!force && existsSync(dest) && statSync(dest).size > 0) {
    console.log(`  vorhanden: ${rel(dest)}`);
    return;
  }
  ensureDir(dirname(dest));
  console.log(`  lade ${url}`);
  execFileSync('curl', ['-fsSL', '--retry', '4', '--retry-delay', '5', '-m', '900', '-o', dest, url], {
    stdio: 'inherit',
  });
}

export function run(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 30 });
}

export function rel(p: string): string {
  return p.startsWith(ROOT) ? p.slice(ROOT.length + 1) : p;
}

export function readJson<T>(p: string): T {
  return JSON.parse(readFileSync(p, 'utf8')) as T;
}

export function writeJson(p: string, data: unknown, pretty = false): void {
  ensureDir(dirname(p));
  writeFileSync(p, pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data));
  console.log(`  geschrieben: ${rel(p)} (${(statSync(p).size / 1024).toFixed(0)} KiB)`);
}

/** Zeilenweise GeoJSONSeq lesen (osmium export -f geojsonseq; Zeilen beginnen ggf. mit RS 0x1e). */
export async function* readGeoJsonSeq<T = GeoFeature>(p: string): AsyncGenerator<T> {
  const rl = createInterface({ input: createReadStream(p, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    const l = line.replace(/^\u001e/, '').trim();
    if (l) yield JSON.parse(l) as T;
  }
}

export interface GeoFeature<P = Record<string, unknown>> {
  type: 'Feature';
  id?: string | number;
  properties: P;
  geometry: { type: string; coordinates: any };
}

export interface FeatureCollection<P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: GeoFeature<P>[];
  [k: string]: unknown;
}

export function osmStand(): string {
  const p = resolve(RAW, 'oberosterreich.state.txt');
  if (!existsSync(p)) return 'unbekannt';
  const m = /timestamp=(.*)/.exec(readFileSync(p, 'utf8'));
  return m ? m[1]!.replace(/\\:/g, ':') : 'unbekannt';
}

/** Gerundete Koordinaten (6 Nachkommastellen ≈ 10 cm) für kleinere Dateien. */
export function roundCoords<T>(coords: T, digits = 6): T {
  const f = 10 ** digits;
  const r = (c: unknown): unknown =>
    Array.isArray(c) ? (typeof c[0] === 'number' ? c.map((v: number) => Math.round(v * f) / f) : c.map(r)) : c;
  return r(coords) as T;
}
