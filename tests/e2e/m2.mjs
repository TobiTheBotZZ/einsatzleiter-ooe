// E2E Meilenstein 2 (390x844): Spielzeit, Zeitraffer, Alarm, Einsatzliste, Debug, Nachsimulation, Wettermodus.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4181;
const check = (c, m) => {
  if (!c) throw new Error(`FEHLGESCHLAGEN: ${m}`);
  console.log(`  ✓ ${m}`);
};

const server = spawn(resolve(ROOT, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'pipe', detached: true });
const stop = () => { try { process.kill(-server.pid, 'SIGTERM'); } catch {} };
process.on('exit', stop);
await new Promise((res, rej) => {
  let log = '';
  const t = setTimeout(() => rej(new Error('Preview startet nicht: ' + log)), 20000);
  const on = (d) => { log += d; if (log.includes(String(PORT))) (clearTimeout(t), res()); };
  server.stdout.on('data', on);
  server.stderr.on('data', on);
});

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'de-AT', timezoneId: 'Europe/Vienna' });
const page = await context.newPage();
const fehler = [];
page.on('pageerror', (e) => fehler.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && fehler.push(`console: ${m.text()}`));
page.on('dialog', (d) => d.accept());
const spielzeit = () => page.evaluate(() => globalThis.__spiel()?.z.spielzeit ?? 0);

let ok = false;
try {
  console.log('Meilenstein 2 – E2E (390x844)');
  await page.goto(`http://localhost:${PORT}/`);
  await page.getByTestId('suche').fill('Pettenbach');
  await page.getByTestId('trefferliste').locator('button').first().click();
  await page.getByTestId('uebernehmen').click();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  check(true, 'Spiel startet nach Übernahme (Spielleiste mit Uhr/Wetter/Zeitraffer)');
  check(await page.getByTestId('wetter').isVisible(), 'Wetteranzeige sichtbar');

  // Zeitraffer 60×: 2 s echt ≈ 2 min Spielzeit
  await page.getByTestId('rate-60').click();
  const a = await spielzeit();
  await page.waitForTimeout(2000);
  const b = await spielzeit();
  check((b - a) / 1000 > 80 && (b - a) / 1000 < 200, `Zeitraffer 60×: ${((b - a) / 1000).toFixed(0)} s Spielzeit in 2 s`);
  await page.getByTestId('rate-0').click();
  const c = await spielzeit();
  await page.waitForTimeout(800);
  check((await spielzeit()) === c, 'Pause hält die Spielzeit an');

  // Bis zum nächsten Einsatz
  const vorher = await spielzeit();
  await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/m2-01-alarm.png` });
  const nach = await spielzeit();
  const alarmText = await page.getByTestId('alarm').innerText();
  check(nach > vorher && /Alarmstufe/.test(alarmText), `⏭ springt ${((nach - vorher) / 3.6e6).toFixed(1)} h vor zum Alarm: ${alarmText.split('\n')[2]}`);
  await page.getByTestId('quittieren').click();
  check((await page.getByTestId('alarm').count()) === 0, 'Alarm quittiert');
  const n = await page.getByTestId('einsatzliste').locator('li').count();
  check(n >= 1, `Einsatzliste enthält ${n} Eintrag/Einträge`);
  // noch zwei Alarme vorspulen
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('naechster-einsatz').click();
    await page.getByTestId('alarm').waitFor({ timeout: 30000 });
    await page.getByTestId('quittieren').click();
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/m2-02-einsatzliste.png` });

  // Debug-Overlay
  await page.getByLabel('Menü').click();
  await page.getByTestId('debug-schalter').check();
  await page.getByText('Schließen').click();
  await page.getByTestId('debug').waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/m2-03-debug.png` });
  const dbg = await page.getByTestId('debug').innerText();
  check(/Σλ/.test(dbg) && /B-BMA/.test(dbg) && /T-VU/.test(dbg), 'Debug-Overlay zeigt λ und Faktoren je Stichwort');
  const st = await page.evaluate(() => window.__map.getFeatureState({ source: 'gebiete', id: globalThis.__spiel().z.heimId }));
  check(typeof st.lambda === 'number' && st.lambda > 0, `Debug-Farbkarte: Σλ eigenes Gebiet ${st.lambda.toFixed(3)}/Tag`);

  // Nachsimulation: Zeitraffer 60× läuft bei geschlossener App weiter
  await page.getByTestId('rate-60').click();
  await page.waitForTimeout(500);
  const vorReload = await spielzeit();
  const anzahlVor = await page.evaluate(() => globalThis.__spiel().z.alarme.length);
  await page.reload();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  const nachReload = await spielzeit();
  const anzahlNach = await page.evaluate(() => globalThis.__spiel().z.alarme.length);
  check(nachReload > vorReload, `Nachsimulation nach Neuladen: +${((nachReload - vorReload) / 60000).toFixed(1)} min Spielzeit`);
  check(anzahlNach >= anzahlVor, `Einsatzliste bleibt erhalten (${anzahlVor} → ${anzahlNach})`);

  // Historisches Wetter 2024
  await page.getByLabel('Menü').click();
  await page.getByRole('button', { name: 'Historisch' }).click();
  await page.locator('select').selectOption('2024');
  await page.getByText('Neu starten mit diesem Wetter').click();
  await page.waitForFunction(() => new Date(globalThis.__spiel()?.z.spielzeit ?? 0).getUTCFullYear() === 2024, null, { timeout: 30000 });
  check(true, 'Modus „Historisch 2024“ startet im Jahr 2024');
  await page.getByText('Schließen').click();
  await page.getByTestId('wetter').click();
  await page.waitForTimeout(300);
  const toast = await page.locator('.toast').innerText();
  check(/GeoSphere/.test(toast), `Wetterherkunft angezeigt: „${toast.slice(-60)}“`);

  const echte = fehler.filter((f) => !/Failed to load resource|net::|AJAXError|Open-Meteo/.test(f));
  check(echte.length === 0, `keine JS-Fehler (${echte.join(' | ') || 'keine'})`);
  ok = true;
} catch (e) {
  console.error(e);
  await page.screenshot({ path: `${SHOTS}/m2-fehler.tmp.png` }).catch(() => {});
  console.error('Fehlerprotokoll:', fehler);
} finally {
  await browser.close();
  stop();
}
process.exit(ok ? 0 : 1);
