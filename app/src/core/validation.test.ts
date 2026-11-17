// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a file or a row that cannot be read stays open on the list, the proof and the Audit line.
// The findings of the independent validation (Issues #56 and #57): the proof and the log tell the whole truth.
// They run the sample backend end to end, with a provider that answers at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdvisory } from "./advisory.ts";
import { leftOutOf, readLedger, unreadRows, type Store } from "./ledger.ts";
import type { FixProvider } from "./run.ts";
import { searchLog } from "./transfer.ts";
import { sampleBackend, type Backend, type DropAnswer } from "../backend.ts";
import type { FixGroup } from "./match.ts";
import { SAMPLE_TEAM_LEADER } from "./sample.ts";
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME, SAMPLE_SERVERS } from "./samplenotice.ts";

function memoryStore(): Store {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}
const quick = (): FixProvider => ({ mode: "MOCK", apply: async () => "applied", check: async () => "fixed" });
const sample = (store = memoryStore()) => ({ store, backend: sampleBackend(SAMPLE_SERVERS, quick, store) });
/** Approves a sample fix to the end. A critical fix (curl) also needs the Team leader's second approval, as in the lab. */
async function approveAll(backend: Backend, a: DropAnswer, chosen: FixGroup[]) {
  const r = await backend.approve(a, chosen, () => undefined);
  return "pendingId" in r ? backend.second!(r, SAMPLE_TEAM_LEADER, () => undefined) : r;
}
const groupsOf = (a: DropAnswer, ...pkgs: string[]) => a.match.groups.filter((g) => pkgs.includes(g.pkg));

test("#57/2: a file that cannot be read is never an all-clear", async () => {
  const png = String.fromCharCode(0x89) + "PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR��";
  const files: [string, string, RegExp][] = [
    ["empty.csv", "", /the file is empty/],
    ["notice.txt", "Please patch OpenSSH now. CVE-2024-6387 is being used by attackers.", /the first line must name the columns/],
    ["scanner-export.csv", "Vulnerability ID,Product,Patched In\nCVE-2023-38545,curl,8.4.0\nCVE-2022-3602,openssl,3.0.7\n", /no column for package and fixed_version/],
    ["broken.json", '{"items": [ {"cve": "CVE-2023-38545",', /not valid JSON/],
    ["photo.png", png, /not a text file/],
  ];
  for (const [name, text, why] of files) {
    const r = parseAdvisory(text, name);
    assert.equal(r.items.length, 0, name);
    assert.equal(unreadRows(r.problems).length, 1, name);
    assert.match(r.problems[0], why, name);
    const { store, backend } = sample();
    const a = await backend.drop([{ name, text }], []);
    assert.equal(a.itemCount, 0);
    assert.equal(a.match.groups.length, 0);
    // The Audit line says "could not be read", not "0 items read, 0 servers affected".
    assert.match(readLedger(store)[0].outcome, /^Could not be read\. A person reads it\./, name);
  }
});

test("#57/1: a row that cannot be read stays open on the list, the proof and the Audit line", async () => {
  const { store, backend } = sample();
  const good = "cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,critical\n";
  const bad = "cve,package,patched_in,severity\nCVE-2022-3602,openssl,3.0.7,high\n";
  const a = await backend.drop([{ name: "good.csv", text: good }, { name: "bad.csv", text: bad }], []);
  assert.deepEqual(a.match.groups.map((g) => g.pkg), ["curl"]);
  assert.equal(unreadRows(a.problems).length, 1);
  assert.match(readLedger(store)[0].outcome, /Could not read: 1 row\. A person reads it/);
  const proof = await approveAll(backend, a, a.match.groups);
  assert.ok(!("pendingId" in proof));
  assert.deepEqual(proof.leftOut?.map((l) => l.kind), ["unread"]);
  assert.ok(proof.openItems.some((o) => o.startsWith("Could not read: bad.csv")));
  assert.match(readLedger(store)[0].outcome, /^2 of 2 servers fixed and checked\. Could not read: 1 row$/);
});

test("#56/2, #56/3, #56/4: a group skipped on purpose is on the proof, with who and the CVE numbers", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const chosen = groupsOf(a, "curl", "openssl");
  const proof = await approveAll(backend, a, chosen);
  assert.ok(!("pendingId" in proof));
  const skipped = proof.leftOut!.filter((l) => l.kind === "skipped");
  assert.deepEqual(skipped.map((l) => [l.what, l.servers, l.cves, l.by]), [["lodash → 4.17.21", ["lab-app-1", "lab-app-2"], ["CVE-2020-28500"], "L1 ops engineer (you)"]]);
  // The kernel item needs a person: it is open too.
  assert.deepEqual(proof.leftOut!.filter((l) => l.kind === "person").map((l) => l.what), ["kernel"]);
  // "Still open" on the result names the skipped group, not only the kernel item.
  assert.ok(proof.openItems.some((o) => o.includes("lodash → 4.17.21 skipped on purpose by L1 ops engineer (you)")));
  // CVE numbers are on every row of the proof.
  assert.ok(proof.results.every((r) => r.cves?.length));
  assert.match(readLedger(store)[0].outcome, /Skipped on purpose: lodash \(2 servers\)\. Needs a person: 1 item/);
});

test("#56/5: the same advisory again: what was fixed is handled, only what is still open is offered", async () => {
  const { store, backend } = sample();
  const first = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  await approveAll(backend, first, groupsOf(first, "curl", "lodash"));
  const again = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  assert.deepEqual(again.match.groups.map((g) => g.pkg), ["openssl"]);
  assert.ok(again.match.groups[0].skippedAt, "openssl was skipped on purpose before");
  assert.deepEqual(again.match.handled?.map((h) => [h.pkg, h.servers.length]).sort(), [["curl", 2], ["lodash", 2]]);
  // The proof of the earlier fix opens from the "handled before" line.
  const p = await backend.proofById!(again.match.handled![0].entryId);
  assert.ok(p?.results.length);
  assert.match(readLedger(store)[0].outcome, /2 fixes already handled/);
});

test("#57/4: the memory finds sample lines by CVE number, by package and by day, also skipped and declined ones", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  await approveAll(backend, a, groupsOf(a, "curl"));
  const b = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  await backend.decline(b, b.match.groups, "Not now");
  const log = readLedger(store);
  // The openssl drop lines, the fix that skipped it, and the decline that named it (by its CVE number too: #61/12).
  assert.deepEqual(searchLog(log, "CVE-2022-3602").map((e) => e.kind), ["declined", "drop", "approved", "drop"]);
  assert.match(log[0].outcome, /^Nothing ran\. Reason: Not now\. Not fixed: .*CVE-2022-3602/);
  assert.deepEqual(searchLog(log, "openssl").map((e) => e.kind), ["declined", "drop", "approved", "drop"]);
  const day = new Date(log[0].at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  assert.equal(searchLog(log, day).length, log.length);
});

test("left out: the same list in the lab, also for unread notices and register rows", () => {
  const match = { groups: [{ id: "k", pkg: "kernel", fixedVersion: "6", urgency: "soon" as const, cves: ["CVE-1"], servers: [{ name: "a", installed: "5" }], why: "", restart: true }],
    needsPerson: [], notHere: [], unchecked: ["bash (CVE-3)"],
    register: [{ outcome: "person" as const, name: "gitlab", names: ["gitlab"], product: "GitLab", cves: ["CVE-2"], reason: "We patch it by hand." }] };
  const out = leftOutOf(match, [], ["Product register: a note", "x.csv, row 2: no package name"], "Amit", [{ file: "n.txt", rows: [], unread: "No CVE number was found." }]);
  assert.deepEqual(out.map((l) => [l.kind, l.what]), [["skipped", "kernel → 6"], ["person", "GitLab"], ["person", "bash (CVE-3)"], ["unread", "n.txt"], ["unread", "x.csv, row 2: no package name"]]);
  assert.equal(out[0].note, "Not chosen: it needs a restart.");
});

// Sample second approval (Goal 8 on sample data, for the demo films): the L1 ops engineer approves a critical fix first,
// then the Team leader. The same logic as the lab, with sample people only.
test("sample: a critical fix waits for the Team leader; nothing runs on the first approval", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const curl = groupsOf(a, "curl");
  assert.match(curl[0].critical ?? "", /CVE-2023-38545 is rated critical/);
  assert.equal(curl[0].urgency, "urgent");
  assert.ok(!groupsOf(a, "lodash")[0].critical, "lodash is not critical");
  let ran = 0;
  const pending = await backend.approve(a, curl, () => { ran++; });
  assert.ok("pendingId" in pending, "the first approval does not run the fix");
  assert.equal(ran, 0);
  assert.equal(pending.first, "L1 ops engineer (you)");
  assert.deepEqual(pending.managers, [SAMPLE_TEAM_LEADER]);
  assert.match(pending.why[0], /^curl: CVE-2023-38545 is rated critical/);
  const first = readLedger(store)[0];
  assert.deepEqual([first.kind, first.who, first.mode], ["approved-1", "L1 ops engineer (you)", "MOCK"]);
  assert.match(first.outcome, /waits for the Team leader's approval\. Nothing has run yet\./);
  // The engineer who gave the first approval cannot give the second one.
  await assert.rejects(backend.second!(pending, "L1 ops engineer (you)", () => undefined), /only the Team leader/);
  const proof = await backend.second!(pending, SAMPLE_TEAM_LEADER, () => undefined);
  assert.equal(proof.approver, "L1 ops engineer (you)");
  assert.equal(proof.secondApprover, SAMPLE_TEAM_LEADER);
  assert.equal(proof.doer, "Sample data. Nothing real ran.");
  assert.deepEqual(proof.critical?.why, pending.why);
  assert.equal(proof.critical?.receivedAt, readLedger(store).find((e) => e.kind === "drop")!.at, "the clock starts when the notice arrived");
  const done = readLedger(store)[0];
  assert.deepEqual([done.kind, done.who], ["approved", SAMPLE_TEAM_LEADER]);
  assert.match(done.outcome, /^2 of 2 servers fixed and checked/);
  // One approval, one run: the same pending fix cannot run twice.
  await assert.rejects(backend.second!(pending, SAMPLE_TEAM_LEADER, () => undefined), /not known any more/);
});

test("sample: the Team leader declines a critical fix; nothing runs", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const pending = await backend.approve(a, groupsOf(a, "curl", "lodash"), () => undefined);
  assert.ok("pendingId" in pending);
  await backend.declineSecond!(pending, "Not now");
  const line = readLedger(store)[0];
  assert.deepEqual([line.kind, line.who], ["declined", SAMPLE_TEAM_LEADER]);
  assert.match(line.outcome, /^Nothing ran\. The Team leader's approval was not given\. Reason: Not now\. Not fixed: /);
  assert.ok(!readLedger(store).some((e) => e.kind === "approved"), "nothing ran");
  await assert.rejects(backend.second!(pending, SAMPLE_TEAM_LEADER, () => undefined), /not known any more/);
});

test("sample: a fix that is not critical runs on one approval", async () => {
  const { store, backend } = sample();
  const a = await backend.drop([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }], []);
  const proof = await backend.approve(a, groupsOf(a, "lodash"), () => undefined);
  assert.ok(!("pendingId" in proof));
  assert.equal(proof.secondApprover, undefined);
  assert.equal(readLedger(store)[0].kind, "approved");
});
