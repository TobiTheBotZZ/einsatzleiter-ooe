import { computed, signal } from '@preact/signals';
import type { GemeindeProps, Station } from '../engine/data-types';
import type { AreaCollection, AreaFeature } from '../data/load';
import type { Kartenhintergrund } from '../store/db';

export type SheetStufe = 'peek' | 'half' | 'full';

export const stationen = signal<Station[]>([]);
export const gebiete = signal<AreaCollection | null>(null);
export const gemeinden = signal<Map<string, GemeindeProps>>(new Map());
export const datenStand = signal<string>('');
export const ladefehler = signal<string | null>(null);

/** Aktuell angesehene Wache (Info-Karte) */
export const ausgewaehltId = signal<string | null>(null);
/** Übernommene eigene Feuerwehr */
export const heimId = signal<string | null>(null);

export const sheet = signal<SheetStufe>('half');
export const karte = signal<Kartenhintergrund>('basemap');
export const kartenMitte = signal<[number, number]>([14.0, 48.1]);
export const hinweis = signal<string | null>(null);
export const menueOffen = signal(false);

export const stationById = computed(() => new Map(stationen.value.map((s) => [s.id, s])));
export const gebietById = computed(
  () => new Map<string, AreaFeature>((gebiete.value?.features ?? []).map((f) => [f.properties.stationId, f])),
);

export function zeigeHinweis(text: string, ms = 4000) {
  hinweis.value = text;
  setTimeout(() => {
    if (hinweis.value === text) hinweis.value = null;
  }, ms);
}
