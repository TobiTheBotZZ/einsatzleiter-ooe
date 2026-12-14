# Fuhrpark-Bericht (automatisch erzeugt)

Erzeugt von `scripts/build-fleets.ts`. Quellen: 
- Oö. Feuerwehr-Ausrüstungs- und Planungsverordnung, LGBl. Nr. 53/2026, §§ 11, 12 (Pflichtbereichsklassen, Mindestausrüstung)
- Oö. LFV-RL FA 50 „Ausrüstung“ (Fahrzeugtypen/Ausrüstungspakete)
- Statistik Austria: Bevölkerung 1.1.2026; Gebäude- und Wohnungsregister 1.1.2025 (Wohngebäude, Spalte wgeb)
- Verteilung der Fahrzeuge auf die Wachen eines Pflichtbereichs, Fahrzeugvarianten, MTF und Hubrettungs-Standorte: geschätzt

Echte Fuhrparks aus `data/fleets.json`: **0**. Alle anderen sind **generiert** und im Spiel als „Fuhrpark geschätzt“ markiert.

## Pflichtbereichsklassen der 438 Gemeinden (APV § 11)

| Klasse | Gemeinden |
|---:|---:|
| 1 | 24 |
| 2 | 164 |
| 3 | 153 |
| 4 | 76 |
| 5 | 12 |
| 6 | 5 |
| 7 | 2 |
| 8 | 1 |
| 9 | 1 |

## Fahrzeuge gesamt (alle Wachen)

| Typ | Anzahl | Quelle Typdaten |
|---|---:|---|
| Kleinlöschfahrzeug (Basisfahrzeug) | 618 | Oö. LFV-RL FA 50 (Ausrüstungspakete): Tragkraftspritze PFPN 10-1000, kein Atemschutzpaket, Sturmschaden; Besatzung, Atemschutzgeräte, vmax geschätzt |
| Kleinlöschfahrzeug Logistik | 65 | Oö. LFV-RL FA 50 (Ausrüstungspakete): wie KLF, Rollcontainer; Besatzung, Atemschutzgeräte, vmax geschätzt |
| Löschfahrzeug | 104 | Oö. LFV-RL FA 50 (Ausrüstungspakete): Atemschutzpaket Pumpenfahrzeug, Starkregen, Technisch Klein; Besatzung, Atemschutzgeräte, vmax geschätzt |
| Tanklöschfahrzeug 1000 | 49 | Oö. LFV-RL FA 50 (Ausrüstungspakete): Atemschutzpaket/Brandbekämpfung wasserführend, kein Starkregen; Pumpe Besatzung, Atemschutzgeräte, vmax geschätzt |
| Tanklöschfahrzeug 2000 | 176 | Oö. LFV-RL FA 50 (Ausrüstungspakete): + Starkregen, Pölzen, Schadstoff Basis, Schaum; Pumpe Besatzung, Atemschutzgeräte, vmax geschätzt |
| Tanklöschfahrzeug 4000 | 28 | Oö. LFV-RL FA 50 (Ausrüstungspakete): wie TLF 2000; Besatzung 1:5 und Pumpe Besatzung, Atemschutzgeräte, vmax geschätzt |
| Tanklöschfahrzeug 2000 mit Bergeausrüstung | 206 | Oö. LFV-RL FA 50 (Ausrüstungspakete): TLF 2000 + VU Menschenrettung; Besatzung, Atemschutzgeräte, vmax geschätzt |
| Rüstlöschfahrzeug 2000 | 33 | Oö. LFV-RL FA 50 (Ausrüstungspakete): + Seilwinde, Greifzug, VU Menschenrettung; Besatzung, Atemschutzgeräte, vmax geschätzt |
| Großtanklöschfahrzeug | 1 | APV § 12 (Typ); Werte Besatzung, Atemschutzgeräte, vmax geschätzt |
| Kommandofahrzeug | 245 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Mannschaftstransportfahrzeug | 300 | nicht Teil der APV-Mindestausrüstung; häufig vorhanden – Besatzung, Atemschutzgeräte, vmax geschätzt |
| Lastfahrzeug | 22 | APV § 12 (Typ, Ladefläche ab 12 t); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Logistikfahrzeug | 9 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Schweres Rüstfahrzeug | 9 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Hubrettungsfahrzeug (Drehleiter/TMB) | 24 | APV § 12 Abs. 3a; Atemschutz laut LFV-FAQ APV 2026; Rest geschätzt |
| Öleinsatzfahrzeug | 4 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Atemschutzfahrzeug | 4 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Schlauchfahrzeug | 4 | APV § 12 (Typ); Besatzung, Atemschutzgeräte, vmax geschätzt |
| Kranfahrzeug | 1 | APV § 12 (Typ, Lastmoment ≥ 300 kNm); Rest geschätzt |

## Was geschätzt ist

- **Verteilung auf die Wachen eines Pflichtbereichs:** Hauptwache bekommt KDOF/1. TLF/Sonderfahrzeuge, Basisfahrzeuge gehen zuerst an Wachen ohne taktisches Fahrzeug (APV § 12 Abs. 8). Die echte Verteilung legt die Gefahrenabwehr- und Entwicklungsplanung fest.
- **Varianten:** RLF statt TLF (APV § 12 Abs. 5) an 35 % der Hauptwachen ab Klasse 4; LF statt KLF an 35 % der größeren Wachen; TLF 4000/1000 vereinzelt.
- **Hubrettung:** Klassen 8/9 laut APV; die Bestandsstandorte in kleineren Klassen sind nicht öffentlich. Annahme: Hauptwache ab Klasse 5.
- **Hydraulischer Rettungssatz:** ab Klasse 3 mindestens einer im Pflichtbereich (Annahme). Kleinere Pflichtbereiche müssen bei eingeklemmten Personen nachalarmieren.
- **MTF:** nicht Teil der Mindestausrüstung, aber verbreitet; ≈ 70 % der Hauptwachen ab Klasse 2.
- **Besatzung, Pumpenleistung der Einbaupumpen, Atemschutzgeräte, Höchstgeschwindigkeit** je Typ (siehe Spalte Quelle).
