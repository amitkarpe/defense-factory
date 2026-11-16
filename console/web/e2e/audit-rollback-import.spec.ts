// Issue 397: an imported approved line is evidence. The page must not offer Roll back for it.
// A matching local line still offers it. The list is synthetic. No AWS.
import { as, expect, open, personFor, selection, test } from './kit.ts';

const SERVER = `http://127.0.0.1:${process.env.DF_CONSOLE_SERVER_PORT ?? '4478'}`;
const AUDIT = `${SERVER}/v1/audit/entries`;

const undo = {
  server: 'lab-a',
  pkg: 'curl-minimal',
  transaction: 7,
  packages: [{ name: 'curl-minimal', from: '8.0.0', to: '8.0.1' }],
  state: 'offered',
  note: '',
};

const line = (id: string, imported?: string) => ({
  id,
  at: '2026-11-16T00:06:00.000Z',
  kind: 'approved',
  mode: 'LAB',
  who: 'Mei Lin',
  approval: 'HUMAN',
  what: imported ? 'Imported fix' : 'Local fix',
  outcome: 'The fix stopped.',
  ...(imported ? { imported } : {}),
  proof: {
    plan: {
      createdAt: '2026-11-16T00:00:00.000Z',
      files: ['lab-advisory.csv'],
      targets: [],
      digest: 'd'.repeat(64),
    },
    results: [],
    finishedAt: '2026-11-16T00:05:00.000Z',
    openItems: [],
    mode: 'LAB',
    undo: [undo],
  },
});

test('Audit: an imported proof hides Roll back, and a local proof still offers it', async ({
  page,
  request,
}) => {
  const lines = [line('imported-1', '2026-11-16T00:07:00.000Z'), line('local-1')];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: lines[0].at } });
  });
  await open(page, '/audit');
  await as(page, await personFor(request, 'operations.fix-rollback'));

  const imported = page.locator('[role="row"][data-row="imported-1"]');
  await expect(imported).toContainText('Imported fix');
  await imported.getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  // Export is drawn for any selected line. Roll back is drawn in the same bar, after its own
  // permission answer, so a count of zero before that answer passes while the offer is still coming.
  await expect(page.locator('[data-action="export"]')).toBeVisible();
  const since = Date.now();
  await expect
    .poll(
      async () => {
        const count = await page.locator('[data-action="rollback"]').count();
        if (count > 0) return count;
        return Date.now() - since < 1500 ? -1 : 0;
      },
      { timeout: 4000, intervals: [16, 32, 50, 100] },
    )
    .toBe(0);
  await imported.getByRole('checkbox').uncheck();

  const local = page.locator('[role="row"][data-row="local-1"]');
  await expect(local).toContainText('Local fix');
  await local.getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  await expect(page.locator('[data-action="rollback"]')).toBeVisible();
});
