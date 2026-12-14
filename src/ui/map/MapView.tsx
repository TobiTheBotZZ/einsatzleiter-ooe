import { effect } from '@preact/signals';
import {
  AttributionControl,
  GeolocateControl,
  LngLatBounds,
  Map as MLMap,
  Marker,
  type GeoJSONSource,
  type MapGeoJSONFeature,
  type MapMouseEvent,
  type Point,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 lädt seinen Worker relativ zur eigenen Moduldatei – nach dem Bündeln existiert die nicht
// mehr, daher Worker als Asset mitliefern und die URL explizit setzen.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'preact/hooks';
import { ladeBezirke, ladeLand } from '../../data/load';
import type { Kartenhintergrund } from '../../store/db';
import {
  ausgewaehltId,
  gebietById,
  gebiete,
  heimId,
  karte,
  kartenMitte,
  sheet,
  stationen,
  zeigeHinweis,
} from '../state';
import { ATTRIBUTION_DATEN, ladeStil, offlineStyle, overlayFont } from './styles';
import type { Ereignis } from '../../engine/incidents/generator';
import { bboxOfMultiPolygon, pointInMultiPolygon, type MultiPolygon } from '../../engine/geo/geo';
import { strKey, uniform } from '../../engine/rng';
import { STUNDE_MS } from '../../engine/time/calendar';
import { debugAn, einsatzModell, simulation, spielzeit } from '../spiel';
import { fahrzeugPosition, fahrzeuge as fahrzeugeSig, npcPositionen } from '../einsatzleitung';

const OOE_BOUNDS: [[number, number], [number, number]] = [[12.75, 47.45], [14.99, 48.78]];
const FARBE = { FF: '#c62828', BF: '#6a1b9a', BtF: '#ef6c00', unbekannt: '#546e7a' } as const;

setWorkerUrl(new URL(workerUrl, location.href).href);

let mapRef: MLMap | null = null;
let statischeDaten: { land?: GeoJSON.FeatureCollection; bezirke?: GeoJSON.FeatureCollection } = {};

/** Sichtbarer Kartenbereich über dem Bottom-Sheet (für flyTo-Padding). */
function sheetPadding(): number {
  const h = window.innerHeight;
  return sheet.value === 'peek' ? 150 : sheet.value === 'half' ? Math.round(h * 0.48) : Math.round(h * 0.6);
}

export function fliegeZuStation(id: string, zoom = 11.5) {
  const s = stationen.value.find((x) => x.id === id);
  if (!mapRef || !s) return;
  mapRef.flyTo({
    center: [s.lon, s.lat],
    zoom: Math.max(zoom, mapRef.getZoom()),
    padding: { top: 70, bottom: sheetPadding(), left: 20, right: 20 },
    duration: 900,
  });
}

let wartendesGebiet: string | null = null;

export function zeigeGebiet(id: string) {
  const g = gebietById.value.get(id);
  if (!mapRef || !g) {
    wartendesGebiet = id;
    return;
  }
  const ids = [id, ...g.properties.nachbarn];
  let b: LngLatBounds | null = null;
  for (const i of ids.slice(0, 1)) {
    const f = gebietById.value.get(i);
    for (const poly of f?.geometry.coordinates ?? [])
      for (const [x, y] of poly[0] ?? []) b = b ? b.extend([x!, y!]) : new LngLatBounds([x!, y!], [x!, y!]);
  }
  if (b) mapRef.fitBounds(b, { padding: { top: 80, bottom: sheetPadding() + 10, left: 30, right: 30 }, duration: 900, maxZoom: 14 });
}

/** Einsatzort: deterministischer Zufallspunkt im Gebiet (ab M3 auf Straße/Gebäude) – keine echten Adressen */
export function ereignisOrt(e: Ereignis): [number, number] | undefined {
  const g = gebietById.value.get(e.gebietId);
  if (!g) return undefined;
  const mp = g.geometry.coordinates as unknown as MultiPolygon;
  const [x0, y0, x1, y1] = bboxOfMultiPolygon(mp);
  const k = strKey(e.id);
  for (let i = 0; i < 200; i++) {
    const p: [number, number] = [x0 + uniform(k, i, 1) * (x1 - x0), y0 + uniform(k, i, 2) * (y1 - y0)];
    if (pointInMultiPolygon(p, mp)) return p;
  }
  return undefined;
}

let einsatzMarker: Marker | null = null;
/** Einsatzmarker auf den tatsächlichen (auf die Straße eingerasteten) Einsatzort setzen */
export function markiereEinsatzort(p: [number, number]) {
  einsatzMarker?.setLngLat(p);
}
export function fliegeZuEreignis(e: Ereignis) {
  const laufend = simulation()?.z.einsaetze.find((x) => x.id === e.id);
  const p = laufend?.ort ?? ereignisOrt(e);
  if (!mapRef || !p) return;
  einsatzMarker?.remove();
  const el = document.createElement('div');
  el.className = 'einsatz-marker';
  el.setAttribute('aria-label', 'Einsatzort');
  einsatzMarker = new Marker({ element: el }).setLngLat(p).addTo(mapRef);
  mapRef.flyTo({ center: p, zoom: Math.max(12, mapRef.getZoom()), padding: { top: 80, bottom: sheetPadding(), left: 20, right: 20 }, duration: 900 });
}

/** Debug: Σλ je Gebiet als Feature-State (Farbkarte) */
let letzteDebugStunde = -1;
function debugKarteAktualisieren(map: MLMap) {
  const s = simulation();
  const m = einsatzModell();
  if (!map.getSource('gebiete')) return;
  if (!debugAn.value || !s || !m) {
    if (map.getLayer('debug-lambda')) map.setLayoutProperty('debug-lambda', 'visibility', 'none');
    letzteDebugStunde = -1;
    return;
  }
  const h = Math.floor(spielzeit.value / STUNDE_MS);
  if (map.getLayer('debug-lambda')) map.setLayoutProperty('debug-lambda', 'visibility', 'visible');
  if (h === letzteDebugStunde) return;
  letzteDebugStunde = h;
  for (const g of m.gebiete) {
    let sum = 0;
    for (let k = 0; k < m.stichworte.length; k++) sum += m.detail(s.z.seed, k, g, h, s.quelle).lambda;
    map.setFeatureState({ source: 'gebiete', id: g.id }, { lambda: sum * 24 });
  }
}

/** Fahrzeuge und Routen der laufenden Einsätze (Positionen zur Spielzeit) */
let letzteFzAktualisierung = 0;
let letzteAnzahlFz = -1;
function fahrzeugeAktualisieren(map: MLMap, erzwingen = false) {
  const jetzt = performance.now();
  if (!erzwingen && jetzt - letzteFzAktualisierung < 250) return;
  letzteFzAktualisierung = jetzt;
  const z = simulation()?.z;
  const fzSrc = map.getSource('fahrzeuge') as GeoJSONSource | undefined;
  const rtSrc = map.getSource('routen') as GeoJSONSource | undefined;
  if (!z || !fzSrc || !rtSrc) return;
  const t = z.spielzeit;
  const unterwegs = Object.values(z.fahrzeuge).filter((f) => f.status !== 'bereit' && f.einsatzId);
  const npc = npcPositionen(z, t);
  // Nichts unterwegs und Karte schon leer → kein setData (sonst lädt MapLibre die Quellen ständig neu)
  if (unterwegs.length + npc.length === 0 && letzteAnzahlFz === 0 && !erzwingen) return;
  letzteAnzahlFz = unterwegs.length + npc.length;
  // Fahrzeuge am selben Ort (≈10 m) zu einem Punkt zusammenfassen, sonst überlagern sich die Beschriftungen
  const gruppen = new Map<string, { p: [number, number]; namen: string[]; eigen: boolean }>();
  for (const f of unterwegs) {
    const p = fahrzeugPosition(z, f, t);
    if (!p) continue;
    const key = `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
    const g = gruppen.get(key) ?? { p: [p[0], p[1]], namen: [], eigen: false };
    g.namen.push(f.name.replace(/ .*$/, ''));
    g.eigen ||= f.eigen;
    gruppen.set(key, g);
  }
  const npcLabel = new Map<(typeof npc)[number], string>();
  for (const n of npc) {
    const name = n.art === 'rettung' ? 'RTW' : 'Polizei';
    const g = gruppen.get(`${n.p[0].toFixed(4)},${n.p[1].toFixed(4)}`);
    if (g) g.namen.push(name);
    else npcLabel.set(n, name);
  }
  fzSrc.setData({
    type: 'FeatureCollection',
    features: [
      ...[...gruppen.values()].map((g) => ({
        type: 'Feature' as const,
        properties: { name: g.namen.length <= 3 ? g.namen.join(' · ') : `${g.namen.slice(0, 2).join(' · ')} +${g.namen.length - 2}`, eigen: g.eigen ? 1 : 0, art: 'ff' },
        geometry: { type: 'Point' as const, coordinates: g.p },
      })),
      // Rettung/Polizei: Punkt leicht versetzt; steht schon ein Feuerwehrfahrzeug dort, wandert die Beschriftung in dessen Label
      ...npc.map((n) => ({
        type: 'Feature' as const,
        properties: { name: npcLabel.get(n) ?? '', eigen: 0, art: n.art },
        geometry: { type: 'Point' as const, coordinates: [n.p[0] + (n.art === 'rettung' ? 0.0006 : -0.0006), n.p[1] - 0.0003] },
      })),
    ],
  });
  rtSrc.setData({
    type: 'FeatureCollection',
    features: unterwegs
      .filter((f) => (f.status === 'anfahrt' || f.status === 'ausrueckend') && z.routen[f.id])
      .map((f) => ({ type: 'Feature' as const, properties: { eigen: f.eigen ? 1 : 0 }, geometry: { type: 'LineString' as const, coordinates: z.routen[f.id]!.geo } })),
  });
}

function stationenGeoJson(): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: stationen.value.map((s) => ({
      type: 'Feature',
      id: s.id,
      properties: { id: s.id, name: s.name, typ: s.typ },
      geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
    })),
  };
}

function overlaysHinzufuegen(map: MLMap, k: Kartenhintergrund) {
  const font = overlayFont(k);
  const fontB = overlayFont(k, true);
  const offline = k === 'offline';
  const leer: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

  map.addSource('land', { type: 'geojson', data: statischeDaten.land ?? leer });
  map.addSource('bezirke', { type: 'geojson', data: statischeDaten.bezirke ?? leer });
  map.addSource('gebiete', { type: 'geojson', data: gebiete.value ?? leer, promoteId: 'stationId' });
  map.addSource('stationen', {
    type: 'geojson',
    data: stationenGeoJson(),
    cluster: true,
    clusterMaxZoom: 9,
    clusterRadius: 38,
  });

  map.addSource('fahrzeuge', { type: 'geojson', data: leer });
  map.addSource('routen', { type: 'geojson', data: leer });
  if (offline) {
    map.addLayer({ id: 'land-fill', type: 'fill', source: 'land', paint: { 'fill-color': '#f3f1ea' } });
  }
  map.addLayer({
    id: 'gebiete-hit',
    type: 'fill',
    source: 'gebiete',
    paint: { 'fill-color': '#000', 'fill-opacity': 0 },
  });
  map.addLayer({
    id: 'debug-lambda',
    type: 'fill',
    source: 'gebiete',
    layout: { visibility: 'none' },
    paint: {
      // erwartete Ereignisse pro Tag (bei aktuellem Wetter/Uhrzeit hochgerechnet)
      'fill-color': ['interpolate', ['linear'], ['coalesce', ['feature-state', 'lambda'], 0], 0, '#2c7bb6', 0.05, '#abd9e9', 0.15, '#ffffbf', 0.4, '#fdae61', 1.5, '#d7191c'],
      'fill-opacity': 0.55,
    },
  });
  map.addLayer({
    id: 'gebiet-nachbarn',
    type: 'fill',
    source: 'gebiete',
    filter: ['in', ['get', 'stationId'], ['literal', []]],
    paint: { 'fill-color': '#f9a825', 'fill-opacity': 0.18 },
  });
  map.addLayer({
    id: 'gebiet-heim',
    type: 'fill',
    source: 'gebiete',
    filter: ['==', ['get', 'stationId'], ''],
    paint: { 'fill-color': '#d32f2f', 'fill-opacity': 0.2 },
  });
  map.addLayer({
    id: 'gebiete-linie',
    type: 'line',
    source: 'gebiete',
    minzoom: offline ? 7 : 8.5,
    paint: { 'line-color': '#37474f', 'line-opacity': offline ? 0.45 : 0.4, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 1.2] },
  });
  map.addLayer({
    id: 'bezirke-linie',
    type: 'line',
    source: 'bezirke',
    paint: { 'line-color': '#263238', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 12, 2] },
  });
  map.addLayer({
    id: 'land-linie',
    type: 'line',
    source: 'land',
    paint: { 'line-color': '#b71c1c', 'line-opacity': 0.7, 'line-width': 2 },
  });
  map.addLayer({
    id: 'gebiet-heim-linie',
    type: 'line',
    source: 'gebiete',
    filter: ['==', ['get', 'stationId'], ''],
    paint: { 'line-color': '#b71c1c', 'line-width': 3 },
  });
  map.addLayer({
    id: 'gebiet-auswahl-linie',
    type: 'line',
    source: 'gebiete',
    filter: ['==', ['get', 'stationId'], ''],
    paint: { 'line-color': '#1a237e', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
  });

  map.addLayer({
    id: 'cluster',
    type: 'circle',
    source: 'stationen',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#c62828',
      'circle-opacity': 0.85,
      'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 40, 22],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'cluster-zahl',
    type: 'symbol',
    source: 'stationen',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': fontB, 'text-size': 12, 'text-allow-overlap': true },
    paint: { 'text-color': '#fff' },
  });
  map.addLayer({
    id: 'station-ring',
    type: 'circle',
    source: 'stationen',
    filter: ['in', ['get', 'id'], ['literal', []]],
    paint: { 'circle-radius': 14, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#1a237e', 'circle-stroke-width': 3 },
  });
  map.addLayer({
    id: 'station',
    type: 'circle',
    source: 'stationen',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['match', ['get', 'typ'], 'BF', FARBE.BF, 'BtF', FARBE.BtF, 'FF', FARBE.FF, FARBE.unbekannt],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5, 13, 8],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'station-name',
    type: 'symbol',
    source: 'stationen',
    filter: ['!', ['has', 'point_count']],
    minzoom: 10.5,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': font,
      'text-size': 12,
      'text-offset': [0, 1.1],
      'text-anchor': 'top',
      'text-max-width': 9,
    },
    paint: { 'text-color': '#1b1b1b', 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
  });
  map.addLayer({
    id: 'routen-linie',
    type: 'line',
    source: 'routen',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['case', ['==', ['get', 'eigen'], 1], '#d50000', '#5c6bc0'], 'line-width': 3.5, 'line-opacity': 0.75, 'line-dasharray': [1.5, 1] },
  });
  map.addLayer({
    id: 'fahrzeug-punkt',
    type: 'circle',
    source: 'fahrzeuge',
    paint: {
      'circle-radius': 7,
      'circle-color': ['match', ['get', 'art'], 'rettung', '#f9a825', 'polizei', '#1565c0', ['case', ['==', ['get', 'eigen'], 1], '#d50000', '#3949ab']],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 2.5,
    },
  });
  map.addLayer({
    id: 'fahrzeug-name',
    type: 'symbol',
    source: 'fahrzeuge',
    layout: { 'text-field': ['get', 'name'], 'text-font': fontB, 'text-size': 11, 'text-offset': [0, -1.3], 'text-allow-overlap': true },
    paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.8 },
  });
  hervorhebungAktualisieren(map);
  fahrzeugeAktualisieren(map, true);
}

function hervorhebungAktualisieren(map: MLMap) {
  if (!map.getLayer('gebiet-heim')) return;
  const heim = heimId.value ?? '';
  const aus = ausgewaehltId.value ?? '';
  const fokus = aus || heim;
  const nb = fokus ? (gebietById.value.get(fokus)?.properties.nachbarn ?? []) : [];
  map.setFilter('gebiet-heim', ['==', ['get', 'stationId'], heim]);
  map.setFilter('gebiet-heim-linie', ['==', ['get', 'stationId'], heim]);
  map.setFilter('gebiet-auswahl-linie', ['==', ['get', 'stationId'], aus && aus !== heim ? aus : '']);
  map.setFilter('gebiet-nachbarn', ['in', ['get', 'stationId'], ['literal', nb]]);
  map.setFilter('station-ring', ['in', ['get', 'id'], ['literal', [heim, aus].filter(Boolean)]]);
}

function naechsteStation(map: MLMap, p: Point): MapGeoJSONFeature | undefined {
  const r = 16; // großzügige Trefferfläche für Daumenbedienung
  const feats = map.queryRenderedFeatures(
    [
      [p.x - r, p.y - r],
      [p.x + r, p.y + r],
    ],
    { layers: ['station', 'cluster'] },
  );
  let best: MapGeoJSONFeature | undefined;
  let bd = Infinity;
  for (const f of feats) {
    const c = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    const q = map.project(c);
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}

export function MapView() {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = new MLMap({
      container: el.current!,
      style: offlineStyle(),
      bounds: OOE_BOUNDS,
      fitBoundsOptions: { padding: { top: 64, bottom: sheetPadding() + 8, left: 8, right: 8 } },
      // großzügig: im Hochformat braucht die Gesamtansicht OÖ viel Platz nach Norden/Süden
      maxBounds: [[9.5, 45.0], [18.5, 51.5]],
      minZoom: 6.5,
      maxZoom: 18,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new AttributionControl({ compact: true, customAttribution: ATTRIBUTION_DATEN }), 'top-right');
    map.addControl(
      new GeolocateControl({ positionOptions: { enableHighAccuracy: false }, fitBoundsOptions: { maxZoom: 12 } }),
      'top-right',
    );
    mapRef = map;
    (window as unknown as { __map?: MLMap }).__map = map; // für E2E-Tests
    // Kompakte Quellenangabe startet sonst aufgeklappt und verdeckt am Handy die halbe Karte.
    map.once('load', () =>
      el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'),
    );
    if (wartendesGebiet) {
      zeigeGebiet(wartendesGebiet);
      wartendesGebiet = null;
    }

    let aktuellerStil: Kartenhintergrund = 'offline';
    map.on('style.load', () => overlaysHinzufuegen(map, aktuellerStil));

    async function stilSetzen(k: Kartenhintergrund) {
      try {
        const s = await ladeStil(k);
        aktuellerStil = k;
        map.setStyle(s);
      } catch (e) {
        console.warn('Kartenstil nicht ladbar', e);
        if (k !== 'offline') {
          zeigeHinweis('Grundkarte nicht erreichbar – eigene Offline-Karte aktiv.');
          aktuellerStil = 'offline';
          map.setStyle(offlineStyle());
        }
      }
    }

    void Promise.all([ladeLand(), ladeBezirke()]).then(([land, bezirke]) => {
      statischeDaten = { land, bezirke };
      (map.getSource('land') as GeoJSONSource | undefined)?.setData(land);
      (map.getSource('bezirke') as GeoJSONSource | undefined)?.setData(bezirke);
    });

    const stopStil = effect(() => {
      void stilSetzen(karte.value);
    });
    // Daten nachreichen, sobald sie eintreffen. Nicht isStyleLoaded() prüfen: das ist auch während
    // des Kachelladens false. Fehlen die Quellen noch, übernimmt sie 'style.load' (overlaysHinzufuegen).
    const stopDaten = effect(() => {
      void stationen.value;
      const g = gebiete.value;
      (map.getSource('stationen') as GeoJSONSource | undefined)?.setData(stationenGeoJson());
      if (g) (map.getSource('gebiete') as GeoJSONSource | undefined)?.setData(g);
    });
    const stopDebug = effect(() => {
      void debugAn.value;
      void spielzeit.value;
      if (map.isStyleLoaded() || map.getSource('gebiete')) debugKarteAktualisieren(map);
    });
    map.on('style.load', () => {
      letzteDebugStunde = -1;
    });
    const stopFz = effect(() => {
      void spielzeit.value;
      void fahrzeugeSig.value;
      fahrzeugeAktualisieren(map);
    });
    const stopHl = effect(() => {
      void heimId.value;
      void ausgewaehltId.value;
      void gebietById.value;
      hervorhebungAktualisieren(map);
    });

    map.on('click', async (e: MapMouseEvent) => {
      const f = naechsteStation(map, e.point);
      if (f?.layer.id === 'cluster') {
        const src = map.getSource('stationen') as GeoJSONSource;
        const z = await src.getClusterExpansionZoom(f.properties.cluster_id as number);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.3 });
        return;
      }
      if (f) {
        ausgewaehltId.value = String(f.properties.id);
        if (sheet.value === 'peek') sheet.value = 'half';
        return;
      }
      // Tipp ins Gebiet → zuständige Wache
      const g = map.queryRenderedFeatures(e.point, { layers: ['gebiete-hit'] })[0];
      if (g) {
        ausgewaehltId.value = String(g.properties.stationId);
        if (sheet.value === 'peek') sheet.value = 'half';
      }
    });
    map.on('moveend', () => {
      const c = map.getCenter();
      kartenMitte.value = [c.lng, c.lat];
    });
    map.on('mousemove', (e: MapMouseEvent) => {
      map.getCanvas().style.cursor = naechsteStation(map, e.point) ? 'pointer' : '';
    });

    return () => {
      stopStil();
      stopDaten();
      stopHl();
      stopDebug();
      stopFz();
      map.remove();
      mapRef = null;
    };
  }, []);

  return <div ref={el} class="karte" data-testid="karte" />;
}
