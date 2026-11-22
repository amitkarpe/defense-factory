// The Notice page (docs/foundation/M2.md, slice 4), on the mock server: the sample notices, the detail of one,
// and a pasted notice read in the drawer. The equality with the old page was proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { SERVER, as, expect, findings, note, open, row, shot, test, total } from './kit.ts';

test('Notice: the sample notices, the detail, and a pasted notice', async ({ page }) => {
  await open(page, '/notice');
  await expect(total(page)).toHaveText(/\d+ notices/);
  await expect(row(page, 0)).toContainText('advisory-sample.csv');
  await expect(row(page, 0)).toContainText('Fixes found');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-light');
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('openssl → 3.0.7');
  // Goal G M1 (#545): each fix names the CISA list and EPSS (MOCK shows invented fixture numbers).
  await expect(detail).toContainText('Exploit intel for curl');
  await expect(detail).toContainText('EPSS');
  await shot(page, 'notice-detail');
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();

  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  // Pilot mode is off without DF_PILOT_INVENTORY: no pilot words, and the record button is there.
  await expect(drawer).not.toContainText('Pilot inventory');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toContainText('Fixes found');
  await expect(drawer).toContainText('curl → 8.4.0');
  // The mouse leaves the button, so that axe reads its colours and not its hover.
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-read');
  // A text notice goes to a person, as on the old page with sample data. A change of the text clears the old answer.
  await drawer.getByLabel('The notice').fill('Please patch curl on every server.');
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toBeHidden();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer).toContainText('A person reads it');
});

// Goal 41, slice 2.2: in LIVE the drawer shows the four answers, the rows handled before and the same notice, as the
// old review card did. The server's mapping was proven by a unit test that is deleted (docs/TESTING.md); here the page's read is answered with the row
// that the server builds from the bridge's answer, so the drawer is read on this Mac with no bridge.
test('Notice: the drawer shows the four answers, the handled rows and the same notice', async ({ page }) => {
  const answer = {
    id: 'lab.csv',
    order: 0,
    state: 'fixes',
    stateText: 'Fixes found',
    items: 6,
    fixes: [],
    servers: 2,
    notHere: [],
    problems: [],
    person: [],
    answers: { fix: 2, hosted: 1, notOurs: 1, person: 1 },
    handled: ['glibc (CVE-2024-1111): handled before on 2026-11-10.'],
    sameAs: 'Read as the same advice as advisory-9.csv (2026-11-01). Its items were checked again.',
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2023-38545,curl');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  // Each answer is one label and its count, as on the pilot page: "🩹 Fix" then "2".
  for (const [label, n] of [
    ['🩹 Fix', '2'],
    ['☁️ Hosted, no action', '1'],
    ['🚫 Not ours', '1'],
    ['🙋 Needs a person', '1'],
  ]) {
    await expect(found.getByText(label, { exact: true }).locator('xpath=..')).toContainText(n);
  }
  await expect(found).toContainText('glibc (CVE-2024-1111): handled before on 2026-11-10.');
  await expect(found).toContainText(
    'Read as the same advice as advisory-9.csv (2026-11-01). Its items were checked again.',
  );
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-answers');
});

// Goal 41, slice 2.2b: under the four answers, the drawer shows the hosted rows, the not-ours rows, the rows a second
// source closed and the rows that could not be checked, as the old review card did. The server's mapping was proven by a
// unit test that is deleted (docs/TESTING.md); here the read is answered with the row that the server builds from the bridge's answer.
test('Notice: the drawer shows the hosted, not ours, second-source and unchecked rows', async ({ page }) => {
  const answer = {
    id: 'lab.csv',
    order: 0,
    state: 'nothing',
    stateText: 'Nothing to fix',
    items: 4,
    fixes: [],
    servers: 0,
    notHere: [],
    problems: [],
    person: [],
    answers: { fix: 0, hosted: 2, notOurs: 1, person: 0 },
    register: [
      { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: false },
      { outcome: 'hosted', name: 'n8n', cves: ['CVE-2024-2222'], before: false },
      { outcome: 'not-ours', name: 'nginx', cves: ['CVE-2024-3333'], before: true },
    ],
    safe: ['CVE-2024-4444: ALAS2023-2024-1 (Amazon) fixed in 1.2.3, installed 1.2.4, feed from 2026-11-13.'],
    unchecked: ['curl (CVE-2024-5555)'],
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2024-1111,gitlab');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const hosted = found.getByRole('region', { name: '☁️ Hosted, no action' });
  await expect(hosted).toContainText('GitLab');
  await expect(hosted).toContainText('CVE-2024-1111');
  await expect(hosted).toContainText('n8n');
  await expect(hosted).toContainText('CVE-2024-2222');
  const notOurs = found.getByRole('region', { name: '🚫 Not ours' });
  await expect(notOurs).toContainText('nginx');
  await expect(notOurs).toContainText('CVE-2024-3333');
  await expect(notOurs).toContainText('confirmed before');
  await expect(found.getByRole('region', { name: 'Checked by a second source' })).toContainText(
    'CVE-2024-4444',
  );
  await expect(found.getByRole('region', { name: 'Could not be checked' })).toContainText('CVE-2024-5555');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-rows');

  // A notice with none of those rows shows none of those sections.
  await page.unroute('**/v1/notice/read');
  const bare = {
    ...answer,
    answers: { fix: 0, hosted: 0, notOurs: 0, person: 0 },
    register: undefined,
    safe: undefined,
    unchecked: undefined,
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: bare }));
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2024-1111,gitlab');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  for (const name of [
    '☁️ Hosted, no action',
    '🚫 Not ours',
    'Checked by a second source',
    'Could not be checked',
  ])
    await expect(found.getByRole('region', { name })).toHaveCount(0);
});

// Goal 41, slice 2.2c: the Fix-it step asks only for the groups a person ticks, and a new notice starts with every
// group ticked again. The sample notice has three groups, and curl is the critical one. The request is answered here,
// so this test reads the body that the page sends; the default (nothing unchecked) is the same body that the M5 test
// in operations.spec.ts sends, unchanged.
test('Notice: a person chooses the groups to fix, and another notice starts with all ticked', async ({
  page,
}) => {
  let asked: { matchId: string; groupIds: string[] } | null = null;
  await page.route('**/v1/operations/commands/fix-run', (route) => {
    asked = (route.request().postDataJSON() as { input: { matchId: string; groupIds: string[] } }).input;
    return route.fulfill({ json: { command: { state: 'asked' } } });
  });
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  // Goal 41, slice 2.3a: the read answer says that a critical fix needs two approvals, as the old review card did
  // before a person asked for anything (the critical spec of the lab reads the same words).
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found).toContainText('CVE-2023-38545 is rated critical. It needs two approvals.');
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();

  // Every group starts ticked, and the critical group says so.
  const boxes = drawer.getByRole('checkbox');
  await expect(boxes).toHaveCount(3);
  for (const box of await boxes.all()) await expect(box).toBeChecked();
  await expect(drawer.getByRole('checkbox', { name: /^curl → 8\.4\.0, critical$/ })).toBeChecked();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 3 groups' })).toBeEnabled();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);

  // One group left out: the button counts the rest. None left: there is nothing to ask.
  await drawer.getByRole('checkbox', { name: /^lodash/ }).uncheck();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 2 groups' })).toBeEnabled();
  await drawer.getByRole('checkbox', { name: /^curl/ }).uncheck();
  await drawer.getByRole('checkbox', { name: /^openssl/ }).uncheck();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 0 groups' })).toBeDisabled();
  await drawer.getByRole('checkbox', { name: /^curl/ }).check();
  await drawer.getByRole('checkbox', { name: /^openssl/ }).check();
  await drawer.getByRole('button', { name: 'Ask to fix 2 groups' }).click();
  await expect(note(page, 'a critical fix then needs a second manager')).toBeVisible();
  // Exactly the two ticked groups, and the request still says how many groups it is.
  expect(asked!.groupIds.slice().sort()).toEqual(['curl@8.4.0', 'openssl@3.0.7']);

  // Another notice, read in the same drawer: nothing is left from the one before, so every group starts ticked.
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2023-38545,curl');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  await expect(drawer.getByRole('checkbox')).toHaveCount(3);
  for (const box of await drawer.getByRole('checkbox').all()) await expect(box).toBeChecked();
});

// Goal 41, slice 2.2e: the drawer takes several files at once, an Excel file included. Each chosen file has its own
// line, and MOCK reads each one on the sample servers, so each has its own answer.
test('Notice: two text files and an Excel sheet, each chosen, listed and read', async ({ page }) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles([
      {
        name: 'first.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n'),
      },
      {
        name: 'second.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n'),
      },
      {
        name: 'vulnerability-sheet.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: readFileSync('../../lab/scenarios/vulnerability-sheet.xlsx'),
      },
    ]);
  const files = drawer.getByRole('list', { name: 'The files chosen' });
  await expect(files.getByRole('listitem')).toHaveCount(3);
  for (const name of ['first.csv', 'second.csv', 'vulnerability-sheet.xlsx'])
    await expect(files).toContainText(name);

  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.locator('[data-part="answer"]')).toHaveCount(3);
  const sheet = found.locator('[data-part="answer"][data-file="vulnerability-sheet.xlsx"]');
  await expect(sheet).toContainText('Rows read');
  await expect(sheet).toContainText('5');
  await expect(found).toContainText('curl → 8.4.0');
  await expect(found).toContainText('openssl → 3.0.7');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-several-files');

  // The line of a file that is removed goes away, and so does the answer that was read from it.
  await drawer.getByRole('button', { name: 'Remove second.csv' }).click();
  await expect(files.getByRole('listitem')).toHaveCount(2);
  await expect(files).not.toContainText('second.csv');
  await expect(found).toBeHidden();
});

// Issue #494, item 2: a file that is picked again replaces its chip. The drawer holds one chip of that name, in its own
// place, and the read takes the new text; before, a second chip of the same name stayed with the old text until a reload.
test('Notice: a file picked again replaces its chip, and the read takes the new text', async ({ page }) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  const picker = drawer.getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)');
  const files = drawer.getByRole('list', { name: 'The files chosen' });
  const rows = (...lines: string[]) => ({
    name: 'first.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`cve,package,fixed_version,severity\n${lines.join('\n')}\n`),
  });

  await picker.setInputFiles([
    rows('CVE-2023-38545,curl,8.4.0,Critical'),
    {
      name: 'second.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n'),
    },
  ]);
  await expect(files.getByRole('listitem')).toHaveCount(2);
  await expect(files).toContainText('first.csv');

  // The same name, picked again with one more row: still two chips, one of them first.csv, where it was.
  await picker.setInputFiles([
    rows('CVE-2023-38545,curl,8.4.0,Critical', 'CVE-2022-3602,openssl,3.0.7,High'),
  ]);
  await expect(files.getByRole('listitem')).toHaveCount(2);
  await expect(files.getByRole('button', { name: 'Remove first.csv' })).toHaveCount(1);
  await expect(files.getByRole('listitem').nth(0)).toContainText('first.csv');
  await expect(files.getByRole('listitem').nth(1)).toContainText('second.csv');

  // The read takes the text of the file on screen: two rows for first.csv, and no answer of its one-row pick before.
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.locator('[data-part="answer"]')).toHaveCount(2);
  const replaced = found.locator('[data-part="answer"][data-file="first.csv"]');
  await expect(replaced).toHaveCount(1);
  await expect(replaced).toContainText(/Rows read\s*2/);
  await expect(replaced).toContainText('openssl → 3.0.7');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-replaced-chip');
});

// Goal 42, M1 slice 1.2 (FUTURE row 47): a read of several files is one notice. It is recorded once, and the record
// names every file; the ask then covers the groups of all of them, as the old page's one "Approve fix" did.
test('Notice: three files are recorded as one notice, and its ask covers all three', async ({ page }) => {
  let recorded: { files?: { name: string }[] } | null = null;
  await page.route('**/v1/operations/commands/notice-drop', async (route) => {
    recorded = (route.request().postDataJSON() as { input: { files?: { name: string }[] } }).input;
    await route.continue();
  });
  let asked: { matchId: string; groupIds: string[] } | null = null;
  await page.route('**/v1/operations/commands/fix-run', (route) => {
    asked = (route.request().postDataJSON() as { input: { matchId: string; groupIds: string[] } }).input;
    return route.fulfill({ json: { command: { state: 'asked' } } });
  });
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles([
      {
        name: 'first.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n'),
      },
      {
        name: 'second.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n'),
      },
      {
        name: 'third.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2021-23337,lodash,4.17.21,High\n'),
      },
    ]);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.locator('[data-part="answer"]')).toHaveCount(3);

  // One request, naming the three files.
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  expect(recorded!.files?.map((file) => file.name)).toEqual(['first.csv', 'second.csv', 'third.csv']);
  // The recorded match has every group of all three files, all ticked.
  const boxes = drawer.getByRole('checkbox');
  await expect(boxes).toHaveCount(3);
  for (const box of await boxes.all()) await expect(box).toBeChecked();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 3 groups' })).toBeEnabled();
  await drawer.getByRole('button', { name: 'Ask to fix 3 groups' }).click();
  await expect(note(page, /^Asked\./)).toBeVisible();
  expect(asked!.groupIds.slice().sort()).toEqual(['curl@8.4.0', 'lodash@4.17.21', 'openssl@3.0.7']);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-several-record');
});

// Goal 42, M1 slice 1.2 (FUTURE row 55): the scanned-PDF field is LIVE only (the server answers 409 in MOCK and pilot).
test('Notice: MOCK has no scanned-PDF field', async ({ page }) => {
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await expect(
    drawer.getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)'),
  ).toBeVisible();
  await expect(drawer.getByLabel("Or read a scanned PDF (on the bridge's Mac)")).toHaveCount(0);
});

// A scanned PDF becomes one more chosen file, so it joins the files chosen before it instead of replacing them.
// The field is LIVE only, so this test makes the page LIVE: the server's meta says LIVE, and the read is answered here.
test('Notice: a scan joins the files chosen before it', async ({ page }) => {
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { mode: string };
    meta.mode = 'LIVE';
    await route.fulfill({ response, json: meta });
  });
  let read: { files?: { name: string }[] } | null = null;
  await page.route('**/v1/notice/match', (route) => {
    read = route.request().postDataJSON() as { files?: { name: string }[] };
    return route.fulfill({ json: confirmAnswer([]) });
  });
  await page.route('**/v1/notice/scan', (route) =>
    route.fulfill({
      status: 200,
      json: {
        name: 'scanned-notice.txt',
        text: 'cve,package,fixed_version,severity\nCVE-2024-5555,nginx,1.2.3,High\n',
      },
    }),
  );
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles([
      {
        name: 'first.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n'),
      },
      {
        name: 'second.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n'),
      },
    ]);
  await drawer.getByLabel("Or read a scanned PDF (on the bridge's Mac)").setInputFiles({
    name: 'scanned-notice.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  });
  const files = drawer.getByRole('list', { name: 'The files chosen' });
  await expect(files.getByRole('listitem')).toHaveCount(3);
  for (const name of ['first.csv', 'second.csv', 'scanned-notice.txt'])
    await expect(files).toContainText(name);
  await expect(drawer.getByRole('list', { name: 'How the files were read' })).toContainText(
    '📷 scanned-notice.pdf is a scan. Its text was read on the bridge',
  );
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toBeVisible();
  expect(read!.files?.map((file) => file.name)).toEqual(['first.csv', 'second.csv', 'scanned-notice.txt']);
});

// The drawer's answer for the Confirm tests (Goal 41, slice 2.2d): one fix, so the notice can be recorded, and the
// register rows that the old review card confirmed with one click.
const confirmAnswer = (register: { outcome: string; name: string; cves: string[]; before: boolean }[]) => ({
  id: 'lab.csv',
  order: 0,
  state: 'fixes',
  stateText: 'Fixes found',
  items: 3,
  fixes: [
    {
      pkg: 'openssl',
      fixedVersion: '3.0.7',
      urgency: 'soon',
      servers: 1,
      cves: 'CVE-2022-3602',
      critical: '',
    },
  ],
  servers: 1,
  notHere: [],
  problems: [],
  person: [],
  answers: { fix: 1, hosted: 2, notOurs: 1, person: 0 },
  register,
});

/** Opens the drawer, reads the mocked answer, and records the notice: a confirmation is only there after that. */
async function readAndRecord(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2022-3602,openssl');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  return drawer;
}

// Goal 41, slice 2.2d: the two buttons of the old review card ask the server, one outcome at a time. Each is there only
// after the notice is recorded and only while one of its rows was not confirmed before. The request is answered here, so
// this test reads the body that the page sends; a manager decides on the Requests page.
test('Notice: Confirm no action and Confirm not ours are asked once, after the notice is recorded', async ({
  page,
}) => {
  const answer = confirmAnswer([
    { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: false },
    { outcome: 'hosted', name: 'n8n', cves: ['CVE-2024-2222'], before: true },
    { outcome: 'not-ours', name: 'nginx', cves: ['CVE-2024-3333'], before: false },
  ]);
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  const asked: { matchId: string; outcome: string }[] = [];
  await page.route('**/v1/operations/commands/notice-answer', (route) => {
    asked.push((route.request().postDataJSON() as { input: { matchId: string; outcome: string } }).input);
    return route.fulfill({ json: { command: { state: 'asked' } } });
  });
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  const drawer = await readAndRecord(page);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const hosted = found.getByRole('region', { name: '☁️ Hosted, no action' });
  const notOurs = found.getByRole('region', { name: '🚫 Not ours' });

  // The hosted rows include one that was not confirmed before, so both outcomes can be confirmed.
  await expect(hosted.getByRole('button', { name: 'Confirm: no action' })).toBeVisible();
  await expect(notOurs.getByRole('button', { name: 'Confirm: not ours' })).toBeVisible();
  await hosted.getByRole('button', { name: 'Confirm: no action' }).click();
  await expect(note(page, 'Asked. A manager decides.')).toBeVisible();
  await expect(hosted.getByRole('button', { name: 'Asked. A manager decides.' })).toBeDisabled();
  expect(asked).toHaveLength(1);
  expect(asked[0]).toEqual({ matchId: expect.any(String), outcome: 'hosted' });

  // The other outcome asks on its own, for the same recorded notice.
  await notOurs.getByRole('button', { name: 'Confirm: not ours' }).click();
  await expect(notOurs.getByRole('button', { name: 'Asked. A manager decides.' })).toBeDisabled();
  expect(asked).toHaveLength(2);
  expect(asked[1]).toEqual({ matchId: asked[0].matchId, outcome: 'not-ours' });
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-confirm');
});

// Goal 41, slice 2.2d: a notice that no one has to read again has nothing to confirm.
test('Notice: no Confirm button when every row of its outcome was confirmed before', async ({ page }) => {
  const answer = confirmAnswer([
    { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: true },
    { outcome: 'not-ours', name: 'nginx', cves: ['CVE-2024-3333'], before: true },
  ]);
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  const drawer = await readAndRecord(page);
  await expect(drawer.getByRole('button', { name: /^Confirm:/ })).toHaveCount(0);
});

// Goal 41, slice 2.2d: a signed-out reader never gets a confirmation, as they cannot record the notice either.
test('Notice: a signed-out reader sees no Confirm button', async ({ page }) => {
  const answer = confirmAnswer([
    { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: false },
  ]);
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2022-3602,openssl');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toContainText('GitLab');
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: /^Confirm:/ })).toHaveCount(0);
});

// Goal 41, slice 2.2d: the sample (MOCK) refuses a confirmation when a manager decides it. The page shows the refusal's
// words and stays usable; it never takes the refusal for a request.
test('Notice: the sample refusal of a Confirm shows its words, with no console error', async ({ page }) => {
  const refusal = 'Sample data: this is for the lab only. Nothing changed on a server here.';
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const answer = confirmAnswer([
    { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: false },
  ]);
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await page.route('**/v1/operations/commands/notice-answer', (route) =>
    route.fulfill({ json: { command: { state: 'failed', result: { error: refusal } } } }),
  );
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  const drawer = await readAndRecord(page);
  const hosted = drawer
    .getByRole('region', { name: 'What the reader found' })
    .getByRole('region', { name: '☁️ Hosted, no action' });
  await hosted.getByRole('button', { name: 'Confirm: no action' }).click();
  await expect(note(page, refusal)).toBeVisible();
  // Nothing was asked, so the button keeps its words and can be tried again.
  await expect(hosted.getByRole('button', { name: 'Confirm: no action' })).toBeEnabled();
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
});

// Goal 41, slice 2.2f: a server that the scanner has not caught up with is said in the drawer, as the old page said it,
// so the lab's notices step can wait and read the notice again instead of failing on a row that will close by itself.
test('Notice: a server the scanner has not caught up with is said in the drawer', async ({ page }) => {
  const answer = {
    id: 'lab.csv',
    order: 0,
    state: 'person',
    stateText: 'A person reads it',
    items: 1,
    fixes: [],
    servers: 0,
    notHere: [],
    problems: [],
    person: ['srv-a: curl. The notice asks for a newer version than the server has.'],
    behind: true,
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2024-1111,curl');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.getByText('The scanner', { exact: true }).locator('xpath=..')).toContainText(
    'The scanner may not be finished with these servers. Read the notice again in a few minutes.',
  );
  // A notice with no server behind says nothing about the scanner.
  await page.unroute('**/v1/notice/read');
  await page.route('**/v1/notice/read', (route) =>
    route.fulfill({
      status: 200,
      json: { ...answer, state: 'fixes', stateText: 'Fixes found', behind: undefined },
    }),
  );
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(found.getByText('The scanner', { exact: true })).toHaveCount(0);
});

// Goal 41, slice 2.2f: the outcomes step confirms a notice that has no fix at all (Confluence is hosted). The drawer
// records such a notice too, so its Confirm: no action can be asked; it asks to fix nothing.
test('Notice: a notice with no fix but a hosted row is recorded, so its Confirm can be asked', async ({
  page,
}) => {
  const answer = {
    ...confirmAnswer([{ outcome: 'hosted', name: 'Confluence', cves: ['CVE-2023-22515'], before: false }]),
    state: 'nothing',
    stateText: 'Nothing to fix',
    items: 1,
    fixes: [],
    servers: 0,
    answers: { fix: 0, hosted: 1, notOurs: 0, person: 0 },
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  // A record of a notice with no fix: the sample backend would read the text again, so this test answers the record.
  await page.route('**/v1/operations/commands/notice-drop', (route) =>
    route.fulfill({
      json: { command: { state: 'done', result: { matchId: 'm-1', match: { groups: [] } } } },
    }),
  );
  const asked: { matchId: string; outcome: string }[] = [];
  await page.route('**/v1/operations/commands/notice-answer', (route) => {
    asked.push((route.request().postDataJSON() as { input: { matchId: string; outcome: string } }).input);
    return route.fulfill({ json: { command: { state: 'asked' } } });
  });
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('Subject: Confluence CVE-2023-22515');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to answer it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  // There is no fix to ask for, and the hosted row can be confirmed.
  await expect(drawer.getByRole('button', { name: /^Ask to fix/ })).toHaveCount(0);
  const hosted = drawer
    .getByRole('region', { name: 'What the reader found' })
    .getByRole('region', { name: '☁️ Hosted, no action' });
  await hosted.getByRole('button', { name: 'Confirm: no action' }).click();
  await expect(note(page, 'Asked. A manager decides.')).toBeVisible();
  expect(asked).toEqual([{ matchId: 'm-1', outcome: 'hosted' }]);
});

// Goal 41, slice 2.2h: a fix that takes effect only after a restart starts unticked, as the old review card said
// ("Everything that needs no restart is already ticked"), so nobody asks for a server restart by accident. The recorded
// notice is answered here, with the groups that the bridge sends: a restart group carries `restart`
// (app/src/core/match.ts, FixGroup).
test('Notice: a fix that needs a restart starts unticked, and the others start ticked', async ({ page }) => {
  const group = (id: string, restart = false) => ({
    id,
    pkg: id.replace(/@.*$/, ''),
    fixedVersion: id.replace(/^.*@/, ''),
    urgency: 'soon',
    cves: 'CVE-2024-1111',
    servers: [{ name: 'lab-a', installed: '1.0' }],
    why: '',
    ...(restart ? { restart } : {}),
  });
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: confirmAnswer([]) }));
  await page.route('**/v1/operations/commands/notice-drop', (route) =>
    route.fulfill({
      json: {
        command: {
          state: 'done',
          result: {
            matchId: 'm-1',
            match: { groups: [group('openssl@3.0.7'), group('kernel@5.15.149', true)] },
          },
        },
      },
    }),
  );
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  const drawer = await readAndRecord(page);
  // The restart fix waits for a person; the rest is ready, as on the old card.
  await expect(drawer.getByRole('checkbox', { name: /^kernel → / })).not.toBeChecked();
  await expect(drawer.getByRole('checkbox', { name: /^openssl → / })).toBeChecked();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 1 group' })).toBeEnabled();
  // Ticked on purpose, it is asked for with the rest.
  await drawer.getByRole('checkbox', { name: /^kernel → / }).check();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 2 groups' })).toBeEnabled();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
});

// Goal 41, slice 2.4c: the mail folder and a mail file in the drawer. A mail that a person chooses is read as the old
// page read it: each readable attachment becomes a file of its own, with the old label, and the old note says how many
// were read and what was left out. The mail folder itself is on the lab's Mac (LIVE only), so MOCK keeps its sentence.
test('Notice: a wait in the mail folder, and a chosen mail that gives its attachment as a file', async ({
  page,
}) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  // The drawer says what the folder is, as the old page's card did: no mailbox login, and a mail that was read moves.
  const mail = drawer.getByRole('region', { name: 'Mail folder' });
  await expect(mail).toContainText('There is no mailbox login.');
  await expect(mail).toContainText('A mail that was read moves to the folder "read" in it.');
  // MOCK has no folder on any Mac: no button opens one.
  await expect(mail.getByRole('button', { name: 'Open the mail folder' })).toHaveCount(0);

  // A mail file: its table becomes the file to read, named as the old page named it, and the note says the rest.
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles('../../lab/scenarios/mail-with-table.eml');
  const files = drawer.getByRole('list', { name: 'The files chosen' });
  await expect(files.getByRole('listitem')).toHaveCount(1);
  await expect(files).toContainText('mail-with-table.eml › advisory-2026-052.csv');
  const notes = drawer.getByRole('list', { name: 'How the files were read' });
  await expect(notes).toContainText(
    '✉️ mail-with-table.eml: "SAMPLE advisory 2026-052: table attached" from Sample Agency Desk',
  );
  await expect(notes).toContainText(
    '1 attachment was read. Not read: logo.png (this kind of file is not read).',
  );
  // The file that is read is the table itself: its rows go to the reader, and the mail is not sent as prose.
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found).toBeVisible();
  await expect(found).toContainText('Rows read');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-mail-file');
});

// Rule: an Excel file over 1 MB is refused before its bytes are read (the old files.test). Written without a run.
test('Notice: an Excel file over 1 MB is refused in the drawer', async ({ page }) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles({
      name: 'big.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.alloc(1024 * 1024 + 1),
    });
  await expect(note(page, 'big.xlsx: the Excel file is larger than 1 MB.')).toBeVisible();
});

// Issue #494, item 1, and #502 (Codex P2): the picker names .xlsm, so a person can choose such a file, and the drawer
// refuses it in one plain line. The browser hides a file type the picker does not accept, so both parts are checked.
test('Notice: a picked .xlsm file is refused with the macros line', async ({ page }) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const picker = page
    .getByRole('dialog')
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)');
  await expect(picker).toHaveAttribute('accept', /\.xlsm/);
  await picker.setInputFiles({
    name: 'report.xlsm',
    mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    buffer: Buffer.from('not a workbook: the file is refused before it is read'),
  });
  await expect(
    note(
      page,
      'report.xlsm: .xlsm files are not read because they can hold macros. Save it as .xlsx and pick it again.',
    ),
  ).toBeVisible();
});

// Goal 41, slice 2.4c: a product we run at or above the fixed version needs nothing, as the old page's own box said.
// The answer here is the row that the server builds from the bridge's answer (a deleted unit test proved the mapping: docs/TESTING.md).
test('Notice: a product at or above the fixed version is shown as no action', async ({ page }) => {
  await page.route('**/v1/notice/read', (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: 'mongodb-notice.txt',
        order: 0,
        state: 'nothing',
        stateText: 'Nothing to fix',
        items: 1,
        fixes: [],
        servers: 0,
        notHere: [],
        problems: [],
        person: [],
        answers: { fix: 0, hosted: 0, notOurs: 0, person: 0 },
        current: [
          {
            name: 'MongoDB',
            cves: ['CVE-2024-1351'],
            reason:
              'We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line. No action is needed. Owner: Data platform team.',
          },
        ],
      },
    }),
  );
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('MongoDB: CVE-2024-1351, fixed in 7.0.6.');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const current = drawer.getByRole('region', { name: '✅ At or above the fixed version' });
  await expect(current).toContainText('MongoDB');
  await expect(current).toContainText('CVE-2024-1351');
  await expect(current).toContainText(
    'We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line.',
  );
  await expect(current).toContainText('The version comes from the product register.');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-at-or-above');
});

// Demo bugs. "Use the example" fills the box at once (the example is part of the page), so Read right after it works
// at the first click, and the note "Recorded. ..." never covers the Ask button (it sits to the left of the drawer).
test('Notice: Read right after the example works at the first click, and the note does not cover Ask', async ({
  page,
}) => {
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  const read = drawer.getByRole('button', { name: 'Read', exact: true });
  await expect(read).toBeEnabled();
  await read.click(); // one click, no second one
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toContainText('Fixes found');

  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  const recorded = note(page, 'Recorded. Ask to fix it, or to decline it.');
  await expect(recorded).toBeVisible();
  const ask = drawer.getByRole('button', { name: /^Ask to fix/ });
  await ask.scrollIntoViewIfNeeded();
  const [a, n] = [await ask.boundingBox(), await recorded.boundingBox()];
  expect(a && n).toBeTruthy();
  expect(
    n!.x + n!.width <= a!.x ||
      n!.x >= a!.x + a!.width ||
      n!.y + n!.height <= a!.y ||
      n!.y >= a!.y + a!.height,
  ).toBe(true);

  // A record is not an approval: Ben asks to fix, and Approvals lists that ask, not the record before it.
  await ask.click();
  await expect(note(page, 'Asked. A manager')).toBeVisible(); // the ask is sent before the page moves on
  await open(page, '/approvals');
  await expect(page.getByText('Fix a notice').first()).toBeVisible();
  await expect(page.getByText('Record and match a notice')).toHaveCount(0);
});

// Goal C, milestone 3 (Issue #444): a scan of one server (the lines of `scan-oss`, Trivy) dropped on the Notice page reads as a notice:
// the same fix groups, a "needs a person" line for a finding with no fix, and the scanner named as the source. MOCK only, no AWS.
test('Notice: a Trivy scan reads as a notice, names Trivy as its source, and its fix can be asked for', async ({
  page,
  request,
}) => {
  const scan = readFileSync(new URL('../../../lab/scenarios/trivy-scan-sample.oss.txt', import.meta.url));
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const ops = meta.people.find(
    (p) =>
      meta.policy['operations.fix-run'].includes(p.role) &&
      !meta.policy['operations.decide'].includes(p.role),
  )!.name;
  await page.goto('/notice');
  await as(page, ops);
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles({ name: 'trivy-scan-sample.oss.txt', mimeType: 'text/plain', buffer: scan });
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found).toContainText('Fixes found');
  await expect(found).toContainText('Trivy (open source) scan, not a notice file.');
  // Two fixes (openssl High, zlib Medium: Goal H, every rating), one restart group (kernel), two findings with no fix that a person reads.
  await expect(found).toContainText('openssl → 3.2.2-1.amzn2023.0.4');
  await expect(found).toContainText('zlib → 1.2.11-5.amzn2023');
  await expect(found).toContainText('kernel → 6.1.180-225.360.amzn2023');
  await expect(found).toContainText('glibc. No fixed version exists yet.');
  // Goal H (#551): a finding with no fixed version keeps its package and gets the call "No fix yet: watch", never Patch now; most severe first.
  await expect(found).toContainText(
    'nss on lab-web-1 (CVE-2026-33333). No fix yet: watch: No fixed version exists yet, so there is nothing to apply. Rated high by the scanner.',
  );
  await expect(found).toContainText('glibc on lab-web-1 (CVE-2026-11111). No fix yet: watch');
  await expect(found).toContainText('Still an open finding: check again for a fix.');
  // Goal H (#551): the scanner's own totals for the whole server, and how much of it this answer holds.
  await expect(found).toContainText(
    'The scanner found 6,585 findings (2,433 different CVE numbers): 12 critical, 1,480 high, 3,100 medium, 1,900 low, 93 unknown; 2,300 have a fix and 4,285 have none. This answer holds 6 of them; 6,579 are not in it.',
  );
  // Goal H (#551): the pictures show the "No fix yet: watch" lines, in both looks.
  await found.getByText('nss on lab-web-1').first().scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-scan-light');
  // The look is pinned to light by the test setup, so switch the page's own dark class (emulating the media would change nothing).
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-scan-dark');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  // The restart group starts unticked: only the openssl and zlib groups are asked for (a finding with no fix is never asked for).
  await drawer.getByRole('button', { name: 'Ask to fix 2 groups' }).click();
  await page.keyboard.press('Escape');
  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Fix a notice');
});

test('Notice: a Trivy scan that was cut short is refused with its own words, never read as no finding', async ({
  page,
}) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles({
      name: 'cut.oss.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('oss-scanned 1 12\noss-finding CVE-2025-15467 HIGH openssl 1:1-1 1:2-2\n'),
    });
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found).toContainText('A person reads it');
  await expect(found).toContainText('The scan answer was cut short');
  await expect(found).not.toContainText('Nothing to fix');
  // The advice for a scan is to scan again, not to drop the file again.
  await expect(found).toContainText('Run the scan again.');
  await expect(found).not.toContainText('Drop it again');
});

test('Notice: a scan with a critical finding says so before recording, and a scan with another file is refused', async ({
  page,
}) => {
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  const input = drawer.getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)');
  const scan = {
    name: 'critical.oss.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'oss-scanned 1 9\noss-finding CVE-2025-31498 CRITICAL curl 0:8.3.0-1 0:8.5.0-1\noss-end 1\n',
    ),
  };
  await input.setInputFiles(scan);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found).toContainText('It needs two approvals.');
  // A scan has one row per CVE, and the count says so.
  await expect(found).toContainText('Rows read (one per CVE)');
  // A scan and another file in one read: refused, so no Record is offered that would fail.
  await input.setInputFiles([
    scan,
    { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('cve,package\n') },
  ]);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer).toContainText('A scan answer is read alone');
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toHaveCount(0);
});
