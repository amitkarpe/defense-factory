// P3 (docs/foundation/M1.md, section 5.1): the real bridge and a real LIVE console server on one log of 1,200 lines.
// ./ci.sh runs it in its sign-in lane, where the real bridge runs with no AWS. It is not part of `npm test`,
// because it needs that bridge. It writes the lane's own temporary log, and nothing else.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { LedgerEntry } from '../../../app/src/core/ledger.ts';
import { mockText } from '../modules/audit/mock.ts';
import { printed, start } from './process.ts';

const LINES = 1200;
const OLD_LIMIT = 1000;
function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`P3 needs ${name}.`);
  return value;
}
const log = need('DF_LEDGER_FILE');
const bridge = need('DF_BRIDGE_PORT');
const port = need('DF_CONSOLE_SERVER_PORT');
const env = {
  DF_CONSOLE_MODE: 'LIVE',
  DF_CONSOLE_SERVER_PORT: port,
  DF_CONSOLE_PORT: need('DF_CONSOLE_PORT'),
  DF_CONSOLE_DIR: need('DF_CONSOLE_DIR'),
  DF_BRIDGE_PORT: bridge,
  DF_LEDGER_FILE: log,
};

/** The old route, asked as the old page asks it: the bridge answers to the name localhost only. */
const old = (): Promise<{ entries: LedgerEntry[] }> =>
  new Promise((resolve, reject) => {
    const options = {
      host: '127.0.0.1',
      port: bridge,
      path: '/api/ledger',
      headers: { host: `localhost:${bridge}` },
    };
    request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += String(chunk)));
      res.on('end', () =>
        res.statusCode === 200
          ? resolve(JSON.parse(body) as { entries: LedgerEntry[] })
          : reject(new Error(`The old route answered ${res.statusCode}: ${body.slice(0, 200)}`)),
      );
    })
      .on('error', reject)
      .end();
  });

// The lines are the generated ones, as lab lines: tied times and later changes are among them.
writeFileSync(log, mockText(LINES).replaceAll('"mode":"MOCK"', '"mode":"LAB"'), { mode: 0o600 });
const { readStrict } = (await import('../../../bridge/ledger.ts')) as { readStrict(): LedgerEntry[] };
const server = start('console/server/index.ts', env);
try {
  await printed(server, /Console server ready on 127\.0\.0\.1:\d+ \(LIVE\)/);
  const rows: LedgerEntry[] = [];
  let total = Infinity;
  while (rows.length < total) {
    const answer = await fetch(`http://127.0.0.1:${port}/v1/audit/entries?offset=${rows.length}&limit=200`);
    assert.equal(answer.status, 200, `the new list, from ${rows.length}`);
    const page = (await answer.json()) as { data: LedgerEntry[]; total: number };
    assert.ok(page.data.length > 0, 'a page has rows');
    rows.push(...page.data);
    total = page.total;
  }
  const strict = readStrict();
  const before = (await old()).entries;

  assert.equal(strict.length, LINES, 'the fold counts 1,200 lines');
  assert.equal(total, strict.length, 'the new total is the count of readStrict()');
  assert.deepEqual(rows, strict, 'the new list is readStrict(), line for line');
  assert.equal(before.length, OLD_LIMIT, 'the old route gives 1,000 lines');
  assert.deepEqual(
    rows.slice(0, OLD_LIMIT),
    before,
    'the old 1,000 lines are the first 1,000 of the new list',
  );
  console.log(
    `P3: pass. ${total.toLocaleString('en-SG')} lines in the new list and in readStrict(); the old route's ` +
      `${before.length.toLocaleString('en-SG')} lines equal the first ${OLD_LIMIT.toLocaleString('en-SG')} of the new list.`,
  );
} finally {
  await server.stop();
}
