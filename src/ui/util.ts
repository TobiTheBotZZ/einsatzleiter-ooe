import type { FeuerwehrTyp, Station } from '../engine/data-types';
import { haversineM } from '../engine/geo/geo';

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ');

export function suche(stationen: Station[], q: string, mitte: [number, number], limit = 40): Station[] {
  const t = norm(q).split(/\s+/).filter(Boolean);
  const dist = (s: Station) => haversineM(mitte, [s.lon, s.lat]);
  if (t.length === 0) return [...stationen].sort((a, b) => dist(a) - dist(b)).slice(0, limit);
  return stationen
    .map((s) => ({ s, text: norm(`${s.name} ${s.gemeinde} ${s.bezirk}`), name: norm(s.name) }))
    .filter((x) => t.every((w) => x.text.includes(w)))
    .sort((a, b) => Number(!a.name.includes(t[0]!)) - Number(!b.name.includes(t[0]!)) || dist(a.s) - dist(b.s))
    .slice(0, limit)
    .map((x) => x.s);
}

export const TYP_LANG: Record<FeuerwehrTyp, string> = {
  FF: 'Freiwillige Feuerwehr',
  BF: 'Berufsfeuerwehr',
  BtF: 'Betriebsfeuerwehr',
  unbekannt: 'Feuerwehr',
};

export const fmtZahl = (n: number, d = 0) => n.toLocaleString('de-AT', { maximumFractionDigits: d, minimumFractionDigits: d });

export function fmtDist(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${fmtZahl(m / 1000, m < 10_000 ? 1 : 0)} km`;
}
