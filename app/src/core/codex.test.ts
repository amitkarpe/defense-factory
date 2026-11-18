// Safety rule (docs/TESTING.md): The asker never approves. Here: a test confirmation counts only in test mode, and unchecked data never starts a fix by itself.
// The Codex P1 findings on earlier pull requests (triage on Issue #66) that live in the shared core.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvisoryItem } from "./advisory.ts";
import { criticalCves, criticalText } from "./critical.ts";
import { autoPick, earnedRecord, openAutoRuns, AUTO_RUN_LIMIT_MS } from "./earned.ts";
import { foldBehind, matchFindings, olderThanAdvisory, type Finding, type Installed } from "./lab.ts";
import type { LedgerEntry } from "./ledger.ts";
import { seenBefore } from "./memory.ts";
import { askRegister, parseRegister } from "./register.ts";
import { ruleOutcome, ruleProofOk, type RuleRow } from "./rules.ts";

test("PR 36: two products with the same name in the register: a person decides, the file order does not", () => {
  const reg = parseRegister(JSON.stringify({ products: [
    { name: "Confluence Cloud", also: ["Confluence"], patchedBy: "vendor", owner: "Vendor" },
    { name: "Confluence Data Center", also: ["Confluence"], patchedBy: "us", owner: "Platform team" },
  ] }));
  const a = askRegister("Confluence", reg);
  assert.equal(a.outcome, "person");
  assert.match(a.reason, /matches both Confluence Cloud and Confluence Data Center/);
  // The other order gives the same answer.
  const b = askRegister("Confluence", { ...reg, products: [...reg.products].reverse() });
  assert.equal(b.outcome, "person");
  // A longer, exact name still wins.
  assert.equal(askRegister("Confluence Cloud", reg).outcome, "hosted");
});

test("PR 40: a test confirmation counts only in test mode; a person's always counts", () => {
  const drop: LedgerEntry = { id: "d1", at: "2026-11-01T00:00:00Z", kind: "drop", mode: "LAB", who: "x", what: "", outcome: "",
    answers: [{ file: "n.txt", rows: [{ outcome: "hosted", name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "" }] }] };
  const confirm = (approval: "TEST" | "HUMAN"): LedgerEntry => ({ id: `h-${approval}`, at: "2026-11-01T00:01:00Z", kind: "hosted", mode: "LAB", who: "x", what: "", outcome: "", notice: "d1", approval });
  const row = [{ outcome: "hosted" as const, name: "confluence", names: ["confluence"], cves: ["CVE-2023-22515"], reason: "", product: "Confluence" }];
  assert.equal(seenBefore(row, [drop, confirm("TEST")])[0].before, undefined);
  assert.ok(seenBefore(row, [drop, confirm("TEST")], true)[0].before?.confirmedAt);
  assert.ok(seenBefore(row, [drop, confirm("HUMAN")])[0].before?.confirmedAt);
});

test("PR 52: a rule finding that Prowler does not list any more is not proof", () => {
  const row = (after: RuleRow["after"]): RuleRow => ({ rule: "r", title: "", severity: "high", resource: "x", before: "FAIL", after, picked: true });
  const results = [{ status: "fixed" }] as never;
  assert.equal(ruleProofOk({ results, rows: [row("PASS")] }), true);
  assert.equal(ruleProofOk({ results, rows: [row("gone")] }), false);
  assert.match(ruleOutcome({ results, rows: [row("gone")] }), /0 of 1 approved finding pass now\. 1 finding was not seen in the new check: not proven yet, check again\./);
  assert.doesNotMatch(ruleOutcome({ results, rows: [row("gone")] }), /No failed finding is left/);
});

test("PR 55 and PR 62: a CVE not checked against the CISA list is treated as critical, so it never starts by itself", () => {
  const rows = [{ cve: "CVE-2026-1", severity: "high" as const }, { cve: "CVE-2026-2", severity: "high" as const }];
  const critical = criticalCves(rows, new Map(), ["CVE-2026-2"]);
  assert.deepEqual(critical.map((c) => [c.cve, c.why]), [["CVE-2026-2", "unknown"]]);
  assert.match(criticalText(critical[0]), /could not be checked against the CISA list .* treated as critical/);
  const group = { id: "g", pkg: "curl", fixedVersion: "8", urgency: "urgent" as const, cves: ["CVE-2026-2"], servers: [{ name: "a", installed: "7" }], why: "", critical: criticalText(critical[0]) };
  assert.match(autoPick([group], 5).why, /critical fix/);
});

test("PR 62: an automatic run with no proof ends the promotion when it is old, and blocks a new start while it is young", () => {
  const base = { mode: "LAB" as const, who: "x", what: "", outcome: "" };
  const promoted: LedgerEntry = { ...base, id: "p1", at: "2026-11-11T00:00:00Z", kind: "promoted", earned: { type: "package", limit: 2 } } as LedgerEntry;
  const run: LedgerEntry = { ...base, id: "r1", at: "2026-11-11T01:00:00Z", kind: "approved", auto: { type: "package", promotionId: "p1", promotedBy: "x", promotedAt: promoted.at } };
  const young = new Date(Date.parse(run.at) + 60_000);
  const old = new Date(Date.parse(run.at) + AUTO_RUN_LIMIT_MS + 60_000);
  assert.ok(earnedRecord([promoted, run], young).find((t) => t.id === "package")?.promoted);
  assert.equal(openAutoRuns([promoted, run], young).length, 1);
  const after = earnedRecord([promoted, run], old).find((t) => t.id === "package")!;
  assert.equal(after.promoted, undefined);
  assert.match(after.demoted?.why ?? "", /did not finish/);
  assert.equal(openAutoRuns([promoted, run], old).length, 0);
});

test("PR 63: the fold raises the package the advisory names, not the lead", () => {
  const items: AdvisoryItem[] = [
    { cve: "CVE-2026-1", pkg: "openssl", fixedVersion: "3.2.2-1.amzn2023.0.2", severity: "high", title: "", source: "a.csv" },
    { cve: "CVE-2026-2", pkg: "openssl-libs", fixedVersion: "3.5.8-1.amzn2023.0.1", severity: "high", title: "", source: "a.csv" },
  ];
  const pkgs = [{ name: "openssl", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }, { name: "openssl-libs", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }];
  const findings: Finding[] = [{ server: "s", cve: "CVE-2026-1", severity: "high", packages: pkgs }];
  const now = new Map<string, Installed>([["s", { kernel: "", packages: new Map([["openssl", ["1:3.2.2-1.amzn2023.0.1"]], ["openssl-libs", ["1:3.2.2-1.amzn2023.0.1"]]]) }]]);
  const folded = foldBehind(matchFindings(items, findings), olderThanAdvisory(items, findings, now), items);
  const g = folded.match.groups[0];
  assert.deepEqual(folded.behind, []);
  assert.deepEqual(g.packages, [{ name: "openssl", fixed: "1:3.2.2-1.amzn2023.0.2" }, { name: "openssl-libs", fixed: "3.5.8-1.amzn2023.0.1" }]);
  assert.equal(g.fixedVersion, "3.2.2-1.amzn2023.0.2"); // the lead's target is unchanged
  assert.deepEqual(g.cves, ["CVE-2026-1", "CVE-2026-2"]);
});
