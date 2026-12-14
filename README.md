# Einsatzleiter OÖ

Mobile Feuerwehr-Einsatzsimulation für Oberösterreich als PWA: installierbar, offline-fähig, mit Deutsch und österreichischen Feuerwehr-Begriffen.

> Spiel mit **fiktiven** Einsätzen. Es werden keine realen Einsätze oder Adressen dargestellt. Einsatzgebiete werden aus den Standorten abgeleitet und sind **keine** offiziellen Pflichtbereiche.

## Stand

| Meilenstein | Inhalt | Status |
|---|---|---|
| 1 | Karte, Standorte, Feuerwehr-Auswahl, Einsatzgebiet | ✅ |
| 2 | Zeit- und Wetter-Engine, Einsatzgenerator, Headless-Jahressimulation | ✅ |
| 3 | Einsatzablauf mit Fahrzeugen und Routing | ✅ |
| 4 | Nachalarmierung, Nachbarfeuerwehren, Mannschaftsverfügbarkeit | – |
| 5 | Einsatzbericht, Speicherstand, Polish, Meta-Ebene | – |

## Entwicklung

```bash
npm install
npm run dev          # Entwicklungsserver
npm test             # Unit- und Pipeline-Tests (Vitest)
npm run build        # Typecheck + Production-Build inkl. Service Worker
npm run e2e          # Playwright-Durchläufe M1–M3 auf 390x844 (benötigt vorher npm run build)
npm run sim:jahr     # Headless: ganz OÖ, Wetterjahre 2015–2025 + 10 Generatorjahre → docs/sim-jahr.md (~10 min)
```

## Realismus-Engine (M2)

- Einsätze entstehen als inhomogener Poisson-Prozess je Einsatzgebiet, Stichwort und Stunde:
  `λ = r · Exposition · Tageszeit · Wochentag · Saison · Ferien · Wetter · Unwetterzelle`.
  Durch das Wetter ist das ein doppelt-stochastischer Cox-Prozess.
- Zufall ist **zählerbasiert**, also eine Funktion von Seed, Gebiet, Stichwort und Stunde. Damit gilt:
  - Ergebnisse sind reproduzierbar.
  - Sie hängen nicht von der Schrittweite ab.
  - „Bis zum nächsten Einsatz“ und die Nachsimulation sind schnelle Scans.
- Wetter: Generator (Block-Bootstrap aus echten Stundenwerten von GeoSphere Austria 2015–2025), Historisch (echtes Jahr) oder Live (Open-Meteo).
- Quellen, Zahlen und Annahmen: [`docs/kalibrierung.md`](docs/kalibrierung.md). Herleitung der Parameter: [`docs/modell-herleitung.md`](docs/modell-herleitung.md). Plausibilitätsbericht: [`docs/sim-jahr.md`](docs/sim-jahr.md).

## Einsatzablauf (M3)

- Ablauf: Alarm → Ausrücken (Fahrzeugwahl, Vorschlag) → Anfahrt auf echtem OSM-Straßennetz (A* im Web Worker) → Erkundung → Maßnahmen → Einsatzende → Rückfahrt und Wiederherstellung der Einsatzbereitschaft → Einsatzbericht mit Note.
- Die tatsächliche Lage ist verdeckt und kann von der Meldung abweichen (z. B. BMA ohne Brand, mehr Verletzte, Brandausbreitung). Sie wird erst durch die Erkundung schrittweise sichtbar.
- Fahrzeugen werden Aufgaben zugewiesen: Menschenrettung, Brandbekämpfung, Wasserversorgung, Absicherung, technische Hilfe, Pumparbeiten, Aufräumen. Fehlen Fähigkeiten (z. B. Seilwinde, hydraulisches Rettungsgerät, Wasser), bietet das Spiel die Nachalarmierung der nächstgelegenen geeigneten Feuerwehr an.
- Fahrzeugtypen nach Oö. Alarm- und Pflichtbereichsverordnung (APV 2026) und LFV-Richtlinien. Fuhrpark je Feuerwehr: echte Fahrzeuge aus [`data/fleets.json`](data/fleets.json) (von dir pflegbar), sonst **„Fuhrpark geschätzt“** aus der Pflichtbereichsklasse. Herleitung: [`docs/fuhrpark-bericht.md`](docs/fuhrpark-bericht.md).
- Spielwerte (Löschleistung, Zeiten je Aufgabe) stehen gesammelt in `WERTE` in `src/engine/operation/einsatz.ts`. Sie sind Spielbalance und als geschätzt zu verstehen.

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
| `public/data/area-features.json` | Gebietsmerkmale (Straßen-km, Industrie, Wald, BMA-Objekte, Klimaregion) aus OSM |
| `public/data/wetter/hist-<jahr>.json` | Stundenwetter 2015–2025 je Klimaregion (GeoSphere Austria) |
| `public/data/modell.json` | kalibrierte Modellparameter (`npm run data:calibrate`) |
| `public/data/strassen.bin` | Straßengraph OÖ für das Routing (`npm run data:graph`) |
| `public/data/fuhrpark.json` | Fuhrpark je Feuerwehr, echt oder geschätzt (`npm run data:fleets`) |

Alles, was nicht direkt aus einer Quelle stammt, ist in Daten und UI als **geschätzt** bzw. **angenommen** gekennzeichnet.

## Architektur

- `src/engine/`: reine Logik ohne DOM (eigenes `tsconfig.engine.json` erzwingt das), deterministisch und testbar
- `src/ui/`: Preact + Signals, MapLibre GL JS, Bottom-Sheet für die Daumenbedienung
- `src/store/`: IndexedDB (idb)
- `scripts/`: Datenpipeline (Node/tsx)

## Lizenzen der Daten

- Feuerwehr-Standorte, Gebäude: © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Abgeleitete Daten in `public/data/stations.json`, `areas.geojson` und `strassen.bin` stehen ebenfalls unter ODbL.
- Gemeinde- und Bezirksgrenzen, Einwohner: Statistik Austria, CC BY 4.0
- Grundkarte: [basemap.at](https://basemap.at), CC BY 4.0. Kacheln werden nur beim Ansehen gecacht; der Dienst erlaubt keinen Vorab-Export.
- Schrift Noto Sans (Glyphen): SIL Open Font License
- Wetterhistorie: GeoSphere Austria, Data Hub (klima-v2-1h), CC BY 4.0. Live-Wetter: Open-Meteo, CC BY 4.0.
- Einsatzstatistik zur Kalibrierung: OÖ Landes-Feuerwehrverband (Jahresbilanzen), Statistik Austria (Straßenverkehrsunfälle).
- Gebäudebestand für die Pflichtbereichsklassen: Statistik Austria, Gebäude- und Wohnungsregister (OGD), CC BY 4.0. Rechtsgrundlage: Oö. APV 2026 (RIS).
