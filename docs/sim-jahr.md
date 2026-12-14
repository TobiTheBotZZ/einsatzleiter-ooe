# Headless-Jahressimulation: Plausibilität gegen echte Zahlen

Erzeugt von `npm run sim:jahr` am 2026-12-14 16:03 UTC. Seed 20261214.
Simuliert werden ganz OÖ, 759 Gebiete und 26 Stichworte.
Gezählt sind **FF-Einsätze**, also Beteiligungen je Feuerwehr, wie in der LFV-Statistik. Brandsicherheitswachen sind nicht simuliert.

## 1. Gesamteinsätze je Jahr: Modell mit historischem Wetter gegen LFV

| Jahr | Modell | LFV (ohne BSW¹) | Abweichung |
|---|---:|---:|---:|
| 2015 | 48 374 | 59 928 | -19 % |
| 2016 | 49 380 | 51 311 | -4 % |
| 2017 | 48 909 | 61 060 | -20 % |
| 2018 | 49 260 | 60 489 | -19 % |
| 2019 | 49 955 | 56 807 | -12 % |
| 2020 | 48 880 | 46 782 | +4 % |
| 2021 | 51 966 | 50 258 | +3 % |
| 2022 | 52 211 | 46 040 | +13 % |
| 2023 | 52 445 | 57 164 | -8 % |
| 2024 | 55 147 | 60 972 | -10 % |
| 2025 | 47 264 | 44 169 | +7 % |

- **Mittel:** Modell 50 345, LFV 54 089 (-7 %).
- **Schwankung zwischen den Jahren (SD):** Modell 2 204 (4.4 %), LFV 6 229 (11.5 %).
- **Korrelation Modell–LFV über die Jahre:** r = 0.22. Das misst, ob das echte Wetter die guten und schlechten Jahre trifft.

¹ BSW = Brandsicherheitswachen; für Jahre ohne Angabe ist das Mittel 2.145 abgezogen.

**Generatorjahre (10):** Mittel 50 608, SD 3 725 (7.4 %), Spanne 46 311–58 413. Ein reiner Poisson-Prozess hätte SD ≈ 225.

## 2. Kategorien (FF-Einsätze)

| Kategorie | 2015 | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | Modell-Mittel | LFV-Mittel |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| brand | 6 242 | 6 001 | 6 336 | 7 250 | 7 197 | 7 249 | 6 044 (LFV 6 466) | 5 993 (LFV 7 262) | 6 238 (LFV 6 131) | 6 125 | 5 898 (LFV 5 780) | 6 416 | 6 410 |
| bma | 6 845 | 6 496 | 6 674 | 6 786 | 6 743 | 6 906 | 6 997 (LFV 4 863) | 6 801 (LFV 4 982) | 6 846 (LFV 6 459) | 6 942 | 6 981 (LFV 7 075) | 6 820 | 5 845 |
| vu | 2 827 | 2 820 | 2 842 | 2 912 | 2 781 | 2 856 | 2 728 (LFV 2 378) | 2 868 (LFV 3 033) | 2 893 (LFV 3 109) | 2 954 | 2 832 (LFV 2 836) | 2 847 | 2 839 |
| sturm | 5 193 | 4 034 | 4 618 | 3 891 | 4 961 | 4 549 | 6 392 (LFV 10 566) | 8 185 (LFV 4 399) | 6 366 (LFV 8 905) | 5 171 | 4 088 (LFV 2 343) | 5 223 | 6 553 |
| ueberflutung | 1 339 | 4 594 | 2 569 | 1 670 | 1 882 | 1 266 | 3 368 | 2 726 | 3 410 (LFV 3 766) | 8 556 | 2 364 (LFV 2 627) | 3 068 | 3 197 |
| schadstoff | 3 419 | 3 401 | 3 442 | 3 309 | 3 403 | 3 372 | 3 351 | 3 523 | 3 389 (LFV 3 597) | 3 409 | 3 472 (LFV 3 266) | 3 408 | 3 432 |
| technisch | 22 509 | 22 034 | 22 428 | 23 442 | 22 988 | 22 682 | 23 086 | 22 115 | 23 303 | 21 990 | 21 629 | 22 564 | Rest ≈ 22.500² |

² „Technisch, Rest“ hat keine LFV-Unterteilung; das Mittel 2023/2025 liegt bei 22.523 (siehe kalibrierung.md).

## 3. Ereignisse gegen LWZ-Alarmierungen (Untergrenze)

Die Landeswarnzentrale alarmiert nicht jedes Ereignis. Das Modell muss daher **mindestens** so viele Ereignisse liefern wie die LWZ.

| Kategorie | Modell-Ereignisse (Mittel) | LWZ 2020–2025 (Mittel) | Verhältnis |
|---|---:|---:|---:|
| brand | 3 969 | 3 132 | 1.27 ✓ |
| vu | 2 218 | 1 988 | 1.12 ✓ |
| bma | 3 392 | 2 046 | 1.66 ✓ |

## 4. Einsätze je Feuerwehr (hist-2023)

- **Median:** 50 Einsätze/Jahr. P10 20, P90 127, Maximum 1 278.
- **Mittel:** 69. Vergleich LFV: 906 Feuerwehren, ≈ 55.200 Einsätze → ≈ 61 je FF, inkl. BF und BtF mit sehr hohen Zahlen.
- **Bezirk Steyr-Land:** Modell 63 je Wache; BFK-Jahresbericht 2024: 2.264 Einsätze / 44 FF ≈ 51.
- **Tage ohne Einsatz:** Median 321 von 365.
- **Kleine Gebiete (< 1.500 Einwohner, 480 Wachen):** Median 37 Einsätze/Jahr, Median 332 Tage ohne Einsatz.
  Wochen ohne Einsatz sind dort also normal.

| Einsätze/Jahr | Wachen |
|---|---:|
| 0–9 | 6 |
| 10–19 | 68 |
| 20–39 | 197 |
| 40–79 | 295 |
| 80–159 | 150 |
| 160–399 | 35 |
| 400–… | 8 |

## 5. Bezirke (hist-2023) gegen LFV 2023

LFV-Bezirkswerte enthalten auch BtF-Einsätze; diese sind nicht simuliert. Die Zuordnung Ried/Schärding und Wels/Wels-Land ist unsicher.

| Bezirk | Modell Brand | LFV Brand | Modell Technik | LFV Technik | Summe Abw. |
|---|---:|---:|---:|---:|---:|
| Braunau | 1 049 | 591 | 3 285 | 3 252 | +13 % |
| Ried | 684 | 510 | 2 450 | 2 733 | -3 % |
| Schärding | 467 | 359 | 2 056 | 2 926 | -23 % |
| Rohrbach | 473 | 300 | 1 725 | 2 074 | -7 % |
| Eferding | 213 | 158 | 943 | 1 307 | -21 % |
| Urfahr-Umgebung | 759 | 419 | 2 077 | 2 571 | -5 % |
| Freistadt | 619 | 400 | 2 181 | 2 268 | +5 % |
| Perg | 615 | 359 | 1 927 | 1 369 | +47 % |
| Stadt Linz | 1 826 | 4 396 | 3 075 | 2 404 | -28 % |
| Grieskirchen | 493 | 438 | 2 081 | 1 970 | +7 % |
| Linz-Land | 1 280 | 1 218 | 2 961 | 3 438 | -9 % |
| Stadt Wels | 502 | 1 873 | 989 | 2 831 | -68 % |
| Stadt Steyr | 308 | 634 | 646 | 1 096 | -45 % |
| Wels-Land | 642 | 586 | 1 903 | 2 886 | -27 % |
| Vöcklabruck | 1 169 | 1 362 | 4 001 | 4 667 | -14 % |
| Gmunden | 978 | 1 114 | 2 727 | 2 929 | -8 % |
| Kirchdorf | 533 | 452 | 2 207 | 1 762 | +24 % |
| Steyr-Land | 474 | 401 | 2 127 | 1 698 | +24 % |

## 6. Monate (FF-Einsätze)

**2023** (LFV-Grafik; 2023 ohne BF Linz, BtF voestalpine und FF Wels):

| | Jän | Feb | Mär | Apr | Mai | Jun | Jul | Aug | Sep | Okt | Nov | Dez |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Modell Brand | 1 064 | 1 001 | 1 125 | 1 012 | 946 | 1 222 | 1 411 | 968 | 1 106 | 1 153 | 992 | 1 084 |
| LFV Brand | 885 | 883 | 921 | 923 | 893 | 1 292 | 1 475 | 985 | 963 | 1 063 | 915 | 1 031 |
| Modell Technik | 2 390 | 2 910 | 3 123 | 2 896 | 2 434 | 2 698 | 4 571 | 5 661 | 2 341 | 2 304 | 2 637 | 5 396 |
| LFV Technik | 1 508 | 2 884 | 1 686 | 2 116 | 2 354 | 2 827 | 4 602 | 5 659 | 2 851 | 2 065 | 2 063 | 9 509 |

**2025** (LFV-Grafik; 2023 ohne BF Linz, BtF voestalpine und FF Wels):

| | Jän | Feb | Mär | Apr | Mai | Jun | Jul | Aug | Sep | Okt | Nov | Dez |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Modell Brand | 1 165 | 884 | 1 085 | 1 079 | 1 004 | 1 176 | 1 220 | 1 049 | 1 064 | 1 101 | 1 038 | 1 014 |
| LFV Brand | 1 046 | 863 | 1 029 | 1 087 | 1 024 | 1 287 | 1 209 | 977 | 1 045 | 1 007 | 1 055 | 1 007 |
| Modell Technik | 2 532 | 1 833 | 2 235 | 2 181 | 2 606 | 2 893 | 5 571 | 4 645 | 2 679 | 2 559 | 2 401 | 2 250 |
| LFV Technik | 1 508 | 1 132 | 1 538 | 2 014 | 2 098 | 3 212 | 4 099 | 3 323 | 2 486 | 1 853 | 1 951 | 1 613 |

## 7. Tagesgang Verkehrsunfälle (Anteil je Stunde)

| Stunde | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Modell % | 1.3 | 0.9 | 0.6 | 0.6 | 0.5 | 1.1 | 2.2 | 3.9 | 3.2 | 4.1 | 5.4 | 6.5 | 6.8 | 7.9 | 7.9 | 8.5 | 9.5 | 8.7 | 6.5 | 4.8 | 3.2 | 2.6 | 2.1 | 1.4 |
| Stat. Austria % | 1.1 | 0.8 | 0.6 | 0.5 | 0.6 | 1.3 | 2.7 | 5.1 | 3.9 | 4.3 | 5.3 | 6.1 | 6.5 | 7.3 | 7.9 | 8.2 | 9.0 | 8.5 | 6.5 | 4.6 | 3.3 | 2.6 | 2.0 | 1.4 |

## 7b. Großereignisse 2023: Modell mit echtem Wetter gegen LFV-Bericht

| Ereignis | Modell: Ereignisse | FF-Einsätze | beteiligte FF | max. Ereignisse/Stunde | LFV-2023 |
|---|---:|---:|---:|---:|---|
| Juli-Sturm (12.–13.7.2023) | 595 | 679 | 378 | 122 | „knapp 200 Feuerwehren zu über 400 Einsatzstellen“ |
| Unwetter Ende August (26.–28.8.2023) | 1 336 | 1 434 | 512 | 523 | „in den Spitzenzeiten mehr als 500 Notrufe pro Stunde“ |
| Schneewalze Anfang Dezember (1.–4.12.2023) | 913 | 1 005 | 449 | 37 | „über 430 Feuerwehren … über 790 Einsätze“ |
| Sturm Zoltan (21.–23.12.2023) | 2 329 | 2 473 | 654 | 109 | „600 Feuerwehren … mehr als 2.100 Einsätze“; „300 Notrufe in der Stunde vor Mitternacht“ |

Notrufe sind nicht gleich Einsätze: Zu einem Ereignis gehen oft mehrere Notrufe ein.

## 8. Unwetter-Häufung

| Lauf | max. Ereignisse/Stunde in OÖ | max. in einer Region |
|---|---:|---:|
| hist-2015 | 462 | 461 |
| hist-2016 | 710 | 695 |
| hist-2017 | 570 | 569 |
| hist-2018 | 256 | 250 |
| hist-2019 | 188 | 186 |
| hist-2020 | 187 | 182 |
| hist-2021 | 587 | 578 |
| hist-2022 | 803 | 679 |
| hist-2023 | 523 | 388 |
| hist-2024 | 505 | 503 |
| hist-2025 | 755 | 741 |
| gen-2030 | 610 | 594 |
| gen-2031 | 289 | 196 |
| gen-2032 | 173 | 164 |
| gen-2033 | 713 | 709 |
| gen-2034 | 649 | 648 |
| gen-2035 | 486 | 484 |
| gen-2036 | 804 | 665 |
| gen-2037 | 181 | 174 |
| gen-2038 | 460 | 265 |
| gen-2039 | 866 | 719 |
