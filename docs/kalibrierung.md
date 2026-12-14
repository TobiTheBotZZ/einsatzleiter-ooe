# Kalibrierung: Quellen, Zahlen, Annahmen

Stand: 14.12.2026. Alle Zahlen stammen aus den verlinkten Originaldokumenten. Einige sind aus Grafiken abgelesen; das ist jeweils vermerkt.
Was ich nicht belegen konnte, ist als **geschätzt** markiert und begründet. Die maschinenlesbare Fassung liegt in [`data/calibration.json`](../data/calibration.json).

## 1. Quellen

| Kürzel | Dokument | Inhalt |
|---|---|---|
| LFV-2023 | [OÖ LFV, Jahresbilanz 2023 (Broschüre)](https://www.ooelfv.at/downloadcenter/07_Marketing/7.2_Druckwerke/Jahresberichte_OOE_LFV/7.02.005_BRO_OOELFV_Jahresbilanz_2023.pdf) | Einsätze 2014–2023, Bezirke 2023, Kategorien, LWZ-Alarmierungen 2015–2023, Monate 2023 |
| LFV-2025 | [OÖ LFV, Jahresbilanz 2025 (Broschüre)](https://www.ooelfv.at/downloadcenter/07_Marketing/7.2_Druckwerke/Jahresberichte_OOE_LFV/7.02.007_BRO_OOELFV_Jahresbilanz_2025.pdf) | Kategorien 2025, LWZ 2015–2025, Monate 2025 |
| LFV-2022 / LFV-2021 | Broschüren [2022](https://www.ooelfv.at/downloadcenter/07_Marketing/7.2_Druckwerke/Jahresberichte_OOE_LFV/7.02.004_BRO_OOELFV_Jahresbilanz_2022.pdf) und [2021](https://www.ooelfv.at/downloadcenter/07_Marketing/7.2_Druckwerke/Jahresberichte_OOE_LFV/7.02.003_BRO_OOELFV_Jahresbilanz_2021.pdf) | Kategorien 2021, 2022 |
| LFV-PK-2024 | [OÖ LFV, PK-Unterlage Jahresbilanz 2024](https://www.ooelfv.at/fileadmin/ooelfv/2025_News/2025-03-03_Jahres_PK_-_Ooe._LFV/OOELFV_Jahresbilanz_PK-Unterlage_2024.pdf.docx) | 63.117 Einsätze 2024, 906 Feuerwehren, Hochwasser Sept. 2024 |
| BF-Linz | [Stadt Linz, Jahresbericht Feuerwehr 2024](https://www.linz.at/medienservice/2025/files/PK20250306_Jahresbericht.pdf) | Detailstatistik BF Linz 2022–2024 |
| BFK-SE | [BFK Steyr-Land, Jahresbericht 2024](https://se.ooelfv.at/fileadmin/bezirke/steyr-land/Bilder/0000/01_AKTUELLES/Downloads/Jahresberichte/2024-BFK_SE_Jahresbericht.pdf) | Bezirk Steyr-Land 2023/2024 |
| STAT-VU | [Statistik Austria, Straßenverkehrsunfälle 2025](https://www.statistik.at/fileadmin/publications/Strassenverkehrsunfaelle2025.pdf) | Unfälle mit Personenschaden nach Stunde, Wochentag, Monat (OÖ), Witterung, Licht, Straßenart |
| GS-1h | [GeoSphere Austria Data Hub, klima-v2-1h](https://dataset.api.hub.geosphere.at/v1/station/historical/klima-v2-1h/metadata) | Stundenwerte 2015–2025: Linz-Hörsching, Freistadt, Bad Ischl |
| STAT-BEV | Statistik Austria, Bevölkerung 1.1.2026 nach Gemeinden | Einwohner (siehe Datenbericht M1) |

## 2. Gesamteinsätze OÖ (LFV)

| Jahr | Gesamt | Brand | Technisch | Fundstelle |
|---|---:|---:|---:|---|
| 2014 | 44.326 | 12.459 | 31.867 | LFV-2023 S. 4 (Grafik) |
| 2015 | 62.073 | 14.154 | 47.919 | ebd. |
| 2016 | 53.456 | 14.402 | 39.054 | ebd. |
| 2017 | 63.205 | 16.487 | 46.718 | ebd. |
| 2018 | 62.634 | 15.747 | 46.887 | ebd. |
| 2019 | 58.952 | 14.772 | 44.180 | ebd. |
| 2020 | 48.927 | 9.995 | 38.932 | ebd. |
| 2021 | 51.489 | 11.329 | 40.160 | ebd., LFV-2021 |
| 2022 | 48.259 | 12.244 | 36.015 | ebd., LFV-2022 |
| 2023 | 59.751 | 15.570 | 44.181 | LFV-2023 |
| 2024 | 63.117 | Brand +4 %, Technik +6 % ggü. 2023 | | LFV-PK-2024 (nur Text) |
| 2025 | 46.711 | 15.397 | 31.314 | LFV-2025 |

- **Mittel 2014–2025: 55.242 Einsätze/Jahr**, Spanne 44.326–63.205, Standardabweichung ≈ 7.100, also **≈ 13 %**.
- Ein Poisson-Prozess mit konstantem λ hätte nur ≈ 0,4 % Schwankung. Die Engine muss die Unterschiede zwischen den Jahren deshalb über das Wetter erzeugen (Cox-Prozess plus Unwetterereignisse).
- Je Einwohner sind das ≈ 36 Einsätze pro 1.000 Einwohner und Jahr, je Feuerwehr im Mittel ≈ 61. Der Median liegt deutlich darunter, weil BF Linz, Wels, Steyr und die BtF große Anteile haben.

## 3. Kategorien (LFV, „Auszug“)

| Kategorie | 2021 | 2022 | 2023 | 2025 | Mittel |
|---|---:|---:|---:|---:|---:|
| Brandanlässe (inkl. Brandmeldealarme) | 11.329 | 12.244 | 12.590 | 12.855 | 12.255 |
| davon Brandmelder inkl. Fehl-/Täuschungsalarme | 4.863¹ | 4.982¹ | 6.459 | 7.075 | 5.845 |
| **= echte Brände** (Differenz) | 6.466 | 7.262 | 6.131 | 5.780 | **6.410** |
| Brandsicherheitswachen | 1.231 | 2.219 | 2.587 | 2.542 | 2.145 |
| Brand Wohngebäude | 1.274 | 1.416 | 1.398 | 1.609 | 1.424 |
| Brand landwirtschaftliches Objekt | 394 | 430 | 511 | 457 | 448 |
| Brand Wald/Feld/Wiese | 283 | 303 | 582 | 437 | 401 |
| Brand Büro/Gewerbe/Industrie² | 4.548 | 4.449 | 5.034 | 5.488 | |
| Brand öffentliche Gebäude² | 1.821 | 2.702 | 2.864 | 3.010 | |
| Verkehrsunfall | 2.378 | 3.033 | 3.109 | 2.836 | **2.839** |
| Sturm | 10.566 | 4.399 | 8.905 | 2.343 | **6.553** (CV 57 %) |
| Überflutung/Auspumpen | – | – | 3.766 | 2.627 | 3.197 |
| Schadstoffaustritt | – | – | 3.597 | 3.266 | 3.432 |
| Befreien von Menschen aus Notlagen³ | 1.624 | 2.781 | 2.892 | 3.646 | |
| Retten von Tieren aus Notlagen³ | 1.037 | 4.126 | 3.802 | 1.800 | |

1) Bezeichnung 2021/22 „Brandmelder Täuschungsalarme“. 2) Enthält Brandmeldealarme in diesen Objekten. 3) Quer zu den Kategorien, gezählt bei Brand- und Technikeinsätzen.

**Herleitung „Brandanlässe enthalten BMA“:** In LFV-2025 ergeben Brandanlässe + Brandsicherheitswachen genau die Brandeinsätze (12.855 + 2.542 = 15.397). Die Örtlichkeiten summieren sich auf etwa die Brandanlässe, und die BMA-Zahl (7.075) ist größer als jede Örtlichkeit außer „Gewerbe/Industrie“. Die BMA können also nicht zusätzlich gezählt sein.

**Technisch, Rest:** 2023 sind es 44.181 − 8.905 − 3.766 − 3.597 − 3.109 = **24.804**, 2025 sind es **20.242**. Darin stecken Fahrzeugbergungen, Türöffnungen, Personen- und Tierrettung, Insekten, Wasserversorgung, Assistenz, Sicherungsdienste, Schnee/Dachlawinen und Bäume ohne Sturm. **Eine Aufteilung veröffentlicht der LFV nicht.** Die Anteile im Modell sind deshalb **geschätzt**; als Orientierung dient die Struktur der BF Linz (Abschnitt 6), angepasst an den ländlichen Raum.

## 4. „Einsatz“ zählt je Feuerwehr: wichtige Interpretation

Alarmierungen der Landeswarnzentrale (LWZ), aus den Grafiken in LFV-2023 und LFV-2025 abgelesen:

| Jahr | Brand | VU | BMA | Unwetter | Technisch | Gesamt |
|---|---:|---:|---:|---:|---:|---:|
| 2020 | 2.727 | 1.632 | 1.720 | 2.080 | 3.739 | 11.898 |
| 2021 | 2.947 | 1.778 | 1.910 | 4.609 | 4.391 | 15.635 |
| 2022 | 3.057 | 1.999 | 1.995 | 1.456 | 4.675 | 13.182 |
| 2023 | 3.375 | 2.080 | 2.144 | 4.371 | 5.472 | 17.442 |
| 2024 | 3.335 | 2.242 | 2.206 | 2.164 | 5.240 | 15.187 |
| 2025 | 3.348 | 2.199 | 2.301 | 1.231 | 4.821 | 13.900 |

Für 2015–2019 ergibt die Summe der Segmente nicht die Gesamtzahl (vermutlich eine weitere Kategorie); diese Jahre verwende ich nicht.

Vergleich 2023 (LFV-Einsätze ÷ LWZ-Alarmierungen):

| Kategorie | Verhältnis |
|---|---:|
| echte Brände | 6.131 / 3.375 = **1,8** |
| BMA | 6.459 / 2.144 = **3,0** |
| VU | 3.109 / 2.080 = **1,5** |
| Unwetter | 12.671 / 4.371 = 2,9 |
| sonstige Technik | ≈ 5 |

**Interpretation (Annahme, nicht vom LFV bestätigt):**

- Die LFV-Zahl zählt **Einsatzberichte je beteiligter Feuerwehr**. Ein Wohnhausbrand mit 4 alarmierten FF ergibt 4 „Einsätze“.
- Viele technische Einsätze laufen nicht über die LWZ, etwa direkte Anforderung durch die Polizei, Selbstalarmierung bei Unwetter oder Insekten.

**Folge für das Modell:**

- Die Engine erzeugt **Ereignisse**. Jedes Ereignis alarmiert je nach Stichwort und Alarmstufe eine oder mehrere FF.
- Kalibrierziel ist die **Summe der FF-Beteiligungen** gegenüber der LFV-Zahl.
- Die LWZ-Zahlen dienen als **Untergrenze für Ereignisse** bei Brand, VU und BMA.
- Die mittlere Zahl alarmierter FF je Stichwort ist **geschätzt**. Die Vorgaben stehen in `data/calibration.json` unter `mehrfachalarmierung`; Plausibilitätsanker sind die Verhältnisse oben.

## 5. Bezirke 2023 (LFV-2023 S. 4, aus der Karte abgelesen)

Die Summen ergeben exakt die Landeswerte (15.570 / 44.181). Die Zuordnung der Beschriftungen zu den Bezirken habe ich aus der Pfeilposition abgeleitet. Bei Ried/Schärding und Wels/Wels-Land ist sie **unsicher**.

| Bezirk | Brand | Technisch | Summe | je 1.000 Ew. |
|---|---:|---:|---:|---:|
| Braunau | 591 | 3.252 | 3.843 | 34,8 |
| Ried (unsicher) | 510 | 2.733 | 3.243 | 50,8 |
| Schärding (unsicher) | 359 | 2.926 | 3.285 | 56,5 |
| Rohrbach | 300 | 2.074 | 2.374 | 41,5 |
| Eferding | 158 | 1.307 | 1.465 | 43,2 |
| Urfahr-Umgebung | 419 | 2.571 | 2.990 | 33,8 |
| Freistadt | 400 | 2.268 | 2.668 | 39,0 |
| Perg | 359 | 1.369 | 1.728 | 24,3 |
| Linz (Stadt, inkl. BF, BtF) | 4.396 | 2.404 | 6.800 | 31,7 |
| Grieskirchen | 438 | 1.970 | 2.408 | 36,1 |
| Linz-Land | 1.218 | 3.438 | 4.656 | 29,5 |
| Wels (Stadt, unsicher) | 1.873 | 2.831 | 4.704 | 71,5 |
| Steyr (Stadt) | 634 | 1.096 | 1.730 | 45,6 |
| Wels-Land (unsicher) | 586 | 2.886 | 3.472 | 44,9 |
| Vöcklabruck | 1.362 | 4.667 | 6.029 | 42,4 |
| Gmunden | 1.114 | 2.929 | 4.043 | 39,3 |
| Kirchdorf | 452 | 1.762 | 2.214 | 38,1 |
| Steyr-Land | 401 | 1.698 | 2.099 | 33,5 |

Steyr-Land ist zusätzlich durch BFK-SE belegt: 44 Feuerwehren, 2024 insgesamt 2.264 Einsätze (381 Brand, 1.883 Technik). Daraus folgen ≈ 51 Einsätze je FF.

## 6. BF Linz (Detailstruktur, städtisch)

Aus BF-Linz, Mittel 2022–2024:

- **Gesamt:** ≈ 4.390 Einsätze.
- **Brandeinsätze 1.735**, davon Melderalarme 974. Unter den Melderalarmen sind 748 Täuschungs- und 47 Fehlalarme, also ≈ 82 % ohne Brand.
- **Technische Hilfeleistungen 2.657**, darunter:
  - Personenrettung 821, davon Aufzug 290 und Menschenrettung 262
  - Tiere ≈ 400, davon Bienen/Wespen 60
  - Wasserschäden 192
  - Sicherungsdienste 555
  - Gefahrstoff 73
  - Verkehrsunfall mit Menschenrettung nur 25

Nutzung: Ich nehme nur die Anteile innerhalb der technischen Einsätze, nicht die Absolutwerte. Aufzug-Rettungen und Sicherungsdienste sind stadttypisch und werden für ländliche Gebiete herabgesetzt (**geschätzt**).

## 7. Verkehrsunfälle (Statistik Austria 2025)

- **Unfälle mit Personenschaden:** Österreich 37.825, **OÖ 6.609**.
- **Feuerwehr-Anteil:** Vergleich mit der LWZ-VU-Zahl (2.199 im Jahr 2025). Bei ≈ 1/3 der Unfälle mit Personenschaden wird die Feuerwehr alarmiert (**abgeleitet**).
- **Profile im Modell:**
  - **Stundenprofil:** Tabelle 9, Österreich. Spitze 16–17 Uhr: 3.404 Unfälle; Minimum 3–4 Uhr: 189.
  - **Wochentagsprofil:** Tabelle 9. Freitag 6.160, Sonntag 4.111.
  - **Monatsprofil OÖ:** Tabelle 8. Juni 793, Februar 267.
- **Witterung und Licht** (Tabelle 13, Österreich, Anteil der Unfälle):

  | Bedingung | Unfälle | Anteil |
  |---|---:|---:|
  | Regen/Niesel | 3.846 | 10,2 % |
  | Schneefall | 354 | 0,9 % |
  | Nebel | 730 | 1,9 % |
  | winterliche Fahrbahn | 694 | 1,8 % |
  | blendende Sonne | 1.731 | 4,6 % |
  | Dämmerung | 2.064 | 5,5 % |
  | Dunkelheit | 6.942 | 18,4 % |

  Aus diesen Anteilen und der Häufigkeit der Bedingung im Verkehr (Wetterstunden aus GS-1h, nach Verkehrsstunden gewichtet) entstehen **relative Risiken**. Die Herleitung erledigt `scripts/calibrate.ts`; Ergebnisse stehen in `docs/sim-jahr.md`.
- **Wildunfälle:** Tabelle 27 zählt nur 322 Verunglückte bei Wildunfällen in ganz Österreich. Wildunfälle ohne Personenschaden fehlen darin. Für die Feuerwehr spielen Wildunfälle kaum eine Rolle, im Modell sind sie ein Teil von VU/Tierrettung in der Dämmerung (**geschätzt**).

## 8. Saison

Monatsverteilungen aus LFV-2023 und LFV-2025 (Grafik; 2023 ohne BF Linz, BtF voestalpine und FF Wels):

| Monat | Brand 2023 | Brand 2025 | Technik 2023 | Technik 2025 |
|---|---:|---:|---:|---:|
| Jän | 885 | 1.046 | 1.508 | 1.508 |
| Feb | 883 | 863 | 2.884 | 1.132 |
| Mär | 921 | 1.029 | 1.686 | 1.538 |
| Apr | 923 | 1.087 | 2.116 | 2.014 |
| Mai | 893 | 1.024 | 2.354 | 2.098 |
| Jun | 1.292 | 1.287 | 2.827 | 3.212 |
| Jul | 1.475 | 1.209 | 4.602 | 4.099 |
| Aug | 985 | 977 | 5.659 | 3.323 |
| Sep | 963 | 1.045 | 2.851 | 2.486 |
| Okt | 1.063 | 1.007 | 2.065 | 1.853 |
| Nov | 915 | 1.055 | 2.063 | 1.951 |
| Dez | 1.031 | 1.007 | 9.509 | 1.613 |

- **Brand:** recht flach, mit Spitze im Juni/Juli (Flurbrände, Gewitter).
- **Technik:** stark wetterabhängig. Dezember 2023 hatte 9.509 Einsätze (Schneefall Anfang Dezember, Sturm „Zoltan“), Dezember 2025 nur 1.613.

Die Engine bildet Technik-Spitzen deshalb **nicht** über einen Monatsfaktor ab, sondern über das Wetter. Nur der wetterunabhängige Sockel bekommt eine schwache Saisonkurve.

## 9. Was weiterhin geschätzt ist (Liste)

1. **Mehrfachalarmierung:** mittlere Zahl FF je Stichwort; Anker siehe Abschnitt 4.
2. **Aufteilung „Technisch, Rest“:** Anteile nach Unterstichwort; Orientierung an BF Linz, ländlich angepasst.
3. **Tageszeitprofile außer VU:**
   - Küchenbrand abends
   - BMA werktags tagsüber
   - Rauchfang morgens/abends in der Heizperiode
   - Insekten und Türöffnung tagsüber

   Dafür gibt es keine öffentliche OÖ-Statistik.
4. **Wetterschwellen:** Schwellen für Sturmschäden, Überflutung und Waldbrandgefahr sind Modellannahmen. Plausibilität: Die Wetterjahre 2015–2025 sollen die LFV-Jahreszahlen grob nachbilden (Test in `npm run sim:jahr`).
5. **Gebietsmerkmale als Exposition:** Straßen-km, Industriefläche, Gewässer und BMA-Objekte aus OSM sind Näherungen.
6. **Nebel:** Die Stationsdaten enthalten keine Sichtweite. Die Heuristik lautet: relative Feuchte ≥ 97 % und Böen < 3 m/s ohne Niederschlag.
