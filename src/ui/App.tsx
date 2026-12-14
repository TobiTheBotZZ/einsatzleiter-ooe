import { useEffect } from 'preact/hooks';
import { ladeGebiete, ladeGemeinden, ladeStationen } from '../data/load';
import { lade, type Einstellungen, type Spielstand } from '../store/db';
import { themaWahl } from './thema';
import { BottomSheet, HeimPanel, Menue, StationCard, StationPicker, TopBar } from './components';
import { MapView, zeigeGebiet } from './map/MapView';
import { starteSpiel } from './spiel';
import { AlarmOverlay, DebugPanel } from './spiel-ui';
import { LageBanner } from './einsatz-ui';
import { routingVorwaermen } from './routing';
import {
  ausgewaehltId,
  datenStand,
  gebiete,
  gemeinden,
  heimId,
  hinweis,
  karte,
  ladefehler,
  stationById,
  stationen,
} from './state';

async function init() {
  const [st, gem, einst, stand] = await Promise.all([
    ladeStationen(),
    ladeGemeinden(),
    lade<Einstellungen>('einstellungen'),
    lade<Spielstand>('spielstand'),
  ]);
  stationen.value = st.stationen;
  datenStand.value = st.meta.quellen[0]?.stand.slice(0, 10) ?? '';
  gemeinden.value = new Map(gem.map((g) => [g.gkz, g]));
  if (einst?.karte) karte.value = einst.karte;
  if (einst?.thema) themaWahl.value = einst.thema;
  if (stand && stationById.value.has(stand.stationId)) heimId.value = stand.stationId;
  gebiete.value = await ladeGebiete();
  if (heimId.value) {
    zeigeGebiet(heimId.value);
    await starteSpiel();
  }
  routingVorwaermen();
}

export function App() {
  useEffect(() => {
    init().catch((e: unknown) => {
      console.error(e);
      ladefehler.value = e instanceof Error ? e.message : String(e);
    });
  }, []);

  const aus = ausgewaehltId.value;
  const heim = heimId.value;
  return (
    <div class="app">
      <MapView />
      <TopBar />
      <BottomSheet>
        {ladefehler.value ? (
          <p class="hinweis-box">Daten konnten nicht geladen werden: {ladefehler.value}</p>
        ) : stationen.value.length === 0 ? (
          <p class="leer">Lade Feuerwehren …</p>
        ) : aus ? (
          <StationCard id={aus} />
        ) : heim ? (
          <HeimPanel id={heim} />
        ) : (
          <StationPicker />
        )}
      </BottomSheet>
      {hinweis.value && (
        <div class="toast" role="status">
          {hinweis.value}
        </div>
      )}
      <DebugPanel gebietId={aus} />
      <LageBanner />
      <AlarmOverlay />
      <Menue />
    </div>
  );
}
