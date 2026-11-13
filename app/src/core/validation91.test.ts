// Validation cycle 6 (Issue #91), sample part: findings 2 to 6. Finding 1 is PR 90. No AWS, no lab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addEntry, readLedger, type LedgerEntry, type Store } from "./ledger.ts";
import type { FixProvider } from "./run.ts";
import { filterLog, namesOn } from "./transfer.ts";
import { lastPromotion } from "./earned.ts";
import { NOT_TEXT_SAMPLE } from "./advisory.ts";
import { SAMPLE_FIRST_APPROVED, SAMPLE_FIRST_DECLINED, SAMPLE_FIRST_ENDED, SAMPLE_FIRST_WAITS, SAMPLE_NO_AUTO, SAMPLE_MANAGER, SAMPLE_TEAM_LEADER } from "./sample.ts";
import { sampleBackend, type DropAnswer } from "../backend.ts";
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME, SAMPLE_SERVERS } from "./samplenotice.ts";

function memoryStore(): Store {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}
const quick = (): FixProvider => ({ mode: "MOCK", apply: async () => "applied", check: async () => "fixed" });
const sample = (store = memoryStore()) => ({ store, backend: sampleBackend(SAMPLE_SERVERS, quick, store) });
const groupsOf = (a: DropAnswer, ...pkgs: string[]) => a.match.groups.filter((g) => pkgs.includes(g.pkg));
const firstLine = (store: Store) => readLedger(store).find((e) => e.kind === "approved-1")!;
const LODASH_ONLY = "cve,package,fixed_version,severity\nCVE-2020-28500,lodash,4.17.21,Medium\n";

test("#91/2a: a first approval that waits ends with the page: after a reload its line says it ended, nothing ran", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  assert.ok("pendingId" in await backend.approve(a, groupsOf(a, "curl"), () => undefined));
  assert.equal(firstLine(store).outcome, SAMPLE_FIRST_WAITS);
  sampleBackend(SAMPLE_SERVERS, quick, store); // the page is loaded again: the waiting fix is gone
  assert.equal(firstLine(store).outcome, SAMPLE_FIRST_ENDED);
  assert.ok(!readLedger(store).some((e) => e.kind === "approved"), "nothing ran");
});

test("#91/2a: the first approval's line says how the Team leader decided", async () => {
  const one = sample();
  const a = await one.backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const p = await one.backend.approve(a, groupsOf(a, "curl"), () => undefined);
  assert.ok("pendingId" in p);
  await one.backend.second!(p, SAMPLE_TEAM_LEADER, () => undefined);
  assert.equal(firstLine(one.store).outcome, SAMPLE_FIRST_APPROVED);
  sampleBackend(SAMPLE_SERVERS, quick, one.store); // a reload changes a decided line no more
  assert.equal(firstLine(one.store).outcome, SAMPLE_FIRST_APPROVED);

  const two = sample();
  const b = await two.backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const q = await two.backend.approve(b, groupsOf(b, "curl"), () => undefined);
  assert.ok("pendingId" in q);
  await two.backend.declineSecond!(q, "Not now");
  assert.equal(firstLine(two.store).outcome, SAMPLE_FIRST_DECLINED);
});

test("#91/2b: the newest promotion or demotion of a type is read from the log, per mode", () => {
  const store = memoryStore();
  assert.equal(lastPromotion(readLedger(store), "package", "MOCK"), null);
  addEntry(store, { kind: "promoted", mode: "MOCK", who: SAMPLE_MANAGER, what: "Package update", outcome: "", earned: { type: "package", limit: 4 } });
  assert.equal(lastPromotion(readLedger(store), "package", "MOCK")?.earned?.limit, 4);
  assert.equal(lastPromotion(readLedger(store), "package", "LAB"), null, "a sample line is not the lab's promotion");
  assert.equal(lastPromotion(readLedger(store), "config", "MOCK"), null);
  addEntry(store, { kind: "demoted", mode: "MOCK", what: "Package update", outcome: "Stopped by a person.", earned: { type: "package", why: "stopped" } });
  assert.equal(lastPromotion(readLedger(store), "package", "MOCK")?.kind, "demoted");
});

test("#91/3: the person filter finds a line by its writer and by the people its approval names", () => {
  const line = (p: Partial<LedgerEntry>): LedgerEntry => ({ id: Math.random().toString(36), at: "2026-11-11T14:00:00Z", kind: "approved", mode: "MOCK", who: "", what: "", outcome: "", ...p });
  const plan = { files: [], targets: [], createdAt: "", digest: "" } as never;
  const approved = line({ who: SAMPLE_TEAM_LEADER, proof: { plan, results: [], finishedAt: "", openItems: [], approver: "L1 ops engineer (you)", secondApprover: SAMPLE_TEAM_LEADER } });
  const first = line({ kind: "approved-1", who: "L1 ops engineer (you)" });
  const drop = line({ kind: "drop", who: "L1 ops engineer (you)" });
  assert.deepEqual(namesOn(approved), [SAMPLE_TEAM_LEADER, "L1 ops engineer (you)"]);
  assert.deepEqual(filterLog([approved, first, drop], "", "L1 ops engineer (you)"), [approved, first, drop]);
  assert.deepEqual(filterLog([approved, first, drop], "", SAMPLE_TEAM_LEADER), [approved]);
  assert.deepEqual(filterLog([approved, first, drop], "approved", "L1 ops engineer (you)"), [approved]);
});

test("#91/5: on sample data a promoted type says why the notice still waits for Approve", async () => {
  const { store, backend } = sample();
  const before = await backend.drop([{ name: "lodash.csv", text: LODASH_ONLY }], []);
  assert.equal(before.auto, undefined, "no promotion, no note");
  addEntry(store, { kind: "promoted", mode: "MOCK", who: SAMPLE_MANAGER, what: "Package update", outcome: "", earned: { type: "package", limit: 4 } });
  // The lab would start this one by itself; sample data does not, and says so.
  const plain = await backend.drop([{ name: "lodash.csv", text: LODASH_ONLY }], []);
  assert.equal(plain.auto?.skipped, SAMPLE_NO_AUTO);
  assert.equal(plain.auto?.runId, undefined, "nothing starts by itself on sample data");
  // The lab would not start this one either: the reason is the lab's own.
  const critical = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  assert.equal(critical.auto?.skipped, "Not started by itself: it has a critical fix. This notice waits for Approve.");
});

test("#91/6: on sample data the reason for a file that is not text names mail files too", async () => {
  const { backend } = sample();
  const a = await backend.drop([{ name: "garbage.eml", text: "\u0000\u0001\u0002binary\u0000" }], []);
  assert.equal(a.problems[0], `garbage.eml: ${NOT_TEXT_SAMPLE}`);
  assert.match(a.problems[0], /Use CSV, Excel or JSON, or a mail file \(\.eml\) with one of these attached$/);
});
