// Goal G, milestone 2 (#545): the call rule version 1, table-driven. A source that was not read is never a reason to Defer.
import assert from "node:assert/strict";
import test from "node:test";
import { callFor, callLine, EPSS_NOW, EPSS_PLAN, type CallInput } from "./call.ts";
import type { CveIntel } from "./intel.ts";

const I = (cve: string, kev: CveIntel["kev"], epss: CveIntel["epss"]): CveIntel => ({ cve, kev, epss });
const NOT: CveIntel["kev"] = { state: "not-listed" };
const LISTED: CveIntel["kev"] = { state: "listed", since: "2025-09-04" };
const S = (score: number): CveIntel["epss"] => ({ state: "scored", score, percentile: 0.5, date: "2026-11-21" });
const UNREAD = { state: "not-read" } as const;
const Y = "yes" as const;

const CASES: [string, CallInput, string | null][] = [
  ["not affected keeps its existing state (no call), even on the CISA list", { affected: "no", intel: [I("CVE-2025-1", LISTED, S(0.9))] }, null],
  ["unknown presence is never Defer, even with a low score", { affected: "unknown", severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.001))] }, "investigate"],
  ["unknown presence and on the CISA list is investigate, not Patch now", { affected: "unknown", intel: [I("CVE-2025-1", LISTED, S(0.9))] }, "investigate"],
  ["on the CISA list and installed is Patch now", { affected: Y, intel: [I("CVE-2025-1", LISTED, S(0.001))] }, "patch-now"],
  ["EPSS at 10% is Patch now", { affected: Y, intel: [I("CVE-2025-1", NOT, S(EPSS_NOW))] }, "patch-now"],
  ["EPSS just under 10% is Plan", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.099))] }, "plan"],
  ["EPSS at 1% is Plan", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(EPSS_PLAN))] }, "plan"],
  ["EPSS just under 1% and rated low is Defer", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.0099))] }, "defer"],
  ["EPSS under 1% but rated critical is Plan", { affected: Y, severity: "Critical", intel: [I("CVE-2025-1", NOT, S(0.003))] }, "plan"],
  ["EPSS under 1% rated Important is Plan", { affected: Y, severity: "Important", intel: [I("CVE-2025-1", NOT, S(0.003))] }, "plan"],
  ["EPSS under 1% with no rating is investigate, not Defer", { affected: Y, intel: [I("CVE-2025-1", NOT, S(0.003))] }, "investigate"],
  ["EPSS under 1% with an unknown rating word is investigate", { affected: Y, severity: "Unspecified", intel: [I("CVE-2025-1", NOT, S(0.003))] }, "investigate"],
  ["no EPSS score yet is investigate, not Defer", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, { state: "no-score" })] }, "investigate"],
  ["the CISA list not read is never Defer", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", UNREAD, S(0.001))] }, "investigate"],
  ["EPSS not read is never Defer", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, UNREAD)] }, "investigate"],
  ["nothing read at all is investigate", { affected: Y, intel: [I("CVE-2025-1", UNREAD, UNREAD)] }, "investigate"],
  ["a CISA hit wins over an unread EPSS", { affected: Y, intel: [I("CVE-2025-1", LISTED, UNREAD)] }, "patch-now"],
  ["no CVE number is investigate, not Defer", { affected: Y, intel: [] }, "investigate"],
  ["the worst CVE of the row decides", { affected: Y, intel: [I("CVE-2025-1", NOT, S(0.001)), I("CVE-2025-2", NOT, S(0.4))] }, "patch-now"],
  ["one unread CVE among low ones is investigate", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.001)), I("CVE-2025-2", UNREAD, UNREAD)] }, "investigate"],
  ["all CVEs low and read, rated moderate, is Defer", { affected: Y, severity: "Moderate", intel: [I("CVE-2025-1", NOT, S(0.001)), I("CVE-2025-2", NOT, S(0.002))] }, "defer"],
];
for (const [name, input, call] of CASES) test(`call: ${name}`, () => assert.equal(callFor(input)?.call ?? null, call));

test("Defer says it is a recommendation and the row stays open; no reason claims safety", () => {
  const d = callFor({ affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.003))] });
  assert.equal(d?.call, "defer");
  assert.match(d!.reason, /Not on the CISA list, EPSS 0.3%/);
  assert.match(d!.reason, /Recommended, not an approved exception/);
  for (const [, input] of CASES) { const a = callFor(input); if (a) { assert.ok(a.reason.length > 10); assert.doesNotMatch(a.reason, /\bsafe\b|reachable|exploitable/i); } }
});
test("Patch now states what it is: KEV day, or a prediction", () => {
  assert.match(callFor({ affected: Y, intel: [I("CVE-2025-1", LISTED, S(0.003))] })!.reason, /since 4 Sep 2025/);
  assert.match(callFor({ affected: Y, intel: [I("CVE-2025-1", NOT, S(0.34))] })!.reason, /a prediction, not proof/);
});

test("a Defer has a review-by time in its line; the others do not", async () => {
  const { DEFER_REVIEW_DAYS } = await import("./call.ts");
  const d = callFor({ affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.003))] })!;
  assert.equal(d.reviewDays, DEFER_REVIEW_DAYS);
  assert.match(callLine(d), /^Defer for now: .*Review within 7 days\.$/);
  assert.doesNotMatch(callLine(callFor({ affected: Y, intel: [I("CVE-2025-1", LISTED, S(0.5))] })!), /Review within/);
});

// ---------- Goal H, milestone 3 (#551): Medium, Low and no-fix findings ----------
const NOFIX_CASES: [string, CallInput, string][] = [
  ["a finding with no fixed version is No fix yet: watch", { affected: Y, hasFix: false, severity: "High", intel: [I("CVE-2025-1", NOT, S(0.001))] }, "no-fix"],
  ["no fixed version and on the CISA list is still never Patch now (nothing to apply)", { affected: Y, hasFix: false, severity: "Critical", intel: [I("CVE-2025-1", LISTED, S(0.9))] }, "no-fix"],
  ["no fixed version and a high EPSS is never Patch now", { affected: Y, hasFix: false, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.8))] }, "no-fix"],
  ["no fixed version and nothing read is still No fix yet: watch", { affected: Y, hasFix: false, intel: [I("CVE-2025-1", UNREAD, UNREAD)] }, "no-fix"],
  ["a Medium finding with a fix on the CISA list is Patch now (same rule as every rating)", { affected: Y, hasFix: true, severity: "Medium", intel: [I("CVE-2025-1", LISTED, S(0.001))] }, "patch-now"],
  ["a Low finding with a fix and a low score is Defer (rule version 1, unchanged)", { affected: Y, severity: "Low", intel: [I("CVE-2025-1", NOT, S(0.001))] }, "defer"],
  ["an unknown-rated finding with a fix is investigate, never Defer", { affected: Y, severity: "", intel: [I("CVE-2025-1", NOT, S(0.001))] }, "investigate"],
];
for (const [name, input, call] of NOFIX_CASES) test(`call (no fix): ${name}`, () => assert.equal(callFor(input)?.call, call));

test("No fix yet: watch says there is nothing to apply, the row stays open, and a CISA hit names the CVE; it never has a review day", () => {
  const a = callFor({ affected: Y, hasFix: false, severity: "High", intel: [I("CVE-2025-9", LISTED, S(0.5))] })!;
  assert.match(a.reason, /nothing to apply/);
  assert.match(a.reason, /Still an open finding/);
  assert.match(a.reason, /CVE-2025-9 is on the CISA list/);
  assert.equal(a.reviewDays, undefined);
  assert.match(callLine(a), /^No fix yet: watch: /);
});

test("a finding that is not installed here has no call, even with no fix", () => {
  assert.equal(callFor({ affected: "no", hasFix: false, intel: [] }), null);
});
