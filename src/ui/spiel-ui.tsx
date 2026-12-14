import { useComputed, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { STICHWORT_BY_ID } from '../engine/incidents/catalog';
import type { Ereignis } from '../engine/incidents/generator';
import type { Rate } from '../engine/sim/simulation';
import { ortszeit, STUNDE_MS } from '../engine/time/calendar';
import { REGION_NAME, type WetterLage } from '../engine/weather/types';
import { fliegeZuEreignis } from './map/MapView';
import { AusrueckAuswahl } from './einsatz-ui';
import {
  aktiverAlarm,
  alarme,
  bisZumNaechstenEinsatz,
  debugAn,
  einsatzModell,
  rate,
  setzeRate,
  simulation,
  spielBereit,
  spielzeit,
  spielstandExportieren,
  spielstandImportieren,
  starteSpiel,
  sucheLaeuft,
  tick,
  wetterHerkunft,
  wetterJahr,
  wetterModus,
  WETTERJAHRE,
} from './spiel';
import { setzeThema, THEMA_TEXT, themaWahl, type Thema } from './thema';
import { gemeinden, heimId, menueOffen, stationById, zeigeHinweis } from './state';
import { fmtZahl } from './util';

const ROEMISCH = ['', 'I', 'II', 'III', 'IV'];
const WT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function fmtSpielzeit(t: number, mitDatum = true) {
  const o = ortszeit(t);
  const hh = String(o.stunde).padStart(2, '0');
  const mm = String(o.minute).padStart(2, '0');
  return mitDatum ? `${WT[o.wochentag]}, ${o.tag}.${o.monat}.${o.jahr} ${hh}:${mm}` : `${hh}:${mm}`;
}

export function wetterIcon(l: WetterLage, nacht: boolean): string {
  if (l.gewitter) return '⛈️';
  if (l.sturm) return '💨';
  if (l.schneefall) return '🌨️';
  if (l.regen) return '🌧️';
  if (l.nebel) return '🌫️';
  return nacht ? '🌙' : '☀️';
}

/* ------------------------------------------------------------ Top-Leiste (Spiel) */

export function SpielLeiste() {
  const info = useComputed(() => {
    void tick.value;
    const s = simulation();
    const m = einsatzModell();
    const id = heimId.value;
    if (!s || !m || !id) return null;
    const g = m.gebietById.get(id);
    if (!g) return null;
    const h = Math.floor(spielzeit.value / STUNDE_MS);
    const w = s.quelle.wetter(g.region, h);
    const l = s.quelle.lage(g.region, h);
    const ctx = m.wetterKontext(g.region, h, s.quelle);
    return { w, l, boe: ctx.boe, nacht: ctx.licht === 'nacht', region: g.region };
  });
  const o = ortszeit(spielzeit.value);
  const live = wetterModus.value === 'live';
  const raten: [Rate, string][] = [
    [0, '⏸'],
    [1, '1×'],
    [10, '10×'],
    [60, '60×'],
  ];
  return (
    <header class="topbar spiel" role="banner" data-testid="spielleiste">
      <div class="uhr" aria-label="Spielzeit">
        <span class="zeit">{fmtSpielzeit(spielzeit.value, false)}</span>
        <span class="datum">
          {WT[o.wochentag]}, {o.tag}.{o.monat}.{o.jahr}
        </span>
      </div>
      {info.value && (
        <button
          class="wetter-chip"
          onClick={() =>
            zeigeHinweis(
              `${REGION_NAME[info.value!.region]}: ${info.value!.w.t.toFixed(1)} °C, Niederschlag ${info.value!.w.rr.toFixed(1)} mm/h, ` +
                `Böen ${Math.round(info.value!.boe * 3.6)} km/h${info.value!.l.schneedecke ? `, Schnee ${Math.round(info.value!.w.sh)} cm` : ''}. ${wetterHerkunft()}`,
              7000,
            )
          }
          aria-label="Wetter"
          data-testid="wetter"
        >
          <span>{wetterIcon(info.value.l, info.value.nacht)}</span>
          <span>{Math.round(info.value.w.t)}°</span>
        </button>
      )}
      <div class="raffer" role="group" aria-label="Zeitraffer">
        {raten.map(([r, label]) => (
          <button
            key={r}
            class={`raffer-btn ${rate.value === r ? 'aktiv' : ''}`}
            disabled={live && r > 1}
            onClick={() => setzeRate(r)}
            aria-pressed={rate.value === r}
            data-testid={`rate-${r}`}
          >
            {label}
          </button>
        ))}
        <button
          class="raffer-btn naechster"
          disabled={live || sucheLaeuft.value}
          onClick={() => void bisZumNaechstenEinsatz()}
          aria-label="Bis zum nächsten Einsatz"
          title="Bis zum nächsten Einsatz"
          data-testid="naechster-einsatz"
        >
          {sucheLaeuft.value ? '…' : '⏭'}
        </button>
      </div>
      <button class="icon-btn menue-btn" aria-label="Menü" onClick={() => (menueOffen.value = true)} data-testid="menue-btn">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="5" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="19" r="2" fill="currentColor" />
        </svg>
      </button>
    </header>
  );
}

/* ------------------------------------------------------------ Alarm */

export function ortText(e: Ereignis): string {
  const st = stationById.value.get(e.gebietId);
  return st ? `${st.gemeinde} (Einsatzgebiet ${st.name})` : e.gebietId;
}

export function AlarmOverlay() {
  const e = aktiverAlarm.value;
  useEffect(() => {
    if (e) fliegeZuEreignis(e);
  }, [e?.id]);
  if (!e) return null;
  const sw = STICHWORT_BY_ID.get(e.stichwort)!;
  const zustaendig = e.alarmiert[0] === heimId.value;
  return (
    <div class="alarm" role="alertdialog" aria-label="Alarm" data-testid="alarm">
      <div class="alarm-kopf">
        <span class="alarm-blink">ALARM</span>
        <span>{fmtSpielzeit(e.t)}</span>
      </div>
      <div class="alarm-stichwort">
        {sw.art.toUpperCase()} · {sw.name}
      </div>
      <div class="alarm-stufe">Alarmstufe {ROEMISCH[e.alarmstufe]}</div>
      <p class="alarm-meldung">„{e.meldung}“</p>
      <p class="alarm-ort">📍 {ortText(e)}</p>
      <p class="alarm-meta">
        {zustaendig ? 'Eigenes Einsatzgebiet' : 'Unterstützung (Nachbarschaftshilfe)'} · alarmiert:{' '}
        {e.alarmiert.map((id) => stationById.value.get(id)?.name ?? id).join(', ')}
      </p>
      <AusrueckAuswahl />
    </div>
  );
}

/* ------------------------------------------------------------ Einsatzliste */

export function EinsatzListe() {
  const liste = alarme.value;
  const jahr = ortszeit(spielzeit.value).jahr;
  const diesesJahr = liste.filter((e) => ortszeit(e.t).jahr === jahr).length;
  const letzter = liste[0];
  return (
    <div data-testid="einsatzliste">
      <p class="muted klein">
        {diesesJahr} Alarm{diesesJahr === 1 ? '' : 'e'} {jahr}
        {letzter ? ` · letzter vor ${fmtDauer(spielzeit.value - letzter.t)}` : ''}
      </p>
      {liste.length === 0 && <p class="leer">Noch keine Alarme. Mit ⏭ springst du zum nächsten Einsatz.</p>}
      <ul class="liste">
        {liste.slice(0, 100).map((e) => {
          const sw = STICHWORT_BY_ID.get(e.stichwort)!;
          const zust = e.alarmiert[0] === heimId.value;
          return (
            <li key={e.id}>
              <button class="listen-eintrag" onClick={() => fliegeZuEreignis(e)}>
                <span class={`typ typ-art-${sw.art}`}>{sw.art === 'Brand' ? 'B' : sw.art === 'Schadstoff' ? 'S' : 'T'}{e.alarmstufe}</span>
                <span class="eintrag-text">
                  <span class="eintrag-name">{sw.name}</span>
                  <span class="muted klein">
                    {fmtSpielzeit(e.t)} · {stationById.value.get(e.gebietId)?.gemeinde ?? ''} · {zust ? 'zuständig' : 'Unterstützung'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function fmtDauer(ms: number) {
  const h = ms / STUNDE_MS;
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} Tagen`;
}

/* ------------------------------------------------------------ Debug-Overlay */

export function DebugPanel({ gebietId }: { gebietId: string | null }) {
  const offen = useSignal(true);
  const daten = useComputed(() => {
    void tick.value;
    const s = simulation();
    const m = einsatzModell();
    const id = gebietId ?? heimId.value;
    if (!debugAn.value || !s || !m || !id) return null;
    const g = m.gebietById.get(id);
    if (!g) return null;
    const h = Math.floor(spielzeit.value / STUNDE_MS);
    const rows = m.stichworte.map((sw, k) => ({ sw, d: m.detail(s.z.seed, k, g, h, s.quelle) }));
    const ctx = m.wetterKontext(g.region, h, s.quelle);
    const summe = rows.reduce((a, r) => a + r.d.lambda, 0);
    const jahr = rows.reduce((a, r) => a + r.d.basis, 0) * 8760; // grobe Jahreserwartung bei Faktor 1
    return { g, rows: rows.sort((a, b) => b.d.lambda - a.d.lambda), ctx, summe, jahr };
  });
  if (!debugAn.value) return null;
  const d = daten.value;
  return (
    <div class={`debug ${offen.value ? '' : 'zu'}`} data-testid="debug">
      <button class="debug-kopf" onClick={() => (offen.value = !offen.value)}>
        λ-Debug {d ? `· ${d.g.name}` : ''} {offen.value ? '▴' : '▾'}
      </button>
      {offen.value && d && (
        <div class="debug-inhalt">
          <div>
            Region <b>{REGION_NAME[d.g.region]}</b> · Ew {fmtZahl(d.g.einwohner)} · Σλ = <b>{d.summe.toExponential(2)}</b>/h ≈{' '}
            {(d.summe * 24).toFixed(2)}/Tag
          </div>
          <div>
            Wetter: {d.ctx.w.t.toFixed(1)}°C · {d.ctx.w.rr.toFixed(1)} mm/h · Böe {d.ctx.w.ffx.toFixed(0)} (Index {d.ctx.boe.toFixed(0)}) m/s ·{' '}
            {d.ctx.licht}
            {d.ctx.blendung ? ' · Blendung' : ''} · 72h {d.ctx.l.ns72h.toFixed(0)} mm · Trockenh. {d.ctx.l.trockenheit.toFixed(2)}
            {(['regen', 'starkregen', 'schneefall', 'glaette', 'nebel', 'sturm', 'gewitter', 'hitze', 'frost', 'schneedecke'] as const)
              .filter((k) => d.ctx.l[k])
              .map((k) => ` · ${k}`)}
          </div>
          <table>
            <thead>
              <tr>
                <th>Stichwort</th>
                <th>λ/h</th>
                <th>Basis</th>
                <th>Tz</th>
                <th>Wt</th>
                <th>Sai</th>
                <th>Fer</th>
                <th>Wet</th>
                <th>Zel</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map(({ sw, d: x }) => (
                <tr key={sw.id}>
                  <td>{sw.id}</td>
                  <td>{x.lambda.toExponential(1)}</td>
                  <td>{x.basis.toExponential(1)}</td>
                  <td>{x.tageszeit.toFixed(2)}</td>
                  <td>{x.wochentag.toFixed(2)}</td>
                  <td>{x.saison.toFixed(2)}</td>
                  <td>{x.ferien.toFixed(2)}</td>
                  <td>{x.wetter.toFixed(2)}</td>
                  <td>{x.zelle.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div class="muted">λ = Basis · Tz · Wt · Sai · Fer · Wet · Zel. Basis = r·Exposition. Karte: Σλ je Gebiet (Farbe).</div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Menü-Teil */

export function SpielMenue() {
  const modus = useSignal(wetterModus.value);
  const jahr = useSignal(wetterJahr.value);
  const benachrichtigung = typeof Notification !== 'undefined' ? Notification.permission : 'denied';
  return (
    <>
      <h2 class="untertitel">Wetter</h2>
      <div class="seg">
        {(
          [
            ['generator', 'Generator'],
            ['historisch', 'Historisch'],
            ['live', 'Live'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} class={`seg-btn ${modus.value === k ? 'aktiv' : ''}`} onClick={() => (modus.value = k)}>
            {l}
          </button>
        ))}
      </div>
      <p class="muted klein">
        {modus.value === 'generator' && 'Saisonaler Generator aus echten Stundenwerten 2015–2025 (GeoSphere Austria), je Region. Zeitraffer frei.'}
        {modus.value === 'historisch' && 'Echtes Wetterjahr nachspielen (GeoSphere Austria). Zeitraffer frei.'}
        {modus.value === 'live' && 'Aktuelles Wetter (Open-Meteo). Die Spielzeit läuft 1:1 mit der echten Zeit.'}
      </p>
      {modus.value === 'historisch' && (
        <select class="suche" value={jahr.value} onChange={(e) => (jahr.value = Number((e.currentTarget as HTMLSelectElement).value))}>
          {WETTERJAHRE.map((j) => (
            <option key={j} value={j}>
              {j}
              {j === 2024 ? ' (Hochwasser September)' : j === 2023 ? ' (Sturm Zoltan, Unwetter August)' : ''}
            </option>
          ))}
        </select>
      )}
      <button
        class="btn"
        disabled={!spielBereit.value}
        onClick={() => {
          if (!confirm('Neues Spiel mit diesen Wettereinstellungen starten? Die bisherige Einsatzliste wird gelöscht.')) return;
          void starteSpiel({ modus: modus.value, jahr: jahr.value });
        }}
      >
        Neu starten mit diesem Wetter
      </button>
      <h2 class="untertitel">Spielstand</h2>
      <div class="knopfreihe">
        <button class="btn" disabled={!spielBereit.value} onClick={() => void spielstandExportieren()} data-testid="export">
          Exportieren
        </button>
        <label class="btn datei-btn" data-testid="import">
          Importieren …
          <input
            type="file"
            accept="application/json,.json"
            onChange={async (e) => {
              const f = (e.currentTarget as HTMLInputElement).files?.[0];
              (e.currentTarget as HTMLInputElement).value = '';
              if (!f) return;
              if (!confirm('Spielstand aus Datei laden? Der aktuelle Spielstand wird ersetzt.')) return;
              const fehler = await spielstandImportieren(await f.text());
              if (fehler) alert(fehler);
            }}
          />
        </label>
      </div>
      <p class="muted klein">Der Spielstand liegt nur auf diesem Gerät (IndexedDB). Export als Datei zur Sicherung oder zum Gerätewechsel.</p>
      <h2 class="untertitel">Anzeige</h2>
      <div class="seg" data-testid="thema-wahl">
        {(Object.keys(THEMA_TEXT) as Thema[]).map((k) => (
          <button key={k} class={`seg-btn ${themaWahl.value === k ? 'aktiv' : ''}`} onClick={() => void setzeThema(k)} data-testid={`thema-${k}`}>
            {THEMA_TEXT[k]}
          </button>
        ))}
      </div>
      <p class="muted klein">„Nach Sonnenstand“: dunkel zwischen Sonnenunter- und -aufgang am Standort deiner Wache (Spielzeit).</p>
      <label class="schalter">
        <input type="checkbox" checked={debugAn.value} onChange={(e) => (debugAn.value = (e.currentTarget as HTMLInputElement).checked)} data-testid="debug-schalter" />
        Debug-Overlay (λ und Faktoren je Einsatzgebiet)
      </label>
      {benachrichtigung !== 'granted' && 'Notification' in window && (
        <button class="btn" onClick={() => void Notification.requestPermission()}>
          Alarm-Benachrichtigungen erlauben
        </button>
      )}
      <p class="muted klein">Benachrichtigungen kommen nur, solange die App geöffnet oder im Hintergrund ist. Bei geschlossener App hält die Zeit beim nächsten Alarm an.</p>
    </>
  );
}

export const gemeindeName = (gkz: string) => gemeinden.value.get(gkz)?.name ?? gkz;
