// The lab kit of the console's real-lab tests (Goal 41, M2): the steps every lab spec shares. lab/e2e.sh starts the
// bridge (test approvals, its own log), a fake Cognito, the console server in LIVE and the console page, and writes
// the run's test people (names, roles, e-mails and test passwords) to DF_E2E_PEOPLE, in the run's evidence folder.
// Ben (ops) asks; Mei (manager) decides; Dev (manager) gives a critical fix's second approval. (The hand trial's people: lab/tools/test-people.ts --trial.) The bridge still
// records "TEST approval by agent": a test approval is never counted as a human one (POLICY.md).
import { readFileSync } from 'node:fs';
import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { labFor, serverName, type LabTable, type ServerLetter } from '../../../../app/src/core/labname.ts';

export const LAB = !!process.env.DF_E2E_LAB;
export const SHOTS = process.env.DF_E2E_SHOTS ?? '../../.e2e-results/lab';
export const SCENARIOS = '../../lab/scenarios';
/** A path that lab/e2e.sh names from app/ (for example ../lab/scenarios/agency-notice.pdf), from console/web. */
export const fromLab = (path: string): string => path.replace(/^\.\.\/lab\//, '../../lab/');
/** The lab's page port (DF_CONSOLE_PORT, lab/e2e.sh): the port the page serves, and the one a lab row names. */
export const PAGE_PORT = Number(process.env.DF_CONSOLE_PORT ?? '4400');
/** The console server: the page port + 8 (lab/labs.json), or DF_CONSOLE_SERVER_PORT. The page port serves only the page. */
export const SERVER = `http://127.0.0.1:${process.env.DF_CONSOLE_SERVER_PORT ?? PAGE_PORT + 8}`;
/** The console page as "localhost": a passkey is tied to that name, so a sign-in spec opens the page there. */
export const LOCAL = `http://localhost:${PAGE_PORT}`;
/** The console server as "localhost": a request from a page opened at LOCAL carries that page's session cookie. */
export const SERVER_LOCAL = `http://localhost:${process.env.DF_CONSOLE_SERVER_PORT ?? PAGE_PORT + 8}`;
/** This lab's stack and its servers (Goal 19): a card's rows and offers name them, as the old page's did. lab/e2e.sh
 * exports the same names; a person who runs one spec by hand gets them from lab/labs.json and DF_LAB_NAME. */
const lab = labFor(
  JSON.parse(readFileSync(new URL('../../../../lab/labs.json', import.meta.url), 'utf8')) as LabTable,
  process.env,
);
export const STACK = lab.stack;
export const server = (letter: ServerLetter): string => serverName(lab, letter);
/** One number tile of an Operations page, by its label (the card's own facts, M4). */
export const tile = (page: Page, label: string): Locator => page.locator(`[data-fact="${label}"]`);
/** The number (or the word) a tile shows, without its label and its note. */
export const tileValue = (page: Page, label: string): Locator => tile(page, label).locator('.tabular');

export interface TestPerson {
  name: string;
  role: string;
  email: string;
  password: string;
}
const people = (): TestPerson[] =>
  (JSON.parse(readFileSync(process.env.DF_E2E_PEOPLE ?? '', 'utf8')) as { people: TestPerson[] }).people;
/** A name in the run's test people: Ben Tan, Mei Lin or Dev Kumar in a lab run; Amit, Kishore and the others in the hand trial (lab/try-proof.sh). */
export type Who = string;

/** One of the run's test people, with the test password the fake Cognito knows (DF_E2E_PEOPLE). */
export function testPerson(who: Who): TestPerson {
  const p = people().find((x) => x.name === who);
  if (!p) throw new Error(`${who} is not in the run's test people (DF_E2E_PEOPLE).`);
  return p;
}

/** A new browser window, signed in as one of the run's test people. */
export async function signedIn(browser: Browser, who: Who): Promise<Page> {
  const p = testPerson(who);
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('E-mail').fill(p.email);
  await drawer.getByLabel('Password').fill(p.password);
  await drawer.getByRole('button', { name: 'Sign in' }).click();
  // Signed in: the person's name is in the frame, in place of the Sign in button.
  await expect(page.getByRole('button', { name: new RegExp(who) })).toBeVisible({ timeout: 30_000 });
  return page;
}

/** Reads one notice file in the drawer, as a person who chooses it: a PDF through the scan on the bridge's Mac,
 * any other file as its text. Returns the drawer, with the reader's answer in it. */
export async function readNotice(page: Page, file: string) {
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  if (/\.pdf$/i.test(file)) {
    await drawer.getByLabel("Or read a scanned PDF (on the bridge's Mac)").setInputFiles(file);
    // A scan is one more chosen file (Goal 42, M1 slice 1.2): wait for its reading note, not for the notice text.
    await expect(drawer.getByRole('list', { name: 'How the files were read' })).toContainText(
      /is a scan\. Its text was read on the bridge/,
      { timeout: 120_000 },
    );
  } else await drawer.getByLabel('The notice').fill(readFileSync(file, 'utf8'));
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  // The answer, or the bridge's refusal in its own words: a refusal ends the test at once, with those words.
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const refused = drawer.getByRole('alert');
  await expect(found.or(refused).first()).toBeVisible({ timeout: 180_000 });
  if (await refused.count()) throw new Error(`The notice was not read: ${await refused.first().innerText()}`);
  return drawer;
}

/** The value of one field (a label and its value), inside a drawer or a region. */
export const field = (scope: Locator, label: string): Locator =>
  scope
    .locator('dt', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
    .locator('xpath=following-sibling::dd[1]');

/** Records the notice that the drawer read, and asks to fix every group it found. */
export async function askToFix(page: Page): Promise<void> {
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  await drawer.getByRole('button', { name: /^Ask to fix / }).click();
  await expect(note(page, /^Asked\./)).toBeVisible({ timeout: 30_000 });
}

/** A note of the page (the line that says what happened), by its words. */
export const note = (page: Page, text: string | RegExp): Locator =>
  page.locator('[data-tone]', { hasText: text });

/** A manager approves the newest request in Approvals (one they did not ask for). */
export async function approveNewest(page: Page, what: string | RegExp = 'Fix a notice'): Promise<void> {
  await page.goto('/approvals');
  const first = page.locator('[role="row"][data-index="0"]');
  await expect(first).toContainText(what, { timeout: 30_000 });
  await first.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
}

/** The log ids of the Audit lines whose text matches now. A step that waits for the line of a fix it is about to start
 * takes these first, so an older line of an earlier fix (the same words) is not taken for the new one. */
export async function auditIds(page: Page, text: string | RegExp): Promise<string[]> {
  await page.goto('/audit');
  await expect(page.locator('[data-part="total"]')).toHaveText(/^[\d,]+ lines?$/, { timeout: 30_000 });
  const rows = page.getByRole('row').filter({ hasText: text });
  const ids: string[] = [];
  for (let i = 0, n = await rows.count(); i < n; i++) {
    const id = await rows.nth(i).getAttribute('data-row');
    if (id) ids.push(id);
  }
  return ids;
}

/** The Audit page's newest line whose text matches: waits until the bridge wrote it (the log is read again). With
 * `known` (from auditIds, taken before the fix started) only a line that is not in it counts. */
export async function auditLine(
  page: Page,
  text: string | RegExp,
  timeout = 35 * 60_000,
  known: string[] = [],
) {
  const matching = page.getByRole('row').filter({ hasText: text });
  let found = matching.first();
  await expect(async () => {
    await page.goto('/audit');
    // The list fills after the page loads: count the rows only once it has (a count right after goto is always 0).
    await expect(page.locator('[data-part="total"]')).toHaveText(/^[\d,]+ lines?$/, { timeout: 30_000 });
    await matching
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => undefined);
    for (let i = 0, n = await matching.count(); i < n; i++) {
      const id = await matching.nth(i).getAttribute('data-row');
      if (!known.length || (id && !known.includes(id))) {
        found = id ? page.locator(`[role="row"][data-row="${id}"]`) : matching.nth(i);
        await expect(found).toBeVisible({ timeout: 5_000 });
        return;
      }
    }
    throw new Error('No new line of the log matches yet.');
  }).toPass({ timeout, intervals: [15_000] });
  return found;
}

/** How many commands the bridge has sent to servers since it started, as the console's lab panel reads it. Every
 * command goes through one function in the bridge, so an unchanged count proves that a click sent nothing. */
export async function commandsSent(page: Page): Promise<number> {
  const answer = await page.request.get(`${SERVER}/v1/overview/lab`);
  if (answer.status() !== 200) throw new Error(`The console's lab answer is ${answer.status()}.`);
  const lab = (await answer.json()) as { health?: { commandsSent?: number } | null };
  if (typeof lab.health?.commandsSent !== 'number')
    throw new Error('The bridge did not answer the console: there is no command count.');
  return lab.health.commandsSent;
}

/** The number of lines of one kind in the log, as the console's own list counts them (the old page counted them on
 * its Audit tab). */
export async function linesOf(page: Page, kind: string): Promise<number> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?kind=${kind}&limit=200`);
  if (answer.status() !== 200) throw new Error(`The log's ${kind} lines: ${answer.status()}.`);
  return ((await answer.json()) as { total: number }).total;
}
