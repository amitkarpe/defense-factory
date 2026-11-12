// Team memory (Goal 31, Issue #168): what one lab confirmed reaches another lab through the shared table. No AWS here.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LedgerEntry } from "./ledger.ts";
import { seenBefore } from "./memory.ts";
import { MAX_LINE_CHARS, readScan, toDynamo, toFile, toSend } from "./team.ts";
import { readImport } from "./transfer.ts";

const drop: LedgerEntry = { id: "d1", at: "2026-11-01T00:00:00Z", kind: "drop", mode: "LAB", who: "a", what: "n.txt", outcome: "",
  answers: [{ file: "n.txt", rows: [{ outcome: "hosted", name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "" }] }] };
const confirm: LedgerEntry = { id: "h1", at: "2026-11-01T00:01:00Z", kind: "hosted", mode: "LAB", who: "a", what: "Confluence", outcome: "", notice: "d1", approval: "HUMAN" };
const row = [{ outcome: "hosted" as const, name: "confluence", names: ["confluence"], cves: ["CVE-2023-22515"], reason: "", product: "Confluence" }];

test("a notice confirmed in lab A is 'confirmed before' in an empty lab B, through the table's item shape", () => {
  const sent = toSend([drop, confirm], "fixer", new Map());
  assert.equal(sent.items.length, 2);
  // What DynamoDB returns for those items, read back, checked like any import.
  const items = readScan({ Items: sent.items.map(toDynamo) });
  const { file, unreadable } = toFile(items);
  assert.equal(unreadable, 0);
  const read = readImport(file, new Set());
  assert.equal(read.add.length, 2);
  assert.ok(read.add.every((e) => e.imported));
  // Lab B had nothing: no memory. With the lines: remembered, with who and when.
  assert.equal(seenBefore(row, [])[0].before, undefined);
  const before = seenBefore(row, read.add)[0].before;
  assert.equal(before?.confirmedAt, "2026-11-01T00:01:00Z");
  assert.equal(before?.by, "a");
});

test("only own lab lines of the memory kinds are sent: not imported, not sample, not a promotion", () => {
  const rest: LedgerEntry[] = [
    { ...drop, id: "imp", imported: "2026-11-02T00:00:00Z" },
    { ...drop, id: "mock", mode: "MOCK" },
    { ...drop, id: "promo", kind: "promoted" },
    { ...drop, id: "patch", kind: "patched" },
    { ...drop, id: "ok" },
  ];
  assert.deepEqual(toSend(rest, "x", new Map()).items.map((i) => i.id), ["ok"]);
});

test("a line is sent again only when a patch changed it", () => {
  const first = toSend([drop], "x", new Map());
  const sent = new Map(first.items.map((i) => [i.id, i.line]));
  assert.equal(toSend([drop], "x", sent).items.length, 0);
  assert.equal(toSend([{ ...drop, outcome: "changed" }], "x", sent).items.length, 1);
});

test("a line that is too long stays on this Mac and is counted", () => {
  const big: LedgerEntry = { ...drop, id: "big", what: "x".repeat(MAX_LINE_CHARS) };
  const r = toSend([big, drop], "x", new Map());
  assert.equal(r.tooBig, 1);
  assert.deepEqual(r.items.map((i) => i.id), ["d1"]);
});

test("a damaged item or a scan with no items gives nothing, not a crash", () => {
  assert.deepEqual(readScan(null), []);
  assert.deepEqual(readScan({ Items: [{ id: { S: "a" } }, { id: { S: "b" }, at: { S: "t" }, lab: { S: "l" }, line: { S: "{nope" } }] }).length, 1);
  assert.equal(toFile(readScan({ Items: [{ id: { S: "b" }, at: { S: "t" }, lab: { S: "l" }, line: { S: "{nope" } }] })).unreadable, 1);
});

test("a line written by someone else is checked like any import: a promotion or a sample line is never taken in", () => {
  const { file, unreadable } = toFile([{ id: "z", at: "t", lab: "evil", line: JSON.stringify({ ...drop, id: "z", kind: "promoted" }) },
    { id: "y", at: "t", lab: "evil", line: JSON.stringify({ ...drop, id: "y", mode: "MOCK" }) }]);
  assert.equal(unreadable, 1); // the promotion never leaves the table
  const read = readImport(file, new Set());
  assert.equal(read.add.length, 0);
  assert.equal(read.refused, 1);
});
