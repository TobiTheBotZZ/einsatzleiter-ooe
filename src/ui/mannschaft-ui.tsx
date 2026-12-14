// Reiter „Mannschaft“: Aktivstand, Qualifikationen gegen APV-Anlage-4-Soll, Gemeindedaten (AEST) und die
// geschätzte Erreichbarkeit im Tagesverlauf („Tagesalarmsicherheit“).
import { erwarteteMannschaft } from '../engine/crew/mannschaft';
import { fahrzeuge, mannschaft, mitgliederVon } from './einsatzleitung';
import { spielzeit } from './spiel';
import { heimId } from './state';

const prozent = (x: number) => `${Math.round(x * 100)} %`;

function SollIst({ label, ist, soll }: { label: string; ist: number; soll: number }) {
  const ok = ist >= soll;
  return (
    <tr>
      <td>{label}</td>
      <td class="zahl">{ist}</td>
      <td class="zahl muted">{soll}</td>
      <td class={ok ? 'ok' : 'warn'}>{ok ? '✓' : 'unter Soll'}</td>
    </tr>
  );
}

/** Referenzwoche ohne Feiertage/Ferien (Februar 2026): Montag 2.2., Sonntag 8.2.; Stunde in Ortszeit (MEZ) */
const ref = (tag: number, h: number) => Date.UTC(2026, 1, tag, h - 1, 30);

export function MannschaftPanel() {
  const id = heimId.value;
  const m = id ? mannschaft.value[id] : undefined;
  const t = spielzeit.value;
  if (!id || !m) return <p class="leer">Keine Mannschaftsdaten für diese Wache.</p>;
  const ms = mitgliederVon(id);
  const jetzt = erwarteteMannschaft(ms, t, m.art);
  const imEinsatz = fahrzeuge.value.filter((f) => f.eigen && f.status !== 'bereit').reduce((s, f) => s + (f.crew?.length ?? 0), 0);
  const erschoepft = new Set(fahrzeuge.value.filter((f) => f.eigen && f.letzteCrew && f.letzteCrew.bis > t).flatMap((f) => f.letzteCrew!.nrs)).size;
  const werktag = [...Array(24).keys()].map((h) => erwarteteMannschaft(ms, ref(2, h), m.art).gesamt);
  const sonntag = [...Array(24).keys()].map((h) => erwarteteMannschaft(ms, ref(8, h), m.art).gesamt);
  const max = Math.max(...werktag, ...sonntag, 1);
  return (
    <div data-testid="mannschaft">
      {m.quelle === 'geschätzt' ? (
        <p class="hinweis-box klein">
          <b>Mannschaft geschätzt</b> – Aktivstand aus der APV-Mindeststärke des Fuhrparks, kalibriert auf den OÖ-Schnitt (62.000 Aktive / 909 Feuerwehren).
          Echte Zahlen können in <code>data/fleets.json</code> eingetragen werden.
        </p>
      ) : (
        <p class="klein muted">Echte Mannschaftsdaten.</p>
      )}
      <div class="kennzahlen">
        <div>
          <div class="kz-wert">{m.aktive}</div>
          <div class="kz-label">Aktive</div>
        </div>
        <div>
          <div class="kz-wert" data-testid="erreichbar">{Math.round(jetzt.gesamt)}</div>
          <div class="kz-label">jetzt erreichbar (Schätzung)</div>
        </div>
        <div>
          <div class="kz-wert">{Math.round(jetzt.as)}</div>
          <div class="kz-label">davon Atemschutz</div>
        </div>
      </div>
      {(imEinsatz > 0 || erschoepft > 0) && (
        <p class="klein">
          {imEinsatz > 0 && `${imEinsatz} Mitglieder gerade im Einsatz. `}
          {erschoepft > 0 && `${erschoepft} nach langem Einsatz erschöpft (seltener verfügbar).`}
        </p>
      )}
      <h2 class="untertitel">Soll nach Oö. APV 2026, Anlage 4</h2>
      <table class="tabelle klein">
        <thead>
          <tr>
            <th />
            <th class="zahl">Ist</th>
            <th class="zahl">Soll</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <SollIst label="Aktive Mitglieder" ist={m.aktive} soll={m.soll.mannschaft} />
          <SollIst label="Atemschutzträger:innen" ist={m.atemschutz} soll={m.soll.atemschutz} />
          <SollIst label="Maschinist:innen" ist={m.maschinisten} soll={m.soll.maschinisten} />
          <SollIst label="Führen I (Gruppenkdt.)" ist={m.fuehrung} soll={m.soll.fuehrung} />
        </tbody>
      </table>
      <h2 class="untertitel">Erreichbarkeit im Tagesverlauf</h2>
      <p class="klein muted">
        Erwartete Zahl an Mitgliedern, die auf einen Alarm ins Feuerwehrhaus kommen. Standortgemeinde: Erwerbstätigenquote {prozent(m.erwerbsquote)},
        Auspendler {prozent(m.auspendler)} (Statistik Austria, Abgestimmte Erwerbsstatistik 2024).
      </p>
      <div class="tagesverlauf" data-testid="tagesverlauf">
        {[
          ['Werktag', werktag],
          ['Sonntag', sonntag],
        ].map(([name, werte]) => (
          <div class="tv-zeile" key={name as string}>
            <span class="tv-label">{name as string}</span>
            <div class="tv-balken">
              {(werte as number[]).map((w, h) => (
                <div key={h} class="tv-bar" style={{ height: `${(w / max) * 100}%` }} title={`${h}:00 – ca. ${w.toFixed(0)}`} />
              ))}
            </div>
          </div>
        ))}
        <div class="tv-achse klein muted">
          <span>0</span>
          <span>6</span>
          <span>12</span>
          <span>18</span>
          <span>24 Uhr</span>
        </div>
      </div>
      <p class="muted klein">
        Verfügbarkeitsprofil, Eintreffzeiten und Ausrückregel sind geschätzt (für Österreich gibt es keine öffentliche Erhebung). Herleitung:
        docs/mannschaft-bericht.md.
      </p>
    </div>
  );
}
