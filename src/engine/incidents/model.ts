// λ-Modell: λ(Gebiet a, Stichwort k, Stunde h) = r_k · E_a,k · f_Tageszeit · f_Wochentag · f_Saison · f_Ferien
//                                                 · f_Wetter(Region, h) · f_Zelle(a, h)
// r_k wird in scripts/calibrate.ts so bestimmt, dass die erwartete Zahl an FF-Einsätzen je Stichwort (über die
// Wetterjahre 2015–2025) dem Kalibrierziel entspricht. Alle Faktoren sind für das Debug-Overlay abrufbar.
import { haversineM } from '../geo/geo';
import { hash, poisson, uniform } from '../rng';
import { ferien, ortszeit, STUNDE_MS, tagesTyp } from '../time/calendar';
import { licht, sonnenhoehe } from '../time/sun';
import type { WetterQuelle } from '../weather/source';
import { KLIMAREGIONEN, REGIONEN_STATION, type KlimaRegion } from '../weather/types';
import { PROFILE, STICHWORTE, VU_WOCHENTAG, type GebietBasis, type Stichwort, type WetterKontext } from './catalog';
import type { GebietsMerkmale } from './features';

export interface ModellParameter {
  version: 1;
  erzeugt: string;
  /** r_k je Stichwort-ID */
  raten: Record<string, number>;
  /** VU-Exposition je OSM-Straßenkilometer und Klasse */
  strassenGewichte: Record<keyof GebietsMerkmale['strassenKm'], number>;
  /** Wetterparameter (relative Risiken, Schwellen) */
  wetter: Record<string, number>;
  /** Herleitung/Quellen als Text (für Bericht und Debug-Overlay) */
  herleitung: Record<string, string>;
}

export interface Gebiet extends GebietBasis {
  id: string;
  name: string;
  lon: number;
  lat: number;
  region: KlimaRegion;
  nachbarn: string[];
}

export interface FaktorDetail {
  stichwort: string;
  basis: number; // r_k · E_a,k  (Einsätze/Stunde bei Faktor 1)
  exposition: number;
  tageszeit: number;
  wochentag: number;
  saison: number;
  ferien: number;
  wetter: number;
  zelle: number;
  lambda: number; // Ereignisse/Stunde
}

/** Übertragung der Referenzböe (Linz-Hörsching) auf die Regionen – geschätzt */
export const BOE_FAKTOR: Record<KlimaRegion, number> = { alpenvorland: 1, muehlviertel: 0.95, gebirge: 0.85 };

/** Stichworte, deren Wetterfaktor bei Gewitterlagen räumlich in Zellen konzentriert wird */
const ZELLIG = new Set(['T-WASSER-EIN', 'T-STURM', 'T-MURE', 'T-BAUM']);
const ZELLE_SIGMA_M = 7000;

export class EinsatzModell {
  readonly stichworte: Stichwort[] = STICHWORTE;
  readonly gebiete: Gebiet[];
  readonly gebietById: Map<string, Gebiet>;
  /** Exposition je Gebiet und Stichwort */
  private expo: Map<string, Float64Array>;
  private regionGebiete: Record<KlimaRegion, Gebiet[]>;
  private profileNorm: Record<string, { werktag: number[]; samstag: number[]; sonntag: number[] }>;

  constructor(
    readonly p: ModellParameter,
    gebiete: Gebiet[],
  ) {
    this.gebiete = gebiete;
    this.gebietById = new Map(gebiete.map((g) => [g.id, g]));
    this.expo = new Map(
      gebiete.map((g) => [g.id, Float64Array.from(this.stichworte, (s) => Math.max(0, s.exposition(g, this.strassenGewicht(g))))]),
    );
    this.regionGebiete = { alpenvorland: [], muehlviertel: [], gebirge: [] };
    for (const g of gebiete) this.regionGebiete[g.region].push(g);
    // VU-Profil: Tagestypen auf Tagesmittel 1 normieren – das Tagesniveau kommt aus dem Wochentagsfaktor.
    const n = (a: number[]) => {
      const m = a.reduce((s, x) => s + x, 0) / a.length;
      return a.map((x) => x / m);
    };
    this.profileNorm = Object.fromEntries(
      Object.entries(PROFILE).map(([k, v]) => [
        k,
        k === 'vu' ? { werktag: n(v.werktag), samstag: n(v.samstag), sonntag: n(v.sonntag) } : v,
      ]),
    );
  }

  strassenGewicht(g: GebietBasis): number {
    const w = this.p.strassenGewichte;
    const s = g.merkmale.strassenKm;
    return (
      s.autobahn * w.autobahn +
      s.schnellstrasse * w.schnellstrasse +
      s.bundesstrasse * w.bundesstrasse +
      s.landesstrasse * w.landesstrasse +
      s.gemeindestrasse * w.gemeindestrasse +
      s.ortsstrasse * w.ortsstrasse
    );
  }

  exposition(gebietId: string, k: number): number {
    return this.expo.get(gebietId)?.[k] ?? 0;
  }

  /** Zeitabhängige Faktoren (gleich für alle Gebiete) */
  zeitFaktoren(k: number, h: number) {
    const sw = this.stichworte[k]!;
    const o = ortszeit(h * STUNDE_MS + 30 * 60_000);
    const typ = tagesTyp(o);
    const saison = sw.saison ? sw.saison[o.monat - 1]! : 1;
    if (sw.profil === 'wetter') return { tageszeit: 1, wochentag: 1, saison, ferien: 1 };
    const prof = this.profileNorm[sw.profil]!;
    const tageszeit = prof[typ][o.stunde]!;
    const wochentag = sw.profil === 'vu' ? VU_WOCHENTAG[typ === 'sonntag' ? 6 : o.wochentag]! : 1;
    // Ferien: weniger Pendler- und Schulverkehr an Werktagen (geschätzt −8 % in den Spitzen)
    const ferienF = sw.profil === 'vu' && typ === 'werktag' && ferien(o) && ((o.stunde >= 6 && o.stunde <= 8) || (o.stunde >= 15 && o.stunde <= 18)) ? 0.92 : 1;
    return { tageszeit, wochentag, saison, ferien: ferienF };
  }

  wetterKontext(region: KlimaRegion, h: number, q: WetterQuelle): WetterKontext {
    const st = REGIONEN_STATION[region];
    const t = h * STUNDE_MS + 30 * 60_000;
    const hoehe = sonnenhoehe(t, st.lat, st.lon);
    const w = q.wetter(region, h);
    const ref = region === 'alpenvorland' ? w.ffx : q.wetter('alpenvorland', h).ffx * BOE_FAKTOR[region];
    return {
      w,
      boe: Math.max(w.ffx, ref),
      l: q.lage(region, h),
      licht: licht(hoehe),
      blendung: hoehe > 3 && hoehe < 15 && w.so >= 0.5,
      monat: new Date(t).getUTCMonth() + 1,
      stunde: ortszeit(t).stunde,
    };
  }

  wetterFaktor(k: number, region: KlimaRegion, h: number, q: WetterQuelle): number {
    return this.stichworte[k]!.wetter(this.wetterKontext(region, h, q), this.p.wetter);
  }

  /** Wetterfaktoren aller Stichworte für Region und Stunde (Kontext nur einmal berechnet) */
  wetterFaktoren(region: KlimaRegion, h: number, q: WetterQuelle): number[] {
    const ctx = this.wetterKontext(region, h, q);
    return this.stichworte.map((s) => s.wetter(ctx, this.p.wetter));
  }

  /** Konvektive Lage? → räumlich konzentrierte Unwetterzellen */
  private konvektiv(region: KlimaRegion, h: number, q: WetterQuelle): boolean {
    const w = q.wetter(region, h);
    const l = q.lage(region, h);
    const monat = new Date(h * STUNDE_MS).getUTCMonth() + 1;
    return monat >= 5 && monat <= 9 && (l.gewitter || l.starkregen || (w.rr >= 3 && w.t >= 18));
  }

  private zellCache = new Map<number, Map<string, number>>();

  /**
   * Zellfaktor eines Gebiets (Mittel über die Region = 1). Bei Gewitterlagen entstehen 2–5 Zellen
   * (Zentrum = zufällige Wache der Region, σ = 7 km): dort viele Einsätze gleichzeitig, anderswo kaum welche.
   */
  zellFaktor(seed: number, region: KlimaRegion, h: number, gebiet: Gebiet, q: WetterQuelle): number {
    if (!this.konvektiv(region, h, q)) return 1;
    const key = h * 4 + KLIMAREGIONEN.indexOf(region);
    let m = this.zellCache.get(key);
    if (!m) {
      const rg = this.regionGebiete[region];
      const n = 2 + poisson(1.5, seed, 0x7a656c6c, key);
      const zentren = Array.from({ length: n }, (_, i) => {
        const g = rg[hash(seed, 0x7a656c6c, key, i) % rg.length]!;
        return [g.lon, g.lat] as [number, number];
      });
      const roh = rg.map((g) =>
        zentren.reduce((s, c) => s + Math.exp(-(haversineM(c, [g.lon, g.lat]) ** 2) / (2 * ZELLE_SIGMA_M ** 2)), 0),
      );
      const mittel = roh.reduce((s, x) => s + x, 0) / Math.max(1, roh.length) || 1;
      m = new Map(rg.map((g, i) => [g.id, roh[i]! / mittel]));
      if (this.zellCache.size > 5000) this.zellCache.clear();
      this.zellCache.set(key, m);
    }
    return m.get(gebiet.id) ?? 1;
  }

  /** λ mit allen Faktoren (für Debug-Overlay) */
  detail(seed: number, k: number, gebiet: Gebiet, h: number, q: WetterQuelle): FaktorDetail {
    const sw = this.stichworte[k]!;
    const e = this.exposition(gebiet.id, k);
    const r = this.p.raten[sw.id] ?? 0;
    const z = this.zeitFaktoren(k, h);
    const wetter = this.wetterFaktor(k, gebiet.region, h, q);
    const zelle = ZELLIG.has(sw.id) ? this.zellFaktor(seed, gebiet.region, h, gebiet, q) : 1;
    const lambda = r * e * z.tageszeit * z.wochentag * z.saison * z.ferien * wetter * zelle;
    return { stichwort: sw.id, basis: r * e, exposition: e, ...z, wetter, zelle, lambda };
  }
}
