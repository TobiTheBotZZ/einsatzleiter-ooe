// Ereignisgenerator: inhomogener Poisson-Prozess je Gebiet, Stichwort und Stunde mit zählerbasiertem Zufall.
// Ergebnis ist unabhängig davon, welche Gebiete gleichzeitig simuliert werden (App: eigenes Gebiet + Umfeld,
// Headless: ganz OÖ) und in welchen Schritten simuliert wird.
import { haversineM } from '../geo/geo';
import { hash, poisson, strKey, uniform } from '../rng';
import { STUNDE_MS } from '../time/calendar';
import type { WetterQuelle } from '../weather/source';
import type { EinsatzModell, Gebiet } from './model';

export interface Ereignis {
  id: string;
  /** Alarmzeit (UTC ms) */
  t: number;
  gebietId: string;
  stichwort: string;
  alarmstufe: 1 | 2 | 3;
  /** Alarmierte Wachen; [0] = zuständige Feuerwehr */
  alarmiert: string[];
  meldung: string;
}

const K_EREIGNIS = 0x65726569;

export class Generator {
  private gebietKey = new Map<string, number>();
  private umfeldCache = new Map<string, string[]>();
  constructor(
    readonly modell: EinsatzModell,
    readonly seed: number,
  ) {
    for (const g of modell.gebiete) this.gebietKey.set(g.id, strKey(g.id));
  }

  /** Nachbarwachen nach Entfernung: 1. Ring (angrenzend), dann 2. Ring */
  umfeld(gebietId: string): string[] {
    const c = this.umfeldCache.get(gebietId);
    if (c) return c;
    const g = this.modell.gebietById.get(gebietId)!;
    const dist = (id: string) => {
      const o = this.modell.gebietById.get(id)!;
      return haversineM([g.lon, g.lat], [o.lon, o.lat]);
    };
    const ring1 = [...g.nachbarn].sort((a, b) => dist(a) - dist(b));
    const ring2 = [
      ...new Set(ring1.flatMap((n) => this.modell.gebietById.get(n)?.nachbarn ?? [])),
    ].filter((id) => id !== gebietId && !ring1.includes(id));
    ring2.sort((a, b) => dist(a) - dist(b));
    const r = [...ring1, ...ring2];
    this.umfeldCache.set(gebietId, r);
    return r;
  }

  /**
   * Ereignisse einer Stunde für die angegebenen Gebiete.
   * Zeitlich sortiert; deterministisch aus (Seed, Gebiet, Stichwort, Stunde).
   */
  stunde(h: number, gebiete: Iterable<Gebiet>, q: WetterQuelle): Ereignis[] {
    const m = this.modell;
    const out: Ereignis[] = [];
    // zeit- und regionsabhängige Faktoren einmal je Stunde
    const zf = m.stichworte.map((_, k) => m.zeitFaktoren(k, h));
    const wf = new Map<string, number[]>();
    for (const g of gebiete) {
      let w = wf.get(g.region);
      if (!w) {
        w = m.wetterFaktoren(g.region, h, q);
        wf.set(g.region, w);
      }
      const gk = this.gebietKey.get(g.id)!;
      for (let k = 0; k < m.stichworte.length; k++) {
        const e = m.exposition(g.id, k);
        if (e <= 0 || w[k]! <= 0) continue;
        const sw = m.stichworte[k]!;
        const z = zf[k]!;
        let lambda = (m.p.raten[sw.id] ?? 0) * e * z.tageszeit * z.wochentag * z.saison * z.ferien * w[k]!;
        if (lambda <= 0) continue;
        // Zellfaktor nur bei Bedarf (teuer, aber selten ≠ 1)
        if (sw.id === 'T-WASSER-EIN' || sw.id === 'T-STURM' || sw.id === 'T-MURE' || sw.id === 'T-BAUM')
          lambda *= m.zellFaktor(this.seed, g.region, h, g, q);
        const n = poisson(lambda, this.seed, K_EREIGNIS, gk, k, h);
        for (let i = 0; i < n; i++) out.push(this.erzeuge(g, k, h, i, gk));
      }
    }
    out.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
    return out;
  }

  private erzeuge(g: Gebiet, k: number, h: number, i: number, gk: number): Ereignis {
    const sw = this.modell.stichworte[k]!;
    const s = this.seed;
    const t = h * STUNDE_MS + Math.floor(uniform(s, K_EREIGNIS, gk, k, h, i, 1) * STUNDE_MS);
    // Zahl alarmierter FF: 1 + Poisson(mehrfach − 1), höchstens 8
    const zusatz = Math.min(7, poisson(Math.max(0, sw.mehrfach - 1), s, K_EREIGNIS, gk, k, h, i, 2));
    const umfeld = this.umfeld(g.id);
    const alarmiert = [g.id, ...umfeld.slice(0, zusatz)];
    const meldung = sw.meldung[hash(s, K_EREIGNIS, gk, k, h, i, 3) % sw.meldung.length]!;
    return {
      id: `${h.toString(36)}-${gk.toString(36)}-${k}-${i}`,
      t,
      gebietId: g.id,
      stichwort: sw.id,
      alarmstufe: sw.alarmstufe,
      alarmiert,
      meldung,
    };
  }
}
