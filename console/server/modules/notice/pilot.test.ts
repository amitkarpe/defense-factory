// Pilot mode on the console (Goal 41, milestone 1): the checks of the old page's pilot test (app/e2e/pilot.spec.ts),
// on the console server. The inventory and the caches are files in a temporary folder; nothing calls out.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { test } from 'node:test';
import type { NoticeRow, NoticeSources, PilotInfo } from '../../../contract/notice.ts';
import { alasMetaFile } from '../../../../bridge/alas.ts';
import { readConfig } from '../../config.ts';
import { PAGE, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { operationsModule } from '../operations/index.ts';
import { noticeModule } from './index.ts';
import { PILOT_HIDDEN } from './pilot.ts';

const DIR = new URL('../../../../lab/pilot/', import.meta.url);
const INVENTORY = readFileSync(new URL('pilot-inventory.example.json', DIR), 'utf8');
const NOTICE = readFileSync(new URL('advisory-pilot-example.csv', DIR), 'utf8');
const DAY = 24 * 3600_000;

/** A pilot server on a temporary inventory file, with temporary caches. */
function pilot(inventory = INVENTORY) {
  const dir = tempFolder();
  const file = join(dir, 'inventory.json');
  writeFileSync(file, inventory);
  Object.assign(process.env, {
    DF_PILOT_INVENTORY: file,
    DF_ALAS_FILE: join(dir, 'updateinfo.xml.gz'),
    DF_OSV_DIR: join(dir, 'osv'),
  });
  const s = server('MOCK', undefined, undefined, [noticeModule(), operationsModule()]);
  // Ben signs in (MOCK: the person switch); a call without him is the signed-out reader.
  const read = async (who: 'Ben Tan' | null = 'Ben Tan') => {
    const r = await s.call(
      '/v1/notice/read',
      who ? { ...PAGE, 'x-df-person': encodeURIComponent(who) } : PAGE,
      post(JSON.stringify({ name: 'advisory-pilot-example.csv', text: NOTICE })),
    );
    return { status: r.status, body: (await r.json()) as NoticeRow & { error?: string } };
  };
  const get = async <T>(path: string, who: 'Ben Tan' | null = 'Ben Tan') =>
    (await (await s.call(path, who ? { 'x-df-person': encodeURIComponent(who) } : {})).json()) as T;
  /** An Amazon Linux cache that says `curl` is fixed in `version` for CVE-2023-38545, fetched `days` ago. */
  const alas = (version: string, days = 0, id = 'ALAS2023-2023-412') => {
    const [v, release] = version.split('-');
    // A feed's newest advisory is never later than its fetch (or the cache is refused as impossible). A fixed date
    // would also grow past the 7 days a feed is used for: it is always an hour older than this cache's own fetch.
    const updated = new Date(Date.now() - days * DAY - 3600_000).toISOString();
    const xml =
      `<?xml version="1.0"?>\n<updates>\n<update type="security"><id>${id}</id><updated date="${updated}"/>` +
      `<references><reference type="cve" id="CVE-2023-38545"/></references><pkglist><collection>` +
      `<package name="curl" version="${v}" release="${release}" epoch="0" arch="x86_64"/></collection></pkglist></update>\n</updates>\n`;
    const bytes = gzipSync(xml);
    writeFileSync(process.env.DF_ALAS_FILE!, bytes);
    writeFileSync(
      alasMetaFile(process.env.DF_ALAS_FILE!),
      JSON.stringify({
        sha256: createHash('sha256').update(bytes).digest('hex'),
        newestUpdated: updated,
        fetchedAt: new Date(Date.now() - days * DAY).toISOString(),
      }),
    );
  };
  return { s, file, read, get, alas };
}
test.afterEach(() => {
  for (const k of ['DF_PILOT_INVENTORY', 'DF_ALAS_FILE', 'DF_OSV_DIR']) delete process.env[k];
});

test('pilot: the four answers come from the inventory; a row with one source stays with a person; never an invented server', async () => {
  const p = pilot();
  assert.deepEqual(await p.get<PilotInfo>('/v1/notice/pilot'), {
    label: 'Pilot inventory: 4 servers, 2 register entries',
    ok: true,
    problems: [],
  });
  const { status, body } = await p.read();
  assert.equal(status, 200, JSON.stringify(body));
  // Needs a person is 3, on purpose: curl is installed and the scanner is silent, and the notice is the only source.
  assert.deepEqual(body.answers, { fix: 1, hosted: 1, notOurs: 1, person: 3 });
  assert.ok(
    body.person.some((line) => line.startsWith('pilot-db-1: kernel')),
    JSON.stringify(body.person),
  );
  assert.doesNotMatch(JSON.stringify(body), /lab-web-1/);
  // The person brings the notices: the invented sample notices are not listed.
  assert.equal((await p.get<{ total: number }>('/v1/notice/samples')).total, 0);
  // A notice is only read: nothing is recorded on the invented servers.
  const asked = await p.s.call(
    '/v1/operations/commands/notice-drop',
    { ...PAGE, 'x-df-person': encodeURIComponent('Ben Tan'), 'idempotency-key': 'pilot-key-0000000001' },
    post(JSON.stringify({ input: { name: 'advisory-pilot-example.csv', text: NOTICE } })),
  );
  const command = ((await asked.json()) as { command: { state: string; result: { error?: string } } })
    .command;
  assert.equal(command.state, 'failed');
  assert.equal(command.result.error, 'Pilot mode reads notices only: nothing is recorded or fixed.');
});

test('pilot + ALAS: a second source the notice cannot write turns one person row to safe, and names its advisory; an old feed or a higher version changes nothing', async () => {
  const p = pilot();
  p.alas('8.3.0-1.amzn2023.0.2'); // Amazon says 8.3.0-1, the server has 8.5.0
  let { body } = await p.read();
  assert.equal(body.answers!.person, 2);
  assert.match(
    body.safe!.join('\n'),
    /^CVE-2023-38545: ALAS2023-2023-412 \(Amazon\) fixed in 8\.3\.0-1\.amzn2023\.0\.2, installed 8\.5\.0, feed from /m,
  );
  p.alas('8.3.0-1.amzn2023.0.2', 10); // older than 7 days: no source, and the row says why
  ({ body } = await p.read());
  assert.equal(body.answers!.person, 3);
  assert.deepEqual(body.safe, []);
  assert.match(body.person.join('\n'), /Amazon feed is 10 days old: run lab\/tools\/alas-refresh\.sh\./);
  p.alas('9.0.0-1.amzn2023.0.1'); // Amazon says higher than the server has: still a person
  ({ body } = await p.read());
  assert.equal(body.answers!.person, 3);
});

test('pilot Sources: one line per cache with its age; an old or missing cache is a problem line', async () => {
  const p = pilot();
  p.alas('8.3.0-1.amzn2023.0.2', 1);
  let lines = (await p.get<NoticeSources>('/v1/notice/sources')).lines!;
  const alas = () => lines.find((l) => l.id === 'alas')!;
  assert.equal(alas().problem, false);
  assert.match(alas().text, /1 day old/);
  // The console never asks OSV.dev itself (A10): with nothing cached, its parts go to a person, and the line says so.
  const osv = lines.find((l) => l.id === 'osv')!;
  assert.equal(osv.problem, true);
  assert.match(osv.text, /cannot be reached and nothing is cached/);
  p.alas('8.3.0-1.amzn2023.0.2', 10);
  lines = (await p.get<NoticeSources>('/v1/notice/sources')).lines!;
  assert.equal(alas().problem, true);
  assert.match(alas().text, /Amazon feed is 10 days old: run lab\/tools\/alas-refresh\.sh\./);
});

test('pilot: a file that cannot be read is said, and a notice is refused; a line that is not used is listed', async () => {
  const p = pilot('{not json');
  assert.deepEqual(await p.get<PilotInfo>('/v1/notice/pilot'), {
    label: 'Pilot inventory cannot be read',
    ok: false,
    problems: [
      'The pilot inventory file cannot be read: The inventory file is not valid JSON. Fix the file and reload.',
    ],
  });
  const { status, body } = await p.read();
  assert.equal(status, 409);
  assert.equal(
    body.error,
    'The pilot inventory file cannot be read: The inventory file is not valid JSON. Fix the file and reload.',
  );
  // A signed-out reader gets fixed words, in both places.
  assert.equal((await p.read(null)).body.error, PILOT_HIDDEN);
  assert.deepEqual((await p.get<PilotInfo>('/v1/notice/pilot', null)).problems, [PILOT_HIDDEN]);
  // The file is read again at each request: a fixed file needs no restart.
  const odd = JSON.parse(INVENTORY) as { servers: { packages: unknown[] }[] };
  odd.servers[0].packages.push({ name: 'openssl', version: '3.0.9' }, { name: 'bad name', version: '1' });
  writeFileSync(p.file, JSON.stringify(odd));
  const info = await p.get<PilotInfo>('/v1/notice/pilot');
  assert.equal(info.label, 'Pilot inventory: 4 servers, 2 register entries');
  assert.equal(info.problems.length, 2);
  assert.ok(info.problems.includes('pilot-web-1: openssl is listed twice. The first line is used.'));
});

test('pilot: a line of the file can hold a value of the file itself (a path): a signed-out reader never gets it', async () => {
  const inv = JSON.parse(INVENTORY) as { register: { products: { version?: string }[] } };
  inv.register.products[0].version = '/Users/example/private/product-build';
  const p = pilot(JSON.stringify(inv));
  const mine = await p.get<PilotInfo>('/v1/notice/pilot');
  assert.equal(mine.problems.length, 1);
  assert.match(mine.problems[0], /\/Users\/example\/private\/product-build/);
  const reader = await p.get<PilotInfo>('/v1/notice/pilot', null);
  assert.deepEqual(reader.problems, ['Line 1 of the inventory file was not used. Sign in to see why.']);
  assert.doesNotMatch(JSON.stringify(reader), /Users/);
});

test('pilot mode is MOCK only, and off without the variable', async () => {
  assert.throws(
    () => readConfig({ DF_CONSOLE_MODE: 'LIVE', DF_PILOT_INVENTORY: '/x' }),
    /DF_PILOT_INVENTORY is for MOCK only/,
  );
  const s = server('MOCK', undefined, undefined, [noticeModule()]);
  assert.equal(await (await s.call('/v1/notice/pilot')).json(), null);
});
