import { test } from "node:test";
import assert from "node:assert/strict";
import { decidedFor, decidedIn } from "./decided.ts";
import { searchLog } from "./transfer.ts";
import type { LedgerEntry } from "./ledger.ts";

const line = (id: string, kind: string, more: object = {}): LedgerEntry =>
  ({ id, at: `2026-12-0${id.slice(-1)}T10:00:00Z`, kind, mode: "LAB", who: "Dana", what: "x", outcome: "y", ...more }) as unknown as LedgerEntry;
const result = (server: string, pkg: string, status: string, cves: string[]) => ({ server, pkg, status, cves, checks: 1, note: "" });

const LOG: LedgerEntry[] = [
  line("e1", "approved", { approval: "TEST", proof: { results: [result("web-1", "openssl", "fixed", ["CVE-2026-1000"]), result("web-2", "openssl", "rolled-back", ["CVE-2026-1000"]), result("web-1", "curl", "waiting", ["CVE-2026-2000"])],
    leftOut: [{ kind: "skipped", what: "zlib → 1.3", servers: ["web-1"], cves: ["CVE-2026-3000"], note: "" }] } }),
  line("e2", "declined", { what: "2 servers from n.csv (openssl → 3.5.8)", outcome: "Nothing ran. Reason: like CVE-2026-7777. Not fixed: CVE-2026-1000" }),
  line("e3", "drop", { answers: [{ file: "n.csv", rows: [{ name: "Some service", outcome: "hosted", cves: ["CVE-2026-4000"], appliesTo: "" }, { name: "Old service", outcome: "hosted", cves: ["CVE-2026-4001"], appliesTo: "", seen: { dropId: "e0", file: "o.csv", at: "2026-12-01T00:00:00Z", confirmed: true } }] }] }),
  line("e4", "hosted", { notice: "e3" }),
  line("e5", "deferred", { deferral: { id: "d1", key: "patch:bash@5.2", label: "bash", reason: "r", until: "2026-12-30T00:00:00Z", evidence: { affected: "yes", intel: [{ cve: "CVE-2026-5000" }] } } }),
  line("e6", "declined", { mode: "MOCK", outcome: "Not fixed: CVE-2026-1000" }),
];
const now = new Date("2026-12-09T00:00:00Z");

test("the log's decisions are joined by CVE number, with no new record", () => {
  const all = decidedIn(LOG, "LAB", now);
  assert.deepEqual(all.map((d) => `${d.entryId} ${d.kind} ${d.pkgs[0]}`), ["e5 deferred bash", "e4 hosted Some service", "e2 declined openssl", "e1 fixed openssl", "e1 rolled-back openssl", "e1 skipped zlib"]);
  assert.deepEqual(decidedFor(all, { pkg: "openssl", cves: ["cve-2026-1000"] }).map((d) => d.kind), ["declined", "fixed", "rolled-back"]);
  assert.equal(decidedFor(all, { cves: ["CVE-2026-1000"] }).find((d) => d.kind === "fixed")?.test, true);
  assert.match(decidedFor(all, { cves: ["CVE-2026-5000"] })[0].note, /^Until 30 /);
});

test("no CVE number, another CVE number, a waiting result and sample lines give no history", () => {
  const all = decidedIn(LOG, "LAB", now);
  assert.deepEqual(decidedFor(all, { pkg: "openssl", cves: [] }), []);
  assert.deepEqual(decidedFor(all, { pkg: "openssl", cves: ["CVE-2026-9999"] }), []);
  assert.deepEqual(decidedFor(all, { cves: ["CVE-2026-2000"] }), []);
  assert.deepEqual(decidedFor(all, { cves: ["CVE-2026-7777"] }), []);
  assert.equal(decidedIn(LOG, "MOCK", now).length, 1);
});

test("a deferral that a person ended says so", () => {
  const all = decidedIn([...LOG, line("e7", "deferral-ended", { deferral: { id: "d1" } })], "LAB", now);
  assert.match(all.find((d) => d.kind === "deferred")!.note, /^Ended by a person on 7 /);
});

test("a record's own line is found by its id, however old it is", () => {
  const long = Array.from({ length: 300 }, (_, i) => line(`other-${i}-1`, "drop"));
  assert.deepEqual(searchLog([...long, LOG[1]], decidedIn(LOG, "LAB", now).find((d) => d.kind === "declined")!.entryId).map((e) => e.id), ["e2"]);
});
