// Goal 40 R3: grid times for A, B and C, the same way. Production builds, 12,000 rows, shared data-testid marks only.
// Usage: node r3.mjs <out.json> <rounds> name=base ...
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const [out, roundsText, ...targets] = process.argv.slice(2);
const rounds = Number(roundsText), apps = targets.map(t => t.split('='));
const t = id => `[data-testid="${id}"]`, ALL = '/findings?sort=due&order=asc';
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const browser = await chromium.launch({ channel: 'chrome' });
const raw = Object.fromEntries(apps.map(([n]) => [n, { cold: [], first: [], filter: [], back: [], search: [], jumps: [], jumpFails: 0, boundary: [], frames: [], blank: [], settle: [], dom: [], gridDom: [], errors: [] }]));

// In the page: the share of the grid's viewport that shows loaded rows (0..1). A skeleton or empty slot is not loaded.
const helpers = () => {
  window.__loaded = () => { const g = document.querySelector('[data-testid="grid"]'); if (!g) return 0; const r = g.getBoundingClientRect(), x = r.left + Math.min(300, r.width / 3); let n = 0, ok = 0;
    for (let y = r.top + 6; y < r.bottom - 6; y += 12) { const el = document.elementFromPoint(x, y); if (!el || !g.contains(el)) continue; n++; const row = el.closest('[data-testid="grid-row"]'); if (row && /critical|high|medium|low/i.test(row.textContent)) ok++; }
    return n ? ok / n : 0; };
  // Scroll to y, then wait until the viewport is loaded again. Answers { ms, share }.
  window.__jump = (y, want, limit) => new Promise(done => { const g = document.querySelector('[data-testid="grid"]'), t0 = performance.now(); g.scrollTop = y; let frames = 0;
    const tick = () => { const ms = performance.now() - t0, share = window.__loaded(); if (++frames > 2 && share >= want) done({ ms, share }); else if (ms > limit) done({ ms: -1, share }); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  // Scroll `step` px each frame for `count` frames. Answers frame times and the loaded share at every frame.
  window.__run = (step, count) => new Promise(done => { const g = document.querySelector('[data-testid="grid"]'); const times = [], shares = []; let last = performance.now(), i = 0;
    const tick = () => { const now = performance.now(); times.push(now - last); last = now; shares.push(window.__loaded()); g.scrollTop += step; if (++i < count) requestAnimationFrame(tick); else done({ times, shares }); }; requestAnimationFrame(tick); });
};

for (let round = 0; round < rounds; round++) for (const [name, base] of apps) {
  const r = raw[name], context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await context.route(base + '/api/**', route => route.abort()); // never forward a page's own /api (option A's old bridge proxy)
  await context.addInitScript(helpers);
  const page = await context.newPage(); page.setDefaultTimeout(15_000);
  page.on('pageerror', e => r.errors.push(String(e).slice(0, 160)));
  const total = async () => Number(((await page.locator(t('grid-total')).innerText()).match(/[\d,]+/) ?? ['0'])[0].replace(/,/g, ''));
  const changed = before => page.waitForFunction(([sel, n]) => { const el = document.querySelector(sel); return el && Number((el.textContent.match(/[\d,]+/) ?? ['0'])[0].replace(/,/g, '')) !== n; }, [t('grid-total'), before]);
  try {
    // 1. Cold open of the grid address: empty browser cache, production bundle.
    let start = Date.now(); await page.goto(base + ALL); await page.locator(t('grid-row')).first().waitFor(); r.cold.push(Date.now() - start);
    // 2. First row after a click on the menu (bundle already loaded).
    await page.goto(base + '/'); await page.locator(t('nav-findings')).waitFor(); await page.waitForTimeout(600);
    start = Date.now(); await page.locator(t('nav-findings')).click(); await page.locator(t('grid-row')).first().waitFor(); r.first.push(Date.now() - start); await page.waitForTimeout(700);
    // 3. Filter: a saved view, and back.
    let before = await total(); start = Date.now(); await page.locator(t('view-critical-high')).click(); await changed(before); await page.locator(t('grid-row')).first().waitFor(); r.filter.push(Date.now() - start); await page.waitForTimeout(600);
    before = await total(); start = Date.now(); await page.locator(t('view-all-open')).click(); await changed(before); await page.locator(t('grid-row')).first().waitFor(); r.back.push(Date.now() - start); await page.waitForTimeout(600);
    // 4. Search: type three letters, time until the count changes.
    before = await total(); start = Date.now(); await page.locator(t('grid-search')).fill('rds'); await changed(before); r.search.push(Date.now() - start); await page.waitForTimeout(500);
    // 5. All 12,000 rows: jumps, page borders, a long fast scroll.
    await page.goto(base + ALL); await page.locator(t('grid-row')).first().waitFor(); await page.waitForTimeout(1500);
    if (await total() !== 12000) throw new Error('not 12,000 rows: ' + await total());
    const rest = await page.evaluate(() => window.__loaded()), want = rest - 0.06;
    const size = await page.evaluate(() => { const g = document.querySelector('[data-testid="grid"]'); return { h: g.scrollHeight, view: g.clientHeight, dom: document.querySelectorAll('*').length, gridDom: g.querySelectorAll('*').length }; });
    r.dom.push(size.dom); r.gridDom.push(size.gridDom); r.rest = rest; r.view = size.view; r.rowPx = size.h / 12000;
    // Page borders first (nothing cached yet): the top row is 5 rows before a multiple of 200.
    for (const index of [2195, 5195, 7795, 9395]) { const a = await page.evaluate(([y, w]) => window.__jump(y, w, 4000), [Math.round(index * size.h / 12000), want]); r.boundary.push({ index, ms: Math.round(a.ms), share: Number((a.share / rest).toFixed(2)) }); await page.waitForTimeout(250); }
    // Then 20 jumps to the same seeded random rows for every option (a scroll-bar drag).
    let seed = 20261113; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 20; i++) { const index = Math.floor(rnd() * 11900); const a = await page.evaluate(([y, w]) => window.__jump(y, w, 5000), [Math.round(index * size.h / 12000), want]); a.ms < 0 ? (r.jumpFails++, r.failed = [...(r.failed ?? []), index]) : r.jumps.push(Math.round(a.ms)); await page.waitForTimeout(200); }
    await page.evaluate(() => { document.querySelector('[data-testid="grid"]').scrollTop = 0; }); await page.waitForTimeout(1200);
    const run = await page.evaluate(() => window.__run(120, 240)); // 120 px a frame: about 180 rows a second
    r.frames.push(...run.times.slice(2).map(x => Number(x.toFixed(1)))); r.blank.push(Number((1 - run.shares.reduce((a, b) => a + b, 0) / run.shares.length / rest).toFixed(3)));
    const settle = await page.evaluate(w => window.__jump(document.querySelector('[data-testid="grid"]').scrollTop, w, 6000), want); r.settle.push(Math.round(settle.ms));
  } catch (e) { r.errors.push('round ' + round + ': ' + String(e.message).split('\n')[0].slice(0, 200)); }
  await context.close();
}
await browser.close();
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
const summary = Object.fromEntries(Object.entries(raw).map(([n, r]) => [n, { coldMs: median(r.cold), firstRowMs: median(r.first), filterMs: median(r.filter), backMs: median(r.back), searchMs: median(r.search), jumpMedianMs: median(r.jumps), jumpWorstMs: Math.max(...r.jumps), jumpFails: r.jumpFails, jumps: r.jumps.length + r.jumpFails,
  frameMedianMs: median(r.frames), frameP95Ms: pct(r.frames, 0.95), frameWorstMs: Math.max(...r.frames), longFrames: r.frames.filter(x => x > 50).length, frames: r.frames.length, blankWhileScrolling: median(r.blank), settleMs: median(r.settle), domNodes: median(r.dom), gridDomNodes: median(r.gridDom), viewPx: r.view, rowPx: r.rowPx, boundary: r.boundary.slice(0, 4), boundaryLoaded: r.boundary.filter(b => b.ms >= 0).length + ' of ' + r.boundary.length, failedRows: [...new Set(r.failed ?? [])], rest: r.rest, errors: [...new Set(r.errors)] }]));
writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), rounds, summary, raw }, null, 1));
console.log(JSON.stringify(summary, null, 1));
