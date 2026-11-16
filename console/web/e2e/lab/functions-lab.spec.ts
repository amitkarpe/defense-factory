// Lambda functions on the console (Goal 41, M3 slice 3.4): the checks of the old page's
// app/e2e/functions-lab.spec.ts. The old card put Check now and Approve in one person's hands; on the console Ben (ops)
// runs the check (it only reads the lab's functions and scans their code) and asks to fix, and Mei (manager), who did
// not ask, approves it in Approvals (M5). Trivy and OSV find the old library, the date table finds the old runtime; the
// bridge moves the runtime and makes a new zip, runs the function and reads AWS back. It needs docker on this Mac and
// the two sample functions planted (lab/lab.sh functions plant), as lab/e2e.sh's step 6l sets them up.
// DF_E2E_FUNCTIONS=1 runs it; DF_E2E_LAB=1 comes from lab/e2e.sh. The console draws the proof on the fix's Audit line
// (Goal 42, M3 slice 3.6: docs/FUTURE.md row 61): one field per function (its result, its runtime state, whether it was
// scanned and run, whether OSV judged every library and how many known vulnerabilities are left) and one per library
// (was, now, what the function says, and both sources' fixed version). The old card's running rows and its library
// search are not drawn on the console yet (row 61); this spec reads the same counts, results and proof from the
// console's own card and job answers, so every check is kept.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { approveNewest, auditLine, field, LAB, note, SERVER, SHOTS, signedIn, tileValue } from './kit.ts';

const RUNNING = 'Work is running. This page follows it to its end.';
const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const STARTED = 'Approved. The work started; its page follows it.';
const WAIT = Number(process.env.DF_E2E_FN_WAIT ?? 10 * 60_000);

/** One library with a finding inside a function's code. */
interface LibFinding {
  name: string;
  installed: string;
}
/** One function of this lab, as the card shows it. */
interface FnScan {
  name: string;
  runtime: string;
  status: string;
  since?: string;
  scanned: boolean;
  libs: LibFinding[];
  osvOk: boolean;
  layers?: number;
}
/** One function that a fix would change. */
interface FixOffer {
  name: string;
  runtime: string;
  toRuntime?: string;
  libs: LibFinding[];
}
/** One library that had a finding, and what both sources say about the new code. */
interface ProofRow {
  name: string;
  was: string;
  now: string;
  inside: string;
  /** The version that Trivy fixes it in (the old proof table's "Trivy fixed in"; row 61). */
  trivy: string;
  /** The version that OSV fixes it in (the old table's second source; row 61). */
  osv: string;
  state: string;
}
interface FunctionProofItem {
  name: string;
  runtime?: { was: string; now: string; inside: string; to: string; state: string };
  osvOk: boolean;
  libs: ProofRow[];
}
interface FunctionProof {
  results: { name: string; status: string; note: string }[];
  functions: FunctionProofItem[];
  approver: string;
  approval: string;
}
/** The card's own answer: the same numbers the page draws. */
interface FunctionsCard {
  prefix: string;
  checked: boolean;
  at?: string;
  summary?: string;
  functions?: FnScan[];
  otherFunctions?: number;
  target?: string;
  offers?: FixOffer[];
  set?: string;
  fresh?: boolean;
  proof?: FunctionProof;
  job?: { id: string };
}
/** The job's own answer: the results and the proof that its line's drawer draws (row 61). */
interface FunctionJob {
  state: string;
  error?: string;
  kind?: string;
  results?: { name: string; status: string; note: string }[];
  proof?: FunctionProof;
  outcome?: string;
  ok?: boolean;
}

test.skip(
  !LAB || !process.env.DF_E2E_FUNCTIONS,
  'Set DF_E2E_LAB=1 and DF_E2E_FUNCTIONS=1 to fix the lab functions (lab/e2e.sh does).',
);

/** The card's answer as the console gives it. */
async function card(page: Page): Promise<FunctionsCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/functions`);
  if (answer.status() !== 200) throw new Error(`The console's functions answer is ${answer.status()}.`);
  return (await answer.json()) as FunctionsCard;
}

/** One job's answer, by its id, from the console's own route: the rows and the proof the page does not draw. */
async function job(page: Page, id: string): Promise<FunctionJob> {
  const answer = await page.request.get(`${SERVER}/v1/operations/functions/jobs/${id}`);
  if (answer.status() !== 200) throw new Error(`The console's functions job answer is ${answer.status()}.`);
  return (await answer.json()) as FunctionJob;
}

/** Asks for the fix as Ben, then has Mei approve it: nothing runs before a manager who did not ask decides. */
async function askAndApprove(ben: Page, mei: Page): Promise<void> {
  await ben.locator('[data-action="function-fix"]').click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await approveNewest(mei, 'Fix functions');
  await expect(note(mei, STARTED)).toBeVisible({ timeout: 60_000 });
}

/** The page follows work only from a read that sees it run: after the approval, read the card again until it does. */
async function follow(page: Page): Promise<{ running: Locator; id: string }> {
  const running = page.getByRole('alert').filter({ hasText: RUNNING });
  await expect(async () => {
    await page.goto('/functions');
    await expect(running).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 3 * 60_000, intervals: [15_000] });
  const now = await card(page);
  if (!now.job?.id) throw new Error('The page shows the fix running, but the card names no job.');
  return { running, id: now.job.id };
}

test('lab: functions. Trivy and OSV find the old library, the date table finds the old runtime; one approval fixes both; both sources agree and the function says its own versions', async ({
  browser,
}) => {
  test.setTimeout(30 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');

  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Functions page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/functions');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Functions');

  // 2. One click: the lab's own functions are read, their code is downloaded and scanned. Nothing is changed.
  await ben.locator('[data-action="function-check"]').click();
  await expect(note(ben, 'Check started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  const running = ben.getByRole('alert').filter({ hasText: RUNNING });
  await expect(running).toBeVisible({ timeout: 60_000 });
  const checking = (await card(ben)).job;
  if (!checking) throw new Error('The page shows the check running, but the card names no job.');
  await expect(running).toBeHidden({ timeout: 10 * 60_000 });
  const check = await job(ben, checking.id);
  expect(check.kind).toBe('check');
  expect(check.state).toBe('done');
  expect(check.error).toBeUndefined();

  // 3. Two functions. The old library is found by Trivy and OSV; the old runtime is past support; other functions are
  //    counted, never touched. (The old card's function-item data-scanned, data-libs and data-status, its
  //    function-lib row and its summary.)
  const read = await card(ben);
  expect(read.functions).toHaveLength(2);
  const lib = read.functions!.find((f) => f.name.endsWith('-fn-old-library'))!;
  const rt = read.functions!.find((f) => f.name.endsWith('-fn-old-runtime'))!;
  expect(lib).toBeTruthy();
  expect(rt).toBeTruthy();
  expect(lib.scanned).toBe(true);
  expect(lib.libs).toHaveLength(1);
  expect(lib.libs[0].name).toBe('urllib3');
  expect(rt.status).toBe('deprecated');
  expect(read.summary).toContain('other functions are not touched here');
  const list = ben.getByRole('region', { name: 'Functions' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').filter({ hasText: '-fn-old-library' })).toContainText(
    '1 vulnerable library',
  );
  await expect(list.getByRole('listitem').filter({ hasText: '-fn-old-runtime' })).toContainText(
    'Old runtime',
  );
  await expect(ben.getByRole('main')).toContainText('other functions are not touched here');
  await expect(tileValue(ben, 'Functions')).toHaveText('2');
  await expect(tileValue(ben, 'Old runtime')).toHaveText('1');
  await ben.screenshot({ path: `${SHOTS}/c-f1-found.png`, fullPage: true });

  // 4. One offer for both. Ben asks; Mei approves; then AWS is read back, the function runs, and the new code is
  //    scanned and checked with OSV.
  const offers = read.offers ?? [];
  expect(offers).toHaveLength(2);
  expect(offers.find((o) => o.name === rt.name)?.toRuntime).toBe(read.target);
  await expect(ben.locator('[data-action="function-fix"]')).toContainText('fix 2 functions');
  await askAndApprove(ben, mei);

  // 5. The fix runs one function at a time. The page follows the job to its end (the old card's function-running and
  //    function-done; their rows are in the job's own answer).
  const work = await follow(ben);
  const during = await job(ben, work.id);
  expect(during.kind).toBe('fix');
  await expect(work.running).toBeHidden({ timeout: WAIT });
  await expect(async () => {
    expect((await job(ben, work.id)).state).toBe('done');
  }).toPass({ timeout: WAIT, intervals: [10_000] });
  const done = await job(ben, work.id);
  expect(done.ok).toBe(true);
  expect(done.results).toHaveLength(2);
  for (const row of done.results!) expect(row.status).toBe('done');
  await expect(ben.locator('[data-action="function-fix"]')).toHaveCount(0);
  // Both functions are clean now: no old runtime, no vulnerable library (the old card's summary and its rows).
  await expect(tileValue(ben, 'Old runtime')).toHaveText('0', { timeout: 60_000 });
  await expect(tileValue(ben, 'Vulnerable libraries')).toHaveText('0');
  await ben.screenshot({ path: `${SHOTS}/c-f2-fixed.png`, fullPage: true });

  // 6. The proof: the runtime is fixed (AWS and the function agree), and the library is at or above the fixed version
  //    in both sources. (The old card's proof panel; row 61 draws it on the fix's Audit line.)
  const proof = done.proof!;
  expect(proof).toBeTruthy();
  expect(proof.approver).toContain('TEST approval by agent'); // a test approval is never a human one (POLICY.md)
  const fixedRuntime = proof.functions.find((f) => f.name === rt.name);
  expect(fixedRuntime?.runtime?.state).toBe('fixed');
  const rows = proof.functions.flatMap((f) => f.libs);
  expect(rows).toHaveLength(1); // the old proof row: the one library with a finding
  expect(rows[0].name).toBe('urllib3');
  expect(rows[0].state).toBe('fixed');
  expect(rows[0].now).toBeTruthy(); // "Now": the new code's version of that library
  await ben.screenshot({ path: `${SHOTS}/c-f3-proof.png`, fullPage: true });

  // 7. The proof where the console shows it: the fix's Audit line and its detail drawer (the old page's
  //    "λ Function fixes approved"; Goal 42, M3 slice 3.6: docs/FUTURE.md row 61). One field per function with its
  //    result, its runtime state, the scan and the run, whether OSV judged every library and how many known
  //    vulnerabilities are left (the old card's proof runtime and its counts), then one field per library with what it
  //    was, what it is now, what the function says and the version that Trivy and OSV fix it in (the old table).
  const line = await auditLine(mei, /Fix 2 functions of this lab/);
  await expect(line).toContainText('proven fixed');
  await line.getByRole('button').first().click();
  const drawer = mei.getByRole('dialog');
  const fixedLib = proof.functions.find((f) => f.name === lib.name)!;
  await expect(field(drawer, `Function ${rt.name}`)).toContainText('the runtime is fixed');
  await expect(field(drawer, `Function ${lib.name}`)).toContainText(
    `libraries judged: ${fixedLib.osvOk ? 'Yes' : 'No'}`,
  );
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(rows.length);
  for (const [i, r] of rows.entries())
    await expect(field(drawer, `Library ${i + 1}`)).toHaveText(
      `${r.name}: was ${r.was || 'none'}, now ${r.now || 'none'}, the function says ${r.inside || 'none'}; ` +
        `Trivy fixed in ${r.trivy || 'none'}, OSV fixed in ${r.osv || 'none'}; ${r.state}.`,
    );
  await expect(field(drawer, 'Approved by')).toContainText('TEST approval by agent');
  await expect(field(drawer, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await mei.screenshot({ path: `${SHOTS}/c-f4-audit.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // 8. After a reload, from the log on disk: the last proof is still the card's, and the Audit has the line with the
  //    same library rows in its drawer (Goal 42, M3 slice 3.6: row 61).
  await ben.goto('/functions');
  expect((await card(ben)).proof!.functions.flatMap((f) => f.libs)).toHaveLength(1);
  await ben.goto('/audit');
  const afterReload = ben
    .getByRole('row')
    .filter({ hasText: /Fix 2 functions of this lab/ })
    .first();
  await expect(afterReload).toBeVisible({ timeout: 60_000 });
  // The same library rows, from the log on disk (the old spec's proof-row count after a reload; row 61).
  await afterReload.getByRole('button').first().click();
  await expect(ben.getByRole('dialog').locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(rows.length);
});
