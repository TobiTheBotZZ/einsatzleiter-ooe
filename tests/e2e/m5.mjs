// E2E Meilenstein 5 (390x844): Farbschema nach Sonnenstand, Detailbericht + Jahresbilanz, Spielstand-Export/-Import,
// Migration eines M2-Spielstands aus IndexedDB, Spielbetrieb komplett offline.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4185;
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
const dialoge = [];
page.on('dialog', (d) => { dialoge.push(d.message()); d.accept(); });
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

const thema = () => page.evaluate(() => document.documentElement.dataset.thema);
async function menue(f) {
  await page.getByTestId('menue-btn').click();
  await f();
  await page.locator('.modal-hg').click({ position: { x: 5, y: 5 } });
}
const IDB_PUT = ({ key, value }) => new Promise((res, rej) => {
  const r = indexedDB.open('einsatzleiter-ooe');
  r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); tx.oncomplete = () => { r.result.close(); res(true); }; tx.onerror = () => rej(tx.error); };
  r.onerror = () => rej(r.error);
});

let ok = false;
try {
  console.log('Meilenstein 5 – E2E (390x844)');
  await page.goto(`http://localhost:${PORT}/?seed=4711`);
  await page.getByTestId('suche').fill('Pettenbach');
  await page.getByTestId('trefferliste').locator('button').first().click();
  await page.getByTestId('uebernehmen').click();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });

  // Farbschema
  await menue(async () => { await page.getByTestId('thema-dunkel').click(); });
  check((await thema()) === 'dunkel', 'Farbschema „Dunkel“ wirkt sofort');
  await menue(async () => { await page.getByTestId('thema-hell').click(); });
  check((await thema()) === 'hell', 'Farbschema „Hell“');
  await menue(async () => { await page.getByTestId('thema-sonne').click(); });

  // Alarm → Einsatz führen → Bericht
  await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  const stunde = await page.evaluate(() => new Date(globalThis.__spiel().z.spielzeit).toLocaleString('de-AT', { timeZone: 'Europe/Vienna', hour: '2-digit', hour12: false }));
  await page.getByTestId('ausruecken').click();
  await page.getByTestId('einsatz-panel').waitFor({ timeout: 30000 });
  const h = parseInt(stunde, 10);
  const erwartet = h >= 9 && h < 15 ? 'hell' : h >= 19 || h < 6 ? 'dunkel' : undefined;
  if (erwartet) check((await thema()) === erwartet, `Sonnenstand: ${stunde} Uhr Spielzeit → ${erwartet}`);
  const ende = Date.now() + 150000;
  let s = await z();
  while (Date.now() < ende) {
    s = await z();
    if (s.einsaetze[0]?.phase === 'abschluss') break;
    if (await page.getByTestId('alarm').count()) break;
    const na = page.locator('[data-testid^="nachalarm-"]');
    if (await na.count()) { await na.first().click(); await page.waitForTimeout(800); }
    if (await page.getByTestId('vorschlag').count()) await page.getByTestId('vorschlag').click();
    await page.evaluate(() => globalThis.__setzeRate(600));
    await page.waitForTimeout(700);
  }
  check(s.einsaetze[0]?.phase === 'abschluss', 'Einsatz bis „unter Kontrolle“ geführt');
  await page.evaluate(() => globalThis.__setzeRate(0));
  await page.getByTestId('beenden').click();
  await page.getByTestId('reiter-einsaetze').click();
  await page.getByTestId('jahresbilanz').waitFor();
  const bil = await page.getByTestId('jahresbilanz').innerText();
  check(/Bilanz 20\d\d/.test(bil) && /Ø Ausrücken/.test(bil) && /OÖ-Schnitt je Feuerwehr/.test(bil), 'Jahresbilanz mit Ø Ausrückzeit, Note und OÖ-Vergleich');
  await page.getByTestId('bericht-oeffnen').first().click();
  await page.getByTestId('bericht-detail').waitFor();
  const det = await page.getByTestId('bericht-detail').innerText();
  check(/Ablauf/.test(det) && /\+0\.0 min Alarmierung/.test(det) && /Erstes Fahrzeug am Einsatzort/.test(det) && /Einsatzende/.test(det), 'Detailbericht: Zeitstrahl Alarm → Eintreffen → Ende');
  check(/Bewertung \(Note \d\)/.test(det) && /✓|−/.test(det), 'Detailbericht: Note mit Begründung je Kriterium');
  check(/Eingesetzte Fahrzeuge/.test(det) && /1:\d/.test(det), 'Detailbericht: eingesetzte Fahrzeuge mit Besatzung und Fahrzeit');
  await page.getByTestId('bericht-detail').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/m5-01-bericht-detail.png` });

  // Export
  const vorExport = await z();
  await page.getByTestId('menue-btn').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()]);
  const pfad = resolve(ROOT, 'docs/screenshots/export.tmp.json');
  await dl.saveAs(pfad);
  const { readFileSync, writeFileSync, unlinkSync } = await import('node:fs');
  const exp = JSON.parse(readFileSync(pfad, 'utf8'));
  check(exp.format === 'einsatzleiter-ooe' && exp.spielstand.version === 2 && exp.spielstand.berichte.length === vorExport.berichte, `Export: ${dl.suggestedFilename()} (Version ${exp.spielstand.version}, ${exp.spielstand.berichte.length} Bericht)`);
  await page.screenshot({ path: `${SHOTS}/m5-02-menue.png` });
  // Import: kaputte Datei → Fehlermeldung, gültige Datei → geladen
  const kaputt = resolve(ROOT, 'docs/screenshots/kaputt.tmp.json');
  writeFileSync(kaputt, '{"format":"anderes"}');
  await page.getByTestId('import').locator('input').setInputFiles(kaputt);
  await page.waitForTimeout(500);
  check(dialoge.some((d) => /Keine Spielstand-Datei/.test(d)), 'Import einer fremden Datei wird abgelehnt');
  await page.getByTestId('import').locator('input').setInputFiles(pfad);
  await page.waitForFunction(() => document.body.innerText.includes('Spielstand geladen'), null, { timeout: 30000 });
  const nachImport = await z();
  check(nachImport.berichte === vorExport.berichte && Math.abs(nachImport.t - vorExport.t) < 5 * 60_000, 'Import stellt den Spielstand wieder her');
  unlinkSync(pfad); unlinkSync(kaputt);
  if (await page.locator('.modal-hg').count()) await page.locator('.modal-hg').click({ position: { x: 5, y: 5 } });

  // Nacht nach Sonnenstand (Spielzeit 22:00 Ortszeit am selben Tag)
  await page.evaluate(() => {
    globalThis.__setzeRate(0);
    const z = globalThis.__spiel().z;
    const d = new Date(z.spielzeit);
    z.spielzeit = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 21, 0);
    globalThis.__setzeRate(1); // Schleife übernimmt die neue Spielzeit
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => globalThis.__setzeRate(0));
  if (await page.getByTestId('weiter').count()) await page.getByTestId('weiter').click().catch(() => {});
  check((await thema()) === 'dunkel', 'Sonnenstand: 22 Uhr Spielzeit → dunkel (Karte abgedunkelt)');
  await page.screenshot({ path: `${SHOTS}/m5-03-nacht.png` });

  // Migration: Spielstand im M2-Format (Version 1, ohne Fahrzeuge/Einsätze) in IndexedDB → Neuladen
  const alt = await page.evaluate(() => {
    const z = globalThis.__spiel().z;
    return { version: 1, seed: z.seed, heimId: z.heimId, wetterModus: z.wetterModus, spielzeit: z.spielzeit, rate: 0, echtzeitAnker: Date.now(), alarme: z.alarme, quittiert: z.quittiert };
  });
  await page.evaluate(IDB_PUT, { key: "sim", value: alt });
  await page.reload();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  const mig = await page.evaluate(() => { const z = globalThis.__spiel().z; return { v: z.version, alarme: z.alarme.length, fz: Object.keys(z.fahrzeuge).length, seed: z.seed }; });
  check(mig.v === 2 && mig.alarme === alt.alarme.length && mig.fz > 0 && mig.seed === alt.seed, `M2-Spielstand migriert (Version 1 → ${mig.v}, ${mig.alarme} Alarme erhalten, Fuhrpark ergänzt)`);

  // Offline: Neuladen ohne Netz, nächster Alarm, Ausrücken mit Routing aus dem Cache
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('spielleiste').waitFor({ timeout: 30000 });
  check(true, 'App und Spielstand starten offline');
  await page.evaluate(() => globalThis.__setzeRate(0));
  if (!(await page.getByTestId('alarm').count())) await page.getByTestId('naechster-einsatz').click();
  await page.getByTestId('alarm').waitFor({ timeout: 30000 });
  await page.getByTestId('ausruecken').click();
  await page.getByTestId('einsatz-panel').waitFor({ timeout: 30000 });
  const routen = await page.evaluate(() => Object.values(globalThis.__spiel().z.routen).filter((r) => r.geo.length > 2).length);
  check(routen >= 1, `offline: Alarm, Ausrücken und Routing auf dem Straßennetz (${routen} Routen)`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/m5-04-offline.png` });
  await context.setOffline(false);

  const echte = fehler.filter((f) => !/Failed to load resource|net::|AJAXError|Failed to fetch|NetworkError|Load failed|ERR_INTERNET_DISCONNECTED|Open-Meteo/.test(f));
  check(echte.length === 0, `keine JS-Fehler (${echte.join(' | ') || 'keine'})`);
  ok = true;
} catch (e) {
  console.error(e);
  await page.screenshot({ path: `${SHOTS}/m5-fehler.tmp.png` }).catch(() => {});
  console.error('Fehlerprotokoll:', fehler, await z().catch(() => null));
} finally {
  await browser.close();
  stop();
}
process.exit(ok ? 0 : 1);
