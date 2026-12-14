// Spielsimulation für die eigene Feuerwehr: Spielzeit, Zeitraffer, Nachsimulation, nächster Alarm.
// Reine Logik (kein DOM). Ereignisse sind deterministisch (Seed), daher ist Vorspulen ein Scan.
import { Generator, type Ereignis } from '../incidents/generator';
import { migriereEinsatz, type Einsatz, type Einsatzbericht, type FahrzeugZustand } from '../operation/einsatz';
import type { Route } from '../routing/route';
import type { EinsatzModell, Gebiet } from '../incidents/model';
import { STUNDE_MS } from '../time/calendar';
import type { WetterModus, WetterQuelle } from '../weather/source';

export type Rate = 0 | 1 | 10 | 60;

/**
 * Spielstand-Version. Änderungen am Format bekommen eine neue Nummer und eine Migration in MIGRATIONEN.
 *  1 = M2 (Zeit, Alarme)   2 = M3/M4 (Fahrzeuge, Einsätze mit Mannschaft, Routen, Berichte)
 */
export const SPIELSTAND_VERSION = 2;

export interface SimZustand {
  version: number;
  seed: number;
  heimId: string;
  wetterModus: WetterModus;
  /** nur Modus historisch */
  wetterJahr?: number;
  /** Spielzeit UTC ms */
  spielzeit: number;
  rate: Rate;
  /** Echtzeit (ms) beim letzten Speichern – für Nachsimulation bei geschlossener App */
  echtzeitAnker: number;
  /** Alarme der eigenen FF (neueste zuerst, gekürzt) */
  alarme: Ereignis[];
  /** IDs quittierter Alarme */
  quittiert: string[];
  /** Fahrzeugzustände: eigene + an Einsätzen beteiligte Fahrzeuge anderer FF (M3) */
  fahrzeuge: Record<string, FahrzeugZustand>;
  /** laufende bzw. noch nicht abgeschlossene Einsätze (Fahrzeuge in Rückfahrt/Wiederherstellung) */
  einsaetze: Einsatz[];
  /** Anfahrtsrouten je Fahrzeug (für Karte und Positionen) */
  routen: Record<string, Route>;
  /** Einsatzberichte (neueste zuerst) */
  berichte: (Einsatzbericht & { id: string; ort: string })[];
}

type Roh = Record<string, unknown> & Partial<SimZustand>;

/** Migrationskette: MIGRATIONEN[v] hebt einen Spielstand von Version v auf v + 1 */
const MIGRATIONEN: Record<number, (z: Roh) => void> = {
  // 1 → 2: Fahrzeuge, Einsätze, Routen, Berichte (M3); Einsatzfelder für Mannschaft/Atemschutz/NPC (M4, s. u.)
  1: (z) => {
    z.fahrzeuge ??= {};
    z.einsaetze ??= [];
    z.routen ??= {};
    z.berichte ??= [];
  },
};

/** Ist das ein (ggf. älterer) Spielstand, den diese Version lesen kann? */
export function lesbarerSpielstand(z: unknown): z is SimZustand {
  if (!z || typeof z !== 'object') return false;
  const r = z as Roh;
  const v = typeof r.version === 'number' ? r.version : 1;
  return v >= 1 && v <= SPIELSTAND_VERSION && typeof r.heimId === 'string' && typeof r.seed === 'number' && typeof r.spielzeit === 'number' && Array.isArray(r.alarme);
}

/** Spielstand auf die aktuelle Version heben (idempotent) */
export function migriere(z: SimZustand): SimZustand {
  const r = z as unknown as Roh;
  let v = typeof r.version === 'number' ? r.version : 1;
  while (v < SPIELSTAND_VERSION) MIGRATIONEN[v++]?.(r);
  z.version = SPIELSTAND_VERSION;
  z.quittiert ??= [];
  z.fahrzeuge ??= {};
  z.einsaetze ??= [];
  z.routen ??= {};
  z.berichte ??= [];
  z.einsaetze.forEach(migriereEinsatz);
  return z;
}

export interface Schritt {
  /** neue Alarme der eigenen FF */
  alarme: Ereignis[];
  /** sonstige neue Ereignisse im Umfeld (eigene FF nicht alarmiert) */
  umfeld: Ereignis[];
  /** true, wenn wegen eines Alarms angehalten wurde */
  angehalten: boolean;
}

const MAX_ALARME = 300;

export class Simulation {
  readonly gen: Generator;
  readonly relevant: Gebiet[];
  private stundeCache = new Map<number, Ereignis[]>();

  constructor(
    readonly modell: EinsatzModell,
    public quelle: WetterQuelle,
    readonly z: SimZustand,
  ) {
    this.gen = new Generator(modell, z.seed);
    const ids = [z.heimId, ...this.gen.umfeld(z.heimId)];
    this.relevant = ids.map((id) => modell.gebietById.get(id)).filter((g): g is Gebiet => !!g);
  }

  /** Alle Ereignisse der relevanten Gebiete in Stunde h (gecacht) */
  ereignisseStunde(h: number): Ereignis[] {
    let e = this.stundeCache.get(h);
    if (!e) {
      e = this.gen.stunde(h, this.relevant, this.quelle);
      if (this.stundeCache.size > 500) this.stundeCache.clear();
      this.stundeCache.set(h, e);
    }
    return e;
  }

  istAlarm(e: Ereignis): boolean {
    return e.alarmiert.includes(this.z.heimId);
  }

  /**
   * Spielzeit von z.spielzeit bis `bis` vorrücken. Mit stopBeiAlarm hält die Zeit beim ersten Alarm der
   * eigenen FF an (Spielzeit = Alarmzeit). Ereignisse exakt auf der Startzeit gelten als bereits verarbeitet.
   */
  vorwaerts(bis: number, stopBeiAlarm: boolean): Schritt {
    const res: Schritt = { alarme: [], umfeld: [], angehalten: false };
    const von = this.z.spielzeit;
    if (bis <= von) return res;
    for (let h = Math.floor(von / STUNDE_MS); h * STUNDE_MS <= bis; h++) {
      for (const e of this.ereignisseStunde(h)) {
        if (e.t <= von || e.t > bis) continue;
        if (this.istAlarm(e)) {
          res.alarme.push(e);
          this.z.alarme.unshift(e);
          if (this.z.alarme.length > MAX_ALARME) this.z.alarme.length = MAX_ALARME;
          if (stopBeiAlarm) {
            this.z.spielzeit = e.t;
            res.angehalten = true;
            return res;
          }
        } else res.umfeld.push(e);
      }
    }
    this.z.spielzeit = bis;
    return res;
  }

  /** Nächster Alarm der eigenen FF ab Spielzeit (ohne Zustand zu ändern); höchstens maxStunden voraus */
  naechsterAlarm(maxStunden = 24 * 400): Ereignis | undefined {
    const von = this.z.spielzeit;
    const h0 = Math.floor(von / STUNDE_MS);
    for (let h = h0; h < h0 + maxStunden; h++) {
      const e = this.gen.stunde(h, this.relevant, this.quelle).find((x) => x.t > von && this.istAlarm(x));
      if (e) return e;
    }
    return undefined;
  }

  /** Zeit, die bei geschlossener App vergangen ist, in Spielzeit umrechnen (Zeitraffer bleibt erhalten). */
  nachsimulationsZiel(jetzt: number): number {
    const rate = this.z.rate === 0 ? 0 : this.z.rate;
    return this.z.spielzeit + Math.max(0, jetzt - this.z.echtzeitAnker) * rate;
  }
}

export function neuerZustand(heimId: string, seed: number, start: number, wetterModus: WetterModus = 'generator', wetterJahr?: number): SimZustand {
  return {
    version: SPIELSTAND_VERSION,
    seed,
    heimId,
    wetterModus,
    wetterJahr,
    spielzeit: start,
    rate: 1,
    echtzeitAnker: Date.now(),
    alarme: [],
    quittiert: [],
    fahrzeuge: {},
    einsaetze: [],
    routen: {},
    berichte: [],
  };
}
