// Rule checks on the console (Goal 41, M3 slice 3.1): the checks of the old page's app/e2e/rules.spec.ts.
// Ben (ops) runs the check (a read-only command) and ticks the fixes to ask for, as the old card's tick boxes did (Goal
// 42, slice 4.1, row 41); Mei (manager), who did not ask, approves them in Approvals; Prowler reads the account and then
// checks the same rules again. It needs Prowler on this Mac and one rule fault on the lab's own security group
// (lab/lab.sh rule-fault open), as lab/e2e.sh's step 6r sets it up. DF_E2E_RULES=1 runs it; DF_E2E_LAB=1 comes from
// lab/e2e.sh. Its proof rows are in the Audit drawer (row 57).
import { expect, test, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  field,
  LAB,
  note,
  SERVER,
  server,
  SHOTS,
  signedIn,
  STACK,
  tile,
  tileValue,
} from './kit.ts';

const RUNNING = 'Work is running. This page follows it to its end.';

interface RulesCard {
  counts?: { fail: number; fixable: number };
  offers?: { fix: string; ticked: boolean; targets: string[] }[];
}

test.skip(
  !LAB || !process.env.DF_E2E_RULES,
  'Set DF_E2E_LAB=1 and DF_E2E_RULES=1 to check rules in the lab (lab/e2e.sh does).',
);

/** The card's answer as the console gives it: the counts and the targets of each fix, as the page names them. */
async function card(page: Page): Promise<RulesCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/rules`);
  if (answer.status() !== 200) throw new Error(`The console's rules answer is ${answer.status()}.`);
  return (await answer.json()) as RulesCard;
}
const offer = (c: RulesCard, fix: string) => c.offers?.find((o) => o.fix === fix);

test('lab: rule checks. Prowler reads the account; the fixed fixes on our own resources after one approval; Prowler agrees; proof and audit', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Rules page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/rules');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Rules');
  // No rule check yet (the old card's rule-summary words), so one is due now (its rule-due data-overdue), and there is
  // nothing to approve (its rule-approve count of 0).
  await expect(ben.getByRole('main')).toContainText('No rule check yet.', { timeout: 60_000 });
  await expect(tileValue(ben, 'Next check')).toHaveText('Now');
  await expect(tile(ben, 'Next check')).toContainText('No check yet');
  await expect(ben.locator('[data-action="rule-fix"]')).toHaveCount(0);

  // 2. One click: Prowler reads the whole lab account. Nothing is changed. (The old card's rule-running data-kind=check,
  //    then rule-done data-ok=true: on the console the page follows the job to its end and then reads the card again.)
  await ben.locator('[data-action="rule-check"]').click();
  await expect(note(ben, 'Check started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeVisible({ timeout: 60_000 });
  await ben.screenshot({ path: `${SHOTS}/c-r1-checking.png`, fullPage: true });
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeHidden({ timeout: 20 * 60_000 });

  const checked = await card(ben);
  const fail = Number(await tileValue(ben, 'Failed findings').innerText());
  expect(checked.counts?.fail).toBe(fail);
  expect(fail).toBeGreaterThan(50); // the account has many failed rules; most are not ours
  const fixable = Number(
    (/(\d+) can be fixed here/.exec(await tile(ben, "This project's").innerText()) ?? [])[1] ?? -1,
  );
  expect(fixable).toBe(checked.counts?.fixable);
  expect(fixable).toBeGreaterThanOrEqual(4);

  // 3. This project's resources: three fixes on offer. The page names the resources, and the card counts them: the
  //    open inbound rule on 1 resource (the old card's data-targets "1"), the stack on its stack, detailed monitoring
  //    on 2 servers ("2"). The one that costs money is on offer but not ticked first (row 41).
  const offers = ben.getByRole('region', { name: 'Fixes on offer' });
  const inbound = offers.getByRole('listitem').filter({ hasText: 'open to the whole internet' });
  const stack = offers.getByRole('listitem').filter({ hasText: 'termination protection' });
  const monitor = offers.getByRole('listitem').filter({ hasText: 'detailed monitoring' });
  await expect(inbound).toContainText(`${STACK}-no-inbound`);
  await expect(stack).toContainText(STACK);
  await expect(monitor).toContainText(server('a'));
  await expect(monitor).toContainText(server('b'));
  expect(offer(checked, 'close-inbound')?.targets).toHaveLength(1);
  expect(offer(checked, 'protect-stack')?.targets.length ?? 0).toBeGreaterThan(0);
  expect(offer(checked, 'monitor-server')?.targets).toHaveLength(2);
  // The old card's tick boxes are on the console now (row 41): the two that need no extra money are ticked first. One
  // count: the changes on the named resources (a fix on 2 servers is 2 fixes), as the old card's button had it. A
  // leftover sample bucket of an earlier run would add its own ticked fixes: this says so, instead of a count that
  // quietly grows.
  const ticked = (checked.offers ?? []).filter((o) => o.ticked);
  expect(ticked.map((o) => o.fix)).toEqual(['close-inbound', 'protect-stack']);
  await expect(inbound.getByRole('checkbox')).toBeChecked();
  await expect(stack.getByRole('checkbox')).toBeChecked();
  await expect(monitor.getByRole('checkbox')).not.toBeChecked();
  const two = ticked.reduce((n, o) => n + o.targets.length, 0);
  await expect(ben.locator('[data-action="rule-fix"]')).toContainText(
    `Ask to fix ${two} ${two === 1 ? 'finding' : 'findings'}`,
  );
  // The third fix is ticked here: it costs about USD 2 a month (the old card kept it unticked), and its two servers
  // join the ask.
  await monitor.getByRole('checkbox').check();
  const changes = two + (offer(checked, 'monitor-server')?.targets.length ?? 0);
  await expect(ben.locator('[data-action="rule-fix"]')).toContainText(
    `Ask to fix ${changes} ${changes === 1 ? 'finding' : 'findings'}`,
  );
  // The rest of the account is report only: rule names and counts, and no button. (The old card hid it behind a
  // toggle; the console always shows it: a click less, the same check.)
  const rest = ben.getByRole('region', { name: 'The rest of the account' });
  expect(await rest.getByRole('listitem').count()).toBeGreaterThan(10);
  await expect(rest.getByRole('button')).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-r2-findings.png`, fullPage: true });

  // 4. Ask the three, then one approval by a manager who did not ask. One change at a time; then Prowler checks again.
  await ben.locator('[data-action="rule-fix"]').click();
  await expect(note(ben, 'Asked. A manager who did not ask decides, in Approvals.')).toBeVisible({
    timeout: 30_000,
  });
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Fix rule findings');
  await expect(note(mei, 'Approved. The work started; its page follows it.')).toBeVisible({
    timeout: 60_000,
  });
  await ben.goto('/rules');
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeVisible({ timeout: 60_000 });
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeHidden({ timeout: 15 * 60_000 });

  // The three fixes that were asked are gone, and Prowler's second look made them pass. Nothing is left to approve,
  // because no asked fix remains, and no fix is left to tick.
  await expect(offers).not.toContainText('open to the whole internet');
  await expect(offers).not.toContainText('termination protection');
  await expect(offers).not.toContainText('detailed monitoring');
  await expect(ben.locator('[data-action="rule-fix"]')).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-r3-fixed.png`, fullPage: true });

  // 5. The proof, on the fix's Audit line: how many changes were made, that Prowler checked again, the test approval,
  //    and one row for each finding with PASS or FAIL before and after (row 57).
  const fixes = `${changes} ${changes === 1 ? 'fix' : 'fixes'} on`;
  const fixLine = await auditLine(mei, /Rule fixes on this project's resources/);
  await expect(fixLine).toContainText(new RegExp(`${fixes} \\d+ resource?s? made\\. Prowler checked again:`));
  // All three fixes are named on the line, the ticked detailed monitoring too.
  await expect(fixLine).toContainText('turn on detailed monitoring');
  await expect(fixLine).toContainText('open to the whole internet');
  await expect(fixLine).toContainText('turn on termination protection');
  await fixLine.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(proof).toContainText(fixes);
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  // One field for each finding of the proof. "Picked" counts findings, not fixes: one open security group rule fails two
  // Prowler rules, so it is two findings and one fix (run 7, 6r: 5 findings picked for 4 fixes).
  const findings = proof.locator('dt', { hasText: /^Finding \d+$/ });
  expect(await findings.count()).toBeGreaterThanOrEqual(changes);
  const picked = proof.locator('dd', { hasText: /Picked for a fix\.$/ });
  const pickedCount = await picked.count();
  expect(pickedCount).toBeGreaterThanOrEqual(changes);
  await expect(field(proof, 'Picked')).toHaveText(
    new RegExp(`^${pickedCount} of \\d+ findings? picked for a fix$`),
  );
  // No picked row still fails, and the open ingress rule on 3389 is one of them, PASS after the fix.
  for (const one of await picked.all()) await expect(one).not.toHaveText(/FAIL after\. Picked/);
  await expect(
    proof.locator('dd', { hasText: 'ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389' }),
  ).toHaveText(/^.*: FAIL before, PASS after\. Picked for a fix\.$/);
  await mei.screenshot({ path: `${SHOTS}/c-r4-proof.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(proof).toBeHidden();

  // 6. After a reload, from the log on disk: the check line and the fix line (the old page's "📏 Rule check" and
  //    "🔧 Rule fixes approved"), with the same proof. This fix's line is the last proof, and its rows stay.
  const checkLine = await auditLine(mei, /Rule check of the lab account/);
  await expect(checkLine).toBeVisible();
  const again = await auditLine(mei, /Rule fixes on this project's resources/);
  await again.getByRole('button').first().click();
  const lastProof = mei.getByRole('dialog');
  await expect(lastProof).toContainText(fixes);
  await expect(lastProof.locator('dd', { hasText: /Picked for a fix\.$/ })).toHaveCount(pickedCount);
  await mei.keyboard.press('Escape');

  // 7. The rhythm on the card: the next check is due in 7 days, and the last one is named. The old card's own "last
  //    proof" button has no console home: the last proof opens from its fix's Audit line, as step 6 does.
  await ben.goto('/rules');
  await expect(tileValue(ben, 'Next check')).toHaveText(/^In \d+ days?$/, { timeout: 60_000 });
  await expect(tile(ben, 'Next check')).toContainText('Last check');
});
