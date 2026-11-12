// Goal 40: one script for prototypes A, B and C. It uses only the shared data-testid marks of SPEC-C.md section 8.
// Usage: node measure.mjs <base-url> <out-dir> [--write]
//   read-only by default: numbers + 6 screenshots (3 screens, light and dark, 1440 x 900).
//   --write also runs the request -> approve flow (it changes the mock database; use a throw-away one).
// Needs playwright-core and the installed Chrome (no browser download).
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const [base, out, flag] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const t = id => `[data-testid="${id}"]`;
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
// DF_BLOCK_PAGE_API=1: never forward the page's own /api (the old app's bridge proxy). Use it for option A only.
if (process.env.DF_BLOCK_PAGE_API) await context.route(base + '/api/**', route => route.abort());
const page = await context.newPage();
page.setDefaultTimeout(10_000);
const errors = [], result = { base, at: new Date().toISOString(), checks: {}, numbers: {} };
page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
let fails = 0;
const check = async (name, work) => { try { result.checks[name] = (await work()) ?? 'ok'; } catch (e) { result.checks[name] = 'FAIL: ' + String(e.message).split('\n').slice(0, 3).join(' | '); await page.screenshot({ path: `${out}/fail-${++fails}.png` }).catch(() => {}); } };
// The big number of a tile: the first line that is only a number.
const big = s => digits(s.split('\n').map(l => l.trim()).find(l => /^[\d,]+$/.test(l)) ?? s);
const digits = s => Number((s.match(/[\d,]+/) ?? ['0'])[0].replace(/,/g, ''));
const total = async () => digits(await page.locator(t('grid-total')).innerText());
const settle = () => page.waitForTimeout(700);
const shot = async name => { await settle(); await page.screenshot({ path: `${out}/${name}.png` }); };
const person = async name => { await page.locator(t('person-menu')).click(); await page.locator(t('person-' + name.replace(/ /g, '-'))).click(); await settle(); };
const tick = async i => { const box = page.locator(t('grid-row')).nth(i).locator('[role=checkbox], input[type=checkbox]').first(); await box.click(); };

// 1. Overview
await check('overview loads', async () => {
  const start = Date.now(); await page.goto(base + '/'); await page.locator(t('tile-open')).waitFor(); result.numbers.overviewMs = Date.now() - start;
  for (const id of ['open', 'critical', 'overdue', 'due7', 'fixed7']) result.numbers['tile-' + id] = big(await page.locator(t('tile-' + id)).innerText());
  result.numbers.modePill = await page.locator(t('mode-pill')).innerText();
  result.numbers.overviewScrolls = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1);
});
await shot('overview-light');
await check('tile opens the grid with its filter', async () => {
  await page.locator(t('tile-critical')).click(); await page.locator(t('grid-row')).first().waitFor(); await settle();
  const n = await total(); if (n !== result.numbers['tile-critical']) throw new Error(`grid shows ${n}, tile said ${result.numbers['tile-critical']}`); return `${n} rows`;
});

// 2. Grid
await check('grid: first row', async () => {
  await page.goto(base + '/'); await page.locator(t('nav-findings')).waitFor();
  const start = Date.now(); await page.locator(t('nav-findings')).click(); await page.locator(t('grid-row')).first().waitFor(); result.numbers.firstRowMs = Date.now() - start;
  await settle(); result.numbers.allOpen = await total();
});
await shot('grid-light');
await check('grid: saved view changes the rows', async () => {
  const before = await total(), start = Date.now();
  await page.locator(t('view-critical-high')).click();
  await page.waitForFunction(([sel, n]) => { const el = document.querySelector(sel); return el && Number((el.textContent.match(/[\d,]+/) ?? ['0'])[0].replace(/,/g, '')) !== n; }, [t('grid-total'), before]);
  result.numbers.filterMs = Date.now() - start; await settle(); result.numbers.criticalHigh = await total();
  return `${before} -> ${result.numbers.criticalHigh}`;
});
await check('grid: the filter is in the URL', async () => { const u = new URL(page.url()); if (!u.search.includes('critical')) throw new Error(u.search); return decodeURIComponent(u.search).slice(0, 90); });
await check('grid: scroll to the last row, rows stay virtual', async () => {
  await page.locator(t('view-all-open')).click(); await settle();
  const grid = page.locator(t('grid')); let max = 0; const start = Date.now();
  const height = await grid.evaluate(el => el.scrollHeight);
  for (let i = 1; i <= 24; i++) { await grid.evaluate((el, y) => { el.scrollTop = y; }, (height * i) / 24); await page.waitForTimeout(120); max = Math.max(max, await page.locator(t('grid-row')).count()); }
  await page.waitForTimeout(900); max = Math.max(max, await page.locator(t('grid-row')).count());
  result.numbers.maxRowElements = max; result.numbers.scrollMs = Date.now() - start; result.numbers.scrollHeight = height;
  const atEnd = await grid.evaluate(el => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) < 4);
  const last = await page.locator(t('grid-row')).last().innerText();
  if (!atEnd || !last.trim()) throw new Error('did not reach a loaded last row'); if (max > 80) throw new Error(`${max} row elements (limit 80)`);
  return `max ${max} row elements, height ${height}px`;
});
await check('grid: search', async () => {
  await page.locator(t('grid')).evaluate(el => { el.scrollTop = 0; }); const before = await total();
  await page.locator(t('grid-search')).fill('rds'); await page.waitForTimeout(1200); const n = await total(); await page.locator(t('grid-search')).fill(''); await page.waitForTimeout(900);
  if (!(n > 0 && n < before)) throw new Error(`${before} -> ${n}`); return `${before} -> ${n}`;
});

// 3. Detail, as a manager, on a finding that waits for approval
await check('detail: a waiting finding shows approve to another manager', async () => {
  await page.locator(t('view-waiting')).click(); await settle(); result.numbers.waiting = await total();
  await page.locator(t('grid-row')).first().click({ position: { x: 330, y: 12 } }); await page.locator(t('detail')).waitFor();
  await person('Mei Lin'); await page.locator(t('approve')).waitFor({ timeout: 5000 }); await page.locator(t('reject')).waitFor({ timeout: 5000 });
  result.numbers.detailUrl = new URL(page.url()).pathname;
});
await shot('detail-light');
await check('detail: a viewer has no approve button', async () => { await person('Vera Ong'); if (await page.locator(t('approve')).count()) throw new Error('viewer sees approve'); });
await check('detail: reload keeps the screen', async () => { await page.reload(); await page.locator(t('detail')).waitFor(); });

// 4. Dark theme
await check('dark theme', async () => {
  await person('Mei Lin'); await page.locator(t('theme-toggle')).click(); await shot('detail-dark');
  await page.locator(t('nav-findings')).click(); await page.locator(t('grid-row')).first().waitFor(); await shot('grid-dark');
  await page.locator(t('nav-overview')).click(); await page.locator(t('tile-open')).waitFor(); await shot('overview-dark');
  await page.locator(t('theme-toggle')).click();
});

// 5. Write flow (only with --write)
if (flag === '--write') {
  await check('write: a viewer cannot request a fix', async () => {
    await person('Vera Ong'); await page.locator(t('nav-findings')).click(); await page.locator(t('grid-row')).first().waitFor(); await settle(); await tick(0);
    const b = page.locator(t('bulk-request')); if (await b.count() && await b.isEnabled()) throw new Error('a viewer can press Request fix');
  });
  await check('write: ops asks for 3 fixes', async () => {
    await person('Ben Tan'); await page.locator(t('view-critical-high')).click(); await settle(); await page.locator(t('view-all-open')).click(); await settle();
    for (const i of [0, 1, 2]) await tick(i);
    await page.locator(t('bulk-request')).click(); await page.locator(t('request-reason')).fill('Measured run: three fixes'); await page.locator(t('request-submit')).click(); await page.waitForTimeout(1500);
    await page.locator(t('view-waiting')).click(); await settle(); const n = await total(); if (n !== result.numbers.waiting + 3) throw new Error(`waiting ${result.numbers.waiting} -> ${n}`); return `waiting ${result.numbers.waiting} -> ${n}`;
  });
  await check('write: ops cannot approve; another manager can; the timeline shows it', async () => {
    await page.locator(t('grid-row')).first().click({ position: { x: 330, y: 12 } }); await page.locator(t('detail')).waitFor(); await settle();
    if (await page.locator(t('approve')).count()) throw new Error('ops sees approve');
    await person('Dev Kumar'); await page.locator(t('approve')).click(); await page.waitForTimeout(1500);
    if (await page.locator(t('approve')).count()) throw new Error('approve is still shown');
    const text = (await page.locator(t('timeline')).innerText()).toLowerCase(); if (!/approved/.test(text) || !/check/.test(text)) throw new Error('the timeline has no approve and re-check lines');
  });
  await shot('detail-after-approve');
}
result.errors = [...new Set(errors)];
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
