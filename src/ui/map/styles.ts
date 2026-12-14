// Kartenstile: basemap.at (Vektor, online), OSM (Raster, Fallback) und ein eigener Offline-Stil
// aus den Pipeline-Daten (Landesgrenze, Bezirke, Einsatzgebiete).
import type { StyleSpecification } from 'maplibre-gl';
import type { Kartenhintergrund } from '../../store/db';

const BASEMAP_ROOT = 'https://mapsneu.wien.gv.at/basemapv/bmapv/3857/';
const BASEMAP_STYLE = `${BASEMAP_ROOT}resources/styles/root.json`;
const LOCAL_GLYPHS = new URL(`${import.meta.env.BASE_URL}fonts/{fontstack}/{range}.pbf`, location.href).href.replace(
  /%7B(fontstack|range)%7D/g,
  '{$1}',
);

export const ATTRIBUTION_DATEN =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap-Mitwirkende</a> (ODbL) · Gemeinden/Einwohner: <a href="https://www.statistik.at" target="_blank">Statistik Austria</a> (CC BY 4.0)';

/** Schrift für eigene Beschriftungen – muss im Glyphen-Server des aktiven Stils vorhanden sein. */
export function overlayFont(k: Kartenhintergrund, fett = false): string[] {
  if (k === 'basemap') return [fett ? 'Arial Bold' : 'Arial Regular'];
  return [fett ? 'Noto Sans Bold' : 'Noto Sans Regular'];
}

async function basemapStyle(): Promise<StyleSpecification> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(BASEMAP_STYLE, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`basemap.at Stil: HTTP ${r.status}`);
    const s = (await r.json()) as StyleSpecification;
    const abs = (u: string) => new URL(u, BASEMAP_STYLE).href.replace(/%7B(\w+)%7D/g, '{$1}');
    s.glyphs = abs(s.glyphs!);
    if (typeof s.sprite === 'string') s.sprite = abs(s.sprite);
    // Esri-VectorTileServer liefert kein TileJSON → Kachel-URL direkt angeben
    for (const src of Object.values(s.sources)) {
      if (src.type === 'vector') {
        delete (src as { url?: string }).url;
        (src as { tiles?: string[] }).tiles = [`${BASEMAP_ROOT}tile/{z}/{y}/{x}.pbf`];
        (src as { attribution?: string }).attribution =
          'Grundkarte: <a href="https://basemap.at" target="_blank">basemap.at</a> (CC BY 4.0)';
      }
    }
    return s;
  } finally {
    clearTimeout(t);
  }
}

function osmStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: LOCAL_GLYPHS,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Kacheln © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      },
    },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  };
}

export function offlineStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: LOCAL_GLYPHS,
    sources: {},
    layers: [{ id: 'hintergrund', type: 'background', paint: { 'background-color': '#dfe3e6' } }],
  };
}

export async function ladeStil(k: Kartenhintergrund): Promise<StyleSpecification> {
  if (k === 'basemap') return basemapStyle();
  if (k === 'osm') return osmStyle();
  return offlineStyle();
}
