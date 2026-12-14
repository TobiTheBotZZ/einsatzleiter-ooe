// Spielsteuerung im Browser: lädt Modell/Wetter, betreibt die Spielschleife (Zeitraffer), Nachsimulation,
// Alarme und Persistenz. Die Engine selbst ist DOM-frei (src/engine).
import { computed, signal } from '@preact/signals';
import type { Ereignis } from '../engine/incidents/generator';
import type { MerkmaleFile } from '../engine/incidents/features';
import { baueGebiete } from '../engine/incidents/gebiete';
import { EinsatzModell, type ModellParameter } from '../engine/incidents/model';
import { lesbarerSpielstand, migriere, neuerZustand, Simulation, type Rate, type SimZustand } from '../engine/sim/simulation';
import { eigeneFahrzeugeSicherstellen, einsatzTakt, ladeFuhrpark, rueckeAus, syncFz } from './einsatzleitung';
import { STUNDE_MS } from '../engine/time/calendar';
import {
  dekodiere,
  GeneratorQuelle,
  HistorischeQuelle,
  LiveQuelle,
  type JahresDaten,
  type Reihe,
  type WetterModus,
  type WetterQuelle,
} from '../engine/weather/source';
import { KLIMAREGIONEN, REGIONEN_STATION, type KlimaRegion, type WetterJahr } from '../engine/weather/types';
import { lade, speichere } from '../store/db';
import { gebiete as gebieteSignal, heimId, stationById, stationen, zeigeHinweis } from './state';

const BASE = import.meta.env.BASE_URL;
export const WETTERJAHRE = Array.from({ length: 11 }, (_, i) => 2015 + i);

export const spielzeit = signal<number>(Date.now());
export const rate = signal<Rate>(1);
export const alarme = signal<Ereignis[]>([]);
export const aktiverAlarm = signal<Ereignis | null>(null);
export const umfeldHeute = signal<Ereignis[]>([]);
export const wetterModus = signal<WetterModus>('generator');
export const wetterJahr = signal<number>(2024);
export const debugAn = signal(false);
export const spielBereit = signal(false);
export const sucheLaeuft = signal(false);
/** Zähler, um abhängige Anzeigen (Debug, Wetter) bei jedem Tick zu aktualisieren */
export const tick = signal(0);
/** gewünschter Reiter im Bottom-Sheet (z. B. nach dem Ausrücken → „Einsatz“) */
export const reiterWunsch = signal<string | null>(null);

const laufend = (z: SimZustand) => z.einsaetze.some((e) => e.phase !== 'beendet');

let modell: EinsatzModell | null = null;
let sim: Simulation | null = null;
let jahresDaten: JahresDaten[] = [];
let generatorQ: GeneratorQuelle | null = null;

export const simulation = () => sim;
// für E2E-Tests: Zustand lesen und (nur in Tests) einen schnelleren Zeitraffer setzen
(globalThis as unknown as { __spiel?: () => Simulation | null }).__spiel = () => sim;
(globalThis as unknown as { __setzeRate?: (r: number) => void }).__setzeRate = (r: number) => (rate.value = r as Rate);
export const einsatzModell = () => modell;

async function getJson<T>(p: string): Promise<T> {
  const r = await fetch(`${BASE}data/${p}`);
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

async function ladeModell(): Promise<EinsatzModell> {
  if (modell) return modell;
  const [p, merkmale] = await Promise.all([getJson<ModellParameter>('modell.json'), getJson<MerkmaleFile>('area-features.json')]);
  const areas = (gebieteSignal.value?.features ?? []) as { properties: import('../engine/data-types').AreaProps }[];
  modell = new EinsatzModell(p, baueGebiete(stationen.value, areas, merkmale));
  return modell;
}

async function ladeWetterJahre(): Promise<JahresDaten[]> {
  if (jahresDaten.length) return jahresDaten;
  const roh = await Promise.all(WETTERJAHRE.map((j) => getJson<WetterJahr>(`wetter/hist-${j}.json`)));
  jahresDaten = roh.map(dekodiere);
  return jahresDaten;
}

/** Live-Wetter von Open-Meteo (vom Gerät aus, ohne Key) für die drei Regionsstationen */
async function ladeLiveWetter(): Promise<{ startUtc: number; regionen: Record<KlimaRegion, Reihe> }> {
  const st = KLIMAREGIONEN.map((r) => REGIONEN_STATION[r]);
  const url =
    'https://api.open-meteo.com/v1/forecast?' +
    `latitude=${st.map((s) => s.lat).join(',')}&longitude=${st.map((s) => s.lon).join(',')}` +
    '&hourly=temperature_2m,precipitation,wind_gusts_10m,snow_depth,relative_humidity_2m,sunshine_duration' +
    '&past_days=22&forecast_days=3&wind_speed_unit=ms&timezone=GMT';
  // Timeout: bei schlechtem Netz nicht den Spielstart blockieren (dann Generator)
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
  const j = (await r.json()) as {
    hourly: { time: string[]; temperature_2m: number[]; precipitation: number[]; wind_gusts_10m: number[]; snow_depth: number[]; relative_humidity_2m: number[]; sunshine_duration: number[] };
  }[];
  const arr = Array.isArray(j) ? j : [j];
  const startUtc = Date.parse(`${arr[0]!.hourly.time[0]}Z`);
  const regionen = {} as Record<KlimaRegion, Reihe>;
  KLIMAREGIONEN.forEach((reg, i) => {
    const h = arr[i]!.hourly;
    const f = (a: number[], s = 1) => Float32Array.from(a, (v) => (v ?? 0) * s);
    regionen[reg] = {
      t: f(h.temperature_2m),
      rr: f(h.precipitation),
      ffx: f(h.wind_gusts_10m),
      sh: f(h.snow_depth, 100),
      rf: f(h.relative_humidity_2m),
      so: f(h.sunshine_duration, 1 / 3600),
    };
  });
  return { startUtc, regionen };
}

async function baueQuelle(z: SimZustand): Promise<WetterQuelle> {
  const daten = await ladeWetterJahre();
  generatorQ = new GeneratorQuelle(daten, z.seed);
  if (z.wetterModus === 'historisch') return new HistorischeQuelle(daten);
  if (z.wetterModus === 'live') {
    try {
      return new LiveQuelle(await ladeLiveWetter(), generatorQ);
    } catch (e) {
      console.warn(e);
      zeigeHinweis('Live-Wetter (Open-Meteo) nicht erreichbar – Wettergenerator aktiv.');
      return generatorQ;
    }
  }
  return generatorQ;
}

function startzeit(modus: WetterModus, jahr: number): number {
  const jetzt = Date.now();
  if (modus === 'historisch') {
    // gleicher Kalendertag/Uhrzeit im gewählten Wetterjahr
    const d = new Date(jetzt);
    return Date.UTC(jahr, d.getUTCMonth(), Math.min(28, d.getUTCDate()), d.getUTCHours(), d.getUTCMinutes());
  }
  return jetzt;
}

/** Spiel für die übernommene Feuerwehr starten bzw. Spielstand fortsetzen (inkl. Nachsimulation) */
export async function starteSpiel(neu?: { modus: WetterModus; jahr?: number }): Promise<void> {
  const heim = heimId.value;
  if (!heim) return;
  spielBereit.value = false;
  const [m] = await Promise.all([ladeModell(), ladeFuhrpark()]);
  let z = await lade<SimZustand>('sim');
  // ältere Spielstände werden migriert; unlesbare (z. B. aus einer neueren App-Version) ersetzt ein neues Spiel
  if (neu || !lesbarerSpielstand(z) || z.heimId !== heim) {
    const modus = neu?.modus ?? 'generator';
    const jahr = neu?.jahr ?? 2024;
    // ?seed=… erlaubt reproduzierbare Spiele (Tests, Fehlersuche)
    const seedParam = Number(new URLSearchParams(location.search).get('seed'));
    const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : Math.floor(Math.random() * 2 ** 31);
    z = neuerZustand(heim, seed, startzeit(modus, jahr), modus, modus === 'historisch' ? jahr : undefined);
  }
  migriere(z);
  eigeneFahrzeugeSicherstellen(z);
  wetterModus.value = z.wetterModus;
  if (z.wetterJahr) wetterJahr.value = z.wetterJahr;
  sim = new Simulation(m, await baueQuelle(z), z);

  // Nachsimulation: Zeit lief bei geschlossener App weiter – bis zum ersten Alarm (dort hält die Zeit an).
  // Bei laufendem Einsatz hält die Zeit an: ohne Einsatzleiter:in läuft nichts weiter.
  if (!neu && laufend(z)) {
    zeigeHinweis('Laufender Einsatz – die Spielzeit war angehalten.');
  } else if (!neu) {
    const ziel = z.wetterModus === 'live' ? Date.now() : sim.nachsimulationsZiel(Date.now());
    const vorher = z.spielzeit;
    const r = await vorwaertsInEtappen(ziel, true);
    einsatzTakt(z, z.spielzeit); // Rückfahrt/Wiederherstellung nachziehen
    const stunden = (z.spielzeit - vorher) / STUNDE_MS;
    if (r?.angehalten && r.alarme[0]) {
      aktiverAlarm.value = r.alarme[0];
      rate.value = 1;
    } else if (stunden > 1) {
      zeigeHinweis(`Während du weg warst: ${stunden < 48 ? `${Math.round(stunden)} h` : `${Math.round(stunden / 24)} Tage`} Spielzeit, kein Alarm.`);
    }
  }
  rate.value = z.wetterModus === 'live' ? 1 : z.rate;
  sync();
  spielBereit.value = true;
  await sichern();
}

/** Große Zeitsprünge in Etappen rechnen (UI bleibt bedienbar) */
async function vorwaertsInEtappen(ziel: number, stop: boolean) {
  if (!sim) return;
  let letzte: ReturnType<Simulation['vorwaerts']> | undefined;
  while (sim.z.spielzeit < ziel) {
    const etappe = Math.min(ziel, sim.z.spielzeit + 24 * 14 * STUNDE_MS);
    letzte = sim.vorwaerts(etappe, stop);
    if (letzte.angehalten) return letzte;
    await new Promise((r) => setTimeout(r, 0));
  }
  return letzte;
}

function sync() {
  if (!sim) return;
  spielzeit.value = sim.z.spielzeit;
  alarme.value = [...sim.z.alarme];
  syncFz(sim.z);
  tick.value++;
}

export async function sichern() {
  if (!sim) return;
  sim.z.rate = rate.value;
  sim.z.echtzeitAnker = Date.now();
  await speichere('sim', sim.z);
}

/** Spielstand als JSON-Datei herunterladen (Sicherung, Gerätewechsel) */
export async function spielstandExportieren() {
  if (!sim) return;
  await sichern();
  const daten = { format: 'einsatzleiter-ooe', exportiert: new Date().toISOString(), spielstand: sim.z };
  const url = URL.createObjectURL(new Blob([JSON.stringify(daten)], { type: 'application/json' }));
  const a = document.createElement('a');
  const name = (stationById.value.get(sim.z.heimId)?.name ?? sim.z.heimId).replace(/[^\wäöüÄÖÜß-]+/g, '_');
  a.href = url;
  a.download = `einsatzleiter-${name}-${new Date(sim.z.spielzeit).toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Spielstand aus Datei laden; ersetzt den aktuellen. Liefert Fehlertext oder null */
export async function spielstandImportieren(text: string): Promise<string | null> {
  let d: { format?: string; spielstand?: unknown };
  try {
    d = JSON.parse(text);
  } catch {
    return 'Datei ist kein gültiges JSON.';
  }
  if (d.format !== 'einsatzleiter-ooe') return 'Keine Spielstand-Datei von Einsatzleiter OÖ.';
  if (!lesbarerSpielstand(d.spielstand)) return 'Spielstand ist beschädigt oder stammt aus einer neueren App-Version.';
  const z = migriere(d.spielstand);
  const st = stationById.value.get(z.heimId);
  if (!st) return 'Die Feuerwehr dieses Spielstands gibt es in den aktuellen Daten nicht.';
  z.echtzeitAnker = Date.now(); // keine Nachsimulation für die Zeit seit dem Export
  await speichere('sim', z);
  await speichere('spielstand', { version: 1, stationId: z.heimId, gewaehltAm: new Date().toISOString() });
  heimId.value = z.heimId;
  await starteSpiel();
  zeigeHinweis(`Spielstand geladen: ${st.name}.`);
  return null;
}

// ------------------------------------------------------------------ Spielschleife
let letzteEcht = performance.now();
let letztesSichern = 0;
function schleife(now: number) {
  const dt = Math.min(1000, now - letzteEcht);
  letzteEcht = now;
  if (sim && spielBereit.value && !aktiverAlarm.value && rate.value > 0) {
    let ziel = sim.z.spielzeit + dt * rate.value;
    if (sim.z.wetterModus === 'live') ziel = Math.min(Date.now(), ziel);
    const vorher = sim.z.spielzeit;
    const r = sim.vorwaerts(ziel, true);
    if (r.umfeld.length) umfeldHeute.value = [...r.umfeld, ...umfeldHeute.value].slice(0, 50);
    if (r.angehalten && r.alarme[0]) alarmAusloesen(r.alarme[0]);
    if (einsatzTakt(sim.z, sim.z.spielzeit)) rate.value = 0; // Auto-Pause bei neuer Lageinfo
    spielzeit.value = sim.z.spielzeit;
    if (Math.floor(sim.z.spielzeit / 60_000) !== Math.floor(vorher / 60_000)) {
      syncFz(sim.z);
      tick.value++;
    }
    if (now - letztesSichern > 10_000) {
      letztesSichern = now;
      void sichern();
    }
  }
  requestAnimationFrame(schleife);
}
requestAnimationFrame(schleife);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void sichern();
  else if (sim && spielBereit.value && heimId.value) void starteSpiel(); // Nachsimulation beim Zurückkehren
});

function alarmAusloesen(e: Ereignis) {
  rate.value = 1;
  aktiverAlarm.value = e;
  alarme.value = [...(sim?.z.alarme ?? [])];
  void sichern();
  if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
    void navigator.serviceWorker?.ready.then((reg) =>
      reg.showNotification('ALARM', { body: `${e.meldung}`, tag: e.id, requireInteraction: true }),
    );
  }
  navigator.vibrate?.([300, 120, 300, 120, 600]);
}

/** Alarm ohne Ausrücken quittieren (z. B. keine Fahrzeuge frei) */
export function quittieren() {
  const e = aktiverAlarm.value;
  if (!e || !sim) return;
  sim.z.quittiert.push(e.id);
  aktiverAlarm.value = null;
  void sichern();
}

/** Alarm annehmen und mit den gewählten Fahrzeugen ausrücken */
export async function ausrueckenMit(auswahl: string[]) {
  const e = aktiverAlarm.value;
  if (!e || !sim) return;
  await rueckeAus(sim.z, e, auswahl);
  sim.z.quittiert.push(e.id);
  aktiverAlarm.value = null;
  rate.value = 1;
  reiterWunsch.value = 'einsatz';
  sync();
  await sichern();
}

export function setzeRate(r: Rate) {
  if (sim?.z.wetterModus === 'live' && r > 1) {
    zeigeHinweis('Im Live-Wettermodus läuft die Zeit 1:1 mit der Realität.');
    return;
  }
  rate.value = r;
  void sichern();
}

/** „Bis zum nächsten Einsatz“: deterministischer Vorwärts-Scan */
export async function bisZumNaechstenEinsatz() {
  if (!sim || sucheLaeuft.value) return;
  if (sim.z.wetterModus === 'live') {
    zeigeHinweis('Im Live-Wettermodus kann nicht über „jetzt“ hinaus gespult werden.');
    return;
  }
  if (laufend(sim.z)) {
    zeigeHinweis('Erst den laufenden Einsatz beenden.');
    return;
  }
  sucheLaeuft.value = true;
  try {
    for (let i = 0; i < 40; i++) {
      const e = sim.naechsterAlarm(24 * 10);
      if (e) {
        const r = sim.vorwaerts(e.t, true);
        einsatzTakt(sim.z, sim.z.spielzeit);
        sync();
        if (r.alarme[0]) alarmAusloesen(r.alarme[0]);
        return;
      }
      sim.vorwaerts(sim.z.spielzeit + 24 * 10 * STUNDE_MS, true);
      einsatzTakt(sim.z, sim.z.spielzeit);
      sync();
      await new Promise((r) => setTimeout(r, 0));
    }
    zeigeHinweis('Kein Einsatz in den nächsten 400 Tagen gefunden.');
  } finally {
    sucheLaeuft.value = false;
    await sichern();
  }
}

export const aktuelleQuelle = computed(() => {
  void tick.value;
  return sim?.quelle ?? null;
});

export function wetterHerkunft(): string {
  if (!sim) return '';
  const q = sim.quelle;
  const h = Math.floor(sim.z.spielzeit / STUNDE_MS);
  if (q instanceof GeneratorQuelle) return `Generator (echtes Wetter vom ${q.herkunft(h)})`;
  if (q instanceof HistorischeQuelle) return `Historisch ${new Date(sim.z.spielzeit).getUTCFullYear()} (GeoSphere Austria)`;
  return 'Live (Open-Meteo)';
}
