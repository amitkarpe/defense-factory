// Goal F, milestone 2 (#467): "Explain with AI" on a row of "Read a notice" in LIVE. The page is made LIVE here (its meta says
// LIVE) and the two answers are given by the test, so no bridge, no AWS and no model runs. The panel says "AI" and shows the
// trace id; What / Why / Next step, each line with its source (milestone 3); a reply with markup is shown as text; a reader that
// cannot answer leaves the fields' own reading and says so.
import { BY_AI } from '../../contract/explain.ts';
import { expect, as, open, test, SERVER } from './kit.ts';

const TRACE = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const row = {
  id: 'lab-advisory.csv',
  order: 0,
  state: 'fixes',
  stateText: 'Fixes found',
  items: 2,
  fixes: [
    { pkg: 'curl', fixedVersion: '8.4.0', urgency: 'high', servers: 2, cves: 'CVE-2023-38545', critical: '' },
  ],
  servers: 2,
  notHere: [],
  problems: [],
  person: [],
};
const FILE = {
  name: 'lab-advisory.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,High\n'),
};

async function liveRead(page: import('@playwright/test').Page) {
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { mode: string };
    meta.mode = 'LIVE';
    await route.fulfill({ response, json: meta });
  });
  await page.route('**/v1/notice/match', (route) => route.fulfill({ json: row }));
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles(FILE);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toContainText('Fixes found');
  return drawer;
}

test('AI explain: the panel says AI, shows the trace id, and every line names its source; markup stays text; only the row’s own fields were sent', async ({
  page,
}) => {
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
            lines: [
              {
                text: 'Two servers need curl 8.4.0. <b>Nothing</b> is fixed yet.',
                source: 'row field: packages',
              },
            ],
          },
          {
            label: 'Why',
            lines: [
              {
                text: 'Update curl to the fixed version.',
                source: 'document: curl-advice.md, “Update curl to the fixed version at once.”',
              },
            ],
          },
          {
            label: 'Next step',
            lines: [{ text: 'Update curl to 8.4.0 on 2 servers.', source: 'row field: packages' }],
          },
        ],
      },
    });
  });
  const drawer = await liveRead(page);
  const nothing = page.locator('[data-part="explain-nothing-written"]');
  await expect(nothing).toHaveText('Nothing has been written.');
  await drawer.getByRole('button', { name: 'Explain with AI' }).click();
  const panel = drawer.getByRole('region', { name: 'Explained by the AI' });
  // The explanation is one Audit line: the page no longer says that nothing was written at all.
  await expect(nothing).toHaveText(
    'Nothing has been written to a server. The AI explanation is one line in Audit.',
  );
  await expect(panel.locator('[data-part="ai-by"]')).toHaveText('AI');
  await expect(panel.locator('[data-part="ai-trace"]')).toHaveText(`Trace ${TRACE}`);
  await expect(panel.locator('[data-part="ai-part"] > p')).toHaveText(['What', 'Why', 'Next step']);
  const lines = panel.locator('[data-part="ai-line"]');
  await expect(lines).toHaveCount(3);
  await expect(lines.first()).toContainText('Two servers need curl 8.4.0. <b>Nothing</b> is fixed yet.');
  // Every line shows where it comes from: the field of the row, or the file and the quote of the document.
  const sources = panel.locator('[data-part="ai-source"]');
  await expect(sources).toHaveText([
    'Source: row field: packages',
    'Source: document: curl-advice.md, “Update curl to the fixed version at once.”',
    'Source: row field: packages',
  ]);
  await expect(panel.locator('b')).toHaveCount(0);
  expect(Object.keys(sent)).toEqual(['facts']);
  expect(sent.facts).toMatchObject({
    kind: 'notice row',
    name: 'lab-advisory.csv',
    servers_needing_fix: 2,
    rows_read: 2,
  });
  // The reading from the fields stays on the page next to the AI's.
  await expect(drawer.getByRole('region', { name: 'In plain words' })).toBeVisible();
});

test('AI explain: a reader that cannot answer is said ("Not the AI") and the fields’ reading stays', async ({
  page,
}) => {
  await page.route('**/v1/notice/explain', (route) =>
    route.fulfill({ status: 503, json: { error: 'The AI reader gave no usable answer.' } }),
  );
  const drawer = await liveRead(page);
  await drawer.getByRole('button', { name: 'Explain with AI' }).click();
  const panel = drawer.getByRole('region', { name: 'Explained by the AI' });
  await expect(panel.locator('[data-part="ai-not"]')).toContainText('Not the AI');
  await expect(panel.locator('[data-part="ai-by"]')).toHaveCount(0);
  await expect(drawer.getByRole('region', { name: 'In plain words' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Explain with AI' })).toBeVisible();
});
