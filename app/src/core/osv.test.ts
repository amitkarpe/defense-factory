// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: an OSV record that is open, wrong or from the notice itself never closes a row.
// OSV.dev as a source of the fixed version for npm, pip and maven parts (Goal 20 phase B M4, Issue #99). Invented names and numbers; no network.
import test from "node:test";
import assert from "node:assert/strict";
import { ecosystemsOf, osvBecause, osvEntries, osvIndexOf, osvPick, osvUrl, type OsvFeed } from "./osv.ts";
import { parseAdvisory } from "./advisory.ts";
import { matchFindings } from "./lab.ts";
import { answersFor } from "./notice.ts";
import { pilotMatch } from "./pilot.ts";
import type { Inventory } from "./inventory.ts";

const GHSA = "GHSA-cfgh-2345-jmpq";
const PYSEC = "PYSEC-2026-123";
const range = (...events: object[]) => ({ type: "SEMVER", events: [{ introduced: "0" }, ...events] });
const rec = (id: string, ecosystem: string, name: string, ranges: object[], cve = "CVE-2026-1111") =>
  ({ id, aliases: [cve], affected: [{ package: { ecosystem, name }, ranges }] });

test("osvEntries: the highest fix of a part; an open range, a git range, a wrong CVE, a bad id and an unknown ecosystem give nothing", () => {
  const key = "npm|examplejs|CVE-2026-1111";
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "ExampleJS", [range({ fixed: "4.17.21" })])), [{ key, entry: { fixed: "4.17.21", id: GHSA } }]);
  // two branches, one fix each: the highest fix, so a server on the older branch is not called safe
  assert.equal(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "examplejs", [range({ fixed: "3.1.2" }), range({ fixed: "4.2.0" })]))[0].entry.fixed, "4.2.0");
  // one branch has no fix yet: a version above the other fix can still be affected
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "examplejs", [range({ fixed: "3.1.2" }), range()])), []);
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "examplejs", [{ type: "GIT", events: [{ introduced: "0" }, { fixed: "c6e281b8" }] }])), []);
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "examplejs", [range({ fixed: "<script>" })])), []);
  assert.deepEqual(osvEntries("CVE-2026-2222", rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })])), []); // another CVE
  assert.deepEqual(osvEntries("CVE-2026-1111", rec("EVIL-1", "npm", "examplejs", [range({ fixed: "4.17.21" })])), []); // not an id we use
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "crates.io", "examplejs", [range({ fixed: "4.17.21" })])), []); // ecosystem we do not read
  assert.deepEqual(osvEntries("CVE-2026-1111", "not a record"), []);
  assert.deepEqual(osvEntries("CVE-2026-1111", rec(GHSA, "npm", "examplejs", [range({ fixed: "1.0.0-rc.1" }), range({ fixed: "1.0.0" })])), []); // cannot compare: no source
});

test("ecosystemsOf: how a part is installed decides; one operating-system copy takes it out", () => {
  const e = ecosystemsOf([[{ name: "ExampleJS", via: "npm" }, { name: "pyexample", via: "pip" }, { name: "curl" }], [{ name: "examplejs", via: "npm" }, { name: "pyexample" }]]);
  assert.deepEqual([...e.get("examplejs")!], ["npm"]);
  assert.equal(e.has("pyexample"), false); // one copy is an operating-system package
  assert.equal(e.has("curl"), false);
});

test("osvPick: the highest of the records; a GHSA record is left out for a GHSA notice; an operating-system part is never asked", () => {
  const index = osvIndexOf({ "CVE-2026-1111": [rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })]), rec(PYSEC, "npm", "examplejs", [range({ fixed: "4.17.30" })])] });
  const ecos = ecosystemsOf([[{ name: "examplejs", via: "npm" }, { name: "curl" }]]);
  const never = () => false, ghsa = () => true;
  assert.deepEqual(osvPick(index, ecos, never)("examplejs", "CVE-2026-1111"), { fixed: ["4.17.30"], id: PYSEC });
  assert.deepEqual(osvPick(index, ecos, ghsa)("examplejs", "cve-2026-1111"), { fixed: ["4.17.30"], id: PYSEC }); // the PYSEC record is another source
  assert.equal(osvPick(osvIndexOf({ "CVE-2026-1111": [rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })])] }), ecos, ghsa)("examplejs", "CVE-2026-1111"), undefined);
  assert.equal(osvPick(index, ecos, never)("curl", "CVE-2026-1111"), undefined); // installed as an operating-system package
  assert.equal(osvPick(index, ecos, never)("examplejs", "CVE-2026-9999"), undefined);
});

// The pilot page: the inventory is the read-back, OSV is the other source, only for parts that are installed through npm, pip or maven.
const csv = (fixed: string, pkg = "examplejs") => `CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,${pkg},${fixed},High,x\n`;
const inventory = (version: string, via?: "npm" | "pip"): Pick<Inventory, "servers" | "register"> =>
  ({ servers: [{ name: "pilot-1", os: "Ubuntu 22.04", packages: [{ name: "examplejs", version, ...(via ? { via } : {}) }] }], register: null });
const feed = (records: object[], fetchedAt = "2026-11-12T01:00:00Z"): OsvFeed => ({ fetchedAt, index: osvIndexOf({ "CVE-2026-1111": records }) });
const TODAY = new Date("2026-11-12T12:00:00Z");
function run(version: string, notice: string, osv: OsvFeed | undefined, via: "npm" | "pip" | "os" = "npm", ghsaNotice = false) {
  const items = parseAdvisory(csv(notice), "notice.csv").items.map((i) => (ghsaNotice ? { ...i, ecosystem: "npm" } : i));
  const match = pilotMatch(items, matchFindings(items, []), inventory(version, via === "os" ? undefined : via), undefined, TODAY, osv);
  return { match, rows: answersFor([{ file: "notice.csv", items }], match)[0].rows };
}
const kinds = (...a: Parameters<typeof run>) => run(...a).rows.map((r) => r.outcome);
const GOOD = feed([rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })])]);

test("pilot: a notice that says 0.0.1 is closed only by OSV and a server at or above its fix", () => {
  assert.deepEqual(kinds("4.17.21", "0.0.1", GOOD), ["safe"]);
  assert.deepEqual(kinds("4.18.0", "0.0.1", GOOD), ["safe"]);
  assert.deepEqual(kinds("4.17.15", "0.0.1", GOOD), ["person"]); // below the fix
  assert.deepEqual(kinds("4.17.21", "0.0.1", undefined), ["person"]); // no OSV data: one source only
  assert.deepEqual(kinds("4.17.21", "0.0.1", feed([])), ["person"]); // OSV is silent about it
  assert.deepEqual(kinds("4.17.21", "0.0.1", GOOD, "os"), ["person"]); // installed as an operating-system package: OSV is not asked
  assert.deepEqual(kinds("4.17.21", "0.0.1", GOOD, "pip"), ["person"]); // a pip part is not an npm record
});

test("pilot: a GitHub-advisory notice cannot be confirmed by the GHSA record, but can by another source", () => {
  assert.deepEqual(kinds("4.17.21", "0.0.1", GOOD, "npm", true), ["person"]);
  assert.deepEqual(kinds("4.17.21", "0.0.1", feed([rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })]), rec(PYSEC, "npm", "examplejs", [range({ fixed: "4.17.20" })])]), "npm", true), ["safe"]);
});

test("pilot: a branch that is fixed only in a higher version is not called safe at the lower branch's fix", () => {
  const two = feed([rec(GHSA, "npm", "examplejs", [range({ fixed: "3.1.2" }), range({ fixed: "4.2.0" })])]);
  assert.deepEqual(kinds("3.1.5", "0.0.1", two), ["person"]);
  assert.deepEqual(kinds("4.2.0", "0.0.1", two), ["safe"]);
});

test("pilot: OSV data older than 7 days is no source and the row says so; a safe row names the record with its link", () => {
  const old = feed([rec(GHSA, "npm", "examplejs", [range({ fixed: "4.17.21" })])], "2026-11-01T00:00:00Z");
  assert.deepEqual(kinds("4.17.21", "0.0.1", old), ["person"]);
  assert.match(run("4.17.21", "0.0.1", old).match.register![0].reason, /One source only\..*OSV\.dev data is 11 days old/);
  assert.match(run("4.17.21", "0.0.1", GOOD).match.safeBecause!["CVE-2026-1111"], /OSV\.dev GHSA-cfgh-2345-jmpq fixed in 4\.17\.21, installed 4\.17\.21, data from 12 Nov 2026\./);
  assert.equal(osvUrl(GHSA), `https://github.com/advisories/${GHSA}`);
  assert.equal(osvUrl(PYSEC), `https://osv.dev/vulnerability/${PYSEC}`);
});

test("osvBecause: nothing named for a row that OSV does not close", () => {
  assert.deepEqual(osvBecause(["examplejs (CVE-2026-1111)"], () => ["4.17.21"], () => undefined, "2026-11-12T00:00:00Z"), {});
});
