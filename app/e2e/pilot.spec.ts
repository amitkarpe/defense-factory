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

test("pilot inventory + ALAS: a second source the notice cannot write turns one person row to safe; a source that is silent or higher changes nothing", async ({ page }) => {
  const person = async (alas: Record<string, string[]> | null, advisory: Record<string, string> = {}, fetchedAt = new Date().toISOString()) => {
    const body = alas && JSON.stringify({ fetchedAt, index: alas, advisory });
    const asked: string[] = [];
    await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 200, ...json, body: inventory }));
    await page.route("**/pilot-alas.json*", (route) => { asked.push(route.request().url()); return alas ? route.fulfill({ status: 200, ...json, body }) : route.fulfill({ status: 404, ...json, body: "{}" }); });
    await page.goto("/");
    await expect(page.getByTestId("pilot-pill")).toBeVisible();
    await drop(page, notice);
    await expect(page.getByTestId("review")).toBeVisible();
    // The page asks for public CVE numbers only, and only this Mac's pilot server answers.
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/\/pilot-alas\.json\?cve=CVE-2022-3602,CVE-2023-38545/);
    return page.getByTestId("outcome-person").getAttribute("data-count");
  };
  // curl 8.5.0 is installed on an Amazon Linux 2023 server and the scanner is silent. The notice says 8.4.0 (one source, so a person).
  expect(await person(null)).toBe("3"); // no ALAS cache: nothing changes
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await person({ "curl|CVE-2023-38545": ["8.3.0-1.amzn2023.0.2"] })).toBe("2"); // Amazon says 8.3.0-1, the server has 8.5.0
  await expect(page.getByTestId("safe-source").filter({ hasText: "CVE-2023-38545" })).toContainText(/ALAS \(Amazon\) fixed in 8\.3\.0-1\.amzn2023\.0\.2, installed 8\.5\.0, feed from /); // the row says its source
  await page.unrouteAll({ behavior: "ignoreErrors" });
  // With the advisory id the row names it, and the id opens Amazon's own page (one click to check). Anything that is not an advisory id is not a link.
  expect(await person({ "curl|CVE-2023-38545": ["8.3.0-1.amzn2023.0.2"] }, { "curl|CVE-2023-38545": "ALAS2023-2023-412" })).toBe("2");
  const source = page.getByTestId("safe-source").filter({ hasText: "CVE-2023-38545" });
  await expect(source).toContainText(/ALAS2023-2023-412 \(Amazon\) fixed in 8\.3\.0-1\.amzn2023\.0\.2, installed 8\.5\.0/);
  await expect(source.getByRole("link", { name: "ALAS2023-2023-412" })).toHaveAttribute("href", "https://alas.aws.amazon.com/AL2023/ALAS2023-2023-412.html");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await person({ "curl|CVE-2023-38545": ["8.3.0-1.amzn2023.0.2"] }, { "curl|CVE-2023-38545": "javascript:alert(1)" })).toBe("2");
  await expect(page.getByTestId("safe-source").filter({ hasText: "CVE-2023-38545" })).toContainText(/^CVE-2023-38545: ALAS \(Amazon\) fixed in/);
  await expect(page.getByTestId("safe-source").getByRole("link")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  // A feed older than 7 days is no source: Amazon's version is below what the server has, and the row still stays with a person, and says why.
  const old = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString();
  expect(await person({ "curl|CVE-2023-38545": ["8.3.0-1.amzn2023.0.2"] }, {}, old)).toBe("3");
  await expect(page.getByText(/Amazon feed is 10 days old: run lab\/tools\/alas-refresh\.sh\./).first()).toBeVisible();
  await expect(page.getByTestId("safe-source")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await person({ "curl|CVE-2023-38545": ["9.0.0-1.amzn2023.0.1"] })).toBe("3"); // Amazon says higher than the server has: still a person
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(await person({ "wget|CVE-2023-38545": ["1.0-1"] })).toBe("3"); // Amazon is silent about curl
});

test("pilot Audit tab: one line per feed with its cache age; an old or unreachable feed is a problem line, and the row says which source could not be read", async ({ page }) => {
  const feeds = async (body: unknown) => {
    await page.route("**/pilot-inventory.json", (route) => route.fulfill({ status: 200, ...json, body: inventory }));
    await page.route("**/pilot-alas.json*", (route) => route.fulfill({ status: 404, ...json, body: "{}" }));
    await page.route("**/pilot-feeds.json", (route) => route.fulfill({ status: 200, ...json, body: JSON.stringify(body) }));
    await page.goto("/");
    await expect(page.getByTestId("pilot-pill")).toBeVisible();
    await page.getByRole("tab", { name: "Audit" }).click();
    await expect(page.getByTestId("feeds")).toBeVisible();
  };
  const days = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString();
  await feeds({ alas: { fetchedAt: days(1) }, osv: { reachable: true, cachedAt: days(0) } });
  await expect(page.getByTestId("feed-alas")).toHaveAttribute("data-problem", "false");
  await expect(page.getByTestId("feed-alas")).toContainText("1 day old");
  await expect(page.getByTestId("feed-osv")).toHaveAttribute("data-problem", "false");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await feeds({ alas: { fetchedAt: days(10) }, osv: { reachable: false, cachedAt: null } });
  await expect(page.getByTestId("feed-alas")).toHaveAttribute("data-problem", "true");
  await expect(page.getByTestId("feed-alas")).toContainText("Amazon feed is 10 days old: run lab/tools/alas-refresh.sh.");
  await expect(page.getByTestId("feed-osv")).toHaveAttribute("data-problem", "true");
  await expect(page.getByTestId("feed-osv")).toContainText("cannot be reached and nothing is cached");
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
