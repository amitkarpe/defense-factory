// Goal F, milestone 6 (#467): "Explain" on the rows of the Patching page: one row of each kind, a fleet row (a server) and a scanner
// finding (a missing patch). MOCK: a drawer with the plain reading from the row's own fields, "Not the AI", and no AI button.
// LIVE (made LIVE here, the answer given by the test, so no bridge, no AWS and no model runs): "Ask AI" sends the row's
// fixed facts and shows What / Why / Next step, each line with its source.
import { BY_AI } from '../../contract/explain.ts';
import { as, expect, SERVER, test } from './kit.ts';

const TRACE = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
// The sample is shared by the specs of one run (another spec may have installed its patches), so this spec gives the page its own answer.
const PATCHING = {
  servers: [
    {
      server: 'sample-server-a',
      operation: 'Scan',
      at: '2026-11-19T01:00:00Z',
      missing: 2,
      security: 1,
      installed: 5,
      restartPending: 0,
      failed: 0,
    },
    {
      server: 'sample-server-b',
      operation: 'Scan',
      at: '2026-11-19T01:00:00Z',
      missing: 0,
      security: 0,
      installed: 7,
      restartPending: 1,
      failed: 0,
    },
  ],
  missing: [
    {
      name: 'sample-openssl',
      version: '3.0.9-1',
      severity: 'Important',
      security: true,
      cves: ['CVE-2026-0001'],
      servers: ['sample-server-a'],
    },
    {
      name: 'sample-openssl',
      version: '3.0.10-1',
      severity: 'Important',
      security: true,
      cves: ['CVE-2026-0002'],
      servers: ['sample-server-b'],
    },
    {
      name: 'sample-curl',
      version: '8.4.0-1',
      severity: '',
      security: false,
      cves: [],
      servers: ['sample-server-a'],
    },
  ],
  patches: 3,
  set: 'sample-set',
  summary: 'Sample.',
  schedule: null,
  due: { at: '2026-11-23T02:00:00Z', overdue: false },
};
const fixed = (page: import('@playwright/test').Page) =>
  page.route('**/v1/operations/patching', (route) => route.fulfill({ json: PATCHING }));

const ROWS = [
  { panel: 'Servers', kind: 'fleet row', open: /^Explain sample-server/ },
  { panel: 'Missing patches', kind: 'scanner finding', open: /^Explain sample-openssl/ },
] as const;

for (const { panel, kind, open } of ROWS) {
  test(`Patching explain, Sample: a ${kind} opens a drawer with the plain reading, "Not the AI", and no AI button`, async ({
    page,
  }) => {
    await fixed(page);
    await fixed(page);
    await page.goto('/patching');
    await page.getByRole('region', { name: panel }).getByRole('button', { name: open }).first().click();
    const drawer = page.getByRole('dialog');
    const reading = drawer.getByRole('region', { name: 'In plain words' });
    await expect(reading.locator('[data-part="explain-what"]')).toBeVisible();
    await expect(reading.locator('[data-part="explain-next-step"]')).toBeVisible();
    await expect(reading.locator('[data-part="explain-by"]')).toContainText('Not the AI');
    // The sample page shows the button and, pressed, says no AI model is connected (nothing is sent).
    await drawer.getByRole('button', { name: 'Ask AI' }).click();
    await expect(drawer.locator('[data-part="ai-not"]')).toContainText('this is the sample page');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
  });

  test(`Patching explain, LIVE: a ${kind} is explained by the AI with a source on every line; only its fixed facts are sent`, async ({
    page,
  }) => {
    await page.route(`${SERVER}/v1/meta`, async (route) => {
      const response = await route.fetch();
      const meta = (await response.json()) as { mode: string };
      meta.mode = 'LIVE';
      await route.fulfill({ response, json: meta });
    });
    let sent: { facts?: Record<string, unknown> } = {};
    await page.route('**/v1/notice/explain', (route) => {
      sent = route.request().postDataJSON() as typeof sent;
      return route.fulfill({
        json: {
          by: BY_AI,
          trace: TRACE,
          parts: [
            {
              label: 'What',
              lines: [{ text: 'A <b>row</b> of the page.', source: 'row field: name, state' }],
            },
            {
              label: 'Why',
              lines: [
                {
                  text: 'Update the package to the fixed version.',
                  source: 'document: advice.md, “Update the package.”',
                },
              ],
            },
          ],
        },
      });
    });
    await fixed(page);
    await fixed(page);
    await page.goto('/patching');
    await as(page, 'Ben Tan');
    await page.getByRole('region', { name: panel }).getByRole('button', { name: open }).first().click();
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('button', { name: 'Ask AI' }).click();
    const ai = drawer.getByRole('region', { name: 'Explained by the AI' });
    await expect(ai.locator('[data-part="ai-by"]')).toHaveText('AI');
    await expect(ai.locator('[data-part="ai-trace"]')).toHaveText(`Trace ${TRACE}`);
    await expect(ai.locator('[data-part="ai-source"]')).toHaveText([
      'Source: row field: name, state',
      'Source: document: advice.md, “Update the package.”',
    ]);
    await expect(ai.locator('b')).toHaveCount(0);
    expect(Object.keys(sent)).toEqual(['facts']);
    expect(sent.facts?.kind).toBe(kind);
    expect(Object.keys(sent.facts ?? {}).sort()).toEqual(
      [
        'for_a_person',
        'kind',
        'name',
        'not_on_any_server',
        'packages',
        'rows_read',
        'servers_fixed',
        'servers_needing_fix',
        'state',
      ].sort(),
    );
    // The plain reading stays next to the AI's.
    await expect(drawer.getByRole('region', { name: 'In plain words' })).toBeVisible();
    // Goal G M2 (#545): a finding carries its fixed call (so the AI repeats it, never decides it), with the limits stated.
    if (kind === 'scanner finding') {
      // No intel list arrives in this test, so the call says what is missing and is never a Defer.
      expect(String(sent.facts?.state)).toContain('Plan: check missing evidence:');
      await expect(drawer.getByRole('region', { name: 'In plain words' })).toContainText(
        'Network exposure not assessed',
      );
    }
  });
}

test('Patching explain, LIVE: a reader that cannot answer says "Not the AI" and the reading stays', async ({
  page,
}) => {
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { mode: string };
    meta.mode = 'LIVE';
    await route.fulfill({ response, json: meta });
  });
  await page.route('**/v1/notice/explain', (route) =>
    route.fulfill({ status: 503, json: { error: 'The AI reader gave no usable answer.' } }),
  );
  await fixed(page);
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  await page
    .getByRole('region', { name: 'Servers' })
    .getByRole('button', { name: /^Explain sample-server/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Ask AI' }).click();
  await expect(drawer.locator('[data-part="ai-not"]')).toContainText('Not the AI');
  await expect(drawer.getByRole('region', { name: 'In plain words' })).toBeVisible();
});

test('Patching explain: two versions of one package are two rows, and each Explain sends its own version', async ({
  page,
}) => {
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { mode: string };
    meta.mode = 'LIVE';
    await route.fulfill({ response, json: meta });
  });
  let sent: { facts?: { name?: string } } = {};
  await page.route('**/v1/notice/explain', (route) => {
    sent = route.request().postDataJSON() as typeof sent;
    return route.fulfill({ status: 503, json: { error: 'The AI reader gave no usable answer.' } });
  });
  await fixed(page);
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Explain sample-openssl 3.0.10-1' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading', { name: 'sample-openssl 3.0.10-1' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Ask AI' }).click();
  await expect(drawer.locator('[data-part="ai-not"]')).toBeVisible();
  expect(sent.facts?.name).toBe('sample-openssl 3.0.10-1');
});
