// Pilot mode on the console (Goal 41, milestone 1), in the browser: the old page's pilot test (app/e2e/pilot.spec.ts)
// on the console. The server is the console in MOCK on the example inventory (playwright.pilot.config.ts). The
// second sources and the four answers were proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { as, expect, findings, note, SERVER, shot, test, walkAsReader } from '../kit.ts';

const NOTICE = readFileSync('../../lab/pilot/advisory-pilot-example.csv', 'utf8');
const INVENTORY = readFileSync('../../lab/pilot/pilot-inventory.example.json', 'utf8');
const file = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/inventory.json` : '';
const osvDir = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/osv` : '';
const FILE_LABEL = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';

test.afterEach(() => {
  writeFileSync(file, INVENTORY);
  rmSync(alasFile, { force: true });
  rmSync(`${alasFile}.meta.json`, { force: true });
});

test('pilot: the four answers come from the inventory, never an invented server, and nothing can be recorded', async ({
  page,
}) => {
  await page.goto('/notice');
  // The person brings the notices: no invented sample notice is listed.
  await expect(page.getByText('No sample notices here')).toBeVisible();
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('📋 Pilot inventory: 4 servers, 2 register entries.');
  // The person brings the notice as a file, as on the old page (Codex P2 on #279).
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles('../../lab/pilot/advisory-pilot-example.csv');
  await expect(drawer.getByRole('list', { name: 'The files chosen' })).toContainText(
    'advisory-pilot-example.csv',
  );
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  // Pilot mode only reads: nothing runs, so the page shows no plan of a fix, and still says nothing was written (#468).
  await expect(found.locator('[data-part="explain-plan"]')).toHaveCount(0);
  await expect(found.locator('[data-part="explain-nothing-written"]')).toHaveCount(1);
  // Needs a person is 3, on purpose: curl is installed and the scanner is silent, and the notice is the only source.
  for (const [label, n] of [
    ['🩹 Fix', '1'],
    ['☁️ Hosted, no action', '1'],
    ['🚫 Not ours', '1'],
    ['🙋 Needs a person', '3'],
  ]) {
    await expect(found.getByText(label, { exact: true }).locator('xpath=..')).toContainText(n);
  }
  await expect(found).toContainText('pilot-db-1: kernel');
  await expect(drawer).not.toContainText('lab-web-1');
  // A notice is only read: there is no button to record it.
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'pilot-read');
});

test('pilot: a file that cannot be read is said, and a notice is refused; a line that is not used is listed', async ({
  page,
}) => {
  writeFileSync(file, '{not json');
  await page.goto('/notice');
  // Signed out, the page gets fixed words: a line of the file can hold a value of the file itself (a path).
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('alert')).toContainText(
    'The pilot inventory file cannot be read. Sign in to see why.',
  );
  await page.keyboard.press('Escape');
  // The person on this Mac picks their name (MOCK: the person switch) and reads why.
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const why =
    'The pilot inventory file cannot be read: The inventory file is not valid JSON. Fix the file and reload.';
  await expect(drawer.getByRole('alert')).toContainText(why);
  await drawer.getByLabel('The notice').fill(NOTICE);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('alert').last()).toContainText(why);
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const odd = JSON.parse(INVENTORY) as { servers: { packages: unknown[] }[] };
  odd.servers[0].packages.push({ name: 'openssl', version: '3.0.9' }, { name: 'bad name', version: '1' });
  writeFileSync(file, JSON.stringify(odd));
  await page.getByRole('button', { name: 'Read a notice' }).click();
  await expect(drawer).toContainText('📋 Pilot inventory: 4 servers, 2 register entries.');
  await drawer.getByText('2 lines of the inventory file were not used').click();
  await expect(drawer).toContainText('pilot-web-1: openssl is listed twice. The first line is used.');
});

test('pilot Sources: one line per cache on this Mac; with none, each is a problem line', async ({ page }) => {
  await page.goto('/sources');
  await expect(page.getByText('Pilot mode: the caches on this Mac.', { exact: false })).toBeVisible();
  await expect(page.locator('[data-part="feed-alas"]')).toHaveAttribute('data-problem', 'true');
  await expect(page.locator('[data-part="feed-alas"]')).toContainText('no cache');
  await expect(page.locator('[data-part="feed-osv"]')).toHaveAttribute('data-problem', 'true');
  await expect(page.locator('[data-part="feed-osv"]')).toContainText(
    'cannot be reached and nothing is cached',
  );
  expect(await findings(page)).toEqual([]);
});

// The steps below replace unit tests that were deleted (docs/TESTING.md: the proof is E2E). They guard safety rules of
// the pilot reader, which runs the same code as the bridge. Written without a run; the first CI run proves them.

test('pilot: a row that cannot be used is never an all-clear and never a fix: a person reads it', async ({
  page,
}) => {
  // Rule: a notice that cannot be read is never "all clear" (the old validation-g20 and validation tests).
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('The notice')
    .fill('cve,package,fixed_version,severity,title\nCVE-2026-1111,openssl,,High,No fixed version given\n');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.getByText('🙋 Needs a person', { exact: true }).locator('xpath=..')).toContainText('1');
  await expect(found.getByText('🩹 Fix', { exact: true }).locator('xpath=..')).toContainText('0');
});

test('pilot: a mail over 8 MB is refused before it is read', async ({ page }) => {
  // Rule: a file over its limit is refused before its bytes are read (the old mail.test).
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  await page
    .getByRole('dialog')
    .getByLabel(FILE_LABEL)
    .setInputFiles({
      name: 'big.eml',
      mimeType: 'message/rfc822',
      buffer: Buffer.alloc(8 * 1024 * 1024 + 1, 'a'),
    });
  await expect(note(page, 'big.eml: the mail is larger than 8 MB.')).toBeVisible();
});

test('pilot Sources: a cache dated in the future is no source; a fresh one is used', async ({ page }) => {
  // Rule: a feed dated in the future is no source (the old validation119 test). The cache file is planted here and
  // removed at the end, so the other tests see an empty cache.
  const planted = `${osvDir}/CVE-2026-9201.json`;
  mkdirSync(osvDir, { recursive: true });
  try {
    writeFileSync(planted, JSON.stringify({ fetchedAt: new Date().toISOString(), records: [] }));
    await page.goto('/sources');
    await expect(page.locator('[data-part="feed-osv"]')).toContainText('using the');
    const year2099 = new Date('2099-01-01T00:00:00Z');
    utimesSync(planted, year2099, year2099);
    await page.goto('/sources');
    await expect(page.locator('[data-part="feed-osv"]')).toHaveAttribute('data-problem', 'true');
    await expect(page.locator('[data-part="feed-osv"]')).toContainText('nothing is cached');
  } finally {
    rmSync(planted, { force: true });
  }
});

// Second source ALAS (Amazon's advisories) on the pilot inventory. The cache is the file the bridge reads: the packed feed and its
// note (sha256 of the packed file, newest advisory date, fetch time), planted here and removed after each step.
const alasFile = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/updateinfo.xml.gz` : '';
function plantAlas(
  curlFixed: string | null,
  cve = 'CVE-2023-38545',
  fetchedDaysAgo = 0,
  bad?: 'checksum' | 'truncated' | 'future' | 'quiet' | 'quiet8',
): void {
  const day = (n: number): string =>
    new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
  // Quiet: fetched now, and the note and the feed agree, but Amazon's newest advisory is 20 days old (feed trust: a feed that Amazon has not changed for over 14 days is old).
  const newestAge = bad === 'quiet' ? 20 : bad === 'quiet8' ? 8 : fetchedDaysAgo + 1;
  const pkg = curlFixed
    ? `<package name="curl" version="${curlFixed.split('-')[0]}" release="${curlFixed.split('-')[1] ?? '1.amzn2023'}" epoch="0" arch="x86_64"><filename>x</filename></package>`
    : '';
  const xml = `<?xml version="1.0" ?>\n<updates>\n<update status="final" type="security"><id>ALAS2023-2026-777</id><updated date="${day(newestAge)}"/>
<references><reference href="http://x" title="" id="${cve}" type="cve" /></references>
<pkglist><collection short="amazon-linux-2023"><name>Amazon Linux 2023</name>${pkg}</collection></pkglist></update>
</updates>`;
  // Truncated: the feed is cut before </updates> and the note is made for the cut file, so only the whole-feed check can refuse it.
  const packed = gzipSync(Buffer.from(bad === 'truncated' ? xml.slice(0, xml.indexOf('</updates>')) : xml));
  writeFileSync(alasFile, packed);
  writeFileSync(
    `${alasFile}.meta.json`,
    JSON.stringify({
      // Checksum: the note names another file's checksum.
      sha256: createHash('sha256')
        .update(bad === 'checksum' ? Buffer.from('another file') : packed)
        .digest('hex'),
      newestUpdated: new Date(`${day(newestAge).replace(' ', 'T')}Z`).toISOString(),
      // Future: the note dates the fetch in 2099 (the file time is now, so only the date in the note shows it).
      fetchedAt:
        bad === 'future'
          ? '2099-01-01T00:00:00.000Z'
          : new Date(Date.now() - fetchedDaysAgo * 86_400_000 - 3_600_000).toISOString(),
    }),
  );
}

/** Reads the example notice on the pilot inventory and gives the drawer. */
async function readExample(page: Page): Promise<Locator> {
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel(FILE_LABEL).setInputFiles('../../lab/pilot/advisory-pilot-example.csv');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toBeVisible();
  return drawer;
}
const NEEDS = (drawer: Locator): Locator =>
  drawer
    .getByRole('region', { name: 'What the reader found' })
    .getByText('🙋 Needs a person', { exact: true })
    .locator('xpath=..');
const ONE_SOURCE =
  /curl \(CVE-2023-38545\)\. One source only\. The notice says it is fixed in 8\.4\.0, 8\.5\.0 is installed/;

test('pilot: the notice alone never makes a row safe; Amazon (ALAS) and the server at or above its version do', async ({
  page,
}) => {
  // Rule: a fixed version from the notice alone is one source, so a person checks (second-source, alas). curl 8.5.0 is installed.
  let drawer = await readExample(page);
  await expect(NEEDS(drawer)).toContainText('3');
  await expect(drawer).toContainText(ONE_SOURCE);

  // Amazon names 8.4.0 for that CVE and the server has 8.5.0: two sources agree, the row is safe and says why.
  plantAlas('8.4.0-1.amzn2023');
  drawer = await readExample(page);
  await expect(NEEDS(drawer)).toContainText('2');
  await expect(drawer).toContainText(
    'CVE-2023-38545: ALAS2023-2026-777 (Amazon) fixed in 8.4.0-1.amzn2023, installed 8.5.0',
  );
  await expect(drawer).not.toContainText('One source only. The notice says it is fixed in 8.4.0');
});

test('pilot: Amazon (ALAS) that disagrees, is silent or is too old leaves the row with a person', async ({
  page,
}) => {
  // Rule: two sources that disagree, or a source that is missing or old, is never an all-clear (second-source, alas).
  for (const [what, fixed, cve, daysOld] of [
    ['Amazon names a higher version than the server has', '8.9.0-1.amzn2023', 'CVE-2023-38545', 0],
    ['Amazon is silent about this CVE', '8.4.0-1.amzn2023', 'CVE-2020-0000', 0],
    ['the Amazon cache is 10 days old', '8.4.0-1.amzn2023', 'CVE-2023-38545', 10],
  ] as const) {
    plantAlas(fixed, cve, daysOld);
    const drawer = await readExample(page);
    await expect(NEEDS(drawer), what).toContainText('3');
    await expect(drawer, what).toContainText(ONE_SOURCE);
    await expect(drawer, what).not.toContainText('ALAS2023-2026-777 (Amazon) fixed in');
  }
});

test('pilot: an Amazon (ALAS) cache that fails its note, is cut short, is dated in the future or has been quiet for 20 days is no source', async ({
  page,
}) => {
  // Rule: a cache is trusted by what it proves (checksum, a whole feed, a date that is not in the future, an advisory newer than 14 days), never by the file (the old validation119 and feedage tests).
  // Each cache below would close the row if it were trusted (Amazon names 8.4.0, the server has 8.5.0). Control first: the same cache, whole, closes it.
  plantAlas('8.4.0-1.amzn2023');
  let drawer = await readExample(page);
  await expect(NEEDS(drawer), 'control').toContainText('2');
  // Control: a quiet feed is still a source until 14 days. Newest advisory 8 days old closes the row, so the limit lies between 8 and 20.
  plantAlas('8.4.0-1.amzn2023', 'CVE-2023-38545', 0, 'quiet8');
  drawer = await readExample(page);
  await expect(NEEDS(drawer), 'the newest advisory is 8 days old').toContainText('2');
  await expect(drawer).toContainText('ALAS2023-2026-777 (Amazon) fixed in 8.4.0-1.amzn2023, installed 8.5.0');
  for (const [what, bad] of [
    ["the checksum in the note is not the file's", 'checksum'],
    ['the feed is cut before its end', 'truncated'],
    ['the note dates the fetch in the future', 'future'],
    ['fetched today, but the newest Amazon advisory in it is 20 days old', 'quiet'],
  ] as const) {
    plantAlas('8.4.0-1.amzn2023', 'CVE-2023-38545', 0, bad);
    drawer = await readExample(page);
    await expect(NEEDS(drawer), what).toContainText('3');
    await expect(drawer, what).toContainText(ONE_SOURCE);
    await expect(drawer, what).not.toContainText('ALAS2023-2026-777 (Amazon) fixed in');
  }
});

// Second source OSV.dev (npm, pip and maven parts) on the pilot inventory: lodash 4.17.20 is installed with npm on pilot-app-1.
// The cache is the file the bridge reads (DF_OSV_DIR/<CVE>.json); it is fresh, so the bridge never asks the network.
const lodashNotice = (cve: string): string =>
  `cve,package,fixed_version,severity,title\n${cve},lodash,0.0.1,High,Command injection in template\n`;
function plantOsv(
  events: object[] | null,
  cve = 'CVE-2021-23337',
  fetchedAt = new Date().toISOString(),
): void {
  mkdirSync(osvDir, { recursive: true });
  const record = {
    id: 'GHSA-35jh-r3h4-6jhm',
    aliases: [cve],
    affected: [
      {
        package: { ecosystem: 'npm', name: 'lodash' },
        ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, ...(events ?? [])] }],
      },
    ],
  };
  writeFileSync(`${osvDir}/${cve}.json`, JSON.stringify({ fetchedAt, records: events ? [record] : [] }));
}
function setLodash(version: string): void {
  const inv = JSON.parse(INVENTORY) as { servers: { packages: { name: string; version: string }[] }[] };
  for (const s of inv.servers) for (const p of s.packages) if (p.name === 'lodash') p.version = version;
  writeFileSync(file, JSON.stringify(inv));
}
async function readLodash(page: Page, cve = 'CVE-2021-23337'): Promise<Locator> {
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill(lodashNotice(cve));
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toBeVisible();
  return drawer;
}

test('pilot: OSV closes an npm row only with a record that names a fix and the server at or above it', async ({
  page,
}) => {
  // Rule: an OSV record that is open, missing or silent never closes a row (osv).
  try {
    setLodash('4.17.21');
    plantOsv([{ fixed: '4.17.21' }]);
    let drawer = await readLodash(page);
    await expect(NEEDS(drawer)).toContainText('0');
    await expect(drawer).toContainText('OSV.dev GHSA-35jh-r3h4-6jhm fixed in 4.17.21, installed 4.17.21');

    setLodash('4.17.20'); // below the fix
    drawer = await readLodash(page);
    await expect(NEEDS(drawer)).toContainText('1');
    await expect(drawer).not.toContainText('OSV.dev GHSA-35jh-r3h4-6jhm fixed in');

    setLodash('4.17.21');
    plantOsv([]); // the record has no fix: an open range
    drawer = await readLodash(page);
    await expect(NEEDS(drawer)).toContainText('1');
    await expect(drawer).toContainText('One source only');

    plantOsv(null); // OSV is silent about this CVE
    drawer = await readLodash(page);
    await expect(NEEDS(drawer)).toContainText('1');
    await expect(drawer).toContainText('One source only');
  } finally {
    rmSync(`${osvDir}/CVE-2021-23337.json`, { force: true });
  }
});

test('pilot: an OSV cache whose own time is in the future, or is 8 days old, is no source, although the file looks normal', async ({
  page,
}) => {
  // Rule: the time inside the cache is the age of the data; a time ahead of the clock was not written by this code, so it is no source
  // (the old validation119 test moved only the file time; the code reads the time in the payload). CVE-2026-9201 is invented: OSV.dev has no
  // record of it, so a cache that is refused leaves the row with one source, and the answer does not depend on the network.
  const cve = 'CVE-2026-9201';
  try {
    setLodash('4.17.21');
    plantOsv([{ fixed: '4.17.21' }], cve); // control: the same cache with a time of now closes the row
    let drawer = await readLodash(page, cve);
    await expect(NEEDS(drawer), 'control').toContainText('0');
    await expect(drawer).toContainText('OSV.dev GHSA-35jh-r3h4-6jhm fixed in 4.17.21, installed 4.17.21');

    plantOsv([{ fixed: '4.17.21' }], cve, '2099-01-01T00:00:00.000Z'); // the file's own time is now: only the payload says 2099
    drawer = await readLodash(page, cve);
    await expect(NEEDS(drawer)).toContainText('1');
    await expect(drawer).toContainText('One source only');
    await expect(drawer).not.toContainText('OSV.dev GHSA-35jh-r3h4-6jhm fixed in');

    // Older than 7 days is no source either (the same rule as the Amazon cache above).
    plantOsv([{ fixed: '4.17.21' }], cve, new Date(Date.now() - 8 * 86_400_000).toISOString());
    drawer = await readLodash(page, cve);
    await expect(NEEDS(drawer)).toContainText('1');
    await expect(drawer).toContainText('One source only');
    await expect(drawer).not.toContainText('OSV.dev GHSA-35jh-r3h4-6jhm fixed in');
  } finally {
    rmSync(`${osvDir}/${cve}.json`, { force: true });
  }
});

test('pilot: a product version that is not known, or is a prerelease, is never called current', async ({
  page,
}) => {
  // Rule: a version that is not known is never current (release). GitLab: the notice says fixed in 16.7.2.
  for (const [version, needs, said] of [
    ['16.5.3', '3', 'We run GitLab 16.5.3. The fixed version is 16.7.2. An update is needed'],
    ['16.7.2', '2', null],
    ['16.9.0', '2', null],
    [null, '3', 'We run GitLab, and there is no fixed command for it yet.'],
    ['16.7.3-pre', '3', '16.7.3-pre is a prerelease; it can be older than the fixed version 16.7.2.'],
  ] as const) {
    const inv = JSON.parse(INVENTORY) as { register: { products: { name: string; version?: string }[] } };
    const gitlab = inv.register.products.find((p) => p.name === 'GitLab')!;
    if (version) gitlab.version = version;
    else delete gitlab.version;
    writeFileSync(file, JSON.stringify(inv));
    const drawer = await readExample(page);
    await expect(NEEDS(drawer), `GitLab ${version}`).toContainText(needs);
    if (said) await expect(drawer, `GitLab ${version}`).toContainText(said);
    else await expect(drawer, `GitLab ${version}`).not.toContainText('GitLab (CVE-2023-7028)');
  }
});

test('the AI path writes nothing: in pilot mode a reader sees no path from the inventory on any route, and no write is accepted', async ({
  request,
}) => {
  // A version that is a path: the inventory's problem line names it (#279).
  const inv = JSON.parse(INVENTORY) as { register: { products: { version?: string }[] } };
  inv.register.products[0].version = '/Users/example/private/product-build';
  writeFileSync(file, JSON.stringify(inv));
  const walked = await walkAsReader(request, 'pilot mode');
  expect(walked.gets).toBeGreaterThan(30);
  expect(walked.readPosts).toBe(7);
  // The planted path is really there: a signed-in person reads it, so the walk above had something to miss.
  const mine = await request.get(`${SERVER}/v1/notice/pilot`, {
    headers: { 'x-df-person': encodeURIComponent('Ben Tan') },
  });
  expect(await mine.text()).toContain('/Users/example/private');
});
