// E2E Meilenstein 3 (390x844): Alarm → Ausrücken → Anfahrt (Routing) → Erkundung → Maßnahmen → Beenden → Bericht → Wiederherstellung.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4183;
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
page.on('console', (m) => (m.type() === 'error' || /Luftlinie/.test(m.text())) && fehler.push(`console: ${m.text()}`));
page.on('dialog', (d) => d.accept());
const z = () => page.evaluate(() => {
  const s = globalThis.__spiel()?.z;
  return s && { t: s.spielzeit, einsaetze: s.einsaetze.map((e) => ({ id: e.id, phase: e.phase, sw: e.ereignis.stichwort, fz: e.fahrzeuge.length })), fz: Object.values(s.fahrzeuge).map((f) => ({ id: f.id, eigen: f.eigen, status: f.status })), berichte: s.berichte.length };
});
/** Spielzeit laufen lassen, Lage-Banner wegklicken, bis Bedingung erfüllt */
async function laufeBis(bed, maxRealMs, rateWert = 600) {
  const ende = Date.now() + maxRealMs;
  await page.evaluate((r) => globalThis.__setzeRate(r), rateWert);
  while (Date.now() < ende) {
    const s = await z();
    if (bed(s)) return s;
    if (await page.getByTestId('lage-banner').count()) await page.evaluate((r) => globalThis.__setzeRate(r), rateWert);
    if (await page.getByTestId('alarm').count()) return s; // weiterer Alarm
    await page.waitForTimeout(250);
  }
  return z();
}

let ok = false;
try {
  console.log('Meilenstein 3 – E2E (390x844)');
  await page.goto(`http://localhost:${PORT}/?seed=4711`);
  await page.getByTestId('suche').fill('Pettenbach');
  await page.getByTestId('trefferliste').locator('button').first().click();
  await page.getByTestId('uebernehmen').click();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  await page.getByTestId('reiter-fahrzeuge').click();
  await page.getByTestId('fahrzeugliste').waitFor();
  const fl = await page.getByTestId('fahrzeugliste').innerText();
  check(/Fuhrpark geschätzt/.test(fl) && /TLF/.test(fl), 'Fahrzeuge-Reiter: generierter Fuhrpark mit Kennzeichnung „Fuhrpark geschätzt“');
  await page.screenshot({ path: `${SHOTS}/m3-05-fahrzeuge.png` });

  // Alarm
  await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  await page.getByTestId('ausrueck').waitFor();
  const gewaehlt = await page.locator('.fz-chip.an').count();
  check(gewaehlt >= 1, `Ausrückvorschlag wählt ${gewaehlt} Fahrzeug(e) vor`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/m3-01-alarm-ausruecken.png` });
  await page.getByTestId('ausruecken').click();
  await page.getByTestId('einsatz-panel').waitFor({ timeout: 30000 });
  let s = await z();
  check(s.einsaetze.length === 1 && s.einsaetze[0].fz >= 1, `Einsatz angelegt (${s.einsaetze[0].sw}), ${s.einsaetze[0].fz} Fahrzeug(e) disponiert`);
  const routen = await page.evaluate(() => Object.keys(globalThis.__spiel().z.routen).length);
  check(routen >= 1, `Routen berechnet (${routen}) – Routing-Worker aktiv`);
  const strasse = await page.evaluate(() => Object.values(globalThis.__spiel().z.routen).filter((r) => r.geo.length > 2).length);
  check(strasse >= 1 && strasse === routen, `Routen folgen dem Straßennetz (${strasse}/${routen} mit Straßengeometrie)`);

  // Anfahrt
  s = await laufeBis((x) => x.fz.some((f) => f.status === 'anfahrt'), 20000, 60);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/m3-02-anfahrt.png` });
  const aufKarte = await page.evaluate(() => window.__map.querySourceFeatures('fahrzeuge').length);
  check(aufKarte >= 1, `Fahrzeuge auf der Karte unterwegs (${aufKarte})`);

  // Eintreffen + Erkundung
  s = await laufeBis((x) => ['massnahmen', 'abschluss'].includes(x.einsaetze[0]?.phase), 40000);
  check(['massnahmen', 'abschluss'].includes(s.einsaetze[0]?.phase), `Erkundung abgeschlossen, Phase: ${s.einsaetze[0]?.phase}`);
  const meld = await page.getByTestId('meldungen').innerText();
  check(/Lage:/.test(meld), 'Lagemeldungen der Erkundung sichtbar');
  if (await page.getByTestId('vorschlag').count()) await page.getByTestId('vorschlag').click();
  await page.evaluate(() => globalThis.__setzeRate(0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/m3-03-einsatzfuehrung.png` });
  const chips = await page.locator('.aufgabe-chip').count();
  check(chips >= 1, `Aufgaben zuweisbar (${chips} Schaltflächen)`);

  // Wie ein Spieler führen: fehlende Fähigkeiten nachalarmieren, Vorschlag übernehmen – bis „unter Kontrolle“
  const ende = Date.now() + 90000;
  let nachalarmiert = 0;
  while (Date.now() < ende) {
    s = await z();
    if (s.einsaetze[0]?.phase === 'abschluss') break;
    const na = page.locator('[data-testid^="nachalarm-"]');
    if ((await na.count()) && nachalarmiert < 3) { await na.first().click(); nachalarmiert++; await page.waitForTimeout(500); }
    if (await page.getByTestId('vorschlag').count()) await page.getByTestId('vorschlag').click();
    await page.evaluate(() => globalThis.__setzeRate(600));
    await page.waitForTimeout(700);
  }
  check(s.einsaetze[0]?.phase === 'abschluss', `Einsatz unter Kontrolle gebracht (Nachalarmierungen: ${nachalarmiert})`);
  await page.evaluate(() => globalThis.__setzeRate(0));
  await page.getByTestId('beenden').click();
  await page.waitForTimeout(300);
  s = await z();
  check(s.berichte === 1, 'Einsatz beendet, Einsatzbericht erstellt');
  await page.getByTestId('reiter-einsaetze').click();
  await page.getByTestId('berichte').waitFor();
  await page.screenshot({ path: `${SHOTS}/m3-04-bericht.png` });
  const ber = await page.locator('.bericht').first().innerText();
  check(/Note \d/.test(ber) && /Eintreffen/.test(ber), `Bericht: ${ber.split('\n').slice(1, 3).join(' | ').slice(0, 140)}`);

  // Rückfahrt und Wiederherstellung → einsatzbereit
  s = await laufeBis((x) => x.einsaetze.length === 0 && x.fz.filter((f) => f.eigen).every((f) => f.status === 'bereit'), 40000);
  check(s.einsaetze.length === 0 && s.fz.filter((f) => f.eigen).every((f) => f.status === 'bereit'), 'Rückfahrt und Wiederherstellung → alle eigenen Fahrzeuge wieder einsatzbereit');

  // Persistenz eines laufenden Einsatzes über Neuladen
  await page.evaluate(() => globalThis.__setzeRate(0));
  await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  await page.getByTestId('ausruecken').click();
  await page.getByTestId('einsatz-panel').waitFor({ timeout: 30000 });
  const vor = await z();
  await page.reload();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  const nach = await z();
  check(
    nach.einsaetze.length === 1 && Math.abs(nach.t - vor.t) < 5 * 60_000,
    `laufender Einsatz übersteht Neuladen, keine Nachsimulation (Δ ${((nach.t - vor.t) / 1000).toFixed(0)} s Spielzeit)`,
  );

  const echte = fehler.filter((f) => !/Failed to load resource|net::|AJAXError/.test(f));
  check(echte.length === 0, `keine JS-Fehler (${echte.join(' | ') || 'keine'})`);
  ok = true;
} catch (e) {
  console.error(e);
  await page.screenshot({ path: `${SHOTS}/m3-fehler.tmp.png` }).catch(() => {});
  console.error('Fehlerprotokoll:', fehler, await z().catch(() => null));
} finally {
  await browser.close();
  stop();
}
process.exit(ok ? 0 : 1);
