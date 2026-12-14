# Headless-Jahressimulation: Plausibilität gegen echte Zahlen

Erzeugt von `npm run sim:jahr` am 2026-12-14 15:46 UTC. Seed 20261214.
Simuliert werden ganz OÖ, 759 Gebiete und 26 Stichworte.
Gezählt sind **FF-Einsätze**, also Beteiligungen je Feuerwehr, wie in der LFV-Statistik. Brandsicherheitswachen sind nicht simuliert.

## 1. Gesamteinsätze je Jahr: Modell mit historischem Wetter gegen LFV

| Jahr | Modell | LFV (ohne BSW¹) | Abweichung |
|---|---:|---:|---:|
| 2023 | 53 589 | 57 164 | -6 % |

¹ BSW = Brandsicherheitswachen; für Jahre ohne Angabe ist das Mittel 2.145 abgezogen.

**Generatorjahre (2):** Mittel 48 823, SD 280 (0.6 %), Spanne 48 543–49 102. Ein reiner Poisson-Prozess hätte SD ≈ 221.

## 2. Kategorien (FF-Einsätze)

| Kategorie | 2023 | Modell-Mittel | LFV-Mittel |
|---|---:|---:|---:|
| brand | 5 996 (LFV 6 131) | 5 996 | 6 410 |
| bma | 6 846 (LFV 6 459) | 6 846 | 5 845 |
| vu | 2 893 (LFV 3 109) | 2 893 | 2 839 |
| sturm | 8 007 (LFV 8 905) | 8 007 | 6 553 |
| ueberflutung | 3 410 (LFV 3 766) | 3 410 | 3 197 |
| schadstoff | 3 389 (LFV 3 597) | 3 389 | 3 432 |
| technisch | 23 048 | 23 048 | Rest ≈ 22.500² |

² „Technisch, Rest“ hat keine LFV-Unterteilung; das Mittel 2023/2025 liegt bei 22.523 (siehe kalibrierung.md).

## 3. Ereignisse gegen LWZ-Alarmierungen (Untergrenze)

Die Landeswarnzentrale alarmiert nicht jedes Ereignis. Das Modell muss daher **mindestens** so viele Ereignisse liefern wie die LWZ.

| Kategorie | Modell-Ereignisse (Mittel) | LWZ 2020–2025 (Mittel) | Verhältnis |
|---|---:|---:|---:|
| brand | 3 657 | 3 132 | 1.17 ✓ |
| vu | 2 279 | 1 988 | 1.15 ✓ |
| bma | 3 382 | 2 046 | 1.65 ✓ |

## 4. Einsätze je Feuerwehr (hist-2023)

- **Median:** 51 Einsätze/Jahr. P10 20, P90 128, Maximum 1 286.
- **Mittel:** 71. Vergleich LFV: 906 Feuerwehren, ≈ 55.200 Einsätze → ≈ 61 je FF, inkl. BF und BtF mit sehr hohen Zahlen.
- **Bezirk Steyr-Land:** Modell 65 je Wache; BFK-Jahresbericht 2024: 2.264 Einsätze / 44 FF ≈ 51.
- **Tage ohne Einsatz:** Median 320 von 365.
- **Kleine Gebiete (< 1.500 Einwohner, 480 Wachen):** Median 37 Einsätze/Jahr, Median 331 Tage ohne Einsatz.
  Wochen ohne Einsatz sind dort also normal.

| Einsätze/Jahr | Wachen |
|---|---:|
| 0–9 | 8 |
| 10–19 | 62 |
| 20–39 | 191 |
| 40–79 | 296 |
| 80–159 | 160 |
| 160–399 | 34 |
| 400–… | 8 |

## 5. Bezirke (hist-2023) gegen LFV 2023

LFV-Bezirkswerte enthalten auch BtF-Einsätze; diese sind nicht simuliert. Die Zuordnung Ried/Schärding und Wels/Wels-Land ist unsicher.

| Bezirk | Modell Brand | LFV Brand | Modell Technik | LFV Technik | Summe Abw. |
|---|---:|---:|---:|---:|---:|
| Braunau | 1 016 | 591 | 3 454 | 3 252 | +16 % |
| Ried | 672 | 510 | 2 527 | 2 733 | -1 % |
| Schärding | 455 | 359 | 2 189 | 2 926 | -20 % |
| Rohrbach | 472 | 300 | 1 825 | 2 074 | -3 % |
| Eferding | 210 | 158 | 975 | 1 307 | -19 % |
| Urfahr-Umgebung | 747 | 419 | 2 138 | 2 571 | -4 % |
| Freistadt | 610 | 400 | 2 270 | 2 268 | +8 % |
| Perg | 613 | 359 | 2 002 | 1 369 | +51 % |
| Stadt Linz | 1 802 | 4 396 | 3 151 | 2 404 | -27 % |
| Grieskirchen | 481 | 438 | 2 185 | 1 970 | +11 % |
| Linz-Land | 1 252 | 1 218 | 3 093 | 3 438 | -7 % |
| Stadt Wels | 490 | 1 873 | 1 015 | 2 831 | -68 % |
| Stadt Steyr | 304 | 634 | 642 | 1 096 | -45 % |
| Wels-Land | 631 | 586 | 1 989 | 2 886 | -25 % |
| Vöcklabruck | 1 152 | 1 362 | 4 120 | 4 667 | -13 % |
| Gmunden | 947 | 1 114 | 2 745 | 2 929 | -9 % |
| Kirchdorf | 520 | 452 | 2 249 | 1 762 | +25 % |
| Steyr-Land | 468 | 401 | 2 178 | 1 698 | +26 % |

## 6. Monate (FF-Einsätze)

**2023** (LFV-Grafik; 2023 ohne BF Linz, BtF voestalpine und FF Wels):

| | Jän | Feb | Mär | Apr | Mai | Jun | Jul | Aug | Sep | Okt | Nov | Dez |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Modell Brand | 1 083 | 1 002 | 1 149 | 984 | 919 | 1 148 | 1 340 | 945 | 1 078 | 1 185 | 965 | 1 044 |
| LFV Brand | 885 | 883 | 921 | 923 | 893 | 1 292 | 1 475 | 985 | 963 | 1 063 | 915 | 1 031 |
| Modell Technik | 2 505 | 3 171 | 3 521 | 2 915 | 2 377 | 2 574 | 4 477 | 5 603 | 2 313 | 2 324 | 2 687 | 6 280 |
| LFV Technik | 1 508 | 2 884 | 1 686 | 2 116 | 2 354 | 2 827 | 4 602 | 5 659 | 2 851 | 2 065 | 2 063 | 9 509 |

## 7. Tagesgang Verkehrsunfälle (Anteil je Stunde)

| Stunde | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Modell % | 1.3 | 0.7 | 0.5 | 0.9 | 0.7 | 1.0 | 1.8 | 4.4 | 3.2 | 3.9 | 5.3 | 6.2 | 6.7 | 8.6 | 7.9 | 9.5 | 9.2 | 8.6 | 6.6 | 4.1 | 3.2 | 2.5 | 2.1 | 1.2 |
| Stat. Austria % | 1.1 | 0.8 | 0.6 | 0.5 | 0.6 | 1.3 | 2.7 | 5.1 | 3.9 | 4.3 | 5.3 | 6.1 | 6.5 | 7.3 | 7.9 | 8.2 | 9.0 | 8.5 | 6.5 | 4.6 | 3.3 | 2.6 | 2.0 | 1.4 |

## 7b. Großereignisse 2023: Modell mit echtem Wetter gegen LFV-Bericht

| Ereignis | Modell: Ereignisse | FF-Einsätze | beteiligte FF | max. Ereignisse/Stunde | LFV-2023 |
|---|---:|---:|---:|---:|---|
| Juli-Sturm (12.–13.7.2023) | 734 | 826 | 432 | 173 | „knapp 200 Feuerwehren zu über 400 Einsatzstellen“ |
| Unwetter Ende August (26.–28.8.2023) | 1 254 | 1 349 | 502 | 508 | „in den Spitzenzeiten mehr als 500 Notrufe pro Stunde“ |
| Schneewalze Anfang Dezember (1.–4.12.2023) | 907 | 999 | 449 | 37 | „über 430 Feuerwehren … über 790 Einsätze“ |
| Sturm Zoltan (21.–23.12.2023) | 3 143 | 3 316 | 686 | 149 | „600 Feuerwehren … mehr als 2.100 Einsätze“; „300 Notrufe in der Stunde vor Mitternacht“ |

Notrufe sind nicht gleich Einsätze: Zu einem Ereignis gehen oft mehrere Notrufe ein.

## 8. Unwetter-Häufung

| Lauf | max. Ereignisse/Stunde in OÖ | max. in einer Region |
|---|---:|---:|
| hist-2023 | 508 | 369 |
| gen-2031 | 312 | 308 |
| gen-2032 | 499 | 493 |
