// Sample data (Issue #77): the tidy-up proof said "2 leftovers deleted. AWS read back: all of them are gone." on invented data,
// while the same page said "The read-back is invented." A sample proof must not say that AWS or Prowler read anything back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_DOER, SAMPLE_MANAGER } from "./sample.ts";
import { addEntry, OPERATOR, type Store } from "./ledger.ts";
import { recordText, type TypeRecord } from "./earned.ts";
import { tidyOutcome, type TidyResult } from "./costs.ts";
import { ruleOutcome, type RuleFixResult, type RuleRow } from "./rules.ts";
import { patchOutcome, type PatchResult, type PatchState } from "./patching.ts";
import { imageOutcome, type ReplaceResult } from "./images.ts";

const LAB = "Claude Code, lab bridge";
const tidy = (doer: string) => ({ doer, left: 0, results: [1, 2].map((i): TidyResult => ({ kind: "disk", name: `leftover-${i}`, monthly: 0.8, status: "deleted", note: "" })) });
const rules = (doer: string) => ({ doer, results: [{ status: "fixed" } as RuleFixResult],
  rows: [{ rule: "r", title: "t", severity: "high", resource: "x", before: "FAIL", after: "PASS", picked: true } as RuleRow] });
const patch = (doer: string) => ({ doer, results: [{ server: "a", status: "installed", note: "" } as PatchResult],
  after: [{ server: "a", operation: "Install", at: "2026-11-02T10:05:00Z", missing: 0, installed: 10, restartPending: 0, failed: 0 } as PatchState],
  startedAt: "2026-11-02T10:00:00Z", finishedAt: "2026-11-02T10:10:00Z" });
const image = (doer: string) => ({ doer, kind: "replace" as const, results: [{ server: "a", from: "i-1", to: "i-2", status: "replaced", note: "" } as ReplaceResult] });

test("#77: a sample proof says (sample), and never that AWS or Prowler read it back", () => {
  assert.equal(tidyOutcome(tidy(SAMPLE_DOER)), "2 leftovers deleted (sample). Read back: all of them are gone. Saves up to USD 1.60 a month.");
  const lines = [tidyOutcome(tidy(SAMPLE_DOER)), ruleOutcome(rules(SAMPLE_DOER)), patchOutcome(patch(SAMPLE_DOER)), imageOutcome(image(SAMPLE_DOER))];
  for (const line of lines) {
    assert.match(line, /\(sample\)/, line);
    assert.doesNotMatch(line, /AWS|Prowler/, line);
  }
});

test("#77: a lab proof reads as before", () => {
  assert.equal(tidyOutcome(tidy(LAB)), "2 leftovers deleted. AWS read back: all of them are gone. Saves up to USD 1.60 a month.");
  assert.match(ruleOutcome(rules(LAB)), /^1 fix on 1 resource made\. Prowler checked again: 1 of 1 approved finding passes now\./);
  assert.equal(patchOutcome(patch(LAB)), "Installed and read back on 1 server.");
  assert.equal(imageOutcome(image(LAB)), "Replaced and checked 1 server, one at a time.");
  // A proof with no doer (an older stored proof, or a caller that passes only the rows) is not called sample.
  assert.doesNotMatch(tidyOutcome({ left: 0, results: tidy(LAB).results }), /sample/);
});

test("#77: on sample data the promote line names the sample manager; every other line is the operator", () => {
  const mem = new Map<string, string>();
  const store: Store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  const [promoted] = addEntry(store, { kind: "promoted", mode: "MOCK", approval: "HUMAN", who: SAMPLE_MANAGER, what: "Package update, no restart", outcome: "" });
  assert.equal(promoted.who, SAMPLE_MANAGER);
  const [other] = addEntry(store, { kind: "demoted", mode: "MOCK", approval: "HUMAN", what: "Package update, no restart", outcome: "" });
  assert.equal(other.who, OPERATOR);
  assert.notEqual(SAMPLE_MANAGER, OPERATOR);
});

test("#77: the sample Earned record says it is invented, and names no scanner; the lab record reads as before", () => {
  const rec = { streak: 6, streakRuns: 2 } as TypeRecord;
  assert.equal(recordText(rec, true), "6 fixes in a row from 2 runs (sample record, invented: no server was read and no scanner ran).");
  assert.doesNotMatch(recordText(rec, true), /confirmed by the scanner/);
  assert.equal(recordText(rec), "6 fixes in a row from 2 runs, each read back from the server and confirmed by the scanner.");
  assert.equal(recordText({ streak: 0 } as TypeRecord, true), "No fix of this type yet.");
});

test("sample data names its people by role: the L1 ops engineer acts at the page, the Manager promotes (Amit, for the demo films)", () => {
  assert.equal(OPERATOR, "L1 ops engineer (you)");
  assert.equal(SAMPLE_MANAGER, "Manager");
  // The rule stays: the person at the page is not the one who promotes.
  assert.notEqual(OPERATOR, SAMPLE_MANAGER);
});
