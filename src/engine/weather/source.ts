// Wetterquellen: Historisch (Wiedergabe echter Stundenwerte), Generator (Block-Bootstrap aus den
// echten Reihen 2015–2025), Live (von der App geladene Open-Meteo-Werte). Alle liefern stündliches
// Wetter je Klimaregion und daraus abgeleitet die Wetterlage für das λ-Modell.
import { hash, uniform } from '../rng';
import { STUNDE_MS, TAG_MS } from '../time/calendar';
import { KLIMAREGIONEN, type KlimaRegion, type Wetter, type WetterJahr, type WetterLage } from './types';

export type WetterModus = 'generator' | 'historisch' | 'live';

/** Dekodierte Jahresreihe einer Region (physikalische Einheiten). */
export interface Reihe {
  t: Float32Array;
  rr: Float32Array;
  ffx: Float32Array;
  sh: Float32Array;
  rf: Float32Array;
  so: Float32Array;
}

export interface JahresDaten {
  jahr: number;
  startUtc: number;
  regionen: Record<KlimaRegion, Reihe>;
  /** Tagessummen Niederschlag je Region (für Indizes) */
  tagesNs: Record<KlimaRegion, Float32Array>;
}

export function dekodiere(j: WetterJahr): JahresDaten {
  const startUtc = Date.UTC(j.jahr, 0, 1);
  const regionen = {} as JahresDaten['regionen'];
  const tagesNs = {} as JahresDaten['tagesNs'];
  for (const r of KLIMAREGIONEN) {
    const src = j.regionen[r];
    const f = (a: number[], s: number) => Float32Array.from(a, (v) => v * s);
    const reihe: Reihe = {
      t: f(src.t, j.skala.t),
      rr: f(src.rr, j.skala.rr),
      ffx: f(src.ffx, j.skala.ffx),
      sh: f(src.sh, j.skala.sh),
      rf: f(src.rf, j.skala.rf),
      so: f(src.so, j.skala.so),
    };
    regionen[r] = reihe;
    const tage = Math.floor(reihe.rr.length / 24);
    const ts = new Float32Array(tage);
    for (let d = 0; d < tage; d++) {
      let s = 0;
      for (let h = 0; h < 24; h++) s += reihe.rr[d * 24 + h]!;
      ts[d] = s;
    }
    tagesNs[r] = ts;
  }
  return { jahr: j.jahr, startUtc, regionen, tagesNs };
}

const LEER: Wetter = { t: 10, rr: 0, ffx: 3, sh: 0, rf: 75, so: 0 };

/** Verweis auf eine Quell-Stunde in den historischen Daten. */
interface QuellStunde {
  jahr: JahresDaten;
  index: number;
}

export abstract class WetterQuelle {
  abstract readonly modus: WetterModus;
  /** Quell-Stunde für UTC-Stundenindex (Stunden seit Epoche) oder undefined */
  protected abstract quelle(h: number): QuellStunde | undefined;
  /** Quell-Tagessumme für UTC-Tagesindex */
  protected abstract tagesSumme(region: KlimaRegion, tagIndex: number): number;

  private lageCache = new Map<number, WetterLage>();

  wetter(region: KlimaRegion, h: number): Wetter {
    const q = this.quelle(h);
    if (!q) return LEER;
    const r = q.jahr.regionen[region];
    const i = q.index;
    return { t: r.t[i]!, rr: r.rr[i]!, ffx: r.ffx[i]!, sh: r.sh[i]!, rf: r.rf[i]!, so: r.so[i]! };
  }

  /** Abgeleitete Wetterlage (gecacht je Region und Stunde). */
  lage(region: KlimaRegion, h: number): WetterLage {
    const key = h * 4 + KLIMAREGIONEN.indexOf(region);
    const c = this.lageCache.get(key);
    if (c) return c;
    const w = this.wetter(region, h);
    let ns72h = 0;
    for (let k = 0; k < 72; k++) ns72h += this.wetter(region, h - k).rr;
    const tag = Math.floor(h / 24);
    let ns21 = 0;
    for (let d = 1; d <= 21; d++) ns21 += this.tagesSumme(region, tag - d);
    const monat = new Date(h * STUNDE_MS).getUTCMonth() + 1;
    const l: WetterLage = {
      regen: w.rr >= 0.1 && w.t > 1.5,
      starkregen: w.rr >= 10,
      schneefall: w.rr >= 0.1 && w.t <= 1,
      glaette: w.t <= 0.5 && (w.rr > 0 || w.rf >= 95),
      nebel: w.rf >= 97 && w.ffx < 3 && w.rr === 0,
      sturm: w.ffx >= 20,
      orkan: w.ffx >= 28,
      gewitter: w.rr >= 8 && monat >= 5 && monat <= 9 && w.t >= 14,
      hitze: w.t >= 30,
      frost: w.t <= 0,
      schneedecke: w.sh >= 5,
      // 45 mm in 21 Tagen ≈ 2/3 des langjährigen Mittels in Linz (≈ 2,3 mm/Tag) → darunter wird es trocken
      trockenheit: Math.max(0, Math.min(1, 1 - ns21 / 45)),
      ns72h,
    };
    if (this.lageCache.size > 200_000) this.lageCache.clear();
    this.lageCache.set(key, l);
    return l;
  }
}

/** Wiedergabe der echten Stundenwerte; außerhalb der geladenen Jahre → neutrales Wetter. */
export class HistorischeQuelle extends WetterQuelle {
  readonly modus = 'historisch' as const;
  private jahre = new Map<number, JahresDaten>();
  constructor(daten: JahresDaten[]) {
    super();
    for (const d of daten) this.jahre.set(d.jahr, d);
  }
  protected quelle(h: number): QuellStunde | undefined {
    const t = h * STUNDE_MS;
    const jahr = new Date(t).getUTCFullYear();
    const d = this.jahre.get(jahr);
    if (!d) return undefined;
    const index = Math.round((t - d.startUtc) / STUNDE_MS);
    return index >= 0 && index < d.regionen.alpenvorland.t.length ? { jahr: d, index } : undefined;
  }
  protected tagesSumme(region: KlimaRegion, tag: number): number {
    const q = this.quelle(tag * 24);
    return q ? q.jahr.tagesNs[region][Math.floor(q.index / 24)] ?? 0 : 0;
  }
}

/**
 * Saisonaler Wettergenerator als Block-Bootstrap: Je Quartal wird ein echtes Quelljahr gezogen; innerhalb
 * davon übernimmt jeder Block (BLOCK_TAGE Tage) den echten Zeitraum, kalendarisch ±10 Tage verschoben.
 * Alle drei Regionen nutzen denselben Quellzeitraum, so bleibt ihre räumliche Korrelation erhalten.
 * Saison, Tagesgang, Persistenz und Extremereignisse sind damit echt, nur ihre zeitliche Lage ist zufällig.
 */
export class GeneratorQuelle extends WetterQuelle {
  readonly modus = 'generator' as const;
  static readonly BLOCK_TAGE = 6;
  private liste: JahresDaten[];
  constructor(
    daten: JahresDaten[],
    private readonly seed: number,
  ) {
    super();
    if (daten.length === 0) throw new Error('Generator braucht mindestens ein Wetterjahr');
    this.liste = [...daten].sort((a, b) => a.jahr - b.jahr);
  }
  /** Quelltag (Jahr, Tag im Jahr) für Ziel-Tagesindex */
  private quellTag(tag: number): { jahr: JahresDaten; tagImJahr: number } {
    const B = GeneratorQuelle.BLOCK_TAGE;
    const block = Math.floor(tag / B);
    const offset = tag - block * B;
    const blockStart = block * B;
    const d = new Date(blockStart * TAG_MS);
    const doy = Math.round((blockStart * TAG_MS - Date.UTC(d.getUTCFullYear(), 0, 1)) / TAG_MS);
    // Quelljahr je Quartal (nicht je Block): so bleiben saisonale Anomalien – stürmischer Winter,
    // trockener Sommer – erhalten und die Schwankung zwischen den Jahren realistisch (sonst mittelt sie sich weg).
    const quartal = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3);
    const jahr = this.liste[hash(this.seed, 0x77657474, quartal) % this.liste.length]!;
    const shift = Math.floor(uniform(this.seed, 0x73686966, block) * 21) - 10;
    const tage = Math.floor(jahr.regionen.alpenvorland.t.length / 24);
    let q = doy + shift + offset;
    q = ((q % tage) + tage) % tage; // Jahreswechsel: innerhalb des Quelljahres umbrechen
    return { jahr, tagImJahr: q };
  }
  protected quelle(h: number): QuellStunde {
    const tag = Math.floor(h / 24);
    const { jahr, tagImJahr } = this.quellTag(tag);
    return { jahr, index: tagImJahr * 24 + (h - tag * 24) };
  }
  protected tagesSumme(region: KlimaRegion, tag: number): number {
    const { jahr, tagImJahr } = this.quellTag(tag);
    return jahr.tagesNs[region][tagImJahr] ?? 0;
  }
  /** Für Anzeige/Debug: aus welchem echten Tag stammt das Wetter? */
  herkunft(h: number): string {
    const { jahr, tagImJahr } = this.quellTag(Math.floor(h / 24));
    const d = new Date(Date.UTC(jahr.jahr, 0, 1) + tagImJahr * TAG_MS);
    return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${jahr.jahr}`;
  }
}

/** Live-Daten (Open-Meteo, stündlich je Region); außerhalb des Zeitraums → Generator als Rückfall. */
export class LiveQuelle extends WetterQuelle {
  readonly modus = 'live' as const;
  constructor(
    private readonly live: { startUtc: number; regionen: Record<KlimaRegion, Reihe> },
    private readonly rueckfall: GeneratorQuelle,
  ) {
    super();
  }
  private idx(h: number) {
    const i = Math.round((h * STUNDE_MS - this.live.startUtc) / STUNDE_MS);
    return i >= 0 && i < this.live.regionen.alpenvorland.t.length ? i : -1;
  }
  protected quelle(): QuellStunde | undefined {
    return undefined; // nicht verwendet, wetter() ist überschrieben
  }
  override wetter(region: KlimaRegion, h: number): Wetter {
    const i = this.idx(h);
    if (i < 0) return this.rueckfall.wetter(region, h);
    const r = this.live.regionen[region];
    return { t: r.t[i]!, rr: r.rr[i]!, ffx: r.ffx[i]!, sh: r.sh[i]!, rf: r.rf[i]!, so: r.so[i]! };
  }
  protected tagesSumme(region: KlimaRegion, tag: number): number {
    let s = 0;
    for (let k = 0; k < 24; k++) s += this.wetter(region, tag * 24 + k).rr;
    return s;
  }
}
