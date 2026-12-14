import { useComputed, useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Station } from '../engine/data-types';
import { haversineM } from '../engine/geo/geo';
import { loesche, speichere, type Kartenhintergrund, type Spielstand } from '../store/db';
import { fliegeZuStation, zeigeGebiet } from './map/MapView';
import {
  ausgewaehltId,
  datenStand,
  gebietById,
  gemeinden,
  heimId,
  karte,
  kartenMitte,
  menueOffen,
  sheet,
  stationById,
  stationen,
  zeigeHinweis,
  type SheetStufe,
} from './state';
import { fmtDist, fmtZahl, suche, TYP_LANG } from './util';
import { reiterWunsch, spielBereit, starteSpiel } from './spiel';
import { EinsatzListe, SpielLeiste, SpielMenue } from './spiel-ui';
import { BerichtListe, EinsatzPanel, FahrzeugListe } from './einsatz-ui';
import { MannschaftPanel } from './mannschaft-ui';
import { themaWahl } from './thema';
import { einsaetze } from './einsatzleitung';

/* ---------------------------------------------------------------- Top-Leiste */

export function TopBar() {
  if (heimId.value && spielBereit.value) return <SpielLeiste />;
  return <StartLeiste />;
}

function StartLeiste() {
  const jetzt = useSignal(new Date());
  useEffect(() => {
    const t = setInterval(() => (jetzt.value = new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  const heim = useComputed(() => (heimId.value ? stationById.value.get(heimId.value) : undefined));
  const d = jetzt.value;
  const tz = { timeZone: 'Europe/Vienna' } as const;
  return (
    <header class="topbar" role="banner">
      <div class="uhr" aria-label="Uhrzeit und Datum">
        <span class="zeit">{d.toLocaleTimeString('de-AT', { ...tz, hour: '2-digit', minute: '2-digit' })}</span>
        <span class="datum">{d.toLocaleDateString('de-AT', { ...tz, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
      </div>
      <div class="topbar-mitte" title="Zeitraffer und Wetter folgen in Meilenstein 2">
        {heim.value ? <span class="heim-chip">{heim.value.name}</span> : <span class="muted">Feuerwehr wählen</span>}
      </div>
      <button class="icon-btn" aria-label="Menü" onClick={() => (menueOffen.value = true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="5" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="19" r="2" fill="currentColor" />
        </svg>
      </button>
    </header>
  );
}

/* ---------------------------------------------------------------- Bottom-Sheet */

const STUFEN: SheetStufe[] = ['peek', 'half', 'full'];
function stufeHoehe(s: SheetStufe, vh: number): number {
  return s === 'peek' ? 132 : s === 'half' ? Math.round(vh * 0.46) : vh - 64;
}

export function BottomSheet({ children }: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y0: number; h0: number; t0: number } | null>(null);
  const vh = useSignal(window.innerHeight);
  const live = useSignal<number | null>(null);

  useEffect(() => {
    const onR = () => (vh.value = window.innerHeight);
    window.addEventListener('resize', onR);
    return () => window.removeEventListener('resize', onR);
  }, []);

  const hoehe = live.value ?? stufeHoehe(sheet.value, vh.value);

  function start(e: PointerEvent) {
    drag.current = { y0: e.clientY, h0: hoehe, t0: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag.current) return;
    const h = Math.min(vh.value - 64, Math.max(90, drag.current.h0 - (e.clientY - drag.current.y0)));
    live.value = h;
  }
  function ende(e: PointerEvent) {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y0;
    const dt = performance.now() - drag.current.t0;
    const h = live.value ?? drag.current.h0;
    drag.current = null;
    live.value = null;
    if (Math.abs(dy) < 6) {
      // Tippen auf den Griff: eine Stufe weiter
      const i = STUFEN.indexOf(sheet.value);
      sheet.value = STUFEN[(i + 1) % STUFEN.length]!;
      return;
    }
    const v = dy / Math.max(1, dt); // px/ms, positiv = nach unten
    if (Math.abs(v) > 0.6) {
      const i = STUFEN.indexOf(sheet.value);
      sheet.value = STUFEN[Math.max(0, Math.min(2, i + (v > 0 ? -1 : 1)))]!;
      return;
    }
    let best: SheetStufe = 'half';
    let bd = Infinity;
    for (const s of STUFEN) {
      const d = Math.abs(stufeHoehe(s, vh.value) - h);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    sheet.value = best;
  }

  return (
    <section
      ref={ref}
      class={`sheet ${live.value !== null ? 'zieht' : ''}`}
      style={{ height: `${hoehe}px` }}
      data-stufe={sheet.value}
      data-testid="sheet"
      aria-label="Bedienfeld"
    >
      <div
        class="sheet-griff"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={ende}
        onPointerCancel={ende}
        role="button"
        aria-label="Bedienfeld vergrößern oder verkleinern"
      >
        <span />
      </div>
      <div class="sheet-inhalt">{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- Badges */

export function Badge({ art, children }: { art: 'warn' | 'info' | 'typ'; children: ComponentChildren }) {
  return <span class={`badge badge-${art}`}>{children}</span>;
}

function TypBadge({ s }: { s: Station }) {
  return <span class={`typ typ-${s.typ}`}>{s.typ === 'unbekannt' ? 'FW' : s.typ}</span>;
}

function datenHinweise(s: Station): string[] {
  return s.hinweise.filter((h) => /geschätzt|unbekannt|angenommen|nur als Gebäude/.test(h));
}

/* ---------------------------------------------------------------- Auswahl-Liste */

export function StationPicker() {
  const q = useSignal('');
  const treffer = useComputed(() => suche(stationen.value, q.value, kartenMitte.value));
  return (
    <div class="picker">
      <h1 class="titel">Feuerwehr wählen</h1>
      <p class="muted klein">
        Tippe auf der Karte auf eine Wache oder ein Gebiet, oder suche nach Name, Gemeinde oder Bezirk.
      </p>
      <input
        class="suche"
        type="search"
        placeholder="z. B. Pettenbach, FF Haid, Perg …"
        value={q.value}
        onInput={(e) => (q.value = (e.currentTarget as HTMLInputElement).value)}
        onFocus={() => (sheet.value = 'full')}
        aria-label="Feuerwehr suchen"
        data-testid="suche"
      />
      <p class="muted klein liste-kopf">{q.value ? `${treffer.value.length} Treffer` : 'In der Nähe der Kartenmitte'}</p>
      <ul class="liste" data-testid="trefferliste">
        {treffer.value.map((s) => (
          <li key={s.id}>
            <button
              class="listen-eintrag"
              onClick={() => {
                ausgewaehltId.value = s.id;
                sheet.value = 'half';
                fliegeZuStation(s.id);
              }}
            >
              <TypBadge s={s} />
              <span class="eintrag-text">
                <span class="eintrag-name">{s.name}</span>
                <span class="muted klein">
                  {s.gemeinde} · {s.bezirk}
                </span>
              </span>
              <span class="muted klein">{fmtDist(haversineM(kartenMitte.value, [s.lon, s.lat]))}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- Info-Karte */

async function uebernehmen(s: Station) {
  heimId.value = s.id;
  ausgewaehltId.value = null;
  const stand: Spielstand = { version: 1, stationId: s.id, gewaehltAm: new Date().toISOString() };
  await speichere('spielstand', stand);
  zeigeHinweis(`${s.name} übernommen. Du bist jetzt Einsatzleiter. Mit ⏭ springst du zum nächsten Einsatz.`, 6000);
  sheet.value = 'half';
  zeigeGebiet(s.id);
  await starteSpiel({ modus: 'generator' });
}

export function StationCard({ id }: { id: string }) {
  const s = stationById.value.get(id);
  const g = gebietById.value.get(id)?.properties;
  if (!s) return null;
  const gemeindeNamen = (g?.gkz ?? [s.gkz]).map((k) => gemeinden.value.get(k)?.name ?? k);
  const hinweise = datenHinweise(s);
  const istHeim = heimId.value === id;
  return (
    <article class="karte-info" data-testid="station-info">
      <div class="info-kopf">
        <button class="zurueck" aria-label="Zurück" onClick={() => (ausgewaehltId.value = null)}>
          ‹
        </button>
        <div>
          <h1 class="titel">{s.name}</h1>
          <p class="muted klein">
            {TYP_LANG[s.typ]}
            {s.teilstandort ? ' · Teilstandort' : ''} · {s.gemeinde}, Bezirk {s.bezirk}
          </p>
        </div>
      </div>
      {hinweise.length > 0 && (
        <div class="badges">
          {hinweise.map((h) => (
            <Badge art="warn" key={h}>
              {h.replace(/ \(.*\)$/, '')}
            </Badge>
          ))}
        </div>
      )}
      {g ? (
        <dl class="fakten">
          <div>
            <dt>Einsatzgebiet</dt>
            <dd>{fmtZahl(g.flaecheKm2, 1)} km²</dd>
          </div>
          <div>
            <dt>Einwohner</dt>
            <dd>
              {fmtZahl(g.einwohner)}
              {g.einwohnerQuelle === 'geschaetzt' && <Badge art="info">geschätzt</Badge>}
            </dd>
          </div>
          <div>
            <dt>Nachbarwachen</dt>
            <dd>{g.nachbarn.length}</dd>
          </div>
          <div>
            <dt>Gemeinde(n)</dt>
            <dd class="klein">{gemeindeNamen.join(', ')}</dd>
          </div>
        </dl>
      ) : (
        <p class="hinweis-box">
          Betriebsfeuerwehren haben kein öffentliches Einsatzgebiet. Sie können später als Unterstützung nachalarmiert werden.
        </p>
      )}
      {g && g.einwohnerQuelle === 'geschaetzt' && (
        <p class="muted klein">
          Die Gemeinde hat mehrere Wachen. Die Einwohner sind nach dem Anteil der Wohngebäude (OSM) im Gebiet geschätzt.
        </p>
      )}
      {g && g.zugeschlageneGemeinden.length > 0 && (
        <p class="muted klein">
          Enthält Gemeinden ohne erfasste Wache in OSM:{' '}
          {g.zugeschlageneGemeinden.map((k) => gemeinden.value.get(k)?.name ?? k).join(', ')}.
        </p>
      )}
      <div class="aktionen">
        {g && !istHeim && (
          <button class="btn primaer" onClick={() => void uebernehmen(s)} data-testid="uebernehmen">
            Diese Feuerwehr übernehmen
          </button>
        )}
        {istHeim && <Badge art="typ">Deine Feuerwehr</Badge>}
        {g && (
          <button class="btn" onClick={() => zeigeGebiet(id)}>
            Gebiet zeigen
          </button>
        )}
      </div>
      {g && g.nachbarn.length > 0 && (
        <>
          <h2 class="untertitel">Nachbarwachen</h2>
          <ul class="liste">
            {g.nachbarn
              .map((n) => stationById.value.get(n))
              .filter((n): n is Station => !!n)
              .sort((a, b) => haversineM([s.lon, s.lat], [a.lon, a.lat]) - haversineM([s.lon, s.lat], [b.lon, b.lat]))
              .map((n) => (
                <li key={n.id}>
                  <button class="listen-eintrag" onClick={() => { ausgewaehltId.value = n.id; fliegeZuStation(n.id); }}>
                    <TypBadge s={n} />
                    <span class="eintrag-text">
                      <span class="eintrag-name">{n.name}</span>
                      <span class="muted klein">{n.gemeinde}</span>
                    </span>
                    <span class="muted klein">{fmtDist(haversineM([s.lon, s.lat], [n.lon, n.lat]))}</span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
    </article>
  );
}

/* ---------------------------------------------------------------- Eigene Wache */

type Reiter = 'einsatz' | 'einsaetze' | 'fahrzeuge' | 'mannschaft';

export function HeimPanel({ id }: { id: string }) {
  const reiter = useSignal<Reiter>('einsaetze');
  const s = stationById.value.get(id);
  const g = gebietById.value.get(id)?.properties;
  const aktiv = einsaetze.value.length > 0;
  useEffect(() => {
    if (reiterWunsch.value) {
      reiter.value = reiterWunsch.value as Reiter;
      reiterWunsch.value = null;
      if (sheet.value === 'peek') sheet.value = 'half';
    }
  }, [reiterWunsch.value]);
  useEffect(() => {
    if (!aktiv && reiter.value === 'einsatz') reiter.value = 'einsaetze';
  }, [aktiv]);
  if (!s) return null;
  const reiterListe: [Reiter, string][] = [
    ...(aktiv ? ([['einsatz', 'Einsatz']] as [Reiter, string][]) : []),
    ['einsaetze', 'Alarme'],
    ['fahrzeuge', 'Fahrzeuge'],
    ['mannschaft', 'Mannschaft'],
  ];
  return (
    <div class="heim" data-testid="heim">
      <div class="info-kopf">
        <div>
          <h1 class="titel">{s.name}</h1>
          <p class="muted klein">
            {g ? `${fmtZahl(g.flaecheKm2, 1)} km² · ${fmtZahl(g.einwohner)} Einwohner${g.einwohnerQuelle === 'geschaetzt' ? ' (geschätzt)' : ''} · ` : ''}
            {s.gemeinde}
          </p>
        </div>
        <button class="btn klein-btn" onClick={() => zeigeGebiet(id)}>
          Gebiet
        </button>
      </div>
      <div class="reiter" role="tablist">
        {reiterListe.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={reiter.value === k}
            class={`reiter-btn ${reiter.value === k ? 'aktiv' : ''} ${k === 'einsatz' ? 'reiter-einsatz' : ''}`}
            onClick={() => (reiter.value = k)}
            data-testid={`reiter-${k}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="reiter-inhalt">
        {reiter.value === 'einsatz' && <EinsatzPanel />}
        {reiter.value === 'einsaetze' &&
          (spielBereit.value ? (
            <>
              <EinsatzListe />
              <BerichtListe />
            </>
          ) : (
            <p class="leer">Spiel wird geladen …</p>
          ))}
        {reiter.value === 'fahrzeuge' && <FahrzeugListe />}
        {reiter.value === 'mannschaft' && <MannschaftPanel />}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Menü */

export function Menue() {
  if (!menueOffen.value) return null;
  const setKarte = async (k: Kartenhintergrund) => {
    karte.value = k;
    await speichere('einstellungen', { karte: k, thema: themaWahl.value });
  };
  return (
    <div class="modal-hg" onClick={() => (menueOffen.value = false)}>
      <div class="modal" role="dialog" aria-label="Menü" onClick={(e) => e.stopPropagation()}>
        <h2 class="untertitel">Kartenhintergrund</h2>
        <div class="seg">
          {(
            [
              ['basemap', 'basemap.at'],
              ['osm', 'OpenStreetMap'],
              ['offline', 'Offline'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} class={`seg-btn ${karte.value === k ? 'aktiv' : ''}`} onClick={() => void setKarte(k)}>
              {l}
            </button>
          ))}
        </div>
        {heimId.value && <SpielMenue />}
        {heimId.value && (
          <>
            <h2 class="untertitel">Feuerwehr</h2>
            <button
              class="btn"
              onClick={async () => {
                if (!confirm('Andere Feuerwehr wählen? Der Spielstand dieser Feuerwehr wird gelöscht.')) return;
                heimId.value = null;
                await loesche('spielstand');
                await loesche('sim');
                menueOffen.value = false;
                sheet.value = 'half';
              }}
            >
              Andere Feuerwehr wählen
            </button>
          </>
        )}
        <h2 class="untertitel">Datenquellen</h2>
        <ul class="klein quellen">
          <li>Feuerwehr-Standorte: © OpenStreetMap-Mitwirkende, ODbL (Stand {datenStand.value || '–'})</li>
          <li>Gemeinden, Bezirke, Einwohner (1.1.2026): Statistik Austria, CC BY 4.0</li>
          <li>Grundkarte: basemap.at, CC BY 4.0</li>
          <li>Schrift Noto Sans: SIL Open Font License</li>
        </ul>
        <p class="muted klein">
          Spiel mit fiktiven Einsätzen. Es werden keine realen Einsätze oder Adressen dargestellt. Einsatzgebiete sind
          aus den Standorten abgeleitet (Voronoi je Gemeinde) und entsprechen nicht den offiziellen Pflichtbereichen.
        </p>
        <button class="btn primaer" onClick={() => (menueOffen.value = false)}>
          Schließen
        </button>
      </div>
    </div>
  );
}
