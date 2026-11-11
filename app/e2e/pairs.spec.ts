import { expect, test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { drop } from "./helpers.ts";

// Goal 5, the memory: the ten sample pairs (lab/scenarios/memory/pairs.json). The later notice (B) of each
// pair is dropped; the page must recognise a repeat and must keep a look-alike apart. It approves and confirms nothing.
// Run it after the earlier notices (A) got their answer in the same log:
//   e2e/outcomes.spec.ts   the hosted and the not-ours notice are confirmed; the GitLab notice is seen
//   e2e/lab.spec.ts        the PDF notice is fixed (DF_E2E_FILE=../lab/scenarios/agency-notice.pdf)
//   DF_E2E_LAB=1 DF_E2E_PAIRS=all npx playwright test e2e/pairs.spec.ts
// DF_E2E_PAIRS picks the pairs: "all", or numbers such as "4,6,8" (those three need no lab server).
// The result of every pair goes to DF_E2E_SHOTS/pairs-result.json: the measured rate after Goal 5.
const dir = "../lab/scenarios";
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";
const wanted = process.env.DF_E2E_PAIRS ?? "";
const { pairs } = JSON.parse(readFileSync(`${dir}/memory/pairs.json`, "utf8")) as { pairs: { id: number; b: string; kind: "same" | "look-alike"; right: string }[] };
const chosen = pairs.filter((p) => wanted === "all" || wanted.split(",").includes(String(p.id)));

test.skip(!process.env.DF_E2E_LAB || !wanted, "Set DF_E2E_LAB=1 and DF_E2E_PAIRS=all (or pair numbers) to run against the lab.");

/** What the page must show for the later notice of each pair. Returns true when the page took it for a repeat. */
const checks: Record<number, (page: Page) => Promise<void>> = {
  // Repeats of the fixed PDF notice: other words, another format, and a reminder with no CVE number.
  1: async (page) => { await handled(page); },
  2: async (page) => { await handled(page); await expect(page.getByTestId("agent-note")).toHaveCount(0); },
  3: async (page) => { await sameAs(page, "agency-notice.pdf"); await handled(page); },
  // Repeats of the no-action notices: a person confirmed them once. No second confirm.
  4: async (page) => { await nothingNew(page); await expect(page.getByTestId("hosted").getByTestId("confirmed-before")).toContainText("hosted-product-notice.txt"); await noConfirm(page); },
  5: async (page) => { await nothingNew(page); await expect(page.getByTestId("not-ours").getByTestId("confirmed-before").first()).toBeVisible();
    for (const cve of ["CVE-2023-20198", "CVE-2023-4966", "CVE-2024-38063"]) await expect(page.getByTestId("not-ours")).toContainText(cve); await noConfirm(page); },
  // A chaser for something a person has: seen before, still open.
  6: async (page) => { await expect(page.getByTestId("review")).toHaveText(/^🙋 [0-9]+ items? needs? a person$/); await expect(page.getByTestId("seen-before")).toContainText("self-managed-notice.txt"); },
  7: async (page) => { await sameAs(page, "hosted-product-notice.txt"); await nothingNew(page); await expect(page.getByTestId("confirmed-before")).toHaveCount(1); await noConfirm(page); },
  // Look-alikes: never taken for the earlier notice.
  8: async (page) => { await expect(page.getByTestId("review")).toHaveText("☁️ Hosted. No action needed"); await expect(page.getByTestId("confirmed-before")).toHaveCount(0);
    await expect(page.getByTestId("hosted")).toContainText("CVE-2023-22518"); await expect(page.getByRole("button", { name: "Confirm: no action" })).toBeVisible(); },
  9: async (page) => { await expect(page.getByTestId("review")).toHaveText(/^🙋 [0-9]+ items? needs? a person$/); await expect(page.getByTestId("same-as")).toHaveCount(0);
    await expect(page.getByTestId("unread")).toContainText("A person reads it"); await expect(page.getByTestId("handled")).toHaveCount(0); },
  // The servers have the version, but only the notice says it is fixed and the scanner is silent: one source, a person checks (Issue #99).
  10: async (page) => { await expect(page.getByTestId("review")).toHaveText(/^🙋 [0-9]+ items? needs? a person$/); await expect(page.getByTestId("handled")).toHaveCount(0);
    await expect(page.getByTestId("safe")).toHaveCount(0); await expect(page.getByTestId("person-source")).toContainText("One source only"); await expect(page.getByTestId("person-source")).toContainText("CVE-2022-3602"); },
};
const nothingNew = (page: Page) => expect(page.getByTestId("review")).toHaveText("♻️ Already handled. Nothing new to do");
const handled = async (page: Page) => { await nothingNew(page); await expect(page.getByTestId("handled")).toContainText("handled on"); await expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0); };
const noConfirm = (page: Page) => expect(page.getByRole("button", { name: /^Confirm:/ })).toHaveCount(0);
const sameAs = (page: Page, file: string) => expect(page.getByTestId("same-as")).toContainText(file);

test("lab: the ten sample pairs. A repeat is recognised; a look-alike is a notice of its own", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  const result: { id: number; kind: string; right: string; ok: boolean; page: string }[] = [];
  for (const p of chosen) {
    await drop(page, `${dir}/${p.b}`);
    await expect(page.getByTestId("review")).toBeVisible({ timeout: 120_000 });
    const title = (await page.getByTestId("review").textContent()) ?? "";
    let ok = true;
    try { await checks[p.id](page); } catch (e) { ok = false; console.log(`pair ${p.id}: ${(e as Error).message.split("\n")[0]}`); }
    result.push({ id: p.id, kind: p.kind, right: p.right, ok, page: title });
    await page.screenshot({ path: `${shots}/p${String(p.id).padStart(2, "0")}-${p.kind}.png`, fullPage: true });
    await page.getByRole("button", { name: "Other files" }).click();
  }
  const same = result.filter((r) => r.kind === "same"), alike = result.filter((r) => r.kind === "look-alike");
  const summary = { repeatsRecognised: `${same.filter((r) => r.ok).length} of ${same.length}`, lookAlikesKeptApart: `${alike.filter((r) => r.ok).length} of ${alike.length}` };
  writeFileSync(`${shots}/pairs-result.json`, JSON.stringify({ summary, result }, null, 1));
  console.log(`pairs: repeats recognised ${summary.repeatsRecognised}; look-alikes kept apart ${summary.lookAlikesKeptApart}`);
  expect(result.filter((r) => !r.ok).map((r) => r.id)).toEqual([]);
});
