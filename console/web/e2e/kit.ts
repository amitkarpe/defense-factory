// What the browser tests share: the test server's address, a few questions to the grid on screen, and a way
// to change the source through the server's own command (as a person of the mock mode).
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';

export const PAGE = `http://127.0.0.1:${process.env.DF_CONSOLE_PORT ?? '4477'}`;
export const SERVER = `http://127.0.0.1:${process.env.DF_CONSOLE_SERVER_PORT ?? '4478'}`;
export const LIST = `${SERVER}/v1/lines/entries`;
export const CHANGED = 'The list changed since you selected. Look again, then select.';

export interface Line {
  id: string;
  at: string;
  kind: string;
  who: string;
  place: string;
  text: string;
  rev: number;
}
interface Answer {
  data: Line[];
  total: number;
  rev: string;
}

/** Every test: nothing of the page may leave this Mac. A request to any other place fails the test (A10). */
export const test = base.extend<{ local: void }>({
  local: [
    async ({ page }, use) => {
      const away: string[] = [];
      page.on('request', (request) => {
        const url = request.url();
        if (!url.startsWith(PAGE) && !url.startsWith(SERVER) && !/^(data|blob):/.test(url)) away.push(url);
      });
      await use();
      expect(away, 'requests that left this Mac').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function list(request: APIRequestContext, query = ''): Promise<Answer> {
  const answer = await request.get(`${LIST}${query}`);
  expect(answer.status(), query).toBe(200);
  return (await answer.json()) as Answer;
}

/** A sample person whose role has the action. The names and the table come from the server. */
export async function personFor(request: APIRequestContext, action: string): Promise<string> {
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    policy: Record<string, string[]>;
    people: { name: string; role: string }[];
  };
  const person = meta.people.find((p) => meta.policy[action].includes(p.role));
  if (!person) throw new Error(`No sample person may do ${action}.`);
  return person.name;
}

/** Gives a line another kind, through the server's command. The source's revision moves. */
export async function edit(request: APIRequestContext, id: string, kind: string): Promise<void> {
  const [line] = (await list(request, `?q=${id}&limit=1`)).data;
  const answer = await request.post(`${SERVER}/v1/lines/commands/edit`, {
    headers: {
      'x-df-console': 'page',
      'x-df-person': encodeURIComponent(await personFor(request, 'lines.edit')),
      'idempotency-key': randomUUID().replaceAll('-', ''),
    },
    data: { input: { id, kind }, rev: line.rev },
  });
  expect(answer.status(), `edit ${id}`).toBe(200);
}

export const KINDS = ['scan', 'patch', 'approve', 'export'];
export const otherKind = (kind: string): string => KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length];

export interface View {
  /** The rows in view, under the title row. */
  rows: { index: number; state: string; id: string | null; kind: string | null; selected: boolean }[];
  /** True when the rows fill the view. */
  full: boolean;
}

/** What the grid shows now: only the rows that a person can see. */
export function view(page: Page): Promise<View> {
  return page.evaluate(() => {
    const grid = document.querySelector('[role="grid"]');
    if (!grid) return { rows: [], full: false };
    const box = grid.getBoundingClientRect();
    const titles = grid.querySelector('[role="row"]')!.getBoundingClientRect();
    const top = titles.bottom;
    const bottom = box.top + grid.clientHeight;
    const seen = [...grid.querySelectorAll<HTMLElement>('[data-index]')].filter((row) => {
      const b = row.getBoundingClientRect();
      return b.bottom > top + 2 && b.top < bottom - 2;
    });
    const rows = seen
      .map((row) => ({
        index: Number(row.dataset.index),
        state: row.dataset.state ?? '',
        id: row.dataset.row ?? null,
        kind: row.querySelector('[aria-colindex="4"]')?.textContent ?? null,
        selected: row.getAttribute('aria-selected') === 'true',
      }))
      .sort((a, b) => a.index - b.index);
    const total = Number(grid.getAttribute('aria-rowcount')) - 1;
    const room = Math.floor((bottom - top) / titles.height);
    return { rows, full: rows.length >= Math.min(room, total) };
  });
}

/** Waits until every row in view is loaded. It returns the time that took, in milliseconds. */
export async function loaded(page: Page, limit = 1500): Promise<number> {
  const start = Date.now();
  await page.waitForFunction(
    () => {
      const grid = document.querySelector('[role="grid"]');
      if (!grid) return false;
      const box = grid.getBoundingClientRect();
      const titles = grid.querySelector('[role="row"]')!.getBoundingClientRect();
      const bottom = box.top + grid.clientHeight;
      const seen = [...grid.querySelectorAll<HTMLElement>('[data-index]')].filter((row) => {
        const b = row.getBoundingClientRect();
        return b.bottom > titles.bottom + 2 && b.top < bottom - 2;
      });
      const total = Number(grid.getAttribute('aria-rowcount')) - 1;
      const room = Math.floor((bottom - titles.bottom) / titles.height);
      // A grid that does not know its list yet has no row, and it is not loaded.
      if (total < 1 || grid.getAttribute('aria-busy') === 'true') return false;
      return seen.length >= Math.min(room, total) && seen.every((row) => row.dataset.state === 'ready');
    },
    null,
    { timeout: limit, polling: 'raf' },
  );
  return Date.now() - start;
}

/** Scrolls the grid so that the row is at the top of the view, or in its middle. */
export function scrollTo(page: Page, index: number, where: 'top' | 'middle' = 'top'): Promise<void> {
  return page.evaluate(
    ([row, middle]) => {
      const grid = document.querySelector('[role="grid"]')!;
      const height = grid.querySelector('[role="row"]')!.getBoundingClientRect().height;
      const room = grid.clientHeight - height;
      grid.scrollTop = Math.max(0, row * height - (middle ? room / 2 : 0));
    },
    [index, where === 'middle'] as const,
  );
}

/** Opens a list page and waits for its first rows. */
export async function open(page: Page, path = '/lines'): Promise<void> {
  await page.goto(path);
  await loaded(page, 5000);
}

export const row = (page: Page, index: number) => page.locator(`[role="row"][data-index="${index}"]`);
export const total = (page: Page) => page.locator('[data-part="total"]');
export const selection = (page: Page) => page.locator('[data-part="selection"]');
export const note = (page: Page, text: string | RegExp) => page.locator('[data-tone]', { hasText: text });

/** Set by a run that wants the pictures for a pull request. */
const SHOTS = process.env.DF_CONSOLE_SHOTS;
export async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/** The accessibility findings that matter: serious and critical (G11). */
export async function findings(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`);
}

/** Ticks a value of a filter, through the menu, as a person does. */
export async function tickFilter(page: Page, filter: string, value: string): Promise<void> {
  await page.locator(`[data-filter="${filter}"]`).click();
  await page.getByRole('menuitemcheckbox', { name: new RegExp(`^${value}\\b`) }).click();
  await page.keyboard.press('Escape');
}

/** Clicks the export button and reads the file that the page saves. */
export async function exported(page: Page): Promise<{ lines: Line[]; rev: string; format: string }> {
  return (await saved(page)).file as { lines: Line[]; rev: string; format: string };
}
/** The same, with the name that the page gave the file. */
export async function saved(page: Page): Promise<{ name: string; file: unknown }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export"]').click(),
  ]);
  const stream = await download.createReadStream();
  const parts: Buffer[] = [];
  for await (const part of stream) parts.push(part as Buffer);
  return { name: download.suggestedFilename(), file: JSON.parse(Buffer.concat(parts).toString('utf8')) };
}

/** The MOCK person switch, as a person uses it. */
export async function as(page: Page, name: string): Promise<void> {
  const who = page.locator('[data-part="person"]');
  await who.click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
  await expect(who).toContainText(name);
}

/** An absolute path (macOS, Linux, home, Windows) or the raw words of an error (a code, a stack line). */
const LEAKS = [
  // Any absolute path: a slash, a name, a slash again. The console's own links start with /v1/.
  /(^|[\s"'(=:])\/(?!v1\/)[\w.-]+\/[\w.-]/,
  /(^|[\s"'(=:])~\//,
  /\b[A-Za-z]:\\\\/,
  /\bE(ACCES|NOENT|PERM|ISDIR|NOTDIR|CONNREFUSED)\b/,
  /\bat \S+ \(.*:\d+:\d+\)/,
  /\b(Type|Syntax|Reference|Range)Error\b/,
];

/**
 * The AI path has no person, so it is the signed-out reader. Walks every route of the console (contract/routes.json)
 * as that reader: a GET shows no path and no raw error (the same bug 4 times: #265, #272, #276, #279), and no write
 * (a command, an approval or a read-back) is accepted. A route with an id gets an id that does not exist.
 * The POSTs that only read (a notice read, a match, an export, a compare) get a small body, and show nothing either.
 * It returns the count of the routes walked, so a test can say that the list was read.
 */
export async function walkAsReader(
  request: APIRequestContext,
  where: string,
): Promise<{ gets: number; writes: number; readPosts: number }> {
  const { routes } = JSON.parse(readFileSync('../contract/routes.json', 'utf8')) as {
    routes: { method: string; path: string; owner: string }[];
  };
  const mine = routes.filter((r) => r.owner === 'console');
  const gets = mine.filter((r) => r.method === 'GET');
  const writes = mine.filter((r) => r.method === 'POST' && /\/(commands|approvals|readbacks)\//.test(r.path));
  // The POSTs that read by design (they carry a body, so they are not a GET). Sign-in is left out on purpose: signin*.spec shows it.
  const readPosts = mine.filter(
    (r) => r.method === 'POST' && !/\/(commands|approvals|readbacks|session)\//.test(r.path),
  );
  for (const { path } of gets) {
    const answer = await request.get(`${SERVER}${path.replace(/:[a-z]+/g, 'no-such-id')}`);
    const body = await answer.text();
    expect(answer.status(), `${where}: GET ${path}`).toBeLessThan(500);
    for (const leak of LEAKS)
      expect(body, `${where}: GET ${path} shows a signed-out reader ${leak}`).not.toMatch(leak);
  }
  for (const { path } of writes) {
    const answer = await request.post(`${SERVER}${path.replace(/:[a-z]+/g, 'no-such-id')}`, {
      headers: { 'x-df-console': 'page', 'idempotency-key': randomUUID().replaceAll('-', '') },
      data: { input: {}, rev: 'x' },
    });
    expect([401, 403], `${where}: POST ${path} from a reader`).toContain(answer.status());
  }
  for (const { path } of readPosts) {
    let data = READ_POST_BODIES[path];
    expect(
      data,
      `${where}: POST ${path} is a read-only route: give it a small body in READ_POST_BODIES`,
    ).toBeDefined();
    // The export names the lines as the list shows them now ({ all, query, except, rev }): it must really export, not be refused.
    const exports = path === '/v1/audit/entries/export';
    if (exports) data = { selection: { all: true, query: {}, except: [], rev: await auditRev(request) } };
    const answer = await request.post(`${SERVER}${path}`, { headers: { 'x-df-console': 'page' }, data });
    const body = await answer.text();
    expect(answer.status(), `${where}: POST ${path}`).toBeLessThan(500);
    if (exports) {
      expect(answer.status(), `${where}: POST ${path} exports for the reader`).toBe(200);
      expect(await auditRev(request), `${where}: the export changed the log`).toBe(
        (data as { selection: { rev: string } }).selection.rev,
      );
    }
    for (const leak of LEAKS)
      expect(body, `${where}: POST ${path} shows a signed-out reader ${leak}`).not.toMatch(leak);
  }
  return { gets: gets.length, writes: writes.length, readPosts: readPosts.length };
}

/** The revision of the audit list now: it moves with every change of the log, so it proves that a read changed nothing. */
async function auditRev(request: APIRequestContext): Promise<string> {
  const answer = await request.get(`${SERVER}/v1/audit/entries?limit=1`);
  expect(answer.status(), 'GET /v1/audit/entries').toBe(200);
  return ((await answer.json()) as { rev: string }).rev;
}

/** A small body for each POST that only reads. A new one with no entry here fails the walk, so none is skipped. */
const READ_POST_BODIES: Record<string, unknown> = {
  '/v1/audit/entries/export': {}, // replaced in the walk by a selection of the whole list at its revision
  '/v1/notice/read': {
    name: 'notice.csv',
    text: 'CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,exampled,2.4.1,High,x\n',
  },
  '/v1/notice/match': {
    name: 'notice.csv',
    text: 'CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,exampled,2.4.1,High,x\n',
  },
  '/v1/notice/mail/read': { name: 'notice.eml' },
  '/v1/notice/scan': { name: 'scan.pdf', data: 'AAAA' },
  '/v1/estate/compare': { csv: 'name\nexample\n' },
  '/v1/watch/change': { server: 'sample-billing-1' }, // always refused (403): a watched server is never changed
  '/v1/notice/explain': { facts: {} }, // the AI reader: in MOCK it is refused (409) before any facts are read
};
