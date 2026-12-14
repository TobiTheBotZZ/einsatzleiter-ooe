// Stündliche Wetterdaten GeoSphere Austria (Data Hub, Datensatz klima-v2-1h, CC BY 4.0)
// für je eine repräsentative TAWES-Station pro Klimaregion, 2015–2025.
//
// Ergebnis:
//   data/raw/wetter/<station>-<jahr>.csv          Rohdaten
//   public/data/wetter/hist-<jahr>.json           kompakte Stundenreihen je Region (Modus „Historisch“, Headless-Test)
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { download, PUBLIC_DATA, RAW, writeJson } from './lib/common';
import { REGIONEN_STATION, type KlimaRegion, type WetterJahr } from '../src/engine/weather/types';

const JAHRE = Array.from({ length: 11 }, (_, i) => 2015 + i);
const PARAM = 'tl,rr,ffx,ff,sh,rf,so_h';

function url(station: number, jahr: number) {
  return (
    'https://dataset.api.hub.geosphere.at/v1/station/historical/klima-v2-1h' +
    `?parameters=${PARAM}&station_ids=${station}&start=${jahr}-01-01T00:00&end=${jahr}-12-31T23:00&output_format=csv`
  );
}

/** Stundenwerte → Int-Arrays (fehlend = null wird interpoliert bzw. 0 bei Niederschlag). */
function parse(csv: string, jahr: number) {
  const zeilen = csv.trim().split(/\r?\n/);
  const kopf = zeilen[0]!.split(',');
  const idx = (n: string) => kopf.indexOf(n);
  const stunden = (Date.UTC(jahr + 1, 0, 1) - Date.UTC(jahr, 0, 1)) / 3_600_000;
  const t = new Array<number | null>(stunden).fill(null);
  const rr = new Array<number | null>(stunden).fill(null);
  const ffx = new Array<number | null>(stunden).fill(null);
  const sh = new Array<number | null>(stunden).fill(null);
  const rf = new Array<number | null>(stunden).fill(null);
  const so = new Array<number | null>(stunden).fill(null);
  const num = (s: string | undefined) => (s === undefined || s === '' ? null : Number(s));
  for (const z of zeilen.slice(1)) {
    const c = z.split(',');
    const h = Math.round((Date.parse(c[0]!) - Date.UTC(jahr, 0, 1)) / 3_600_000);
    if (h < 0 || h >= stunden) continue;
    t[h] = num(c[idx('tl')]);
    rr[h] = num(c[idx('rr')]);
    ffx[h] = num(c[idx('ffx')]);
    sh[h] = num(c[idx('sh')]);
    rf[h] = num(c[idx('rf')]);
    so[h] = num(c[idx('so_h')]);
  }
  let fehlend = 0;
  const fuellen = (a: (number | null)[], ersatz: number | 'interp') => {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== null && Number.isFinite(a[i])) continue;
      fehlend++;
      if (ersatz !== 'interp') {
        a[i] = ersatz;
        continue;
      }
      let l = i - 1;
      while (l >= 0 && a[l] === null) l--;
      let r = i + 1;
      while (r < a.length && a[r] === null) r++;
      const lv = l >= 0 ? a[l]! : r < a.length ? a[r]! : 0;
      const rv = r < a.length ? a[r]! : lv;
      a[i] = l >= 0 && r < a.length ? lv + ((rv - lv) * (i - l)) / (r - l) : lv;
    }
    return a as number[];
  };
  const tt = fuellen(t, 'interp');
  const rrr = fuellen(rr, 0);
  const fx = fuellen(ffx, 'interp');
  const s = fuellen(sh, 'interp');
  const f = fuellen(rf, 'interp');
  const sn = fuellen(so, 0);
  return {
    fehlendAnteil: fehlend / (stunden * 6),
    // skaliert und gerundet: t,rr,ffx in Zehnteln; sh cm; rf %; Sonne in Zehntel-Stunden
    t: tt.map((v) => Math.round(v * 10)),
    rr: rrr.map((v) => Math.round(Math.max(0, v) * 10)),
    ffx: fx.map((v) => Math.round(Math.max(0, v) * 10)),
    sh: s.map((v) => Math.round(Math.max(0, v))),
    rf: f.map((v) => Math.round(Math.min(100, Math.max(0, v)))),
    so: sn.map((v) => Math.round(Math.max(0, v) * 10)),
  };
}

async function main() {
  console.log('Wetterdaten GeoSphere Austria (klima-v2-1h)');
  for (const jahr of JAHRE) {
    const regionen = {} as WetterJahr['regionen'];
    for (const [region, st] of Object.entries(REGIONEN_STATION) as [KlimaRegion, (typeof REGIONEN_STATION)[KlimaRegion]][]) {
      const datei = resolve(RAW, `wetter/${st.id}-${jahr}.csv`);
      if (!existsSync(datei)) {
        download(url(st.id, jahr), datei);
        await new Promise((r) => setTimeout(r, 1500)); // API schonen
      }
      const p = parse(readFileSync(datei, 'utf8'), jahr);
      if (p.fehlendAnteil > 0.05) console.warn(`  ${st.name} ${jahr}: ${(p.fehlendAnteil * 100).toFixed(1)} % fehlend`);
      const { fehlendAnteil, ...werte } = p;
      regionen[region] = { station: st.name, fehlendAnteil: Math.round(fehlendAnteil * 1000) / 1000, ...werte };
    }
    const out: WetterJahr = {
      jahr,
      quelle: 'GeoSphere Austria, Data Hub klima-v2-1h (CC BY 4.0)',
      skala: { t: 0.1, rr: 0.1, ffx: 0.1, sh: 1, rf: 1, so: 0.1 },
      regionen,
    };
    writeJson(resolve(PUBLIC_DATA, `wetter/hist-${jahr}.json`), out);
  }
}

await main();
