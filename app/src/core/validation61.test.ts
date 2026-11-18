// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read: a CSV with only the column names.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// The findings of validation cycle 2 (Issue #61). The lab steps run on the lab data shape, with no lab:
// the same calls the bridge makes in its drop (match, already fixed, scanner behind) and in finishRun (run, left out, proof).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvisoryItem } from "./advisory.ts";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, isFixed, matchFindings, olderThanAdvisory, type Finding, type Installed } from "./lab.ts";
import { leftOutOf, leftOutSum, leftOutText, summarize, unreadRows } from "./ledger.ts";
import { makePlan, runPlan, type FixProvider } from "./run.ts";
import { readEvents, trailSummary } from "./trail.ts";

const row = (cve: string, pkg: string, fixedVersion: string): AdvisoryItem => ({ cve, pkg, fixedVersion, severity: "high", title: "", source: "lab-advisory.csv" });
const installed = (version: string): Installed => ({ kernel: "", packages: new Map([["openssl", [version]], ["openssl-libs", [version]]]) });

/** As in the lab on 11 Nov 2026: the scanner lists openssl on lab-b for one CVE only, and is silent about CVE-2026-14457. */
function labDrop() {
  const items = [row("CVE-2026-11111", "openssl", "3.2.2-1.amzn2023.0.2"), row("CVE-2026-14457", "openssl", "3.5.8-1.amzn2023.0.1")];
  const pkgs = [{ name: "openssl", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }, { name: "openssl-libs", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }];
  const findings: Finding[] = [
    { server: "defense-factory-lab-a", cve: "CVE-2026-11111", severity: "high", packages: pkgs },
    { server: "defense-factory-lab-a", cve: "CVE-2026-14457", severity: "high", packages: pkgs.map((p) => ({ ...p, fixed: "1:3.5.8-1.amzn2023.0.1" })) },
    { server: "defense-factory-lab-b", cve: "CVE-2026-11111", severity: "high", packages: pkgs },
  ];
  const now = new Map([["defense-factory-lab-a", installed("1:3.2.2-1.amzn2023.0.1")], ["defense-factory-lab-b", installed("1:3.2.2-1.amzn2023.0.1")]]);
  // The bridge's drop, step by step.
  const folded = foldBehind(matchFindings(items, findings), olderThanAdvisory(items, findings, now), items);
  let match = dropAlreadyFixed(folded.match, now);
  match = { ...match, needsPerson: [...match.needsPerson, ...folded.behind] };
  return { items, match, before: olderThanAdvisory(items, findings, now) };
}

/** The lab provider's check: the version read back after the fix, compared with the group's packages. */
const readBack = (version: string): FixProvider => ({
  mode: "LAB", apply: async () => "applied",
  check: async (t) => (isFixed(t.packages ?? [{ name: t.pkg, fixed: t.fixedVersion }], !!t.restart, installed(version)) ? "fixed" : "still-affected"),
  evidence: () => `Now ${version.replace(/^\d+:/, "")}.`,
});

test("#61/7: a CSV with only the column names is not an all-clear", () => {
  const r = parseAdvisory("cve,package,fixed_version,severity\n", "header-only.csv");
  assert.equal(r.items.length, 0);
  assert.deepEqual(unreadRows(r.problems), ["header-only.csv: no rows in this file, only the column names"]);
  assert.deepEqual(parseAdvisory("[]", "empty.json").problems, ["empty.json: no items in this file"]);
});

