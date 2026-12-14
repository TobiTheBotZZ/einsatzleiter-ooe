// Rastert public/icons/icon.svg zu PNG-Icons (vorinstalliertes Chromium via Playwright).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { ROOT } from './lib/common';

const require = createRequire(import.meta.url);
// Playwright ist in der Umgebung global vorinstalliert (nicht als Projektabhängigkeit).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = require('playwright') as { chromium: any };
const svg = readFileSync(resolve(ROOT, 'public/icons/icon.svg'), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable-512', 512, 0.12]] as const) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * pad));
  await page.setContent(
    `<html><body style="margin:0;background:#b71c1c;display:grid;place-items:center;width:${size}px;height:${size}px">` +
      `<div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  await page.screenshot({ path: resolve(ROOT, `public/icons/${name}.png`), omitBackground: false });
  console.log(`  public/icons/${name}.png`);
}
await browser.close();
