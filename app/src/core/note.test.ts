import { test } from "node:test";
import assert from "node:assert/strict";
import { decidedFor, decidedIn } from "./decided.ts";
import type { LedgerEntry } from "./ledger.ts";
import { noteOf, readNote } from "./note.ts";
import { makeExport, readImport, searchLog } from "./transfer.ts";

const PARTS = [{ label: "What" as const, lines: [{ text: "openssl needs an update.", source: "row field: packages" }] }];
const NOTE = noteOf({ name: "notice.csv", packages: [{ package: "openssl", cves: "CVE-2026-1000, CVE-2026-1001" }], state: "CVE-2026-9999" }, PARTS, "a".repeat(32));
const LINE: LedgerEntry = { id: "n1", at: "2026-12-09T01:00:00Z", kind: "note", mode: "LAB", who: "Dana", what: "notice.csv", outcome: "AI answer, not checked.", note: NOTE };

test("a note takes its CVE numbers and packages from the row, not from other words", () => {
  assert.deepEqual([NOTE.pkgs, NOTE.cves], [["openssl"], ["CVE-2026-1000", "CVE-2026-1001"]]);
});

test("a note survives export and import, and is found by search and by the row's CVE number", () => {
  const read = readImport(JSON.parse(JSON.stringify(makeExport([LINE]))), new Set());
  assert.deepEqual([read.add.length, read.refused], [1, 0]);
  assert.deepEqual(read.add[0].note, NOTE);
  assert.equal(searchLog(read.add, "CVE-2026-1001 openssl").length, 1);
  assert.equal(searchLog(read.add, "needs an update").length, 0); // the answer words are not searched
  const found = decidedFor(decidedIn(read.add), { cves: ["CVE-2026-1000"] });
  assert.deepEqual([found[0].kind, found[0].imported], ["note", true]);
});

test("a note line with a broken or sourceless note is refused on import", () => {
  for (const note of [undefined, { ...NOTE, parts: [{ label: "What", lines: [{ text: "x", source: "" }] }] }, { ...NOTE, cves: ["<b>"] }, { ...NOTE, pkgs: ["<img>"] }, { ...NOTE, label: "a\u0007b" }]) {
    assert.equal(readNote(note), null);
    const read = readImport(JSON.parse(JSON.stringify(makeExport([{ ...LINE, note: note as LedgerEntry["note"] }]))), new Set());
    assert.deepEqual([read.add.length, read.refused], [0, 1]);
  }
});

test("a note of a row with no usable name still survives export and import", () => {
  const note = noteOf({ name: " \u0007 ", packages: [] }, PARTS, "");
  assert.equal(note.label, "a row");
  assert.deepEqual(readNote(JSON.parse(JSON.stringify(note))), note);
});
