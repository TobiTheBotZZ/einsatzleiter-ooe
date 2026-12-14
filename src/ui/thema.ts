// Farbschema: standardmäßig nach dem Sonnenstand am Wachstandort zur Spielzeit (Sonnenuntergang → dunkel),
// alternativ System, Hell oder Dunkel. Setzt data-thema auf <html>; CSS und Karte reagieren darauf.
import { effect, signal } from '@preact/signals';
import { sonnenhoehe } from '../engine/time/sun';
import { speichere, type Einstellungen } from '../store/db';
import { spielzeit } from './spiel';
import { heimId, karte, kartenMitte, stationById } from './state';

export type Thema = 'sonne' | 'system' | 'hell' | 'dunkel';
export const THEMA_TEXT: Record<Thema, string> = { sonne: 'Nach Sonnenstand', system: 'System', hell: 'Hell', dunkel: 'Dunkel' };
export const themaWahl = signal<Thema>('sonne');
export const themaAktiv = signal<'hell' | 'dunkel'>('hell');

/** Sonne unter dem Horizont (inkl. Refraktion) → dunkel */
export const SONNE_DUNKEL_GRAD = -0.833;

const systemDunkel = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : undefined;
const systemSignal = signal(systemDunkel?.matches ?? false);
systemDunkel?.addEventListener('change', (e) => (systemSignal.value = e.matches));

export function berechneThema(wahl: Thema, t: number, ort: [number, number], system: boolean): 'hell' | 'dunkel' {
  if (wahl === 'hell' || wahl === 'dunkel') return wahl;
  if (wahl === 'system') return system ? 'dunkel' : 'hell';
  return sonnenhoehe(t, ort[1], ort[0]) < SONNE_DUNKEL_GRAD ? 'dunkel' : 'hell';
}

effect(() => {
  const minute = Math.floor((spielzeit.value || Date.now()) / 60_000);
  const st = heimId.value ? stationById.value.get(heimId.value) : undefined;
  const ort: [number, number] = st ? [st.lon, st.lat] : kartenMitte.value;
  const neu = berechneThema(themaWahl.value, minute * 60_000, ort, systemSignal.value);
  if (neu !== themaAktiv.value) themaAktiv.value = neu;
  if (typeof document !== 'undefined' && document.documentElement.dataset.thema !== neu) document.documentElement.dataset.thema = neu;
});

export async function setzeThema(t: Thema) {
  themaWahl.value = t;
  const e: Einstellungen = { karte: karte.value, thema: t };
  await speichere('einstellungen', e);
}
