import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvisoryItem } from "./advisory.ts";
import { decidedIn } from "./decided.ts";
import type { Installed } from "./lab.ts";
import type { LedgerEntry } from "./ledger.ts";
import type { MatchResult } from "./match.ts";
import { handledBefore } from "./memory.ts";
import type { TargetResult } from "./run.ts";
import { stillCheckOf, stillProofs, stillRows, stillState, stillSummary, stillText, wentBack } from "./still.ts";

const result = (server: string, status: TargetResult["status"] = "fixed", more: Partial<TargetResult> = {}): TargetResult =>
  ({ server, pkg: "sudo", fixedVersion: "1.9.15-1", cves: ["CVE-2026-0001"], status, checks: 1, note: "", ...more });
const has = (version: string, kernel = "6.1.1-1"): Installed => ({ kernel, packages: new Map([["sudo", [version]]]) });

test("a proven row holds at the fixed version, goes back below it, and is not checked with no answer", () => {
  const results = [result("a"), result("b"), result("c"), result("d", "not-fixed")];
  const rows = stillRows(results, new Map([["a", has("0:1.9.15-1")], ["b", has("0:1.9.14-1")]]));
  assert.deepEqual(rows.map((r) => [r.server, r.state]), [["a", "holds"], ["b", "gone"], ["c", "not-checked"]]);
  assert.match(rows[1].fact, /sudo is 0:1\.9\.14-1, fixed in 1\.9\.15-1/);
  assert.equal(stillState(rows), "gone");
  assert.equal(stillState(rows.filter((r) => r.server !== "b")), "not-checked");
  assert.equal(stillState(rows.slice(0, 1)), "holds");
  assert.equal(stillState([]), "not-checked");
  assert.equal(stillText({ at: "", by: "", state: "gone", rows }), "No longer holds. Of 3: 1 hold, 1 went back, 1 not read. Read only: nothing was changed.");
});

test("an answer with no running kernel is not an answer: never Holds", () => {
  const empty: Installed = { kernel: "", packages: new Map() };
  assert.equal(stillRows([result("a")], new Map([["a", empty]]))[0].state, "not-checked");
});

test("a package missing from the answer is not read: never Holds, never No longer holds", () => {
  const cut: Installed = { kernel: "6.1.1-1", packages: new Map() };
  const row = stillRows([result("a")], new Map([["a", cut]]))[0];
  assert.equal(row.state, "not-checked");
  assert.match(row.fact, /not in the answer/);
});

test("a restart fix holds only when the running kernel is the fixed one", () => {
  const kernel = result("a", "fixed", { pkg: "kernel", fixedVersion: "6.1.9-1", restart: true });
  const old: Installed = { kernel: "6.1.1-1", packages: new Map([["kernel", ["0:6.1.9-1", "0:6.1.1-1"]]]) };
  const now: Installed = { ...old, kernel: "6.1.9-1" };
  assert.equal(stillRows([kernel], new Map([["a", old]]))[0].state, "gone");
  assert.equal(stillRows([kernel], new Map([["a", now]]))[0].state, "holds");
});

test("a later check that cannot read a server does not clear a row that went back; a good read does", () => {
  const first = stillCheckOf([result("a")], new Map([["a", has("0:1.9.14-1")]]), "2026-12-09T01:00:00Z", "Ops");
  assert.equal(first.state, "gone");
  const unread = stillCheckOf([result("a")], new Map(), "2026-12-09T02:00:00Z", "Ops", first);
  assert.equal(unread.state, "gone");
  assert.match(unread.rows[0].fact, /Not read since\.$/);
  const again = stillCheckOf([result("a")], new Map(), "2026-12-09T03:00:00Z", "Ops", unread);
  assert.equal(again.rows[0].fact, unread.rows[0].fact);
  const back = stillCheckOf([result("a")], new Map([["a", has("0:1.9.15-1")]]), "2026-12-09T04:00:00Z", "Ops", again);
  assert.equal(back.state, "holds");
  assert.equal(wentBack(back, "a", "sudo"), false);
  assert.equal(wentBack(unread, "a", "sudo"), true);
});

test("Seen before and the memory: a fix that went back is no longer Fixed and is not handled", () => {
  const fix = (still?: unknown, more: object = {}) => ({
    id: "fix-1", at: "2026-12-09T00:00:00Z", who: "Ops", mode: "LAB", kind: "approved", what: "w", outcome: "o", ...more,
    proof: { plan: { createdAt: "2026-12-09T00:00:00Z" }, results: [result("a")], finishedAt: "2026-12-09T00:05:00Z", openItems: [], still },
  }) as unknown as LedgerEntry;
  const items = [{ pkg: "sudo", cve: "CVE-2026-0001" }] as unknown as AdvisoryItem[];
  const live = [{ name: "a", launched: "2026-12-08T00:00:00Z" }];
  const open = { groups: [], needsPerson: [] } as unknown as MatchResult;
  const held = stillCheckOf([result("a")], new Map([["a", has("0:1.9.15-1")]]), "2026-12-09T01:00:00Z", "Ops");
  const gone = stillCheckOf([result("a")], new Map([["a", has("0:1.9.14-1")]]), "2026-12-09T02:00:00Z", "Ops");
  assert.equal(handledBefore(items, [fix()], live, open).length, 1);
  assert.equal(decidedIn([fix()])[0].kind, "fixed");
  assert.match(decidedIn([fix(held)])[0].note, /^a\. Held when checked on /);
  assert.equal(handledBefore(items, [fix(gone)], live, open).length, 0);
  assert.equal(decidedIn([fix(gone)])[0].kind, "gone");
  // A check that came inside a memory file was read from another Mac's servers: it says nothing here.
  assert.equal(decidedIn([fix(gone, { imported: "2026-12-09T03:00:00Z" })])[0].kind, "fixed");
});

test("Seen before and the memory: one fix of two packages for one CVE; either going back reopens it, in any order of the rows", () => {
  const plan = { files: ["a.csv"], createdAt: "2026-11-10T00:00:00Z", targets: [], digest: "d" };
  const row = (pkg: string): TargetResult => ({ server: "a", pkg, fixedVersion: "2", cves: ["CVE-2026-1"], status: "fixed", checks: 1, note: "" });
  const back = { at: "2026-11-11T00:00:00Z", by: "t", state: "gone" as const, rows: [{ server: "a", pkg: "openssl-libs", cves: ["CVE-2026-1"], state: "gone" as const, fact: "" }] };
  const entry = (results: TargetResult[]): LedgerEntry => ({ id: "e", at: "2026-11-10T01:00:00Z", kind: "approved", mode: "LAB", who: "t", what: "x", outcome: "x",
    proof: { plan, finishedAt: "2026-11-10T01:05:00Z", openItems: [], results, still: back } });
  const items = [{ cve: "CVE-2026-1", pkg: "openssl", fixed: "2" }] as never;
  const none = { groups: [], needsPerson: [] } as never;
  const live = [{ name: "a", launched: "2026-11-01T00:00:00Z" }];
  for (const results of [[row("openssl"), row("openssl-libs")], [row("openssl-libs"), row("openssl")]])
    assert.deepEqual(handledBefore(items, [entry(results)], live, none), []);
});

test("Goal AB: the summary counts the newest check of each proof of the last 90 days, once; a stopped server is never Holds", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const at = (days: number) => new Date(now.getTime() - days * 24 * 3600_000).toISOString();
  const line = (id: string, days: number, results: TargetResult[], still?: ReturnType<typeof stillCheckOf>, more: object = {}) =>
    ({ id, kind: "approved", mode: "LAB", at: at(days), proof: { results, ...(still ? { still } : {}) }, ...more });
  const ok = new Map([["a", has("0:1.9.15-1")]]), back = new Map([["a", has("0:1.9.14-1")]]);
  const entries = [
    line("holds", 1, [result("a")], stillCheckOf([result("a")], ok, at(0), "t")),
    line("gone", 2, [result("a")], stillCheckOf([result("a")], back, at(0), "t")),
    line("stopped", 3, [result("a")], stillCheckOf([result("a")], new Map(), at(0), "t")),
    line("never", 4, [result("a")]),
    line("old", 91, [result("a")]),
    line("imported", 5, [result("a")], undefined, { imported: at(0) }),
    line("not-fixed", 6, [result("a", "not-fixed")]),
    { id: "decline", kind: "declined", mode: "LAB", at: at(1) },
    { ...line("sample", 1, [result("a")]), mode: "MOCK" },
  ];
  assert.deepEqual(stillProofs(entries, now).map((e) => e.id), ["holds", "gone", "stopped", "never"]);
  const sum = stillSummary(entries, now);
  assert.deepEqual({ ...sum, newest: "" }, { total: 4, holds: 1, gone: 1, notChecked: 1, unchecked: 1, goneIds: ["gone"], newest: "" });
  assert.equal(sum.newest, at(0));
  assert.deepEqual(stillSummary([], now), { total: 0, holds: 0, gone: 0, notChecked: 0, unchecked: 0, goneIds: [], newest: "" });
});
