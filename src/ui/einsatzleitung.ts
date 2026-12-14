// Einsatzleitung im Browser: Alarmierung der Wachen (Mannschaft trifft im Feuerwehrhaus ein), Ausrücken mit Routing
// im Worker, Fahrzeuge anderer alarmierter FF (NPC), LWZ-Ersatzalarmierung, Alarmstufe, Rettung/Polizei (NPC),
// minutenweise Einsatzsimulation, Auto-Pause bei neuen Lageinfos, Abschluss und Berichte.
import { signal } from '@preact/signals';
import { alarmiereMannschaft, mitglieder, type MannschaftDaten, type Mitglied } from '../engine/crew/mannschaft';
import type { Faehigkeit, Fuhrpark } from '../engine/fleet/types';
import { TYP_BY_ID } from '../engine/fleet/types';
import { STICHWORT_BY_ID, type Kategorie } from '../engine/incidents/catalog';
import type { Ereignis } from '../engine/incidents/generator';
import {
  alarmiereWache,
  ausruecken,
  ausrueckVorschlag,
  beende,
  bericht,
  entlasse,
  jetztAusruecken,
  MIN,
  neuesFahrzeug,
  NPC_ALARM,
  planeAufgaben,
  schritt,
  setzeAufgabe,
  starteEinsatz,
  WERTE,
  type AufgabeTyp,
  type Einsatz,
  type FahrzeugZustand,
} from '../engine/operation/einsatz';
import { haversineM } from '../engine/geo/geo';
import { positionAuf, type Route } from '../engine/routing/route';
import { wetterFahrfaktor } from '../engine/routing/graph';
import type { SimZustand } from '../engine/sim/simulation';
import { STUNDE_MS } from '../engine/time/calendar';
import { ereignisOrt, markiereEinsatzort } from './map/MapView';
import { aufStrasse, berechneRoute } from './routing';
import { einsatzModell, simulation } from './spiel';
import { heimId, stationById, zeigeHinweis } from './state';

const BASE = import.meta.env.BASE_URL;
export const fuhrpark = signal<Record<string, Fuhrpark>>({});
export const mannschaft = signal<Record<string, MannschaftDaten>>({});
export interface Dienststelle {
  n: string;
  lon: number;
  lat: number;
}
export const dienststellen = signal<{ rettung: Dienststelle[]; polizei: Dienststelle[] }>({ rettung: [], polizei: [] });
export const einsaetze = signal<Einsatz[]>([]);
export const fahrzeuge = signal<FahrzeugZustand[]>([]);
export const lageHinweis = signal<string | null>(null);
export const autoPause = signal(true);
export const dispoLaeuft = signal(false);

async function json<T>(datei: string): Promise<T> {
  const r = await fetch(`${BASE}data/${datei}`);
  if (!r.ok) throw new Error(`${datei}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** Fuhrpark, Mannschaft und Dienststellen laden (einmalig) */
export async function ladeFuhrpark() {
  if (Object.keys(fuhrpark.value).length) return;
  const [f, m, d] = await Promise.all([
    json<{ fuhrpark: Record<string, Fuhrpark> }>('fuhrpark.json'),
    json<{ mannschaft: Record<string, MannschaftDaten> }>('mannschaft.json'),
    json<{ rettung: Dienststelle[]; polizei: Dienststelle[] }>('dienststellen.json'),
  ]);
  mannschaft.value = m.mannschaft;
  dienststellen.value = { rettung: d.rettung, polizei: d.polizei };
  fuhrpark.value = f.fuhrpark;
}

const mgCache = new Map<string, Mitglied[]>();
export function mitgliederVon(sid: string): Mitglied[] {
  let m = mgCache.get(sid);
  const d = mannschaft.value[sid];
  if (!m && d) {
    m = mitglieder(sid, d);
    mgCache.set(sid, m);
  }
  return m ?? [];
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

/** Mitglieder einer Wache, die gerade gebunden (in einem Einsatz) bzw. nach langem Einsatz erschöpft sind */
function mannschaftsLage(z: SimZustand, sid: string, t: number) {
  const gebunden = new Set<number>(), erschoepft = new Set<number>();
  for (const f of Object.values(z.fahrzeuge)) {
    if (f.stationId !== sid) continue;
    if (f.status !== 'bereit') for (const c of f.crew ?? []) gebunden.add(c.nr);
    if (f.letzteCrew && f.letzteCrew.bis > t) for (const nr of f.letzteCrew.nrs) erschoepft.add(nr);
  }
  return { gebunden, erschoepft };
}

/** Wache alarmieren (Pager/Sirene): Mannschaft trifft ab Alarmzeit t0 im Feuerwehrhaus ein. false = keine Daten */
function wacheAlarmieren(z: SimZustand, e: Einsatz, sid: string, t0: number): boolean {
  if (e.alarmierungen[sid]) return true;
  const m = mannschaft.value[sid];
  if (!m) return false;
  const { gebunden, erschoepft } = mannschaftsLage(z, sid, t0);
  const ankunft = alarmiereMannschaft(sid, m, mitgliederVon(sid), t0, `${z.seed}|${e.id}`, gebunden, erschoepft);
  alarmiereWache(e, sid, stationById.value.get(sid)?.name ?? sid, t0, ankunft);
  return true;
}

async function schicke(z: SimZustand, e: Einsatz, f: FahrzeugZustand, t: number, route?: Route) {
  const st = stationById.value.get(f.stationId);
  if (!st) return;
  const mitMannschaft = wacheAlarmieren(z, e, f.stationId, t);
  const vmax = TYP_BY_ID.get(f.typ)?.vmax ?? 90;
  const r = route ?? (await berechneRoute([st.lon, st.lat], e.ort, vmax, wetterFaktor(z, e.ereignis.gebietId, t)));
  z.routen[f.id] = r;
  z.fahrzeuge[f.id] = f;
  ausruecken(e, f, t, mitMannschaft ? null : 6, r.zeitS);
}

// ------------------------------------------------------------------------------------- Belegung der Nachbarn

/** Typische Bindungsdauer je Einsatzkategorie (min) – geschätzt aus LFV-Einsatzstunden (≈ 11 h je FF-Einsatz) */
const BINDUNG_MIN: Record<Kategorie, number> = { brand: 120, bma: 30, vu: 75, sturm: 90, ueberflutung: 150, schadstoff: 60, technisch: 60 };

/**
 * Fahrzeuge einer Wache, die durch eigene (nicht im Spiel geführte) Einsätze gebunden sind: Ereignisse im
 * Gebiet der Wache in den letzten Stunden (deterministisch aus dem Generator).
 */
export function fremdBelegt(z: SimZustand, sid: string, t: number): number {
  const s = simulation();
  const g = s?.modell.gebietById.get(sid);
  if (!s || !g || sid === z.heimId) return 0;
  let n = 0;
  for (let h = Math.floor((t - 6 * STUNDE_MS) / STUNDE_MS); h <= Math.floor(t / STUNDE_MS); h++)
    for (const ev of s.gen.stunde(h, [g], s.quelle)) {
      const dauer = BINDUNG_MIN[STICHWORT_BY_ID.get(ev.stichwort)?.kategorie ?? 'technisch'] * MIN;
      if (ev.t <= t && ev.t + dauer > t && !z.einsaetze.some((e) => e.id === ev.id)) n += ev.alarmstufe >= 2 ? 2 : 1;
    }
  return n;
}

/** Einsatzbereite Fahrzeuge einer Wache (ohne die durch Fremdeinsätze gebundenen taktischen Fahrzeuge) */
function freieFahrzeuge(z: SimZustand, sid: string, t: number): FahrzeugZustand[] {
  const fp = fuhrpark.value[sid];
  if (!fp) return [];
  const alle = fp.fahrzeuge.map((x) => z.fahrzeuge[x.id] ?? neuesFahrzeug(x.id, x.typ, x.name, sid, sid === z.heimId));
  let gebunden = fremdBelegt(z, sid, t);
  return alle.filter((f) => {
    if (f.status !== 'bereit') return false;
    if (gebunden > 0 && TYP_BY_ID.get(f.typ)?.taktisch) {
      gebunden--;
      return false;
    }
    return true;
  });
}

// ------------------------------------------------------------------------------------- Alarm annehmen

/** Alarm annehmen: eigene Fahrzeuge (Auswahl) + andere alarmierte FF (NPC) + Rettung/Polizei laut Stichwort */
export async function rueckeAus(z: SimZustand, ev: Ereignis, auswahl: string[]) {
  dispoLaeuft.value = true;
  try {
    const t = z.spielzeit;
    let e = z.einsaetze.find((x) => x.id === ev.id);
    if (!e) {
      const roh = ereignisOrt(ev) ?? [stationById.value.get(ev.gebietId)!.lon, stationById.value.get(ev.gebietId)!.lat];
      const ort = await aufStrasse(roh);
      markiereEinsatzort(ort);
      // Start = Alarmzeit: die Lage entwickelt sich und die Mannschaft trifft ein, während noch disponiert wird
      e = starteEinsatz(ev, ort, ev.alarmiert[0] === z.heimId, ev.t);
      z.einsaetze.unshift(e);
      // Pager/Sirene: alle alarmierten Wachen ab Alarmzeit (auch die eigene, unabhängig von der Fahrzeugwahl)
      for (const sid of ev.alarmiert) wacheAlarmieren(z, e, sid, ev.t);
      for (const sid of ev.alarmiert) {
        if (sid === z.heimId) continue;
        const frei = freieFahrzeuge(z, sid, t);
        const wahl = ausrueckVorschlag(ev.stichwort, frei).slice(0, sid === ev.alarmiert[0] ? 2 : 1);
        for (const id of wahl) await schicke(z, e, frei.find((x) => x.id === id)!, ev.t);
      }
      const npc = NPC_ALARM[ev.stichwort];
      if (npc?.rettung) void npcAlarm(z, e, 'rettung', ev.t);
      if (npc?.polizei) void npcAlarm(z, e, 'polizei', ev.t);
    }
    for (const id of auswahl) {
      const f = z.fahrzeuge[id];
      if (!f || f.status !== 'bereit') continue;
      await schicke(z, e, f, t);
    }
    syncFz(z);
  } finally {
    dispoLaeuft.value = false;
  }
}

// ------------------------------------------------------------------------------------- Rettung / Polizei

const npcLaeuft = new Set<string>();
const NPC_NAME = { rettung: 'Rettungsdienst', polizei: 'Polizei' };

async function npcAlarm(z: SimZustand, e: Einsatz, art: 'rettung' | 'polizei', t: number) {
  const key = `${e.id}/${art}`;
  if (e.npc[art] || npcLaeuft.has(key)) return;
  npcLaeuft.add(key);
  try {
    const nah = [...dienststellen.value[art]].sort((a, b) => haversineM([a.lon, a.lat], e.ort) - haversineM([b.lon, b.lat], e.ort)).slice(0, 2);
    let best: { d: Dienststelle; r: Route } | undefined;
    for (const d of nah) {
      const r = await berechneRoute([d.lon, d.lat], e.ort, art === 'rettung' ? 130 : 140, wetterFaktor(z, e.ereignis.gebietId, t));
      if (!best || r.zeitS < best.r.zeitS) best = { d, r };
    }
    if (!best || e.phase === 'beendet') return;
    const ab = t + (art === 'rettung' ? WERTE.rettungAusrueckMin : WERTE.polizeiAusrueckMin) * MIN;
    e.npc[art] = { name: best.d.n, ab, an: ab + best.r.zeitS * 1000 };
    z.routen[key] = best.r;
    e.meldungen.push({ t, text: `${NPC_NAME[art]} alarmiert: ${best.d.n} (Eintreffen ca. ${Math.round((e.npc[art]!.an - t) / MIN)} min).` });
    syncFz(z);
  } finally {
    npcLaeuft.delete(key);
  }
}

// ------------------------------------------------------------------------------------- Nachalarmierung

const ROEMISCH = ['', 'I', 'II', 'III', 'IV'];

interface NachalarmOpt {
  anzahl: number;
  faehigkeit?: Faehigkeit;
  typ?: string;
  grund: string;
  /** auch Wachen, die bereits alarmiert sind (z. B. Sonderfahrzeug einer schon alarmierten FF) */
  auchAlarmierte?: boolean;
}

/**
 * Nächste geeignete Feuerwehren nach Fahrzeit (Vorauswahl nach Luftlinie, dann Route) alarmieren.
 * Liefert die Zahl alarmierter Wachen.
 */
async function alarmiereNaechste(z: SimZustand, e: Einsatz, o: NachalarmOpt): Promise<number> {
  const t = z.spielzeit;
  const passt = (f: FahrzeugZustand) => {
    const ty = TYP_BY_ID.get(f.typ);
    if (!ty) return false;
    if (o.typ) return f.typ === o.typ;
    if (o.faehigkeit) return ty.faehigkeiten.includes(o.faehigkeit);
    return ty.taktisch;
  };
  const kand: { sid: string; d: number; frei: FahrzeugZustand[] }[] = [];
  for (const sid of Object.keys(fuhrpark.value)) {
    const al = e.alarmierungen[sid];
    if (al && (!o.auchAlarmierte || al.lwzGemeldet)) continue;
    const st = stationById.value.get(sid);
    if (!st) continue;
    const d = haversineM([st.lon, st.lat], e.ort);
    if (d > 60_000) continue;
    kand.push({ sid, d, frei: [] });
  }
  kand.sort((a, b) => a.d - b.d);
  const mitRoute: { sid: string; frei: FahrzeugZustand[]; r: Route }[] = [];
  for (const k of kand) {
    if (mitRoute.length >= Math.max(4, o.anzahl + 2)) break;
    const frei = freieFahrzeuge(z, k.sid, t).filter((f) => passt(f) && !e.fahrzeuge.includes(f.id));
    if (!frei.length) continue;
    const st = stationById.value.get(k.sid)!;
    const vmax = TYP_BY_ID.get(frei[0]!.typ)?.vmax ?? 90;
    const r = await berechneRoute([st.lon, st.lat], e.ort, vmax, wetterFaktor(z, e.ereignis.gebietId, t));
    mitRoute.push({ sid: k.sid, frei, r });
  }
  mitRoute.sort((a, b) => a.r.zeitS - b.r.zeitS);
  let n = 0;
  for (const k of mitRoute.slice(0, o.anzahl)) {
    const wahl = o.faehigkeit || o.typ ? [k.frei[0]!] : ausrueckVorschlag(e.ereignis.stichwort, k.frei).map((id) => k.frei.find((f) => f.id === id)!).slice(0, 2);
    for (const f of wahl) await schicke(z, e, f, t, wahl.length === 1 ? k.r : undefined);
    const name = stationById.value.get(k.sid)?.name ?? k.sid;
    e.meldungen.push({ t, text: `Nachalarmierung (${o.grund}): ${name} – ${wahl.map((f) => f.name.replace(/ .*$/, '')).join(', ')}, Fahrzeit ca. ${Math.round(k.r.zeitS / 60)} min.` });
    n++;
  }
  if (n < o.anzahl) e.meldungen.push({ t, text: `LWZ: Keine weitere geeignete Feuerwehr im Umkreis verfügbar (${o.grund}).`, wichtig: true });
  syncFz(z);
  return n;
}

async function dispo<T>(f: () => Promise<T>): Promise<T> {
  dispoLaeuft.value = true;
  try {
    return await f();
  } finally {
    dispoLaeuft.value = false;
  }
}

/** Sonderalarmierung nach Fähigkeit bzw. weitere Feuerwehr (Spieler) */
export async function nachalarmieren(z: SimZustand, einsatzId: string, faehigkeit?: Faehigkeit): Promise<string | null> {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return 'Einsatz nicht gefunden';
  const n = await dispo(() =>
    alarmiereNaechste(z, e, { anzahl: 1, faehigkeit, grund: faehigkeit ? `Sonderalarm ${faehigkeit}` : 'weitere Feuerwehr', auchAlarmierte: !!faehigkeit }),
  );
  return n ? null : 'Kein passendes Fahrzeug im Umkreis von 60 km verfügbar.';
}

/** Alarmstufe erhöhen: zwei weitere Feuerwehren; bei Bränden ab Stufe II Hubrettung, ab Stufe III Atemschutzfahrzeug */
export async function alarmstufeErhoehen(z: SimZustand, einsatzId: string): Promise<string | null> {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return 'Einsatz nicht gefunden';
  if (e.alarmstufe >= 4) return 'Höchste Alarmstufe bereits erreicht';
  e.alarmstufe++;
  e.meldungen.push({ t: z.spielzeit, text: `Alarmstufe ${ROEMISCH[e.alarmstufe]} – LWZ alarmiert weitere Feuerwehren.`, wichtig: true });
  await dispo(async () => {
    await alarmiereNaechste(z, e, { anzahl: 2, grund: `Alarmstufe ${ROEMISCH[e.alarmstufe]}` });
    const kat = STICHWORT_BY_ID.get(e.ereignis.stichwort)?.kategorie;
    const hat = (typ: string) => e.fahrzeuge.some((id) => z.fahrzeuge[id]?.typ === typ);
    if ((kat === 'brand' || kat === 'bma') && e.alarmstufe >= 2 && !hat('HRF')) await alarmiereNaechste(z, e, { anzahl: 1, typ: 'HRF', grund: 'Hubrettung', auchAlarmierte: true });
    if ((kat === 'brand' || kat === 'bma') && e.alarmstufe >= 3 && !hat('ASF')) await alarmiereNaechste(z, e, { anzahl: 1, typ: 'ASF', grund: 'Atemschutz', auchAlarmierte: true });
  });
  return null;
}

export function jetztAusrueckenLassen(z: SimZustand, fzId: string): string | null {
  const f = z.fahrzeuge[fzId];
  if (!f) return 'unbekannt';
  const g = jetztAusruecken(f);
  syncFz(z);
  return g;
}

export function fahrzeugEntlassen(z: SimZustand, einsatzId: string, fzId: string): string | null {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  const f = z.fahrzeuge[fzId];
  if (!e || !f) return 'unbekannt';
  const g = entlasse(e, f, z.spielzeit);
  const r = z.routen[f.id];
  if (!g && r && f.status === 'rueckfahrt') z.routen[f.id] = { ...r, geo: [...r.geo].reverse(), zeitAn: r.zeitAn.map((x) => r.zeitS - x).reverse() };
  syncFz(z);
  return g;
}

// ------------------------------------------------------------------------------------- Takt

const lwzLaeuft = new Set<string>();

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
    if (e.phase === 'beendet') continue;
    // LWZ: Wache ohne Ausrückmeldung → nächste Feuerwehr
    while (e.lwzOffen.length) {
      const sid = e.lwzOffen.shift()!;
      const key = `${e.id}/${sid}`;
      if (lwzLaeuft.has(key)) continue;
      lwzLaeuft.add(key);
      void alarmiereNaechste(z, e, { anzahl: 1, grund: `Ersatz für ${e.alarmierungen[sid]?.name ?? sid}` }).finally(() => lwzLaeuft.delete(key));
    }
    // Rettungsdienst nachfordern, sobald Personen bekannt sind
    const L = e.lage;
    if (e.bekannt.lage && !e.npc.rettung && (L.personenGefaehrdet > 0 || L.eingeklemmt > 0)) void npcAlarm(z, e, 'rettung', e.letzterSchritt);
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
    delete z.routen[`${e.id}/rettung`];
    delete z.routen[`${e.id}/polizei`];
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

export function einsatzBeenden(z: SimZustand, einsatzId: string) {
  const e = z.einsaetze.find((x) => x.id === einsatzId);
  if (!e) return;
  const map = new Map(Object.entries(z.fahrzeuge));
  beende(e, map, z.spielzeit);
  const st = stationById.value.get(e.ereignis.gebietId);
  z.berichte.unshift({ ...bericht(e, map, (sid) => stationById.value.get(sid)?.name ?? sid), id: e.id, ort: st?.gemeinde ?? '' });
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

/** Rettung/Polizei auf der Karte: Anfahrt entlang der Route, dann am Einsatzort */
export function npcPositionen(z: SimZustand, t: number): { art: 'rettung' | 'polizei'; p: [number, number] }[] {
  const out: { art: 'rettung' | 'polizei'; p: [number, number] }[] = [];
  for (const e of z.einsaetze) {
    if (e.phase === 'beendet') continue;
    for (const art of ['rettung', 'polizei'] as const) {
      const n = e.npc[art];
      const r = z.routen[`${e.id}/${art}`];
      if (!n || t < n.ab) continue;
      out.push({ art, p: t >= n.an || !r ? e.ort : positionAuf(r, (t - n.ab) / 1000) });
    }
  }
  return out;
}
