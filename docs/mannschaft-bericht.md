# Mannschaft und Verfügbarkeit (M4)

Erzeugt mit `npm run data:crew` am 2026-12-14.

## Quellen

| Größe | Quelle | Status |
|---|---|---|
| Mindestmannschaft 23, Grundstamm 12 + je Fahrzeug (KLF/LF 14, TLF/RLF 11, KDOF/HRF/ASF 6) | Oö. APV 2026, Anlage 4, Tab. 1 | amtlich |
| Maschinisten / Führen I je Fahrzeug | Oö. APV 2026, Anlage 4, Tab. 2 | amtlich |
| Atemschutzträger je AS-Fahrzeug 9/9/6/6/3 | Oö. APV 2026, Anlage 4, Tab. 3 | amtlich |
| BF ständig einsatzbereit: 3 Züge + 3 Nachrichtenpersonal | Oö. APV 2026, § 12 Abs. 10 | amtlich (Aufteilung auf 2 Wachen geschätzt) |
| rund 62 000 Aktive bei 909 Feuerwehren (Ø 68.2) | Oö. LFV Jahresbilanz 2025 | belegt |
| Kontrolle: Bezirk Steyr-Land 2.861 Aktive in 44 FF (Ø 65) | BFK Steyr-Land, Jahresbericht 2024 | belegt |
| Erwerbstätigenquote 15–64 und Auspendleranteil je Gemeinde | Statistik Austria, AEST 2024 | belegt |
| Einsatzstunden: 686.266 h bei 63.117 Einsätzen (2024), 540.184 h bei 46.711 (2025) → rund 11 Personenstunden je FF-Einsatz | Oö. LFV Jahresbilanzen | Kalibrierziel |
| Antwortwahrscheinlichkeit nach Tageszeit/Erwerb, Eintreffzeiten, Ausrückregel, Erschöpfung, Atemschutz-Rotation | – | **geschätzt** (keine öffentliche Erhebung für Österreich gefunden) |

## Ergebnis (öffentliche FF-Wachen)

- Wachen: 757, Aktive gesamt 51 617 (Ø 68.2; Median 60, 10–90 %: 42–104)
- Kalibrierfaktor gegenüber APV-Mindeststärke: 1.83. Wachen unter APV-Soll (nach Streuung): 0
- Atemschutzträger gesamt 16 743, Maschinisten 11 364, Führungskräfte 6 204
- Auspendleranteil der Standortgemeinden: Median 77 %, 10–90 %: 62–84 %
- Gemeinden ohne AEST-Wert (Ersatz 75 % / 60 %): keine
- Echte Mannschaftsdaten aus `data/fleets.json`: 0
- Rettungsdienststellen (OSM): 122, Polizeidienststellen (OSM): 139

## Tagesalarmsicherheit – Beispiel Median-FF (FF Rainbach, 60 Aktive, Auspendler 84 %)

Erwartete Zahl der Mitglieder, die auf einen Alarm ins Feuerwehrhaus kommen (geschätztes Profil, Februar, keine Ferien):

| Uhrzeit | Werktag gesamt | davon AS | Sonntag gesamt | davon AS |
|---|---|---|---|---|
| 03:00 | 24.0 | 9.6 | 24.0 | 9.6 |
| 06:00 | 15.7 | 7.0 | 21.0 | 8.4 |
| 08:00 | 10.3 | 5.5 | 21.0 | 8.4 |
| 10:00 | 10.3 | 5.5 | 21.0 | 8.4 |
| 12:00 | 10.3 | 5.5 | 21.0 | 8.4 |
| 14:00 | 10.3 | 5.5 | 21.0 | 8.4 |
| 16:00 | 10.3 | 5.5 | 21.0 | 8.4 |
| 18:00 | 27.0 | 10.8 | 27.0 | 10.8 |
| 20:00 | 27.0 | 10.8 | 27.0 | 10.8 |
| 22:00 | 27.0 | 10.8 | 27.0 | 10.8 |

## Was das Spiel daraus macht

- Bei einer Alarmierung entscheidet der Zufall (deterministisch je Alarm) für jedes Mitglied, ob und wann es im Feuerwehrhaus eintrifft.
- Fahrzeuge werden in der gewählten Reihenfolge besetzt (Maschinist, Gruppenkommandant, Atemschutzträger zuerst).
- Ausrückregel (Spielregel, geschätzt): voll → sofort; Löschfahrzeug mit Staffel (1:5) nach 2 min Wartezeit; spätestens nach 10 min mit Trupp (1:2). Ohne Ausrückmeldung nach 10 min alarmiert die LWZ die nächste Feuerwehr.
- Atemschutz: je Trupp 2 Geräteträger + einsatzbereiter Sicherungstrupp (2) an der Einsatzstelle, höchstens 2 Flaschen je Träger, 20 min Erholung (Annahme nach gängiger Praxis).
- Erschöpfung: ab 2 h vor Ort sinkt die Leistung bis 60 % nach 6 h; Mitglieder nach langen Einsätzen sind 8 h lang seltener verfügbar.

Echte Werte deiner Feuerwehr (Aktivstand, Atemschutzträger, Maschinisten) kannst du in `data/fleets.json` unter `feuerwehren.<Stations-ID>.mannschaft` eintragen.
