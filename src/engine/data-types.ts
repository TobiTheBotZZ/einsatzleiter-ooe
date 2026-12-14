// Datenformate der statischen Dateien in /data (von scripts/ erzeugt, von App und Engine gelesen).

/** FF = Freiwillige Feuerwehr, BF = Berufsfeuerwehr, BtF = Betriebsfeuerwehr. */
export type FeuerwehrTyp = 'FF' | 'BF' | 'BtF' | 'unbekannt';

export type Datenquelle = 'osm' | 'statistik-austria' | 'geschaetzt' | 'manuell';

export interface Station {
  /** Stabile ID aus OSM, z. B. "n123", "w456", "r789". */
  id: string;
  /** Anzeigename, normalisiert ("FF Musterdorf"). */
  name: string;
  /** Originaler OSM-Name (leer, falls keiner). */
  osmName: string;
  typ: FeuerwehrTyp;
  lon: number;
  lat: number;
  /** Gemeindekennziffer (Statistik Austria) des Standorts. */
  gkz: string;
  gemeinde: string;
  bezirk: string;
  /** true, wenn der Name auf einen Löschzug/eine Zeugstätte einer größeren FF hindeutet. */
  teilstandort: boolean;
  /** Hinweise zur Datenqualität (für Bericht und UI). */
  hinweise: string[];
}

export interface StationsFile {
  meta: DatenMeta & { anzahl: Record<FeuerwehrTyp, number> };
  stationen: Station[];
}

export interface DatenMeta {
  erzeugt: string;
  quellen: { name: string; stand: string; lizenz: string; url?: string }[];
}

export interface GemeindeProps {
  gkz: string;
  name: string;
  bezirkGkz: string;
  bezirk: string;
  einwohner: number;
  einwohnerStand: string;
}

export interface AreaProps {
  stationId: string;
  /** Alle Gemeinden, die (ganz oder teilweise) zum Gebiet gehören. */
  gkz: string[];
  /** Gemeinden ohne eigene Station, die diesem Gebiet zugeschlagen wurden. */
  zugeschlageneGemeinden: string[];
  flaecheKm2: number;
  einwohner: number;
  /** 'statistik-austria' = ganze Gemeinde(n); 'geschaetzt' = Aufteilung über Gebäudeanteil. */
  einwohnerQuelle: Datenquelle;
  gebaeude: number;
  nachbarn: string[];
}
