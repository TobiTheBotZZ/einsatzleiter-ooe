// E2E Meilenstein 4 (390x844): Mannschaft-Reiter, Rückmeldungen beim Alarm, Besetzen/Ausrücken mit Mannschaft,
// Rettung/Polizei, Alarmstufe erhöhen (Nachalarmierung nach Fahrzeit), Bericht mit Ausrückzeit.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4184;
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
  return s && { t: s.spielzeit, einsaetze: s.einsaetze.map((e) => ({ id: e.id, phase: e.phase, sw: e.ereignis.stichwort, fz: e.fahrzeuge.length })), fz: Object.values(s.fahrzeuge).map((f) => ({ id: f.id, eigen: f.eigen, status: f.status, crew: f.crew?.length ?? null, abfahrt: f.abfahrt ?? null })), berichte: s.berichte.length, npc: s.einsaetze.map((e) => Object.keys(e.npc)), stufe: s.einsaetze.map((e) => e.alarmstufe), wachen: s.einsaetze.map((e) => Object.keys(e.alarmierungen).length) };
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
  console.log('Meilenstein 4 – E2E (390x844)');
  await page.goto(`http://localhost:${PORT}/?seed=4711`);
  await page.getByTestId('suche').fill('Pettenbach');
  await page.getByTestId('trefferliste').locator('button').first().click();
  await page.getByTestId('uebernehmen').click();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });

  // Mannschaft-Reiter
  await page.getByTestId('reiter-mannschaft').click();
  await page.getByTestId('mannschaft').waitFor();
  const mt = await page.getByTestId('mannschaft').innerText();
  const bars = await page.locator('.tv-bar').count();
  check(/Mannschaft geschätzt/.test(mt) && /APV 2026, Anlage 4/.test(mt) && /Auspendler/.test(mt), 'Mannschaft-Reiter: Aktivstand (geschätzt), APV-Soll, Gemeindedaten (AEST)');
  check(bars === 48, `Tagesverlauf Werktag/Sonntag (${bars} Stundenbalken)`);
  await page.screenshot({ path: `${SHOTS}/m4-01-mannschaft.png` });

  // Alarm mit Rückmeldungen
  await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  await page.getByTestId('mannschaft-vorschau').waitFor();
  await page.evaluate(() => globalThis.__setzeRate(10));
  await page.waitForTimeout(3500);
  const vorschau = await page.getByTestId('mannschaft-vorschau').innerText();
  check(/Im Feuerwehrhaus: \d+ eingetroffen/.test(vorschau), `Alarm zeigt Rückmeldungen: „${vorschau.replace(/\s+/g, ' ')}“`);
  await page.screenshot({ path: `${SHOTS}/m4-02-alarm-mannschaft.png` });
  await page.getByTestId('ausruecken').click();
  await page.getByTestId('einsatz-panel').waitFor({ timeout: 30000 });
  await page.evaluate(() => globalThis.__setzeRate(0));
  let s = await z();
  const sw = s.einsaetze[0].sw;
  check(s.wachen[0] >= 1, `Einsatz ${sw}: ${s.wachen[0]} Wache(n) alarmiert, Mannschaft unterwegs ins Feuerwehrhaus`);
  const wachenText = await page.getByTestId('wachen').innerText();
  check(/alarmiert · \d+ im Feuerwehrhaus|ausgerückt nach/.test(wachenText), 'Wachenstatus sichtbar (im Feuerwehrhaus / ausgerückt)');
  await page.screenshot({ path: `${SHOTS}/m4-03-besetzung.png` });

  // Ausrücken mit Mannschaft
  s = await laufeBis((x) => x.fz.some((f) => f.eigen && (f.status === 'anfahrt' || f.status === 'vorOrt')), 30000, 30);
  const eig = s.fz.filter((f) => f.eigen && f.status !== 'bereit');
  check(eig.some((f) => f.crew > 0), `eigene Fahrzeuge mit echter Besatzung ausgerückt (${eig.map((f) => f.crew).join(', ')} Personen)`);
  const meld0 = await page.getByTestId('meldungen').innerText();
  check(/ausgerückt \(1:\d+/.test(meld0), 'Lagemeldung „ausgerückt (1:x …)“ mit Mannschaftsstärke');
  if (['T-VU', 'T-VU-P', 'B-WOHNHAUS', 'T-BERGUNG', 'B-FAHRZEUG', 'T-TUER'].includes(sw)) {
    check(s.npc[0].includes('polizei'), `Polizei für ${sw} alarmiert (${s.npc[0].join(', ')})`);
  }

  // Alarmstufe erhöhen → zwei weitere Feuerwehren nach Fahrzeit
  const vorFz = s.einsaetze[0].fz;
  await page.getByTestId('alarmstufe').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="alarmstufe"]')?.hasAttribute('disabled'), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  s = await z();
  const meld1 = await page.getByTestId('meldungen').innerText();
  check(s.stufe[0] === 2 && /Alarmstufe II/.test(meld1), 'Alarmstufe II ausgelöst');
  check(s.einsaetze[0].fz > vorFz && /Nachalarmierung \(Alarmstufe II\).*Fahrzeit ca\. \d+ min/.test(meld1), `Nachalarmierung nach Fahrzeit: ${s.einsaetze[0].fz - vorFz} weitere Fahrzeuge`);
  await page.screenshot({ path: `${SHOTS}/m4-04-alarmstufe.png` });

  // Polizei/Rettung auf der Karte
  s = await laufeBis((x) => x.einsaetze[0]?.phase !== 'anfahrt', 30000, 60);
  if (s.npc[0].length) {
    await page.evaluate(() => globalThis.__setzeRate(0));
    await page.waitForTimeout(700);
    const npcKarte = await page.evaluate(() => window.__map.querySourceFeatures('fahrzeuge').filter((f) => f.properties.art !== 'ff').length);
    check(npcKarte >= 1, `Rettung/Polizei auf der Karte (${npcKarte})`);
  }

  // Führen bis „unter Kontrolle“
  const ende = Date.now() + 120000;
  let nach = 0;
  while (Date.now() < ende) {
    s = await z();
    if (s.einsaetze[0]?.phase === 'abschluss') break;
    const na = page.locator('[data-testid^="nachalarm-"]');
    if ((await na.count()) && nach < 3) { await na.first().click(); nach++; await page.waitForTimeout(800); }
    if (await page.getByTestId('vorschlag').count()) await page.getByTestId('vorschlag').click();
    await page.evaluate(() => globalThis.__setzeRate(600));
    await page.waitForTimeout(700);
  }
  check(s.einsaetze[0]?.phase === 'abschluss', `Einsatz unter Kontrolle gebracht (Sonderalarmierungen: ${nach})`);
  await page.evaluate(() => globalThis.__setzeRate(0));
  await page.getByTestId('beenden').click();
  await page.getByTestId('reiter-einsaetze').click();
  await page.getByTestId('berichte').waitFor();
  const ber = await page.locator('.bericht').first().innerText();
  check(/Ausrücken \d+ min/.test(ber) && /Personalstunden/.test(ber), `Bericht mit Ausrückzeit: ${ber.split('\n').slice(1, 3).join(' | ').slice(0, 160)}`);
  await page.screenshot({ path: `${SHOTS}/m4-05-bericht.png` });

  // Rückkehr → Mannschaft wieder frei
  s = await laufeBis((x) => x.einsaetze.length === 0 && x.fz.filter((f) => f.eigen).every((f) => f.status === 'bereit'), 60000);
  check(s.fz.filter((f) => f.eigen).every((f) => f.status === 'bereit' && f.crew === null), 'Rückfahrt/Wiederherstellung → Fahrzeuge bereit, Besatzung entlassen');

  const echte = fehler.filter((f) => !/Failed to load resource|net::|AJAXError/.test(f));
  check(echte.length === 0, `keine JS-Fehler (${echte.join(' | ') || 'keine'})`);
  ok = true;
} catch (e) {
  console.error(e);
  await page.screenshot({ path: `${SHOTS}/m4-fehler.tmp.png` }).catch(() => {});
  console.error('Fehlerprotokoll:', fehler, await z().catch(() => null));
} finally {
  await browser.close();
  stop();
}
process.exit(ok ? 0 : 1);
