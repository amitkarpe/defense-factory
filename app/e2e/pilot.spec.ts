import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { drop } from "./helpers.ts";

// The pilot inventory (docs/discovery/pilot-plan.md, option A). `npm run pilot` serves the file at /pilot-inventory.json.
// Here the route is faked, so the test needs no env variable and no second server: sample mode, no bridge, no AWS.
const dir = "../lab/pilot";
const inventory = readFileSync(`${dir}/pilot-inventory.example.json`, "utf8");
const notice = `${dir}/advisory-pilot-example.csv`;
const json = { contentType: "application/json; charset=utf-8" };

test("pilot inventory: the answers come from the inventory (a row with one source stays with a person), and a drop sends nothing to /api", async ({ page }) => {
  const apis: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) apis.push(r.url()); });
  await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 200, ...json, body: inventory }));
  await page.goto("/");
  await expect(page.getByTestId("pilot-pill")).toHaveText("📋 Pilot inventory: 4 servers, 2 register entries");
  await expect(page.getByTestId("mode")).toContainText("Sample data");
  await drop(page, notice);
  await expect(page.getByTestId("review")).toBeVisible();
  // Needs a person is 3, on purpose: curl is installed and the scanner is silent, and the notice is the only source (PR 109, Issue #99). One source never closes a row.
  for (const [id, n] of [["fix", 1], ["hosted", 1], ["not-ours", 1], ["person", 3]] as const) {
    await expect(page.getByTestId(`outcome-${id}`)).toHaveAttribute("data-count", String(n));
  }
  await expect(page.getByText("pilot-db-1: kernel")).toBeVisible(); // the person item names the inventory server
  await expect(page.getByText("lab-web-1")).toHaveCount(0); // never an invented server
  // The page asks the bridge if it is there (health, ledger). In a pilot nothing answers. A drop sends nothing to /api: no /api/match, so no AWS call and no AI reader.
  expect(apis.filter((u) => !/\/api\/(health|ledger)$/.test(u))).toEqual([]);
});

test("pilot inventory: a file that cannot be read is said on the page, and a drop is refused", async ({ page }) => {
  await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 200, ...json, body: "{not json" }));
  await page.goto("/");
  await expect(page.getByTestId("pilot-pill")).toContainText("cannot be read");
  await drop(page, notice);
  await expect(page.getByText(/The pilot inventory file cannot be read: The inventory file is not valid JSON\. Fix the file and reload\./)).toBeVisible();
  await expect(page.getByTestId("review")).toHaveCount(0);
});

test("pilot inventory: with no inventory, sample mode is the invented sample as before", async ({ page }) => {
  await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 404, ...json, body: "{}" }));
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Sample data");
  await expect(page.getByTestId("pilot-pill")).toHaveCount(0);
});

test("pilot inventory: a line that is not used is listed on the page", async ({ page }) => {
  const odd = JSON.parse(inventory);
  odd.servers[0].packages.push({ name: "openssl", version: "3.0.9" }, { name: "bad name", version: "1" });
  await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 200, ...json, body: JSON.stringify(odd) }));
  await page.goto("/");
  await expect(page.getByTestId("pilot-pill")).toContainText("4 servers");
  await page.getByTestId("pilot-problems").locator("summary").click();
  await expect(page.getByTestId("pilot-problems")).toContainText("openssl is listed twice. The first line is used.");
  await expect(page.getByTestId("pilot-problems")).toContainText("2 lines of the inventory file were not used");
});
