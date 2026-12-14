# Modell-Herleitung (automatisch erzeugt)

Erzeugt von `scripts/calibrate.ts` am 2026-12-14 15:54 UTC. Quellen: [kalibrierung.md](kalibrierung.md).

## Straßengewichte (VU-Exposition je OSM-km, Bundesstraße = 1)

Anteil Unfälle mit Personenschaden nach Straßenart (Statistik Austria 2025, Tab. 10, Österreich) ÷ OSM-km in OÖ (Autobahn 783 km inkl. Richtungsfahrbahnen, B 1630, L 2298, sonstige 23848). Annahme: OÖ-Verteilung wie Österreich; OSM primary≈B, secondary≈L.

| Klasse | Gewicht |
|---|---:|
| autobahn | 0.365 |
| schnellstrasse | 1.146 |
| bundesstrasse | 1 |
| landesstrasse | 0.485 |
| gemeindestrasse | 0.113 |
| ortsstrasse | 0.113 |

## Verkehrsunfälle: Wetter und Licht (relative Risiken)

Relatives Risiko = Unfallanteil unter Bedingung (Statistik Austria 2025 Tab. 13) ÷ verkehrsgewichteter Zeitanteil der Bedingung 2025 (GeoSphere, 3 Stationen, gewichtet mit VU-Stundenprofil). Verkehrsanteile: regen 9.5 %, schnee 1.2 %, glaette 3.9 %, nebel 6.0 %, blendung 4.3 %, daemmerung 8.4 %, nacht 21.1 %, tag 70.5 %. Licht relativ zu Tag, je Tagesstunde auf Jahresmittel 1 normiert (das Stundenprofil enthält Dunkelheit bereits im Mittel).

| Faktor | Wert |
|---|---:|
| rrRegen | 1.07 |
| rrSchnee | 0.782 |
| rrGlaette | 0.472 |
| rrNebel | 0.323 |
| rrBlendung | 1.07 |
| rrDaemmerung | 0.745 |
| rrNacht | 1.814 |

Werte < 1 bedeuten: unter dieser Bedingung passieren *je Verkehrsstunde* weniger Unfälle **mit Personenschaden**, vermutlich wegen vorsichtigerer Fahrweise und weniger Zweiradverkehr.
Fahrzeugbergungen ohne Verletzte (T-BERGUNG) bekommen bei Schnee und Glätte zusätzlich ×2 (**geschätzt**).

## Unwetter

- Wetterfaktor = Sättigung_60( max(0, Böenindex − 16 m/s)^1 + 10 × Gewitter-Stundenniederschlag ). Böenindex = max(eigene Station, Linz-Hörsching × Regionsfaktor). Gittersuche (log-Fehler 1.11) gegen LFV „Sturm“: 2021: LFV 10566 / Modell 6711; 2022: LFV 4399 / Modell 8419; 2023: LFV 8905 / Modell 6840; 2025: LFV 2343 / Modell 4243. Zusätzliche Ziele (Großereignisse): Zoltan 21.–23.12.2023: Ziel ≈ 1700 / Modell 2048; Juli-Sturm 12.–13.7.2023: Ziel ≈ 450 / Modell 380.
- Wetterfaktor = max(0, Stundenniederschlag − 4 mm)^1,5 + 0,05 × max(0, 72-h-Summe − 40 mm); Schwelle gegen LFV 2023: 3766 / Modell 3742; 2025: 2627 / Modell 2651 (nur 2 Jahre – unsicher).

## Raten je Stichwort

Ziel = FF-Einsätze/Jahr in OÖ. Ereignisse = Ziel ÷ mittlere Zahl alarmierter FF. Spanne = Modellerwartung je Wetterjahr 2015–2025.

| ID | Stichwort | Ziel FF-Einsätze | FF je Ereignis | Ereignisse/Jahr | Spanne 2015–2025 | Ziel-Quelle |
|---|---|---:|---:|---:|---|---|
| B-KAMIN | Brand Rauchfang | 324 | 1.6 | 203 | 316–338 | Teil „Brand in Wohngebäuden“ (LFV, Mittel 1.424) – Aufteilung geschätzt |
| B-KUECHE | Brand Wohnung (Küche) | 400 | 1.8 | 222 | 400–401 | Teil „Brand in Wohngebäuden“ – Aufteilung geschätzt |
| B-WOHNHAUS | Brand Wohnhaus | 700 | 3.5 | 200 | 699–701 | Teil „Brand in Wohngebäuden“ – Aufteilung geschätzt |
| B-LANDW | Brand landwirtschaftliches Objekt | 448 | 4 | 112 | 447–450 | LFV „Brand landwirtschaftliches Objekt“, Mittel 2021–2025 |
| B-FLUR | Flurbrand / Waldbrand | 401 | 1.8 | 223 | 212–779 | LFV „Brand Wald/Feld/Wiese“, Mittel 2021–2025 |
| B-GEWERBE | Brand Gewerbe/Industrie | 1400 | 2.5 | 560 | 1392–1406 | LFV Örtlichkeit Gewerbe/öffentlich abzüglich BMA – geschätzt |
| B-FAHRZEUG | Fahrzeugbrand | 900 | 1.2 | 750 | 898–906 | Rest „echte Brände“ – geschätzt |
| B-KLEIN | Kleinbrand im Freien | 1837 | 1.1 | 1670 | 1591–2260 | Rest „echte Brände“ (Müll, Container, Sonstiges) – geschätzt |
| B-BMA | Brandmeldealarm | 6767 | 2 | 3384 | 6734–6795 | LFV „Brandmelder inkl. Fehl-/Täuschungsalarme“, Mittel 2023+2025 (steigender Trend) |
| T-VU-P | Verkehrsunfall – eingeklemmte Person | 900 | 2 | 450 | 879–918 | Anteil an LFV „Verkehrsunfall“ (Mittel 2.839) – geschätzt |
| T-VU | Verkehrsunfall – Aufräumarbeiten | 1939 | 1.1 | 1763 | 1894–1978 | Rest LFV „Verkehrsunfall“ |
| T-BERGUNG | Fahrzeugbergung | 2600 | 1 | 2600 | 2538–2649 | Anteil „Technisch, Rest“ – geschätzt |
| S-OEL | Ölspur / Betriebsmittel | 2700 | 1 | 2700 | 2666–2727 | Anteil LFV „Schadstoffaustritt“ (Mittel 3.432) – geschätzt |
| S-STOFF | Schadstoffaustritt | 732 | 2 | 366 | 729–735 | Rest LFV „Schadstoffaustritt“ – geschätzt |
| T-STURM | Sturmschaden | 6553 | 1.05 | 6241 | 3915–8418 | LFV „Sturm“, Mittel 2021/22/23/25 (Schwelle/Exponent an diesen Jahren angepasst) |
| T-WASSER-EIN | Überflutung / Keller auspumpen | 2800 | 1.05 | 2667 | 1100–6200 | LFV „Überflutungen/Auspumparbeiten“ (Mittel 2023/25: 3.197) abzüglich Hochwasser/Mure – geschätzt |
| T-HOCHWASSER | Hochwasser | 300 | 1.5 | 200 | 13–1970 | Anteil Überflutung – geschätzt (Großereignisse wie Sept. 2024 über Niederschlag 72 h) |
| T-MURE | Mure / Hangrutschung | 97 | 1.5 | 65 | 16–455 | Rest Überflutung – geschätzt, nur Salzkammergut/Gebirge |
| T-SCHNEE | Schneedruck / Dachlawine | 1400 | 1 | 1400 | 835–2259 | Anteil „Technisch, Rest“ – geschätzt |
| T-BAUM | Baum über Straße | 2600 | 1 | 2600 | 2549–2664 | Anteil „Technisch, Rest“ – geschätzt |
| T-TUER | Türöffnung | 2600 | 1 | 2600 | 2597–2605 | Anteil „Technisch, Rest“ – geschätzt |
| T-PERSON | Personenrettung | 2400 | 1.1 | 2182 | 2398–2405 | Anteil „Technisch, Rest“ (LFV „Befreien von Menschen“ als Anker) – geschätzt |
| T-TIER | Tierrettung | 2700 | 1 | 2700 | 2698–2705 | LFV „Retten von Tieren“, Mittel 2021–2025 |
| T-INSEKT | Insektenbekämpfung | 1800 | 1 | 1800 | 1730–1889 | Anteil „Technisch, Rest“ – geschätzt (Saison nach BF Linz / Erfahrung) |
| T-NUTZWASSER | Wasserversorgung | 1400 | 1 | 1400 | 886–2267 | LFV „Nutzwasser-/Wasserversorgungen“ 2021/22 (1.323/1.545) |
| T-ASSIST | Assistenz / Sicherungsdienst | 5000 | 1 | 5000 | 4992–5012 | Rest „Technisch, Rest“ – geschätzt |
