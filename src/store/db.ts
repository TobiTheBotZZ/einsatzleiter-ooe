// Persistenz in IndexedDB (Schlüssel-Wert). Der Spielstand („sim“) ist versioniert und wird beim Laden migriert
// (src/engine/sim/simulation.ts: SPIELSTAND_VERSION, MIGRATIONEN).
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface Spielstand {
  version: 1;
  /** Gewählte (übernommene) Feuerwehr */
  stationId: string;
  gewaehltAm: string;
}

export type Kartenhintergrund = 'basemap' | 'osm' | 'offline';

export interface Einstellungen {
  karte: Kartenhintergrund;
  /** Farbschema (ab M5) */
  thema?: 'sonne' | 'system' | 'hell' | 'dunkel';
}

interface Schema extends DBSchema {
  kv: { key: string; value: unknown };
}

const DB_NAME = 'einsatzleiter-ooe';
let dbp: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  dbp ??= openDB<Schema>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('kv');
    },
  });
  return dbp;
}

export async function lade<T>(key: string): Promise<T | undefined> {
  try {
    return (await (await db()).get('kv', key)) as T | undefined;
  } catch {
    return undefined; // z. B. privater Modus ohne IndexedDB
  }
}

export async function speichere(key: string, value: unknown): Promise<void> {
  try {
    await (await db()).put('kv', value, key);
  } catch (e) {
    console.warn('Speichern fehlgeschlagen', e);
  }
}

export async function loesche(key: string): Promise<void> {
  try {
    await (await db()).delete('kv', key);
  } catch {
    /* ignorieren */
  }
}
