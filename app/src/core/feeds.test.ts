// The freshness lines of the Audit tab and the "could not be read" sentence on the rows (Goal 20 phase B M5, Issue #99). Invented data.
import test from "node:test";
import assert from "node:assert/strict";
import { feedLines } from "./feeds.ts";
import { parseAdvisory } from "./advisory.ts";
import { matchFindings } from "./lab.ts";
import { pilotMatch } from "./pilot.ts";
import { parseAlas } from "./alas.ts";
import type { Inventory } from "./inventory.ts";

const TODAY = new Date("2026-11-12T12:00:00Z");
const line = (facts: Parameters<typeof feedLines>[0], id: string) => feedLines(facts, TODAY).find((l) => l.id === id)!;

test("feed lines: a source that works shows its age; one that is old, missing or unreachable is a problem line that says what happens", () => {
  assert.deepEqual(line({ alas: { fetchedAt: "2026-11-11T08:00:00Z" } }, "alas"), { id: "alas", problem: false, text: "Amazon Linux advisories (ALAS): cache from 11 Nov 2026 (1 day old)." });
  assert.match(line({ alas: { fetchedAt: "2026-11-12T01:00:00Z" } }, "alas").text, /\(today\)/);
  const old = line({ alas: { fetchedAt: "2026-11-01T00:00:00Z" } }, "alas");
  assert.equal(old.problem, true);
  assert.match(old.text, /cache from 1 Nov 2026\. Amazon feed is 11 days old: run lab\/tools\/alas-refresh\.sh\. Not used until then\./);
  assert.match(line({ alas: { fetchedAt: null } }, "alas").text, /no cache.*alas-refresh\.sh/);
  assert.equal(line({ alas: { fetchedAt: "2026-11-05T12:00:00Z" } }, "alas").problem, false); // exactly 7 days still counts
});

test("feed lines: OSV.dev reachable, down with a fresh cache, down with an old cache, down with none", () => {
  assert.equal(line({ osv: { reachable: true, cachedAt: null } }, "osv").problem, false);
  assert.match(line({ osv: { reachable: true, cachedAt: "2026-11-12T00:00:00Z" } }, "osv").text, /reachable, cache from 12 Nov 2026 \(today\)/);
  const fresh = line({ osv: { reachable: false, cachedAt: "2026-11-10T00:00:00Z" } }, "osv");
  assert.equal(fresh.problem, true);
  assert.match(fresh.text, /cannot be reached, using the cache from 10 Nov 2026 \(2 days old\)/);
  assert.match(line({ osv: { reachable: false, cachedAt: "2026-11-01T00:00:00Z" } }, "osv").text, /cannot be reached\. OSV\.dev data is 11 days old.*Not used\./);
  assert.match(line({ osv: { reachable: false, cachedAt: null } }, "osv").text, /cannot be reached and nothing is cached\. Those parts go to a person/);
});

test("feed lines: Amazon Inspector is asked with each notice; a failed ask is a problem line", () => {
  assert.equal(line({ inspector: { ok: null } }, "inspector").problem, false);
  assert.match(line({ inspector: { ok: true, at: "2026-11-12T03:00:00Z" } }, "inspector").text, /read at 11:00 SGT\./);
  assert.deepEqual([line({ inspector: { ok: false, at: "2026-11-12T03:00:00Z" } }, "inspector").problem, line({ inspector: { ok: false } }, "inspector").text],
    [true, "Amazon Inspector closed findings: could not be read. Rows that need it go to a person."]);
  assert.deepEqual(feedLines({}, TODAY), []); // a server that reports nothing: no line
});

// A source that could not be read says so on the rows it could have decided.
const csv = "CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,exampled,0.0.1,High,x\nCVE-2026-2222,examplejs,0.0.1,High,y\n";
const inv: Pick<Inventory, "servers" | "register"> = { servers: [{ name: "p1", os: "Amazon Linux 2023", packages: [{ name: "exampled", version: "2.4.2" }, { name: "examplejs", version: "4.17.21", via: "npm" }] }], register: null };
const reasons = (alas: Parameters<typeof pilotMatch>[3], osv: Parameters<typeof pilotMatch>[5]) => {
  const items = parseAdvisory(csv, "n.csv").items;
  return Object.fromEntries((pilotMatch(items, matchFindings(items, []), inv, alas, TODAY, osv).register ?? []).map((r) => [r.name, r.reason]));
};

test("pilot rows say which source could not be read: ALAS for a system package, OSV.dev for an npm part, each only on its own rows", () => {
  const none = reasons(undefined, undefined);
  assert.match(none.exampled, /^One source only\..*No Amazon advisories are cached: run lab\/tools\/alas-refresh\.sh\.$/);
  assert.doesNotMatch(none.exampled, /OSV/);
  assert.match(none.examplejs, /^One source only\..*OSV\.dev could not be read and nothing is cached\.$/);
  assert.doesNotMatch(none.examplejs, /Amazon advisories/);
  // both sources work but are silent: no extra sentence
  const quiet = reasons({ ...parseAlas("<updates></updates>"), fetchedAt: "2026-11-12T01:00:00Z" }, { fetchedAt: "2026-11-12T01:00:00Z", index: {} });
  assert.doesNotMatch(quiet.exampled + quiet.examplejs, /could not be read|No Amazon advisories/);
});
