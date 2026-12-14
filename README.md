# Einsatzleiter OÖ

Mobile Feuerwehr-Einsatzsimulation für Oberösterreich als PWA: installierbar, offline-fähig, mit Deutsch und österreichischen Feuerwehr-Begriffen.

> Spiel mit **fiktiven** Einsätzen. Es werden keine realen Einsätze oder Adressen dargestellt. Einsatzgebiete werden aus den Standorten abgeleitet und sind **keine** offiziellen Pflichtbereiche.

## Stand

| Meilenstein | Inhalt | Status |
|---|---|---|
| 1 | Karte, Standorte, Feuerwehr-Auswahl, Einsatzgebiet | ✅ |
| 2 | Zeit- und Wetter-Engine, Einsatzgenerator, Headless-Jahressimulation | – |
| 3 | Einsatzablauf mit Fahrzeugen und Routing | – |
| 4 | Nachalarmierung, Nachbarfeuerwehren, Mannschaftsverfügbarkeit | – |
| 5 | Einsatzbericht, Speicherstand, Polish, Meta-Ebene | – |

## Entwicklung

```bash
npm install
npm run dev          # Entwicklungsserver
npm test             # Unit- und Pipeline-Tests (Vitest)
npm run build        # Typecheck + Production-Build inkl. Service Worker
npm run e2e          # Playwright-Durchlauf 390x844 (benötigt vorher npm run build)
```

## Datenpipeline (einmalig, Ergebnisse liegen in `public/data/`)

```bash
npm run data:all     # = data:stations, data:boundaries, data:areas, data:report
```

Benötigt `osmium-tool`, `curl` und `unzip`. Die Pipeline schreibt einen Bericht nach [`docs/daten-bericht.md`](docs/daten-bericht.md) mit Anzahlen, Lücken und Schätzungen.

| Datei | Inhalt |
|---|---|
| `public/data/stations.json` | Feuerwehr-Wachen (OSM), bereinigt, mit Typ FF/BF/BtF und Datenhinweisen |
| `public/data/areas.geojson` | Einsatzgebiete (Voronoi je Gemeinde), Fläche, Einwohner, Nachbarn |
| `public/data/gemeinden.json` | Gemeinden mit Einwohnern (1.1.2026) |
| `public/data/bezirke.geojson`, `ooe.geojson` | Bezirks- und Landesgrenze |

Alles, was nicht direkt aus einer Quelle stammt, ist in Daten und UI als **geschätzt** bzw. **angenommen** gekennzeichnet.

## Architektur

- `src/engine/`: reine Logik ohne DOM (eigenes `tsconfig.engine.json` erzwingt das), deterministisch und testbar
- `src/ui/`: Preact + Signals, MapLibre GL JS, Bottom-Sheet für die Daumenbedienung
- `src/store/`: IndexedDB (idb)
- `scripts/`: Datenpipeline (Node/tsx)

## Lizenzen der Daten

- Feuerwehr-Standorte, Gebäude: © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Abgeleitete Daten in `public/data/stations.json` und `areas.geojson` stehen ebenfalls unter ODbL.
- Gemeinde- und Bezirksgrenzen, Einwohner: Statistik Austria, CC BY 4.0
- Grundkarte: [basemap.at](https://basemap.at), CC BY 4.0. Kacheln werden nur beim Ansehen gecacht; der Dienst erlaubt keinen Vorab-Export.
- Schrift Noto Sans (Glyphen): SIL Open Font License
