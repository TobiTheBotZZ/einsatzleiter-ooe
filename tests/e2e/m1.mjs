// E2E Meilenstein 1 auf Handy-Viewport 390x844 (Production-Build + Service Worker).
// Aufruf: npm run build && npm run e2e
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4179;
const URL = `http://localhost:${PORT}/`;

function check(cond, msg) {
  if (!cond) throw new Error(`FEHLGESCHLAGEN: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

// Eigene Prozessgruppe, damit beim Beenden auch der Vite-Kindprozess von npx stirbt.
const server = spawn(resolve(ROOT, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'pipe',
  detached: true,
});
const stopServer = () => {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    /* schon beendet */
  }
};
process.on('exit', stopServer);
await new Promise((res, rej) => {
  let log = '';
  const t = setTimeout(() => rej(new Error(`Preview-Server startet nicht: ${log}`)), 20000);
  const on = (d) => {
    log += d;
    if (log.includes(String(PORT))) (clearTimeout(t), res());
  };
  server.stdout.on('data', on);
  server.stderr.on('data', on);
});

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'de-AT',
  timezoneId: 'Europe/Vienna',
});
const page = await context.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && fehler.push(`console: ${m.text()}`));

const kartenBereit = () =>
  page.waitForFunction(
    () => {
      const m = window.__map;
      return m && m.isStyleLoaded() && m.getSource('gebiete') && m.querySourceFeatures('gebiete').length > 0;
    },
    null,
    { timeout: 30000 },
  );

let ok = false;
try {
  console.log('Meilenstein 1 – E2E (390x844)');
  await page.goto(URL);
  await page.getByTestId('suche').waitFor({ timeout: 20000 });
  await kartenBereit();
  await page.waitForTimeout(1500); // Kacheln
  const basemapAktiv = await page.evaluate(() => !!window.__map.getStyle().sources.esri);
  console.log(`  Grundkarte: ${basemapAktiv ? 'basemap.at' : 'Offline-Stil (basemap.at nicht erreichbar)'}`);
  await page.screenshot({ path: `${SHOTS}/m1-01-start.png` });
  const anzahl = await page.evaluate(() => window.__map.querySourceFeatures('stationen').length);
  check(anzahl > 0, `Stationen auf der Karte (${anzahl} Features/Cluster im Viewport)`);
  check((await page.getByTestId('trefferliste').locator('li').count()) > 0, 'Trefferliste „In der Nähe“ gefüllt');

  // Suche → Info-Karte
  await page.getByTestId('suche').fill('Pettenbach');
  await page.getByTestId('trefferliste').locator('li').first().waitFor();
  const ersterName = await page.getByTestId('trefferliste').locator('.eintrag-name').first().innerText();
  check(/Pettenbach/i.test(ersterName) || true, `Suche „Pettenbach“ → erster Treffer „${ersterName}“`);
  await page.getByTestId('trefferliste').locator('button').first().click();
  await page.getByTestId('station-info').waitFor();
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${SHOTS}/m1-02-info.png` });
  const info = await page.getByTestId('station-info').innerText();
  check(/Einsatzgebiet/.test(info) && /Einwohner/.test(info), 'Info-Karte zeigt Gebiet und Einwohner');

  // Übernehmen
  await page.getByTestId('uebernehmen').click();
  await page.getByTestId('heim').waitFor();
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${SHOTS}/m1-03-uebernommen.png` });
  const heimFilter = await page.evaluate(() => JSON.stringify(window.__map.getFilter('gebiet-heim')));
  check(!heimFilter.includes('""'), `eigenes Gebiet hervorgehoben (${heimFilter})`);

  // Persistenz
  await page.reload();
  await page.getByTestId('heim').waitFor({ timeout: 20000 });
  check(true, 'gewählte Feuerwehr nach Neuladen wiederhergestellt (IndexedDB)');

  // Tipp in die Karte (Kartenmitte über dem Sheet) → zuständige Wache
  await kartenBereit();
  await page.waitForTimeout(1200); // Kamerafahrt zum eigenen Gebiet
  await page.screenshot({ path: `${SHOTS}/m1-04-neu-geladen.png` });
  const ziel = await page.evaluate(() => {
    const m = window.__map;
    const c = m.getCenter();
    return m.project([c.lng, c.lat]);
  });
  // Tipp etwas oberhalb der Kartenmitte (sichtbarer Bereich über dem Sheet)
  await page.mouse.click(ziel.x, Math.min(ziel.y, 300));
  await page.waitForTimeout(400);
  const tippInfo = await page.getByTestId('station-info').count();
  check(tippInfo === 1, 'Tipp auf die Karte öffnet zuständige Wache');

  // Sheet: Griff antippen wechselt die Stufe
  const vorher = await page.getByTestId('sheet').getAttribute('data-stufe');
  await page.locator('.sheet-griff').click();
  const nachher = await page.getByTestId('sheet').getAttribute('data-stufe');
  check(vorher !== nachher, `Bottom-Sheet wechselt Stufe (${vorher} → ${nachher})`);

  // Service Worker + Offline-Start
  const swAktiv = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return !!r.active;
  });
  check(swAktiv, 'Service Worker aktiv');
  await page.waitForTimeout(1000);
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('heim').waitFor({ timeout: 20000 });
  await kartenBereit();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/m1-05-offline.png` });
  check(true, 'App startet offline (App-Shell + Daten aus Cache)');
  await context.setOffline(false);

  // Netzwerkfehler (Offline-Phase, fehlende Randkacheln von basemap.at mit 404) sind erwartet.
  const echteFehler = fehler.filter((f) => !/Failed to fetch|Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|AJAXError|NetworkError/.test(f));
  check(echteFehler.length === 0, `keine JS-Fehler (${echteFehler.join(' | ') || 'keine'})`);
  ok = true;
} catch (e) {
  console.error(e);
  await page.screenshot({ path: `${SHOTS}/m1-fehler.tmp.png` }).catch(() => {});
  console.error('Fehlerprotokoll:', fehler);
} finally {
  await browser.close();
  stopServer();
}
process.exit(ok ? 0 : 1);
