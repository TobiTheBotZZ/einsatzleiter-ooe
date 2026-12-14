// Einsatzleitung im Browser: Ausrücken (mit Routing im Worker), Fahrzeuge anderer alarmierter FF (NPC),
// minutenweise Einsatzsimulation, Auto-Pause bei neuen Lageinfos, Abschluss und Berichte.
import { signal } from '@preact/signals';
import type { Fuhrpark } from '../engine/fleet/types';
import { TYP_BY_ID } from '../engine/fleet/types';
import type { Ereignis } from '../engine/incidents/generator';
import {
  ausruecken,
  ausrueckMin,
  ausrueckVorschlag,
  beende,
  bericht,
  neuesFahrzeug,
  planeAufgaben,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  type AufgabeTyp,
  type Einsatz,
  type FahrzeugZustand,
} from '../engine/operation/einsatz';
import type { Faehigkeit } from '../engine/fleet/types';
import { haversineM } from '../engine/geo/geo';
import { positionAuf } from '../engine/routing/route';
import { wetterFahrfaktor } from '../engine/routing/graph';
import type { SimZustand } from '../engine/sim/simulation';
import { ortszeit, STUNDE_MS, tagesTyp } from '../engine/time/calendar';
import { ereignisOrt } from './map/MapView';
import { aufStrasse, berechneRoute } from './routing';
import { einsatzModell, simulation } from './spiel';
import { heimId, stationById, zeigeHinweis } from './state';

const BASE = import.meta.env.BASE_URL;
export const fuhrpark = signal<Record<string, Fuhrpark>>({});
export const einsaetze = signal<Einsatz[]>([]);
export const fahrzeuge = signal<FahrzeugZustand[]>([]);
export const lageHinweis = signal<string | null>(null);
export const autoPause = signal(true);
export const dispoLaeuft = signal(false);

export async function ladeFuhrpark() {
  if (Object.keys(fuhrpark.value).length) return;
  const r = await fetch(`${BASE}data/fuhrpark.json`);
  if (!r.ok) throw new Error(`fuhrpark.json: HTTP ${r.status}`);
  const d = (await r.json()) as { fuhrpark: Record<string, Fuhrpark> };
  fuhrpark.value = d.fuhrpark;
}

/** Eigene Fahrzeuge im Spielstand anlegen (einmalig je Feuerwehr) */
export function eigeneFahrzeugeSicherstellen(z: SimZustand) {
  const fp = fuhrpark.value[z.heimId];
  if (!fp) return;
  for (const f of fp.fahrzeuge)
    if (!z.fahrzeuge[f.id]) z.fahrzeuge[f.id] = neuesFahrzeug(f.id, f.typ, f.name, z.heimId, true);
  syncFz(z);
}

export function syncFz(z: SimZustand) {
  fahrzeuge.value = Object.values(z.fahrzeuge);
  einsaetze.value = [...z.einsaetze];
}

export const eigeneFahrzeuge = (z: SimZustand) => Object.values(z.fahrzeuge).filter((f) => f.eigen);

function wetterFaktor(z: SimZustand, gebietId: string, t: number) {
  const m = einsatzModell(), s = simulation();
  const g = m?.gebietById.get(gebietId);
  if (!m || !s || !g) return 1;
  return wetterFahrfaktor(s.quelle.lage(g.region, Math.floor(t / STUNDE_MS)));
}

function tagsueberWerktag(t: number) {
  const o = ortszeit(t);
  return tagesTyp(o) === 'werktag' && o.stunde >= 6 && o.stunde < 18;
}

async function schicke(z: SimZustand, e: Einsatz, f: FahrzeugZustand, nr: number, t: number) {
  const st = stationById.value.get(f.stationId);
  if (!st) return;
  const vmax = TYP_BY_ID.get(f.typ)?.vmax ?? 90;
  const r = await berechneRoute([st.lon, st.lat], e.ort, vmax, wetterFaktor(z, e.ereignis.gebietId, t));
  z.routen[f.id] = r;
  ausruecken(e, f, t, ausrueckMin(tagsueberWerktag(t), nr, `${e.id}/${f.id}`), r.zeitS);
}

/** Alarm annehmen: eigene Fahrzeuge (Auswahl) + andere alarmierte FF (NPC, je ein passendes Fahrzeug) */
export async function rueckeAus(z: SimZustand, ev: Ereignis, auswahl: string[]) {
  dispoLaeuft.value = true;
  try {
    const t = z.spielzeit;
    let e = z.einsaetze.find((x) => x.id === ev.id);
    if (!e) {
      const roh = ereignisOrt(ev) ?? [stationById.value.get(ev.gebietId)!.lon, stationById.value.get(ev.gebietId)!.lat];
      const ort = await aufStrasse(roh);
      e = starteEinsatz(ev, ort, ev.alarmiert[0] === z.heimId, t);
      z.einsaetze.unshift(e);
      // Andere alarmierte Feuerwehren rücken mit (NPC) – Verfügbarkeit/Mannschaft folgen in M4
      let nr = 0;
      for (const sid of ev.alarmiert) {
        if (sid === z.heimId) continue;
        const fp = fuhrpark.value[sid];
        if (!fp) continue;
        const kand = fp.fahrzeuge.map((x) => z.fahrzeuge[x.id] ?? neuesFahrzeug(x.id, x.typ, x.name, sid, false));
        const frei = kand.filter((f) => f.status === 'bereit');
        const wahl = ausrueckVorschlag(ev.stichwort, frei).slice(0, sid === ev.alarmiert[0] ? 2 : 1);
        for (const id of wahl) {
          const f = frei.find((x) => x.id === id)!;
          z.fahrzeuge[f.id] = f;
          await schicke(z, e, f, nr++, t);
        }
      }
    }
    let nr = 0;
    for (const id of auswahl) {
      const f = z.fahrzeuge[id];
      if (!f || f.status !== 'bereit') continue;
      await schicke(z, e, f, nr++, t);
    }
    syncFz(z);
  } finally {
    dispoLaeuft.value = false;
  }
}

/** Minutenweise Einsatzsimulation bis Spielzeit; true = Auto-Pause wegen neuer Lageinfo */
export function einsatzTakt(z: SimZustand, bis: number): boolean {
  if (!z.einsaetze.length) return false;
  const map = new Map(Object.entries(z.fahrzeuge));
  let pause = false;
  for (const e of z.einsaetze) {
    const neu = schritt(e, map, bis);
    const wichtig = neu.filter((m) => m.wichtig);
    if (wichtig.length) {
      lageHinweis.value = wichtig.at(-1)!.text;
      if (autoPause.value && e.phase !== 'beendet') pause = true;
    }
    // Fahrzeuge anderer FF (bzw. alle, wenn die eigene FF nur unterstützt) plant die Einsatzleitung selbst
    if (e.bekannt.lage && e.phase === 'massnahmen') {
      const npc = e.fahrzeuge
        .map((id) => map.get(id))
        .filter((f): f is FahrzeugZustand => !!f && f.status === 'vorOrt' && (!f.eigen || !e.zustaendig));
      if (npc.some((f) => !f.aufgabe || f.aufgabe === 'bereitstellung')) {
        const plan = planeAufgaben(e, npc);
        for (const f of npc) {
          const a = plan.get(f.id);
          if (a && a !== f.aufgabe) setzeAufgabe(e, f, a, e.letzterSchritt);
        }
      }
    }
  }
  // Abgeschlossene Einsätze archivieren, sobald alle Fahrzeuge wieder einsatzbereit sind
  const fertig = z.einsaetze.filter((e) => e.phase === 'beendet' && e.fahrzeuge.every((id) => map.get(id)?.status === 'bereit' || map.get(id)?.einsatzId !== e.id));
  for (const e of fertig) {
    for (const id of e.fahrzeuge) {
      delete z.routen[id];
      if (!map.get(id)?.eigen) delete z.fahrzeuge[id];
    }
  }
  if (fertig.length) z.einsaetze = z.einsaetze.filter((e) => !fertig.includes(e));
  return pause;
}

export function aufgabeSetzen(z: SimZustand, einsatzId: string, fzId: string, a: AufgabeTyp): string | null {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  const f = z.fahrzeuge[fzId];
  if (!e || !f) return 'unbekannt';
  const grund = setzeAufgabe(e, f, a, z.spielzeit);
  syncFz(z);
  return grund;
}

export function vorschlagUebernehmen(z: SimZustand, einsatzId: string) {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return;
  const steuerbar = e.fahrzeuge.map((id) => z.fahrzeuge[id]).filter((f): f is FahrzeugZustand => !!f && f.status === 'vorOrt' && (f.eigen || e.zustaendig));
  const plan = planeAufgaben(e, steuerbar);
  for (const f of steuerbar) {
    const a = plan.get(f.id);
    if (a) setzeAufgabe(e, f, a, z.spielzeit);
  }
  syncFz(z);
}

/**
 * Nachalarmierung (vereinfachte Fassung für M3): nächstgelegene Wache mit einsatzbereitem Fahrzeug, das die
 * fehlende Fähigkeit hat; ohne Fähigkeit: nächste Nachbarwache mit taktischem Fahrzeug. Ausbau in M4.
 */
export async function nachalarmieren(z: SimZustand, einsatzId: string, faehigkeit?: Faehigkeit): Promise<string | null> {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return 'Einsatz nicht gefunden';
  const t = z.spielzeit;
  const kandidaten: { f: FahrzeugZustand; d: number }[] = [];
  for (const [sid, fp] of Object.entries(fuhrpark.value)) {
    const st = stationById.value.get(sid);
    if (!st) continue;
    const d = haversineM([st.lon, st.lat], e.ort);
    if (d > 60_000) continue;
    for (const x of fp.fahrzeuge) {
      const f = z.fahrzeuge[x.id] ?? neuesFahrzeug(x.id, x.typ, x.name, sid, sid === z.heimId);
      if (f.status !== 'bereit') continue;
      const ty = TYP_BY_ID.get(f.typ)!;
      if (faehigkeit ? !ty.faehigkeiten.includes(faehigkeit) : !ty.taktisch) continue;
      if (e.fahrzeuge.includes(f.id)) continue;
      kandidaten.push({ f, d });
    }
  }
  kandidaten.sort((a, b) => a.d - b.d);
  const k = kandidaten[0];
  if (!k) return 'Kein passendes Fahrzeug im Umkreis von 60 km verfügbar.';
  z.fahrzeuge[k.f.id] = k.f;
  await schicke(z, e, k.f, 0, t);
  const st = stationById.value.get(k.f.stationId);
  e.meldungen.push({ t, text: `Nachalarmierung: ${k.f.name} (${st?.name ?? ''}, ${(k.d / 1000).toFixed(1)} km Luftlinie).`, wichtig: false });
  syncFz(z);
  return null;
}

export function einsatzBeenden(z: SimZustand, einsatzId: string) {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return;
  const map = new Map(Object.entries(z.fahrzeuge));
  beende(e, map, z.spielzeit);
  const st = stationById.value.get(e.ereignis.gebietId);
  z.berichte.unshift({ ...bericht(e, map), id: e.id, ort: st?.gemeinde ?? '' });
  if (z.berichte.length > 200) z.berichte.length = 200;
  // Rückfahrt: Route rückwärts
  for (const id of e.fahrzeuge) {
    const r = z.routen[id];
    if (r) z.routen[id] = { ...r, geo: [...r.geo].reverse(), zeitAn: r.zeitAn.map((x) => r.zeitS - x).reverse() };
  }
  syncFz(z);
  zeigeHinweis('Einsatz beendet – Bericht im Reiter „Einsätze“.');
}

/** Position eines Fahrzeugs zur Spielzeit (für die Karte) */
export function fahrzeugPosition(z: SimZustand, f: FahrzeugZustand, t: number): [number, number] | undefined {
  const st = stationById.value.get(f.stationId);
  const r = z.routen[f.id];
  const e = f.einsatzId ? z.einsaetze.find((x) => x.id === f.einsatzId) : undefined;
  if (f.status === 'anfahrt' && r && f.abfahrt !== undefined) return positionAuf(r, (t - f.abfahrt) / 1000);
  if (f.status === 'vorOrt' && e) return e.ort;
  if (f.status === 'rueckfahrt' && r && f.ankunft !== undefined) {
    const gesamt = (f.ankunft - (e?.ende ?? t)) / 1000;
    const anteil = gesamt > 0 ? 1 - (f.ankunft - t) / 1000 / gesamt : 1;
    return positionAuf(r, Math.max(0, Math.min(1, anteil)) * r.zeitS);
  }
  return st ? [st.lon, st.lat] : undefined;
}

export function istEigeneFF(id: string) {
  return heimId.value === id;
}
