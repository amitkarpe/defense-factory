import { expect, test } from "@playwright/test";
import { server } from "./lab-names.ts";
import { writeFileSync } from "node:fs";
import { savePdf } from "./helpers.ts";

// The monthly image in the lab (Goal 7). Runs only when asked, after weekly patching, with the bridge and two patched lab servers up:
//   DF_E2E_IMAGES=replace    two images are made (so one is old), then Approve replaces both servers from the newest one
//   DF_E2E_IMAGES=rollback   the old image is deleted, then the servers go back to the image they had
// lab/e2e.sh reads AWS back between the two. Every click here is pressed by an agent: a TEST approval.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const part = process.env.DF_E2E_IMAGES ?? "";
const A = server("a"), B = server("b");
const LONG = 35 * 60_000;

test.skip(!part, "lab only: set DF_E2E_IMAGES=replace or rollback");

test("lab: monthly image. Two images from the patched builder; Approve replaces one server at a time; proof", async ({ page }) => {
  test.skip(part !== "replace", "the other part");
  test.setTimeout(100 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("images");
  await expect(card.getByTestId("image-summary")).toHaveText("No image yet.", { timeout: 60_000 });
  for (const s of [A, B]) await expect(card.getByTestId(`image-server-${s}`)).toHaveAttribute("data-image", "base image");
  await expect(card.getByTestId("image-due")).toHaveAttribute("data-overdue", "true"); // no image yet: one is due now
  await expect(card.getByTestId("image-approve")).toHaveCount(0); // nothing to approve without an image
  await page.screenshot({ path: `${shots}/i1-no-image.png`, fullPage: true });

  // 1. One click makes an image of the patched builder. Then a second one, so that the first is an old image.
  const names: string[] = [];
  for (const n of [1, 2]) {
    await expect(card.getByTestId("image-make")).toBeEnabled();
    await card.getByTestId("image-make").click();
    await expect(card.getByTestId("image-running")).toHaveAttribute("data-kind", "make");
    if (n === 1) await page.screenshot({ path: `${shots}/i2-making.png`, fullPage: true });
    await expect(card.getByTestId("image-done")).toHaveAttribute("data-ok", "true", { timeout: LONG });
    await expect(card.getByTestId("image-done")).toContainText("is online again");
    await expect(card.getByTestId("image-item")).toHaveCount(n);
    names.push((await card.locator('[data-testid="image-item"][data-newest="true"]').getAttribute("data-name"))!);
  }
  expect(names[0]).not.toBe(names[1]);
  await expect(card.locator(`[data-testid="image-item"][data-name="${names[1]}"]`)).toHaveAttribute("data-state", "available");
  await expect(card.getByTestId("image-summary")).toHaveText("The newest image is ready. 2 servers do not run from it yet.");
  await expect(card.getByTestId("image-due")).toHaveAttribute("data-overdue", "false"); // the next image is due in 30 days
  await expect(card.getByTestId("image-delete")).toContainText("1 old image");
  await page.screenshot({ path: `${shots}/i3-image-ready.png`, fullPage: true });

  // 2. Approve. Server b first; the builder, server a, waits until b is replaced and checked.
  await card.getByTestId("image-approve").click();
  await expect(card.getByTestId("image-running")).toHaveAttribute("data-kind", "replace");
  await expect(card.getByTestId(`image-result-${B}`)).toHaveAttribute("data-status", /replacing|checking/, { timeout: 60_000 });
  await expect(card.getByTestId(`image-result-${A}`)).toHaveAttribute("data-status", "waiting");
  await page.screenshot({ path: `${shots}/i4-replacing.png`, fullPage: true });
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-kind", "replace", { timeout: LONG });
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-ok", "true");
  const after: Record<string, { image: string }> = {};
  for (const s of [A, B]) {
    await expect(card.getByTestId(`image-result-${s}`)).toHaveAttribute("data-status", "replaced");
    await expect(card.getByTestId(`image-result-${s}`)).toContainText("Patch scan: 0 missing, 0 waiting for a restart");
    await expect(card.getByTestId(`image-server-${s}`)).toHaveAttribute("data-image", names[1]);
    after[s] = { image: names[1] };
  }
  await expect(card.getByTestId("image-summary")).toHaveText("2 servers run from the newest image.");
  await expect(card.getByTestId("image-approve")).toHaveCount(0);
  writeFileSync(`${shots}/images-page-replaced.json`, JSON.stringify({ servers: after, images: names }));
  await page.screenshot({ path: `${shots}/i5-replaced.png`, fullPage: true });

  // 3. The proof: image and patch state of each server, before and after, and who approved.
  await card.getByTestId("image-proof-open").click();
  const proof = page.getByTestId("image-proof");
  await expect(proof.getByTestId("image-proof-outcome")).toHaveText("Replaced and checked 2 servers, one at a time.");
  await expect(proof.getByTestId("image-proof-image")).toHaveText(names[1]);
  await expect(proof.getByTestId("image-proof-approver")).toHaveText("TEST approval by agent");
  await expect(proof).toContainText("Not a human approval");
  for (const s of [A, B]) {
    const row = proof.getByTestId(`image-proof-${s}`);
    await expect(row).toHaveAttribute("data-from", "base image");
    await expect(row).toHaveAttribute("data-after", names[1]);
    await expect(row).toHaveAttribute("data-after-missing", "0");
    await expect(row).toHaveAttribute("data-after-pending", "0"); // the new server started from the image: no restart is pending
    await expect(row).toHaveAttribute("data-status", "replaced");
  }
  await page.screenshot({ path: `${shots}/i6-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/image-proof.pdf`);
});

test("lab: monthly image. The old image is deleted; a roll-back puts the servers back; audit", async ({ page }) => {
  test.skip(part !== "rollback", "the other part");
  test.setTimeout(60 * 60_000);
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("images");
  await expect(card.getByTestId("image-summary")).toHaveText("2 servers run from the newest image.", { timeout: 60_000 });
  const newest = (await card.locator('[data-testid="image-item"][data-newest="true"]').getAttribute("data-name"))!;

  // 1. Delete old images: the first image, which no server runs from. The newest one stays.
  await expect(card.getByTestId("image-item")).toHaveCount(2);
  await card.getByTestId("image-delete").click();
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-kind", "delete", { timeout: 5 * 60_000 });
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-ok", "true");
  await expect(card.getByTestId("image-done")).toContainText("Deleted 1 image and 1 snapshot. Read back from AWS: 1 image and 1 snapshot of this project left.");
  await expect(card.getByTestId("image-item")).toHaveCount(1);
  await expect(card.getByTestId("image-item")).toHaveAttribute("data-name", newest);
  await expect(card.getByTestId("image-delete")).toHaveCount(0); // the newest image is never an old image
  await page.screenshot({ path: `${shots}/i7-old-deleted.png`, fullPage: true });

  // 2. Roll back the replace: both servers go back to the image they had, one at a time. The last one replaced goes back first.
  await card.getByTestId("image-rollback").click();
  await expect(card.getByTestId("image-running")).toHaveAttribute("data-kind", "roll-back");
  await expect(card.getByTestId(`image-result-${A}`)).toHaveAttribute("data-status", /replacing|checking/, { timeout: 60_000 });
  await expect(card.getByTestId(`image-result-${B}`)).toHaveAttribute("data-status", "waiting");
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-kind", "roll-back", { timeout: LONG });
  await expect(card.getByTestId("image-done")).toHaveAttribute("data-ok", "true");
  for (const s of [A, B]) {
    await expect(card.getByTestId(`image-result-${s}`)).toHaveAttribute("data-status", "replaced");
    await expect(card.getByTestId(`image-server-${s}`)).toHaveAttribute("data-image", "base image");
  }
  await expect(card.getByTestId("image-rollback")).toHaveCount(0); // a roll-back is not rolled back
  await expect(card.getByTestId("image-approve")).toBeVisible(); // the image is still there: Approve can replace again
  writeFileSync(`${shots}/images-page-rolled-back.json`, JSON.stringify({ servers: { [A]: { image: "base image" }, [B]: { image: "base image" } }, images: [newest] }));
  await page.screenshot({ path: `${shots}/i8-rolled-back.png`, fullPage: true });
  await card.getByTestId("image-proof-open").click();
  await expect(page.getByTestId("image-proof")).toHaveAttribute("data-kind", "roll-back");
  await expect(page.getByTestId("image-proof-outcome")).toHaveText("Rolled back and checked 2 servers, one at a time.");
  for (const s of [A, B]) await expect(page.getByTestId(`image-proof-${s}`)).toHaveAttribute("data-after", "base image");
  await page.screenshot({ path: `${shots}/i9-rollback-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/image-rollback-proof.pdf`);

  // 3. After a reload, from the log on disk: every step left a line, and the proofs open from the Audit tab.
  await page.reload();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("📸 Image made")).toHaveCount(2);
  for (const line of ["🔁 Servers replaced: approved", "🗑️ Old images deleted", "↩️ Image roll-back approved"]) await expect(page.getByText(line).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/i10-audit.png`, fullPage: true });
  await page.getByTestId("image-proof-from-audit").first().click();
  await expect(page.getByTestId("image-proof-outcome")).toHaveText("Rolled back and checked 2 servers, one at a time.");
  await page.getByRole("button", { name: "← Back" }).click();
});
