// Safety rules (Goal I, #556): a deferral is only for a row whose call is "Defer for now"; the days stop at 30; a wrong
// record is one plain sentence, never a crash; the standing deferrals of a log are the ones not ended.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readImport } from "./transfer.ts";
import { DEFER_MAX_DAYS, deferrable, endedIn, parseRecord, standingIn, untilOf } from "./deferral.ts";

const quiet = { cve: "CVE-2026-0001", kev: { state: "not-listed" }, epss: { state: "scored", score: 0.002, percentile: 0.1, date: "2026-11-22" } };
const evidence = { affected: "yes", severity: "Moderate", intel: [quiet] };
const rec = (over: Record<string, unknown> = {}) => ({ key: "patch:i-0a:zlib", label: "zlib on web-1", reason: "Waiting for the window.", evidence, ...over });

test("a good record is read, the days default to 7", () => {
  const r = parseRecord(rec());
  assert.ok(r.ok && r.value.days === 7 && r.value.key === "patch:i-0a:zlib");
});

test("a wrong record is a sentence, not a crash", () => {
  for (const bad of [null, [], rec({ days: 0 }), rec({ days: DEFER_MAX_DAYS + 1 }), rec({ days: 1.5 }), rec({ key: "x" }), rec({ label: "" }), rec({ reason: " " }), rec({ reason: "a".repeat(301) }),
    rec({ evidence: null }), rec({ evidence: { affected: "maybe", intel: [] } }), rec({ evidence: { affected: "yes", intel: [{}] } }),
    // Codex P1 on #557: an unknown state, a score outside 0..1, a bad CVE, a repeated CVE or a non-list never reach the call rule.
    rec({ evidence: { ...evidence, intel: [{ ...quiet, kev: { state: "maybe" } }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, epss: { state: "odd" } }] } }),
    rec({ evidence: { ...evidence, intel: [{ ...quiet, epss: { state: "scored", score: 7, percentile: 0.1, date: "2026-11-22" } }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, cve: "" }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, cve: "ABC" }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, epss: { state: "scored", score: 0.002, percentile: 0.1, date: "2026-99-99" } }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, kev: { state: "listed", since: "2026-02-30" } }] } }), rec({ evidence: { ...evidence, intel: [{ ...quiet, extra: 1, kev: { state: "not-listed", note: "x" } }] } }),
    rec({ evidence: { ...evidence, intel: [quiet, quiet] } }), rec({ evidence: { ...evidence, intel: "x" } }),
    // Codex P1 (round 2): a field of the wrong kind is refused, not dropped.
    rec({ evidence: { ...evidence, hasFix: "false" } }), rec({ evidence: { ...evidence, severity: 5 } })]) {
    const r = parseRecord(bad);
    assert.ok(!r.ok && r.message.length > 0, JSON.stringify(bad));
  }
});

test("only a Defer row can be deferred", () => {
  assert.equal(deferrable(evidence as never), true);
  assert.equal(deferrable({ ...evidence, intel: [{ ...quiet, kev: { state: "listed", since: "2026-11-01" } }] } as never), false);
});

test("a deferral stands until it is ended", () => {
  const note = (id: string) => ({ id, key: `patch:${id}`, label: id, reason: "r", until: untilOf(new Date("2026-11-22T00:00:00Z"), 7) });
  const log = [
    { kind: "deferred", deferral: note("a"), who: "Ben", at: "t1" },
    { kind: "deferred", deferral: note("b"), who: "Mei", at: "t2" },
    { kind: "deferral-ended", deferral: note("a"), who: "Mei", at: "t3" },
  ];
  assert.deepEqual(standingIn(log).map((d) => d.id), ["b"]);
  assert.equal(untilOf(new Date("2026-11-22T00:00:00Z"), 7), "2026-11-29T00:00:00.000Z");
  // Codex P1 (round 3): a console that lost the answer to "end" is given the ended fact again.
  assert.deepEqual(endedIn(log, "a"), { ...note("a"), who: "Mei", at: "t3" });
  assert.equal(endedIn(log, "b"), undefined);
});

test("no fix is not deferrable, and a deferral line is not imported (Codex P2 on #557)", () => {
  assert.equal(deferrable({ ...evidence, hasFix: false } as never), false);
  const line = { id: "2026-11-22T01:00:00.000Z-aa", at: "2026-11-22T01:00:00.000Z", kind: "deferred", mode: "LAB", who: "Ben", what: "zlib", outcome: "x" };
  const r = readImport({ format: "defense-factory-memory", version: 1, entries: [line] }, new Set());
  assert.deepEqual([r.add.length, r.refused], [0, 1]);
});

import { deferralState } from "./deferral.ts";
const day = (s: string) => new Date(`${s}T00:00:00Z`);
test("M2: a deferral reopens when its day passes or the evidence changes, and not before", () => {
  const d = { until: "2026-11-29T00:00:00.000Z", evidence: evidence as never };
  const listed = { ...evidence, intel: [{ ...quiet, kev: { state: "listed", since: "2026-11-25" } }] };
  const rows: [string, Date, unknown, string][] = [
    ["before the day, not read again", day("2026-11-28"), undefined, "standing"],
    ["before the day, the same evidence", day("2026-11-28"), evidence, "standing"],
    ["before the day, only the EPSS number moved", day("2026-11-28"), { ...evidence, intel: [{ ...quiet, epss: { state: "scored", score: 0.004, day: "2026-11-27" } }] }, "standing"],
    ["on the day", day("2026-11-29"), undefined, "expired"],
    ["after the day", day("2026-12-05"), evidence, "expired"],
    ["the CVE went on the CISA list", day("2026-11-25"), listed, "changed"],
    ["the rating moved", day("2026-11-25"), { ...evidence, severity: "Low" }, "changed"],
    ["a new CVE joined", day("2026-11-25"), { ...evidence, intel: [quiet, { ...quiet, cve: "CVE-2026-0009" }] }, "changed"],
    ["no longer installed", day("2026-11-25"), { ...evidence, affected: "no" }, "changed"],
    ["junk evidence", day("2026-11-25"), { affected: "yes", intel: [{}] }, "changed"],
  ];
  for (const [name, now, current, want] of rows) {
    const s = deferralState(d, now, current as never);
    assert.equal(s.state === "standing" ? "standing" : s.why, want, name);
  }
  assert.equal(deferralState({ until: "bad", evidence: evidence as never }, day("2026-11-25")).state, "reopened");
});
