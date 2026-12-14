import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { STICHWORT_BY_ID } from '../engine/incidents/catalog';
import { TYP_BY_ID } from '../engine/fleet/types';
import { alarmiereMannschaft } from '../engine/crew/mannschaft';
import {
  aufgabeMoeglich,
  AUFGABE_TEXT,
  ausrueckVorschlag,
  fehlendeFaehigkeiten,
  MIN,
  STATUS_TEXT,
  WERTE,
  type AufgabeTyp,
  type Einsatz,
  type FahrzeugZustand,
} from '../engine/operation/einsatz';
import {
  alarmstufeErhoehen,
  aufgabeSetzen,
  dispoLaeuft,
  einsaetze,
  einsatzBeenden,
  fahrzeugEntlassen,
  fahrzeuge,
  fuhrpark,
  jetztAusrueckenLassen,
  lageHinweis,
  mannschaft,
  mitgliederVon,
  nachalarmieren,
  vorschlagUebernehmen,
} from './einsatzleitung';
import { zeigeHinweis } from './state';
import { aktiverAlarm, ausrueckenMit, quittieren, rate, simulation, spielzeit } from './spiel';
import { fmtSpielzeit } from './spiel-ui';
import { heimId, stationById } from './state';

const ROEMISCH = ['', 'I', 'II', 'III', 'IV'];
const FAEHIGKEIT_TEXT: Record<string, string> = {
  hydraulik: 'hydraulischem Rettungsgerät', seilwinde: 'Seilwinde', atemschutz: 'Atemschutz', pumpe: 'Pumpe',
  tauchpumpe: 'Tauchpumpe', oelwehr: 'Ölbindemittel', motorsaege: 'Motorsäge', schadstoff: 'Schadstoffausrüstung',
  tank: 'Löschwassertank', kran: 'Kran', hubrettung: 'Hubrettungsgerät',
};
const fmtMin = (ms: number) => {
  const m = Math.max(0, Math.round(ms / MIN));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

/* ------------------------------------------------------------ Ausrücken im Alarm */

export function AusrueckAuswahl() {
  const e = aktiverAlarm.value;
  const eigene = fahrzeuge.value.filter((f) => f.eigen);
  const auswahl = useSignal<Set<string>>(new Set());
  useEffect(() => {
    if (e) auswahl.value = new Set(ausrueckVorschlag(e.stichwort, eigene));
  }, [e?.id]);
  if (!e) return null;
  const bereit = eigene.filter((f) => f.status === 'bereit');
  const z = simulation()?.z;
  const m = heimId.value ? mannschaft.value[heimId.value] : undefined;
  // Rückmeldungen der Mannschaft (wie in einer Alarm-App): wer ist seit der Alarmierung im Feuerwehrhaus?
  const vorschau = z && m && heimId.value ? alarmiereMannschaft(heimId.value, m, mitgliederVon(heimId.value), e.t, `${z.seed}|${e.id}`) : [];
  const seit = (spielzeit.value - e.t) / MIN;
  const da = vorschau.filter((a) => a.min <= seit);
  const umschalten = (id: string) => {
    const s = new Set(auswahl.value);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    auswahl.value = s;
  };
  return (
    <div class="ausrueck" data-testid="ausrueck">
      {m && (
        <div class="mannschaft-zeile" data-testid="mannschaft-vorschau">
          Im Feuerwehrhaus: <b>{da.length}</b> eingetroffen (AS {da.filter((a) => a.as).length}, MA {da.filter((a) => a.ma).length})
          <span class="muted"> · Rückmeldungen gesamt {vorschau.length}</span>
        </div>
      )}
      <div class="ausrueck-titel">Fahrzeuge (Vorschlag vorausgewählt)</div>
      {eigene.length === 0 && <p class="klein">Kein Fuhrpark geladen.</p>}
      <div class="fz-chips">
        {eigene.map((f) => (
          <button
            key={f.id}
            class={`fz-chip ${auswahl.value.has(f.id) ? 'an' : ''}`}
            disabled={f.status !== 'bereit'}
            onClick={() => umschalten(f.id)}
            aria-pressed={auswahl.value.has(f.id)}
            title={f.status !== 'bereit' ? STATUS_TEXT[f.status] : ''}
          >
            {f.name.replace(/ .*$/, '')}
            {f.status !== 'bereit' && <span class="fz-chip-status"> · {STATUS_TEXT[f.status]}</span>}
          </button>
        ))}
      </div>
      <div class="alarm-aktionen zwei">
        <button
          class="btn alarm-btn"
          disabled={auswahl.value.size === 0 || dispoLaeuft.value || bereit.length === 0}
          onClick={() => void ausrueckenMit([...auswahl.value])}
          data-testid="ausruecken"
        >
          {dispoLaeuft.value ? 'Routen werden berechnet …' : `Ausrücken (${auswahl.value.size})`}
        </button>
        <button class="btn alarm-btn-sekundaer" onClick={quittieren} data-testid="quittieren">
          Nicht ausrücken
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Einsatzführung */

function Balken({ wert, max, label, rot }: { wert: number; max: number; label: string; rot?: boolean }) {
  const p = max > 0 ? Math.max(0, Math.min(100, (wert / max) * 100)) : 0;
  return (
    <div class="balken">
      <div class="balken-label">{label}</div>
      <div class="balken-spur">
        <div class={`balken-fuellung ${rot ? 'rot' : ''}`} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

const AUFGABEN: AufgabeTyp[] = ['menschenrettung', 'innenangriff', 'aussenangriff', 'wasserversorgung', 'technisch', 'auspumpen', 'absicherung', 'bereitstellung'];

function relevanteAufgaben(e: Einsatz): AufgabeTyp[] {
  const L = e.lage;
  if (!e.bekannt.lage) return ['bereitstellung', 'absicherung'];
  return AUFGABEN.filter((a) => {
    if (a === 'menschenrettung') return L.personenGefaehrdet > 0 || L.eingeklemmt > 0;
    if (a === 'innenangriff' || a === 'aussenangriff' || a === 'wasserversorgung') return L.art === 'brand';
    if (a === 'auspumpen') return L.wasserM3 > 0;
    if (a === 'technisch') return L.technikPmin > 0 || L.nachloeschenPmin > 0;
    if (a === 'absicherung') return L.absicherungNoetig;
    return true;
  });
}

function FahrzeugKarte({ f, e, t }: { f: FahrzeugZustand; e: Einsatz; t: number }) {
  const z = simulation()?.z;
  const ty = TYP_BY_ID.get(f.typ)!;
  const steuerbar = f.eigen || e.zustaendig;
  const st = stationById.value.get(f.stationId);
  const fehler = useSignal<string | null>(null);
  const wartet = f.status === 'ausrueckend' && f.abfahrt === undefined;
  const eta = !wartet && (f.status === 'anfahrt' || f.status === 'ausrueckend') ? (f.ankunft ?? t) - t : 0;
  const as = f.crew ? f.crew.filter((c) => c.as).length : undefined;
  return (
    <li class={`fz-karte ${f.eigen ? 'eigen' : ''}`} data-testid="fz-karte">
      <div class="fz-kopf">
        <span class="fz-name">{f.name}</span>
        <span class={`fz-status st-${f.status}`}>{wartet ? 'Besetzung' : STATUS_TEXT[f.status]}{eta > 0 ? ` · ${fmtMin(eta)}` : ''}</span>
      </div>
      <div class="muted klein">
        {!f.eigen && `${st?.name ?? ''} · `}
        {wartet ? `Besatzung ${f.besatzung}/${ty.besatzung}` : f.besatzung > 0 ? `1:${f.besatzung - 1}` : ''}
        {as !== undefined && as > 0 && ` · ${as} AS-Träger`}
        {ty.wasserL > 0 && ` · Tank ${Math.round(f.wasserL)}/${ty.wasserL} l`}
        {ty.atemschutzGeraete > 0 && ` · Flaschen ${f.atemschutzVoll}/${ty.atemschutzGeraete}`}
        {f.aufgabe && ` · ${AUFGABE_TEXT[f.aufgabe]}`}
        {f.trupp && f.trupp.bis > t && ` · Trupp unter Atemschutz (noch ${fmtMin(f.trupp.bis - t)})`}
      </div>
      {wartet && f.eigen && z && (
        <div class="aufgaben">
          <button class="aufgabe-chip" disabled={f.besatzung < 2} onClick={() => (fehler.value = jetztAusrueckenLassen(z, f.id))} data-testid="jetzt-ausruecken">
            Jetzt ausrücken{f.besatzung >= 2 ? ` (1:${f.besatzung - 1})` : ''}
          </button>
        </div>
      )}
      {f.status === 'vorOrt' && steuerbar && e.phase !== 'beendet' && z && (
        <div class="aufgaben">
          {relevanteAufgaben(e).map((a) => {
            const grund = aufgabeMoeglich(f, a, e);
            return (
              <button
                key={a}
                class={`aufgabe-chip ${f.aufgabe === a ? 'an' : ''}`}
                disabled={!!grund}
                title={grund ?? ''}
                onClick={() => (fehler.value = aufgabeSetzen(z, e.id, f.id, a))}
                data-testid={`aufgabe-${a}`}
              >
                {AUFGABE_TEXT[a]}
              </button>
            );
          })}
          {e.bekannt.lage && (
            <button class="aufgabe-chip leise" onClick={() => (fehler.value = fahrzeugEntlassen(z, e.id, f.id))} data-testid="einruecken">
              Einrücken
            </button>
          )}
        </div>
      )}
      {fehler.value && <div class="klein fehler">{fehler.value}</div>}
    </li>
  );
}

/** Alarmierte Wachen (Mannschaft/Ausrücken), Rettung/Polizei, Atemschutz-Sammelplatz */
function WachenStatus({ e, t, fz }: { e: Einsatz; t: number; fz: FahrzeugZustand[] }) {
  const wachen = Object.entries(e.alarmierungen);
  const R = e.npc.rettung, P = e.npc.polizei;
  const eta = (an: number) => (t >= an ? 'vor Ort' : `Eintreffen in ${fmtMin(an - t)}`);
  const zeigeAs = e.bekannt.lage && (e.lage.art === 'brand' || e.lage.art === 'bma') && !e.lage.brandGeloescht;
  return (
    <div class="wachen klein" data-testid="wachen">
      {wachen.map(([sid, a]) => {
        const seit = (t - a.t0) / MIN;
        const imHaus = a.ankunft.filter((x) => x.min <= seit).length;
        const vergeben = fz.filter((f) => f.stationId === sid).reduce((s, f) => s + (f.crew?.length ?? 0), 0);
        const eigen = sid === heimId.value;
        const zustand =
          a.ausgerueckt !== undefined
            ? `ausgerückt nach ${Math.round((a.ausgerueckt - a.t0) / MIN)} min`
            : a.lwzGemeldet
              ? 'keine Ausrückmeldung – Ersatz alarmiert'
              : `alarmiert · ${imHaus} im Feuerwehrhaus`;
        return (
          <div key={sid} class={`wache-zeile ${eigen ? 'eigen' : ''} ${a.lwzGemeldet && a.ausgerueckt === undefined ? 'warn' : ''}`}>
            <span class="wache-name">{a.name}</span> <span class="muted">{zustand}</span>
            {eigen && a.ausgerueckt !== undefined && imHaus > vergeben && <span class="muted"> · Reserve im Haus {imHaus - vergeben}</span>}
          </div>
        );
      })}
      {(R || P) && (
        <div class="wache-zeile">
          {R && <span>Rettung: {R.name.replace(/^Rotes Kreuz /, 'RK ')} – {eta(R.an)}</span>}
          {R && P && ' · '}
          {P && (
            <span>
              Polizei: {eta(P.an)}
              {(e.ereignis.stichwort === 'T-VU' || e.ereignis.stichwort === 'T-VU-P') && t < P.an + WERTE.unfallaufnahmeMin * MIN && ` (Bergung frei ab ${fmtSpielzeit(P.an + WERTE.unfallaufnahmeMin * MIN, false)})`}
            </span>
          )}
        </div>
      )}
      {zeigeAs && (
        <div class="wache-zeile" data-testid="atemschutz">
          Atemschutz: {e.asLage.frisch} Träger:innen einsatzbereit · {e.asLage.flaschen} volle Flaschen · {e.asLage.trupps} Trupp(s) im Einsatz
        </div>
      )}
    </div>
  );
}

export function EinsatzPanel() {
  const liste = einsaetze.value;
  const t = spielzeit.value;
  const z = simulation()?.z;
  if (!liste.length || !z) return <p class="leer">Kein laufender Einsatz.</p>;
  return (
    <div data-testid="einsatz-panel">
      {liste.map((e) => {
        const sw = STICHWORT_BY_ID.get(e.ereignis.stichwort)!;
        const L = e.lage;
        const fz = e.fahrzeuge.map((id) => fahrzeuge.value.find((f) => f.id === id)).filter((f): f is FahrzeugZustand => !!f);
        const st = stationById.value.get(e.ereignis.gebietId);
        return (
          <section key={e.id} class="einsatz">
            <div class="einsatz-kopf">
              <div>
                <div class="einsatz-titel">
                  {sw.name} · Alarmstufe {ROEMISCH[e.alarmstufe]}
                </div>
                <div class="muted klein">
                  {st?.gemeinde} · seit {fmtMin(t - e.start)} · {e.zustaendig ? 'Einsatzleitung: eigene FF' : 'Unterstützung'}
                </div>
              </div>
              <span class={`phase ph-${e.phase}`}>{{ anfahrt: 'Anfahrt', erkundung: 'Erkundung', massnahmen: 'Maßnahmen', abschluss: 'Unter Kontrolle', beendet: 'Beendet' }[e.phase]}</span>
            </div>
            {e.bekannt.lage && (
              <div class="lagebild" data-testid="lagebild">
                {L.art === 'brand' && (
                  <Balken
                    wert={L.brandGeloescht ? L.nachloeschenFortschritt : L.brandM2}
                    max={L.brandGeloescht ? Math.max(1, L.nachloeschenPmin) : Math.max(1, L.brandMaxM2)}
                    label={L.brandGeloescht ? 'Brand aus – Nachlöschen' : `Brandfläche ≈ ${Math.round(L.brandM2)} m²`}
                    rot={!L.brandGeloescht}
                  />
                )}
                {L.personenGefaehrdet > 0 && (
                  <Balken wert={L.personenGerettet + L.personenVerletzt} max={L.personenGefaehrdet} label={`Personen gerettet ${L.personenGerettet + L.personenVerletzt}/${L.personenGefaehrdet}`} />
                )}
                {L.eingeklemmt > 0 && <Balken wert={L.befreiungFortschritt} max={L.befreiungPmin} label={`Befreiung (${L.eingeklemmt} eingeklemmt)`} />}
                {L.technikPmin > 0 && <Balken wert={L.technikFortschritt} max={L.technikPmin} label="Technische Arbeiten" />}
                {L.art === 'pumpen' && <Balken wert={Math.max(0, L.wasserM3)} max={Math.max(1, L.wasserM3 + 0.001)} label={`Wasser ≈ ${Math.round(L.wasserM3)} m³`} rot />}
                <div class="klein muted">
                  {L.art === 'brand' && (L.wasserversorgungAb ? 'Wasserversorgung: hergestellt' : `Wasserversorgung: offen (${L.hydrant ? 'Hydrant' : 'offene Entnahmestelle'})`)}
                  {L.absicherungNoetig && ` · Absicherung: ${L.abgesichert ? 'ja' : 'offen'}`}
                </div>
              </div>
            )}
            <WachenStatus e={e} t={t} fz={fz} />
            <ul class="liste">
              {fz.map((f) => (
                <FahrzeugKarte key={f.id} f={f} e={e} t={t} />
              ))}
            </ul>
            {e.phase !== 'beendet' && (
              <div class="aktionen">
                {fehlendeFaehigkeiten(e, fz.filter((f) => ['vorOrt', 'anfahrt', 'ausrueckend'].includes(f.status))).map((x) => (
                  <button
                    key={x}
                    class="btn primaer"
                    onClick={async () => {
                      const err = await nachalarmieren(z, e.id, x);
                      zeigeHinweis(err ?? `Fahrzeug mit ${FAEHIGKEIT_TEXT[x] ?? x} nachalarmiert.`);
                    }}
                    data-testid={`nachalarm-${x}`}
                  >
                    Nachalarmieren: {FAEHIGKEIT_TEXT[x] ?? x}
                  </button>
                ))}
                <button
                  class="btn"
                  onClick={async () => zeigeHinweis((await nachalarmieren(z, e.id)) ?? 'Nachbarfeuerwehr nachalarmiert.')}
                  data-testid="nachalarm"
                  disabled={dispoLaeuft.value}
                >
                  Weitere FF nachalarmieren
                </button>
                {e.alarmstufe < 4 && (
                  <button
                    class="btn"
                    disabled={dispoLaeuft.value}
                    onClick={async () => zeigeHinweis((await alarmstufeErhoehen(z, e.id)) ?? `Alarmstufe ${ROEMISCH[e.alarmstufe]} ausgelöst.`)}
                    data-testid="alarmstufe"
                  >
                    Alarmstufe {ROEMISCH[e.alarmstufe + 1]} auslösen
                  </button>
                )}
                {e.bekannt.lage && (
                  <button class="btn" onClick={() => vorschlagUebernehmen(z, e.id)} data-testid="vorschlag">
                    Vorschlag übernehmen
                  </button>
                )}
                <button
                  class={`btn ${e.phase === 'abschluss' ? 'primaer' : ''}`}
                  onClick={() => {
                    if (e.phase !== 'abschluss' && !confirm('Es sind noch Aufgaben offen. Einsatz trotzdem beenden?')) return;
                    einsatzBeenden(z, e.id);
                  }}
                  data-testid="beenden"
                >
                  Einsatz beenden
                </button>
              </div>
            )}
            <h2 class="untertitel">Lagemeldungen</h2>
            <ul class="meldungen" data-testid="meldungen">
              {[...e.meldungen].reverse().slice(0, 30).map((m, i) => (
                <li key={i} class={m.wichtig ? 'wichtig' : ''}>
                  <span class="muted">{fmtSpielzeit(m.t, false)}</span> {m.text}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Hinweis-Leiste bei neuer Lageinformation (Auto-Pause) */
export function LageBanner() {
  if (!lageHinweis.value || rate.value !== 0) return null;
  return (
    <div class="lage-banner" role="status" data-testid="lage-banner">
      <span>⏸ {lageHinweis.value}</span>
      <button class="btn klein-btn" onClick={() => { lageHinweis.value = null; rate.value = 1; }} data-testid="weiter">
        Weiter
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ Fahrzeuge-Reiter */

export function FahrzeugListe() {
  const id = heimId.value;
  const fp = id ? fuhrpark.value[id] : undefined;
  const t = spielzeit.value;
  const eigene = fahrzeuge.value.filter((f) => f.eigen);
  if (!fp) return <p class="leer">Kein Fuhrpark für diese Wache.</p>;
  return (
    <div data-testid="fahrzeugliste">
      {fp.quelle === 'generiert' ? (
        <p class="hinweis-box klein">
          <b>Fuhrpark geschätzt</b> – {fp.hinweis}. Echte Fahrzeuge können in <code>data/fleets.json</code> eingetragen werden.
        </p>
      ) : (
        <p class="klein muted">Echter Fuhrpark: {fp.hinweis}</p>
      )}
      <ul class="liste">
        {eigene.map((f) => {
          const ty = TYP_BY_ID.get(f.typ)!;
          return (
            <li key={f.id} class="fz-karte">
              <div class="fz-kopf">
                <span class="fz-name">{f.name}</span>
                <span class={`fz-status st-${f.status}`}>
                  {STATUS_TEXT[f.status]}
                  {f.status === 'wiederherstellung' && f.bereitAb ? ` · noch ${fmtMin(f.bereitAb - t)}` : ''}
                </span>
              </div>
              <div class="muted klein">
                {ty.name} · Besatzung 1:{ty.besatzung - 1}
                {ty.wasserL > 0 && ` · Tank ${Math.round(f.wasserL)}/${ty.wasserL} l`}
                {ty.pumpeLmin > 0 && ` · Pumpe ${ty.pumpeLmin} l/min`}
                {ty.atemschutzGeraete > 0 && ` · Atemschutz ${f.atemschutzVoll}/${ty.atemschutzGeraete}`} · Zustand {Math.round(f.zustand)} %
              </div>
              <div class="klein faehigkeiten">{ty.faehigkeiten.join(' · ')}</div>
            </li>
          );
        })}
      </ul>
      <p class="muted klein">Typdaten: Oö. LFV-RL FA 50 und APV 2026; Besatzung, Pumpenleistung und Atemschutzgeräte teils geschätzt (siehe docs/fuhrpark-bericht.md).</p>
    </div>
  );
}

/* ------------------------------------------------------------ Berichte */

type Bericht = NonNullable<ReturnType<typeof simulation>>['z']['berichte'][number];

function BerichtDetail({ r }: { r: Bericht }) {
  if (!r.zeitstrahl) return <div class="klein muted">Detailbericht erst für Einsätze ab Version M5 verfügbar.</div>;
  return (
    <div class="bericht-detail" data-testid="bericht-detail">
      <h3 class="klein-titel">Ablauf</h3>
      <ol class="zeitstrahl">
        {r.zeitstrahl.map((z, i) => (
          <li key={i}>
            <span class="zs-zeit">+{z.min < 10 ? z.min.toFixed(1) : Math.round(z.min)} min</span> {z.text}
          </li>
        ))}
      </ol>
      <h3 class="klein-titel">Bewertung (Note {r.note})</h3>
      <ul class="bewertung">
        {(r.bewertung ?? []).map((b, i) => (
          <li key={i} class={b.punkte > 0 ? 'abzug' : 'ok'}>
            {b.punkte > 0 ? `−${b.punkte.toLocaleString('de-AT')}` : '✓'} {b.text}
          </li>
        ))}
      </ul>
      {r.einheiten && r.einheiten.length > 0 && (
        <>
          <h3 class="klein-titel">Eingesetzte Fahrzeuge</h3>
          <table class="tabelle klein">
            <tbody>
              {r.einheiten.map((u, i) => (
                <tr key={i} class={u.eigen ? 'eigen' : ''}>
                  <td>{u.name}</td>
                  <td class="zahl">1:{Math.max(0, u.besatzung - 1)}</td>
                  <td class="zahl">{u.fahrzeitMin !== undefined ? `${Math.round(u.fahrzeitMin)} min Fahrt` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {r.isochronen && r.isochronen.length > 0 && (
        <>
          <h3 class="klein-titel">Fahrzeit-Isochronen (Oö. APV 2026, Anlage 2)</h3>
          <table class="tabelle klein" data-testid="isochronen">
            <tbody>
              {r.isochronen.map((x, i) => (
                <tr key={i}>
                  <td>{x.was}</td>
                  <td class="zahl">{x.istMin !== undefined ? `${x.istMin.toLocaleString('de-AT')} min` : '–'}</td>
                  <td class="zahl muted">Planung ≤ {x.sollMin} min</td>
                  <td class={x.istMin !== undefined && x.istMin <= x.sollMin ? 'ok' : 'warn'}>{x.istMin !== undefined && x.istMin <= x.sollMin ? '✓' : '!'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="klein muted">Planungsgröße für die Gefahrenabwehrplanung (reine Fahrzeit), keine Einsatzvorgabe – fließt nicht in die Note ein.</p>
        </>
      )}
    </div>
  );
}

/** LFV-Mittel 2014–2025: 55.242 Einsätze bei 906 Feuerwehren → ≈ 61 Einsätze je Feuerwehr und Jahr (docs/kalibrierung.md) */
const LFV_JE_FF = 61;

function Jahresbilanz() {
  const z = simulation()?.z;
  if (!z) return null;
  const jahr = new Date(spielzeit.value).getUTCFullYear();
  const imJahr = <T extends { t?: number; alarm?: number }>(x: T) => new Date((x.t ?? x.alarm)!).getUTCFullYear() === jahr;
  const alarme = z.alarme.filter(imJahr);
  const ber = z.berichte.filter(imJahr);
  if (!alarme.length) return null;
  const art = (a: string) => alarme.filter((e) => STICHWORT_BY_ID.get(e.stichwort)?.art === a).length;
  const mittel = (xs: (number | undefined)[]) => {
    const v = xs.filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined;
  };
  const tageImJahr = Math.max(1, (spielzeit.value - Date.UTC(jahr, 0, 1)) / 86_400_000);
  const hochgerechnet = Math.round((alarme.length / tageImJahr) * 365);
  const fmt = (x: number | undefined, d = 1) => (x === undefined ? '–' : x.toLocaleString('de-AT', { maximumFractionDigits: d }));
  return (
    <div class="jahresbilanz" data-testid="jahresbilanz">
      <h2 class="untertitel">Bilanz {jahr}</h2>
      <div class="kennzahlen">
        <div>
          <div class="kz-wert">{alarme.length}</div>
          <div class="kz-label">Alarmierungen (B {art('Brand')} · T {art('Technisch')} · S {art('Schadstoff')})</div>
        </div>
        <div>
          <div class="kz-wert">{fmt(mittel(ber.map((b) => b.ausrueckMin)))}</div>
          <div class="kz-label">Ø Ausrücken (min)</div>
        </div>
        <div>
          <div class="kz-wert">{fmt(mittel(ber.map((b) => b.note)))}</div>
          <div class="kz-label">Ø Note ({ber.length} Berichte)</div>
        </div>
      </div>
      <p class="klein muted">
        Personalstunden {fmt(ber.reduce((s, b) => s + b.personalStunden, 0), 0)} · hochgerechnet ≈ {hochgerechnet} Alarmierungen/Jahr (OÖ-Schnitt je Feuerwehr ≈ {LFV_JE_FF}, LFV 2014–2025)
      </p>
    </div>
  );
}

export function BerichtListe() {
  const z = simulation()?.z;
  const offen = useSignal<string | null>(null);
  const b = z?.berichte ?? [];
  return (
    <div data-testid="berichte">
      <Jahresbilanz />
      {b.length > 0 && <h2 class="untertitel">Einsatzberichte</h2>}
      <ul class="liste">
        {b.slice(0, 30).map((r) => (
          <li key={r.id} class="bericht">
            <button class="bericht-kopf" onClick={() => (offen.value = offen.value === r.id ? null : r.id)} aria-expanded={offen.value === r.id} data-testid="bericht-oeffnen">
              <div class="fz-kopf">
                <span class="fz-name">{STICHWORT_BY_ID.get(r.stichwort)?.name ?? r.stichwort}</span>
                <span class={`note n${r.note}`}>Note {r.note}</span>
              </div>
              <div class="muted klein">
                {fmtSpielzeit(r.alarm)} · {r.ort}
                {r.ausrueckMin !== undefined ? ` · Ausrücken ${Math.round(r.ausrueckMin)} min` : ''} · Eintreffen {r.eintreffenMin !== undefined ? `${Math.round(r.eintreffenMin)} min` : '–'} · Dauer {Math.round(r.dauerMin)} min
                {r.schadenProzent > 0 ? ` · Schaden ${r.schadenProzent} %` : ''}
                {r.personenGerettet + r.personenVerletzt > 0 ? ` · Personen gerettet ${r.personenGerettet + r.personenVerletzt}` : ''} · {r.fahrzeuge} Fzg., {r.personalStunden} Personalstunden
              </div>
              {offen.value !== r.id && r.anmerkungen.length > 0 && <div class="klein">{r.anmerkungen.join(' ')}</div>}
            </button>
            {offen.value === r.id && <BerichtDetail r={r} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
