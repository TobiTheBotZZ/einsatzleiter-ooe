# Datenbericht Meilenstein 1: Standorte und Einsatzgebiete

Erzeugt: 2026-12-14 15:03 UTC von `scripts/report-data.ts`.

## Quellen

| Daten | Quelle | Stand | Lizenz |
|---|---|---|---|
| Feuerwehr-Standorte, Gebäude | OpenStreetMap-Extrakt Oberösterreich (download.openstreetmap.fr) | 2026-12-13T02:11:02Z | ODbL 1.0, © OpenStreetMap-Mitwirkende |
| Gemeindegrenzen | Statistik Austria – Gemeindegrenzen 1.1.2026 | 2026-01-01 | CC BY 4.0, Statistik Austria |
| Bezirksgrenzen | Statistik Austria – Politische Bezirke 1.1.2026 | 2026-01-01 | CC BY 4.0, Statistik Austria |
| Einwohner je Gemeinde | Statistik Austria – Bevölkerung zu Jahresbeginn 2026 nach Gemeinden | 2026-01-01 | CC BY 4.0, Statistik Austria |

> **Abweichung vom Plan:** Overpass (overpass-api.de) und zwei Spiegel waren aus der Build-Umgebung nicht nutzbar (Verbindungsabbruch bzw. Serverfehler).
> Die Standorte stammen daher aus dem tagesaktuellen OSM-Extrakt für OÖ, mit demselben Filter (`amenity=fire_station`, zusätzlich `building=fire_station`).
> Inhaltlich ist das dieselbe OSM-Datenbasis.

## 1. Anzahl im Vergleich zu offiziellen Zahlen

| | Anzahl |
|---|---:|
| OSM-Objekte mit amenity/building=fire_station (inkl. Puffer außerhalb OÖ) | 892 |
| davon ausgeschlossen (Duplikate, außerhalb OÖ, keine Wache) | 123 |
| **Wachen nach Bereinigung** | **769** |
| – Freiwillige Feuerwehren (Wachen) | 757 |
| &nbsp;&nbsp;davon Teilstandorte (Löschzug/Feuerwache einer FF) | 15 |
| – Berufsfeuerwehr Linz (Wachen) | 2 |
| – Betriebsfeuerwehren | 10 |
| **Feuerwehren (Organisationen) in OSM, geschätzt** | **753** |

- Offiziell: **906** Feuerwehren in OÖ gesamt. Quelle: [OÖ LFV, PK-Unterlage Jahresbilanz 2024 („906 Feuerwehren in OÖ mit den insgesamt 95.000 Mitgliedern“)](https://www.ooelfv.at/fileadmin/ooelfv/2025_News/2025-03-03_Jahres_PK_-_Ooe._LFV/OOELFV_Jahresbilanz_PK-Unterlage_2024.pdf.docx)
- Offiziell: **905** Feuerwehren in OÖ gesamt (Stand 2025). Quelle: [ÖBFV, „Feuerwehr in Österreich 2025“ (Statistik_2025.pdf, S. 1: „Oberösterreich 905 Fw.“)](https://www.bundesfeuerwehrverband.at/wp-content/uploads/2026/02/Statistik_2025.pdf)

**Abdeckung:** 753 von 906 ≈ **83.1 %**. Es fehlen grob **153 Feuerwehren** in OSM.

- **Nicht belegt:** Die Aufteilung „873 FF / 32 BtF / 1 BF“ stammt aus einem Suchtreffer zur LFV-Jahresbilanz 2023.
  Im Text des Originaldokuments habe ich sie nicht gefunden (evtl. nur in einer Grafik). Sie gilt hier als **unverifiziert**.
- **Größte Lücke Betriebsfeuerwehren:** In OSM sind nur 10 BtF erfasst (unverifizierte Vergleichszahl: 32). BtF haben kein öffentliches Einsatzgebiet, im Spiel sind sie nur nachalarmierbar.
- **Freiwillige Feuerwehren:** Teilstandorte zählen als eigene Wache mit eigenem Gebiet. Wo eine FF fehlt, übernimmt die Nachbarwache deren Bereich. Das Gebiet ist dann zu groß, die Einsatzlast zu hoch.

## 2. Je Bezirk

| Bezirk | Gemeinden | ohne Station | Wachen (FF/BF) | BtF | Einwohner | Ew./Wache |
|---|---:|---:|---:|---:|---:|---:|
| Braunau | 46 | 6 | 62 | 2 | 110 529 | 1 783 |
| Eferding | 12 | 0 | 19 | 0 | 33 884 | 1 783 |
| Freistadt | 27 | 1 | 60 | 0 | 68 330 | 1 139 |
| Gmunden | 20 | 2 | 45 | 1 | 102 952 | 2 288 |
| Grieskirchen | 33 | 3 | 42 | 0 | 66 739 | 1 589 |
| Kirchdorf | 23 | 2 | 41 | 0 | 58 133 | 1 418 |
| Linz-Land | 22 | 0 | 41 | 1 | 157 749 | 3 848 |
| Perg | 26 | 2 | 41 | 0 | 71 086 | 1 734 |
| Ried | 36 | 1 | 57 | 0 | 63 787 | 1 119 |
| Rohrbach | 37 | 5 | 54 | 0 | 57 233 | 1 060 |
| Schärding | 30 | 6 | 49 | 0 | 58 157 | 1 187 |
| Stadt Linz | 1 | 0 | 8 | 1 | 214 272 | 26 784 |
| Stadt Steyr | 1 | 0 | 8 | 2 | 37 898 | 4 737 |
| Stadt Wels | 1 | 0 | 5 | 1 | 65 764 | 13 153 |
| Steyr-Land | 20 | 1 | 41 | 0 | 62 642 | 1 528 |
| Urfahr-Umgebung | 27 | 1 | 57 | 0 | 88 437 | 1 552 |
| Vöcklabruck | 52 | 4 | 90 | 2 | 142 147 | 1 579 |
| Wels-Land | 24 | 2 | 39 | 0 | 77 420 | 1 985 |

## 3. Gemeinden ohne Feuerwehr-Standort in OSM (36 von 438)

Annahme (nicht einzeln geprüft): Jede OÖ-Gemeinde ist Pflichtbereich mindestens einer eigenen Feuerwehr. Diese Fälle sind daher sehr wahrscheinlich **Lücken in OSM**.
Die Gemeinde wurde der nächstgelegenen Wache zugeschlagen. Bitte in OSM ergänzen oder mir melden.

| Gemeinde (GKZ) | Bezirk | Einwohner | zugeschlagen an |
|---|---|---:|---|
| Höhnhart (40415) | Braunau | 1 492 | FF Maria Schmolln (Maria Schmolln) |
| Moosbach (40424) | Braunau | 1 135 | FF Mauerkirchen (Mauerkirchen) |
| Weng im Innkreis (40446) | Braunau | 1 465 | FF Mining (Mining) |
| Franking (40408) | Braunau | 1 026 | FF Hackenbuch (Moosdorf) |
| St. Veit im Innkreis (40440) | Braunau | 389 | FF Polling im Innkreis (Polling im Innkreis) |
| Roßbach (40434) | Braunau | 884 | FF Treubach (Treubach) |
| Leopoldschlag (40610) | Freistadt | 976 | FF Paßberg (Windhaag bei Freistadt) |
| Pinsdorf (40714) | Gmunden | 4 485 | FF Gmunden – Feuerwache Traunleiten (Gmunden) |
| St. Konrad (40716) | Gmunden | 1 172 | FF Gschwandt (Gschwandt) |
| Bachmanning (41802) | Wels-Land | 730 | FF Hörbach (Gaspoltshofen) |
| Eschenau im Hausruckkreis (40804) | Grieskirchen | 1 054 | FF Neukirchen (Neukirchen am Walde) |
| Natternbach (40816) | Grieskirchen | 2 292 | FF Neukirchen (Neukirchen am Walde) |
| St. Willibald (41421) | Schärding | 1 078 | FF Ober-Erleinsbach (Steegen) |
| Hofkirchen an der Trattnach (40811) | Grieskirchen | 1 681 | FF Taufkirchen an der Trattnach (Taufkirchen an der Trattnach) |
| Edlbach (40901) | Kirchdorf | 632 | FF Rosenau (Rosenau am Hengstpaß) |
| Roßleithen (40915) | Kirchdorf | 1 808 | FF Windischgarsten (Windischgarsten) |
| St. Thomas am Blasenstein (41122) | Perg | 938 | FF Pabneukirchen (Pabneukirchen) |
| St. Nikola an der Donau (41121) | Perg | 740 | FF Waldhausen (Waldhausen im Strudengau) |
| Mayrhof (41412) | Schärding | 319 | FF Kromberg (Lambrechten) |
| Andrichsfurt (41201) | Ried | 796 | FF Bruckleiten (Taiskirchen im Innkreis) |
| Hörbich (41311) | Rohrbach | 385 | FF Altenfelden (Wache ohne Namen) (Altenfelden) |
| Niederkappel (41322) | Rohrbach | 994 | FF Lembach (Lembach im Mühlkreis) |
| St. Ulrich im Mühlkreis (41336) | Rohrbach | 705 | FF St. Peter am Wimberg (St. Peter am Wimberg) |
| Atzesberg (41306) | Rohrbach | 444 | FF Sarleinsbach (Sarleinsbach) |
| St. Oswald bei Haslach (41333) | Rohrbach | 515 | FF Perwolfing (Rohrbach-Berg) |
| Vichtenstein (41427) | Schärding | 607 | FF Vollmannsdorf (Esternberg) |
| Enzenkirchen (41408) | Schärding | 1 760 | FF Steinbruck-Bründl (Raab) |
| Suben (41425) | Schärding | 1 719 | FF St. Marienkirchen (St. Marienkirchen bei Schärding) |
| Altschwendt (41401) | Schärding | 712 | FF Krena (Zell an der Pram) |
| Wolfern (41521) | Steyr-Land | 3 410 | FF Dietach (Dietach) |
| Sonnberg im Mühlkreis (41623) | Urfahr-Umgebung | 1 122 | FF Zwettl an der Rodl (Zwettl an der Rodl) |
| Aurach am Hongar (41705) | Vöcklabruck | 1 869 | FF Reibersdorf (Lenzing an der Ager) |
| Pitzenberg (41725) | Vöcklabruck | 582 | FF Rutzenham (Rutzenham) |
| Oberndorf bei Schwanenstadt (41720) | Vöcklabruck | 1 417 | FF Schwanenstadt (Schwanenstadt) |
| Rüstorf (41732) | Vöcklabruck | 2 273 | FF Schwanenstadt (Schwanenstadt) |
| Stadl-Paura (41820) | Wels-Land | 5 364 | FF Lambach (Lambach) |

## 4. Namen: geschätzt (44) bzw. unbekannt (39)

Im Spiel tragen diese Wachen den Hinweis „Name geschätzt“ bzw. „Name unbekannt“.

| OSM-ID | angezeigter Name | Gemeinde | Grund |
|---|---|---|---|
| [w316074231](https://www.openstreetmap.org/way/316074231) | FF Burgkirchen | Burgkirchen | Name geschätzt (einzige Wache der Gemeinde) |
| [n1889754892](https://www.openstreetmap.org/node/1889754892) | FF Feldkirchen bei Mattighofen | Feldkirchen bei Mattighofen | Name geschätzt (einzige Wache der Gemeinde) |
| [w122270819](https://www.openstreetmap.org/way/122270819) | FF Lochen am See | Lochen am See | Name geschätzt (einzige Wache der Gemeinde) |
| [w35578276](https://www.openstreetmap.org/way/35578276) | FF Polling im Innkreis | Polling im Innkreis | Name geschätzt (einzige Wache der Gemeinde) |
| [w172425915](https://www.openstreetmap.org/way/172425915) | FF St. Georgen am Fillmannsbach | St. Georgen am Fillmannsbach | Name geschätzt (einzige Wache der Gemeinde) |
| [w385228672](https://www.openstreetmap.org/way/385228672) | FF Obereck | St. Johann am Walde | Name geschätzt (aus Adresse addr:place) |
| [w97874244](https://www.openstreetmap.org/way/97874244) | FF St. Marienkirchen an der Polsenz | St. Marienkirchen an der Polsenz | Name geschätzt (einzige Wache der Gemeinde) |
| [w83128897](https://www.openstreetmap.org/way/83128897) | FF Hirschbach im Mühlkreis | Hirschbach im Mühlkreis | Name geschätzt (einzige Wache der Gemeinde) |
| [w93341195](https://www.openstreetmap.org/way/93341195) | FF Hörbach | Gaspoltshofen | Name geschätzt (aus Adresse addr:place) |
| [w611991653](https://www.openstreetmap.org/way/611991653) | FF Geboltskirchen | Geboltskirchen | Name geschätzt (einzige Wache der Gemeinde) |
| [w199682086](https://www.openstreetmap.org/way/199682086) | FF Grieskirchen | Grieskirchen | Name geschätzt (einzige Wache der Gemeinde) |
| [w190570276](https://www.openstreetmap.org/way/190570276) | FF Meggenhofen | Meggenhofen | Name geschätzt (einzige Wache der Gemeinde) |
| [n2327505168](https://www.openstreetmap.org/node/2327505168) | FF Neumarkt im Hausruckkreis | Neumarkt im Hausruckkreis | Name geschätzt (einzige Wache der Gemeinde) |
| [n3053030984](https://www.openstreetmap.org/node/3053030984) | FF Taufkirchen an der Trattnach | Taufkirchen an der Trattnach | Name geschätzt (einzige Wache der Gemeinde) |
| [w365984548](https://www.openstreetmap.org/way/365984548) | FF Waizenkirchen | Waizenkirchen | Name geschätzt (einzige Wache der Gemeinde) |
| [n9423476891](https://www.openstreetmap.org/node/9423476891) | FF St. Pankraz | St. Pankraz | Name geschätzt (einzige Wache der Gemeinde) |
| [w198056656](https://www.openstreetmap.org/way/198056656) | FF Hargelsberg | Hargelsberg | Name geschätzt (einzige Wache der Gemeinde) |
| [w93790652](https://www.openstreetmap.org/way/93790652) | FF Gerersdorf | Kematen an der Krems | Name geschätzt (aus Adresse addr:place) |
| [n1606330247](https://www.openstreetmap.org/node/1606330247) | FF Kronstorf | Kronstorf | Name geschätzt (einzige Wache der Gemeinde) |
| [n276501664](https://www.openstreetmap.org/node/276501664) | FF St. Georgen an der Gusen | St. Georgen an der Gusen | Name geschätzt (einzige Wache der Gemeinde) |
| [n2001324202](https://www.openstreetmap.org/node/2001324202) | FF Windhaag bei Perg | Windhaag bei Perg | Name geschätzt (einzige Wache der Gemeinde) |
| [w273322987](https://www.openstreetmap.org/way/273322987) | FF Weierfing | Aurolzmünster | Name geschätzt (aus Adresse addr:place) |
| [w158332957](https://www.openstreetmap.org/way/158332957) | FF Eitzing | Eitzing | Name geschätzt (einzige Wache der Gemeinde) |
| [w80790422](https://www.openstreetmap.org/way/80790422) | FF Geiersberg | Geiersberg | Name geschätzt (aus Adresse addr:place) |
| [w311065585](https://www.openstreetmap.org/way/311065585) | FF Pramerdorf | Geiersberg | Name geschätzt (aus Adresse addr:place) |
| [w34094866](https://www.openstreetmap.org/way/34094866) | FF Geinberg | Geinberg | Name geschätzt (einzige Wache der Gemeinde) |
| [w141496531](https://www.openstreetmap.org/way/141496531) | FF Ried im Innkreis | Ried im Innkreis | Name geschätzt (einzige Wache der Gemeinde) |
| [w377193947](https://www.openstreetmap.org/way/377193947) | FF Utzenaich | Utzenaich | Name geschätzt (einzige Wache der Gemeinde) |
| [w241782054](https://www.openstreetmap.org/way/241782054) | FF Götzendorf | Oepping | Name geschätzt (aus Adresse addr:place) |
| [n3988213001](https://www.openstreetmap.org/node/3988213001) | FF St. Johann am Wimberg | St. Johann am Wimberg | Name geschätzt (einzige Wache der Gemeinde) |
| [w132645311](https://www.openstreetmap.org/way/132645311) | FF Untermühl | St. Martin im Mühlkreis | Name geschätzt (aus Adresse addr:place) |
| [w214122322](https://www.openstreetmap.org/way/214122322) | FF Ödenkirchen | Ulrichsberg | Name geschätzt (aus Adresse addr:place) |
| [w1419337925](https://www.openstreetmap.org/way/1419337925) | FF Penzingerdorf | St. Roman | Name geschätzt (aus Adresse addr:place) |
| [n5617311116](https://www.openstreetmap.org/node/5617311116) | FF Sigharting | Sigharting | Name geschätzt (einzige Wache der Gemeinde) |
| [w345887459](https://www.openstreetmap.org/way/345887459) | FF Berndorf | Eidenberg | Name geschätzt (aus Adresse addr:place) |
| [w345826685](https://www.openstreetmap.org/way/345826685) | FF Untergeng | Eidenberg | Name geschätzt (aus Adresse addr:place) |
| [w118706783](https://www.openstreetmap.org/way/118706783) | FF Lassersdorf | Gramastetten | Name geschätzt (aus Adresse addr:place) |
| [w134951532](https://www.openstreetmap.org/way/134951532) | FF Eggenberg | Berg im Attergau | Name geschätzt (aus Adresse addr:place) |
| [w247413666](https://www.openstreetmap.org/way/247413666) | FF Innerschwand am Mondsee | Innerschwand am Mondsee | Name geschätzt (einzige Wache der Gemeinde) |
| [n1655841132](https://www.openstreetmap.org/node/1655841132) | FF Pilsbach | Pilsbach | Name geschätzt (einzige Wache der Gemeinde) |
| [w291384181](https://www.openstreetmap.org/way/291384181) | FF Rutzenham | Rutzenham | Name geschätzt (einzige Wache der Gemeinde) |
| [w87053851](https://www.openstreetmap.org/way/87053851) | FF Kogl | St. Georgen im Attergau | Name geschätzt (aus Adresse addr:place) |
| [w318297128](https://www.openstreetmap.org/way/318297128) | FF Aichkirchen | Aichkirchen | Name geschätzt (einzige Wache der Gemeinde) |
| [w1176863118](https://www.openstreetmap.org/way/1176863118) | FF Holzhausen | Holzhausen | Name geschätzt (einzige Wache der Gemeinde) |
| [w124642958](https://www.openstreetmap.org/way/124642958) | BtF Linz (Name unbekannt) | Linz | Name unbekannt |
| [w115191765](https://www.openstreetmap.org/way/115191765) | FF Linz (Wache ohne Namen) | Linz | Name unbekannt |
| [n14185349764](https://www.openstreetmap.org/node/14185349764) | FF Linz (Wache ohne Namen) | Linz | Name unbekannt |
| [w1109771766](https://www.openstreetmap.org/way/1109771766) | FF Steyr (Wache ohne Namen) | Steyr | Name unbekannt |
| [w255615237](https://www.openstreetmap.org/way/255615237) | FF Wels (Wache ohne Namen) | Wels | Name unbekannt |
| [w1034498295](https://www.openstreetmap.org/way/1034498295) | FF Ostermiething (Wache ohne Namen) | Ostermiething | Name unbekannt |
| [n3356701019](https://www.openstreetmap.org/node/3356701019) | FF Liebenau (Wache ohne Namen) | Liebenau | Name unbekannt |
| [n4134866289](https://www.openstreetmap.org/node/4134866289) | FF Liebenau (Wache ohne Namen) | Liebenau | Name unbekannt |
| [n293035174](https://www.openstreetmap.org/node/293035174) | FF Neumarkt im Mühlkreis (Wache ohne Namen) | Neumarkt im Mühlkreis | Name unbekannt |
| [n683918244](https://www.openstreetmap.org/node/683918244) | FF Sandl (Wache ohne Namen) | Sandl | Name unbekannt |
| [n7099681141](https://www.openstreetmap.org/node/7099681141) | FF Waldburg (Wache ohne Namen) | Waldburg | Name unbekannt |
| [w223021817](https://www.openstreetmap.org/way/223021817) | FF Ohlsdorf (Wache ohne Namen) | Ohlsdorf | Name unbekannt |
| [w147199046](https://www.openstreetmap.org/way/147199046) | FF Kirchdorf an der Krems (Wache ohne Namen) | Kirchdorf an der Krems | Name unbekannt |
| [w86042947](https://www.openstreetmap.org/way/86042947) | FF Ried im Traunkreis (Wache ohne Namen) | Ried im Traunkreis | Name unbekannt |
| [w130450938](https://www.openstreetmap.org/way/130450938) | FF Asten (Wache ohne Namen) | Asten | Name unbekannt |
| [w87347673](https://www.openstreetmap.org/way/87347673) | FF Kirchberg-Thening (Wache ohne Namen) | Kirchberg-Thening | Name unbekannt |
| [w90051444](https://www.openstreetmap.org/way/90051444) | FF Wilhering (Wache ohne Namen) | Wilhering | Name unbekannt |
| [w500067068](https://www.openstreetmap.org/way/500067068) | FF Luftenberg an der Donau (Wache ohne Namen) | Luftenberg an der Donau | Name unbekannt |
| [w1420741747](https://www.openstreetmap.org/way/1420741747) | FF Münzbach (Wache ohne Namen) | Münzbach | Name unbekannt |
| [w320996172](https://www.openstreetmap.org/way/320996172) | FF Eberschwang (Wache ohne Namen) | Eberschwang | Name unbekannt |
| [n320947917](https://www.openstreetmap.org/node/320947917) | FF Altenfelden (Wache ohne Namen) | Altenfelden | Name unbekannt |
| [w159204704](https://www.openstreetmap.org/way/159204704) | FF Julbach (Wache ohne Namen) | Julbach | Name unbekannt |
| [w422927267](https://www.openstreetmap.org/way/422927267) | FF Freinberg (Wache ohne Namen) | Freinberg | Name unbekannt |
| [w289153813](https://www.openstreetmap.org/way/289153813) | FF Waldkirchen am Wesen (Wache ohne Namen) | Waldkirchen am Wesen | Name unbekannt |
| [w231021215](https://www.openstreetmap.org/way/231021215) | FF Reichraming (Wache ohne Namen) | Reichraming | Name unbekannt |
| [w30580377](https://www.openstreetmap.org/way/30580377) | FF St. Ulrich bei Steyr (Wache ohne Namen) | St. Ulrich bei Steyr | Name unbekannt |
| [w176862562](https://www.openstreetmap.org/way/176862562) | FF St. Ulrich bei Steyr (Wache ohne Namen) | St. Ulrich bei Steyr | Name unbekannt |
| [w140458165](https://www.openstreetmap.org/way/140458165) | FF Sierning (Wache ohne Namen) | Sierning | Name unbekannt |
| [n316233947](https://www.openstreetmap.org/node/316233947) | FF Sierning (Wache ohne Namen) | Sierning | Name unbekannt |
| [w115829381](https://www.openstreetmap.org/way/115829381) | FF Waldneukirchen (Wache ohne Namen) | Waldneukirchen | Name unbekannt |
| [w155704729](https://www.openstreetmap.org/way/155704729) | FF Altenberg bei Linz (Wache ohne Namen) | Altenberg bei Linz | Name unbekannt |
| [w159694302](https://www.openstreetmap.org/way/159694302) | FF Altenberg bei Linz (Wache ohne Namen) | Altenberg bei Linz | Name unbekannt |
| [w1414955873](https://www.openstreetmap.org/way/1414955873) | FF Gramastetten (Wache ohne Namen) | Gramastetten | Name unbekannt |
| [n1284492752](https://www.openstreetmap.org/node/1284492752) | FF Schenkenfelden (Wache ohne Namen) | Schenkenfelden | Name unbekannt |
| [w250010120](https://www.openstreetmap.org/way/250010120) | FF Attersee am Attersee (Wache ohne Namen) | Attersee am Attersee | Name unbekannt |
| [w1497647901](https://www.openstreetmap.org/way/1497647901) | FF Frankenburg am Hausruck (Wache ohne Namen) | Frankenburg am Hausruck | Name unbekannt |
| [w1125446951](https://www.openstreetmap.org/way/1125446951) | FF Seewalchen am Attersee (Wache ohne Namen) | Seewalchen am Attersee | Name unbekannt |
| [w83506114](https://www.openstreetmap.org/way/83506114) | FF Bad Wimsbach-Neydharting (Wache ohne Namen) | Bad Wimsbach-Neydharting | Name unbekannt |
| [w299221851](https://www.openstreetmap.org/way/299221851) | FF Schleißheim (Wache ohne Namen) | Schleißheim | Name unbekannt |

## 5. Typ/Zuordnung angenommen (10)

- FF Wels – Feuerwache Pernau (Wels, OSM-Name „Feuerwache Pernau“): Zuordnung zur FF der Gemeinde angenommen
- FF Auerbach – Löschzug Höring (Auerbach, OSM-Name „Löschzug Höring“): Zuordnung zur FF der Gemeinde angenommen
- FF St. Pantaleon (St. Pantaleon, OSM-Name „St. Pantaleon“): Typ FF angenommen (Name ohne „FF“)
- FF Ahorn/Kaltenbach (Bad Ischl, OSM-Name „Ahorn/Kaltenbach“): Typ FF angenommen (Name ohne „FF“)
- FF Bad Ischl – Feuerwache Reiterndorf (Bad Ischl, OSM-Name „Feuerwache Reiterndorf“): Zuordnung zur FF der Gemeinde angenommen
- FF Bad Ischl – Feuerwache Rettenbach-Steinfeld-Hinterstein (Bad Ischl, OSM-Name „Feuerwache Rettenbach-Steinfeld-Hinterstein“): Zuordnung zur FF der Gemeinde angenommen
- FF Bad Ischl – Feuerwache Sulzbach (Bad Ischl, OSM-Name „Feuerwache Sulzbach“): Zuordnung zur FF der Gemeinde angenommen
- FF Gmunden – Feuerwache Traunleiten (Gmunden, OSM-Name „Feuerwache Traunleiten“): Zuordnung zur FF der Gemeinde angenommen
- FF Niederranna (Hofkirchen im Mühlkreis, OSM-Name „Niederranna“): Typ FF angenommen (Name ohne „FF“)
- FF Miteregg-Haagen (Aschach an der Steyr, OSM-Name „Miteregg-Haagen“): Typ FF angenommen (Name ohne „FF“)

## 6. Betriebsfeuerwehren (10) und Berufsfeuerwehr (2 Wachen)

- BF Linz – Feuerwache Nord – Linz (r14024845)
- BF Linz – Hauptfeuerwache – Linz (w132815351)
- BtF Linz (Name unbekannt) – Linz (w124642958)
- BTF SKF Österreich AG – Steyr (n10700522015)
- BTF Steyr Automotive – Steyr (w381267417)
- Betriebsfeuerwehr Energie AG – Wels (w177554396)
- BTF AUSTRIA METALL AG – Braunau am Inn (n8145379649)
- BTF EnergieAG – St. Pantaleon (w317645214)
- Betriebsfeuerwehr UPM – Laakirchen (w557801471)
- Betriebsfeuerwehr Smurfit Westrock Nettingsdorf – Ansfelden (w137219926)
- Betriebsfeuerwehr Lenzing AG – Lenzing an der Ager (w135519472)
- Betriebsfeuerwehr Brauerei Zipf – Neukirchen an der Vöckla (n2732201706)

## 7. Ausgeschlossene OSM-Objekte (123)

| Grund | Anzahl |
|---|---:|
| außerhalb Oberösterreichs (Extrakt-Puffer) | 80 |
| keine Einsatzwache (Schule/Museum/Kommando o. Ä.) | 8 |
| Gebäude gehört zu Station (Duplikat) | 18 |
| Doppelerfassung derselben Wache | 15 |
| gleicher Name x m entfernt (Doppeleintrag?) | 2 |

- Bootshaus FW Wels (n755816908): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Altes Feuerwehrhaus Alkoven (w30328745): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Landesfeuerwehrkommando Oberösterreich (w88119317): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Altes Feuerwehrzeughaus (w103897382): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Landesfeuerwehrkommando Oberösterreich (w115557499): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Boothaus der Einsatzkräfte (w147845985): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- (ohne Namen) (w499228711): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- Landesfeuerwehrzentrum OÖ (w924332011): keine Einsatzwache (Schule/Museum/Kommando o. Ä.)
- FF Wesenufer (w289194922): gleicher Name 406 m entfernt (Doppeleintrag?) → behalten: w289153698
- FF Lachstatt (w825208678): gleicher Name 913 m entfernt (Doppeleintrag?) → behalten: w94629067

## 8. Einsatzgebiete

- 759 Gebiete mit zusammen 11 949 km² und 1 537 155 Einwohnern.
  Die Fläche ist leicht kleiner als die amtliche, weil die Grenzen auf 25 m vereinfacht sind.
- Fläche je Gebiet: min 0.47 km², Median 11.34 km², max 229.64 km².
- Einwohner je Gebiet: min 62, Median 1 146, max 57 030.
- **Einwohner geschätzt** bei 558 Gebieten: Die Gemeinde hat mehrere Wachen, die Aufteilung erfolgt über den Anteil der Wohngebäude in OSM.
- Methode: Voronoi der Wachen **innerhalb jeder Gemeinde**, auf die Gemeindegrenze zugeschnitten.
  Die Distanz ist euklidisch und berücksichtigt weder Straßen noch Flüsse oder Berge. Echte Pflichtbereichsgrenzen (Ortschaften) weichen ab.
