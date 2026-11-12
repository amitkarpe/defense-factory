import { expect, test } from "@playwright/test";
import { STACK } from "./lab-names.ts";
import { writeFileSync } from "node:fs";
import { savePdf } from "./helpers.ts";

// Rule checks in the lab (Goal 9). Runs only when asked: DF_E2E_RULES=1, with the bridge and two lab servers up, Prowler on this Mac,
// and one rule fault on the lab's own security group (lab/lab.sh rule-fault open). The Approve is pressed by an agent: a TEST approval.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.skip(!process.env.DF_E2E_RULES, "lab only: set DF_E2E_RULES=1");

test("lab: rule checks. Prowler reads the account; three fixed fixes on our own resources after one Approve; Prowler agrees; proof and audit", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("rules");
  await expect(card.getByTestId("rule-summary")).toHaveText("No rule check yet.", { timeout: 60_000 });
  await expect(card.getByTestId("rule-due")).toHaveAttribute("data-overdue", "true"); // no check yet: one is due now
  await expect(card.getByTestId("rule-approve")).toHaveCount(0);

  // 1. One click: Prowler reads the whole lab account. Nothing is changed.
  await card.getByTestId("rule-check").click();
  await expect(card.getByTestId("rule-running")).toHaveAttribute("data-kind", "check");
  await page.screenshot({ path: `${shots}/r1-checking.png`, fullPage: true });
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-ok", "true", { timeout: 20 * 60_000 });
  const summary = card.getByTestId("rule-summary");
  await expect(summary).toHaveAttribute("data-fail", /^[1-9]\d*$/, { timeout: 60_000 }); // the card reads the new check
  expect(Number(await summary.getAttribute("data-fail"))).toBeGreaterThan(50); // the account has many failed rules; most are not ours
  expect(Number(await summary.getAttribute("data-fixable"))).toBeGreaterThanOrEqual(4);

  // 2. This project's resources: three fixes on offer. The open inbound rule and the stack are ticked; the one that costs money is not.
  const inbound = card.getByTestId("rule-offer-close-inbound"), stack = card.getByTestId("rule-offer-protect-stack"), monitor = card.getByTestId("rule-offer-monitor-server");
  await expect(inbound).toContainText(`${STACK}-no-inbound`);
  await expect(inbound).toHaveAttribute("data-targets", "1");
  await expect(stack).toContainText(STACK);
  await expect(monitor).toHaveAttribute("data-targets", "2");
  await expect(inbound.getByRole("checkbox")).toHaveAttribute("aria-checked", "true");
  await expect(stack.getByRole("checkbox")).toHaveAttribute("aria-checked", "true");
  await expect(monitor.getByRole("checkbox")).toHaveAttribute("aria-checked", "false");
  // One count: the changes on the named resources (a fix on 2 servers is 2 fixes), the same on the button, the Audit line and the proof.
  const changes = Number(await inbound.getAttribute("data-targets")) + Number(await stack.getAttribute("data-targets"));
  await expect(card.getByTestId("rule-approve")).toContainText(`Approve: ${changes} fix`);
  // The rest of the account is report only: rule names and counts, and no button.
  await card.getByTestId("rule-rest-toggle").click();
  expect(await card.getByTestId("rule-rest").locator("li").count()).toBeGreaterThan(10);
  await expect(card.getByTestId("rule-rest").getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/r2-findings.png`, fullPage: true });
  await card.getByTestId("rule-rest-toggle").click();

  // 3. Tick the third fix too, then Approve. One change at a time; then Prowler checks again.
  await monitor.getByRole("checkbox").click();
  await expect(card.getByTestId("rule-approve")).toContainText(`Approve: ${changes + 2} fixes`);
  const stacks = Number(await stack.getAttribute("data-targets"));
  await card.getByTestId("rule-approve").click();
  await expect(card.getByTestId("rule-running")).toHaveAttribute("data-kind", "fix");
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-kind", "fix", { timeout: 10 * 60_000 });
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-ok", "true");
  await expect(card.getByTestId("rule-done")).toContainText(new RegExp(`${3 + stacks} fixes on \\d+ resources made\\. Prowler checked again:`));
  for (const fix of ["close-inbound", "protect-stack", "monitor-server"]) {
    for (const row of await card.getByTestId(`rule-result-${fix}`).all()) await expect(row).toHaveAttribute("data-status", "fixed");
  }
  await expect(card.getByTestId("rule-result-close-inbound")).toContainText("1 inbound rule removed");
  // Nothing is left to fix here; the card shows the new state without another full check.
  await expect(card.getByTestId("rule-summary")).toHaveAttribute("data-fixable", "0");
  for (const fix of ["close-inbound", "protect-stack", "monitor-server"]) await expect(card.getByTestId(`rule-offer-${fix}`)).toHaveCount(0);
  await expect(card.getByTestId("rule-approve")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/r3-fixed.png`, fullPage: true });

  // 4. The proof: each change, and what Prowler said before and after.
  await card.getByTestId("rule-proof-open").click();
  const proof = page.getByTestId("rule-proof");
  await expect(proof.getByTestId("rule-proof-outcome")).toContainText(`${3 + stacks} fixes on`);
  await expect(proof.getByTestId("rule-proof-approver")).toHaveText("TEST approval by agent");
  await expect(proof).toContainText("Not a human approval");
  const picked = proof.locator('[data-testid="rule-proof-row"][data-picked="true"]');
  expect(await picked.count()).toBeGreaterThanOrEqual(4);
  for (const row of await picked.all()) await expect(row).not.toHaveAttribute("data-after", "FAIL");
  await expect(proof.locator('[data-testid="rule-proof-row"][data-rule="ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389"]')).toHaveAttribute("data-after", "PASS");
  writeFileSync(`${shots}/rules-page.json`, JSON.stringify({ stacks, changes: 3 + stacks }));
  await page.screenshot({ path: `${shots}/r4-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/rules-proof.pdf`);

  // 5. After a reload, from the log on disk: the Audit lines and the same proof; the rhythm on the card.
  await page.reload();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("📏 Rule check").first()).toBeVisible();
  await expect(page.getByText("🔧 Rule fixes approved").first()).toBeVisible();
  await page.screenshot({ path: `${shots}/r5-audit.png`, fullPage: true });
  await page.getByTestId("rule-proof-from-audit").first().click();
  await expect(page.getByTestId("rule-proof-outcome")).toContainText(`${3 + stacks} fixes on`);
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(card.getByTestId("rule-due")).toHaveAttribute("data-overdue", "false", { timeout: 60_000 }); // the next check is due in 7 days
  await expect(card.getByTestId("rule-last")).not.toHaveText("None yet");
  await expect(card.getByTestId("rule-last-proof")).toBeVisible();
});
