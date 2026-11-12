// Ease test acceptance: the same checks for A, B and C after "one new column plus one filter" (Region).
// Usage: node ease.mjs <page base> <api base> <screenshot>
import { chromium } from 'playwright-core';
const [base, apiBase, shot] = process.argv.slice(2), out = {};
const get = async path => { const r = await fetch(apiBase + '/api' + path, { headers: { 'x-df-person': 'Asha Rao' } }); return { status: r.status, body: await r.json().catch(() => null) }; };
const all = (await get('/findings?limit=1')).body.total, us = await get('/findings?region=us-east-1&limit=1'), facets = await get('/findings/facets'), sorted = await get('/findings?sort=region&order=desc&limit=1');
out.api = { all, filtered: us.body?.total ?? us.status, facet: facets.body?.region ?? 'none', sortFirst: sorted.body?.data?.[0]?.region ?? sorted.status };
const browser = await chromium.launch({ channel: 'chrome' }), context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.route(base + '/api/**', r => r.abort()); const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 120)));
await page.goto(base + '/findings?sort=due&order=asc&region=us-east-1'); await page.locator('[data-testid="grid-row"]').first().waitFor({ timeout: 8000 }); await page.waitForTimeout(900);
out.page = { total: await page.locator('[data-testid="grid-total"]').innerText(), headerHasRegion: /region/i.test(await page.evaluate(() => [...document.querySelectorAll('th, [role=columnheader], [data-testid="grid-header"] *')].map(e => e.textContent).join('|') || document.body.innerText.split('\n').filter(l => /^(SEVERITY|Severity)/.test(l)).join('|'))),
  bodyHasRegionWord: (await page.evaluate(() => document.body.innerText.match(/region/gi) ?? [])).length, cellsUsEast: (await page.evaluate(() => document.body.innerText.match(/us-east-1/g) ?? [])).length, errors };
out.pass = out.api.filtered > 0 && out.api.filtered < all && Array.isArray(out.api.facet) && out.api.sortFirst === 'us-east-1' && Number(out.page.total.replace(/,/g, '').match(/\d+/)[0]) === out.api.filtered && out.page.cellsUsEast > 3;
await page.screenshot({ path: shot }); await browser.close(); console.log(JSON.stringify(out));
