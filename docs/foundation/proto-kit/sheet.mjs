// One comparison sheet per theme: 3 options across, 3 screens down. Usage: node sheet.mjs <shots dir> <out dir>
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const [shots, out] = process.argv.slice(2);
const options = [['a', 'A · Evolve this repo'], ['b', 'B · Clean slate, shadcn/ui'], ['c', 'C · Clean slate, Ant Design']], screens = [['overview', 'Overview'], ['grid', 'Findings grid'], ['detail', 'Finding detail']];
const browser = await chromium.launch({ channel: 'chrome' });
for (const theme of ['light', 'dark']) {
  const dark = theme === 'dark';
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:20px;font:600 22px system-ui;background:${dark ? '#0b0f14' : '#f3f4f6'};color:${dark ? '#e5e7eb' : '#111827'}}
  .g{display:grid;grid-template-columns:repeat(3,720px);gap:16px}h1{font-size:26px;margin:0 0 14px}h2{font-size:22px;margin:0;padding:6px 0}
  figure{margin:0}figcaption{font:500 15px system-ui;opacity:.7;padding:2px 0 4px}img{width:720px;height:450px;display:block;border:1px solid ${dark ? '#374151' : '#d1d5db'};border-radius:6px}</style>
  <h1>Goal 40 · three prototypes, the same three screens · ${theme} theme · 1440 × 900 · production builds · mock data</h1>
  <div class="g">${options.map(([, name]) => `<h2>${name}</h2>`).join('')}${screens.map(([key, label]) => options.map(([o]) => `<figure><figcaption>${label}</figcaption><img src="file://${shots}/${o}/${key}-${theme}.png"></figure>`).join('')).join('')}</div>`;
  const file = `${out}/sheet-${theme}.html`; writeFileSync(file, html);
  const page = await (await browser.newContext({ viewport: { width: 2232, height: 1000 }, deviceScaleFactor: 1 })).newPage();
  await page.goto('file://' + file); await page.waitForLoadState('load'); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/sheet-${theme}.jpg`, type: 'jpeg', quality: 86, fullPage: true });
}
await browser.close();
