// Safety rule (docs/TESTING.md): Hostile text shown to an approver: three lines, cut, with control characters gone.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// The notice's own lines beside a "hosted" or "not ours" row (threat model R5, step 2). Pure: no lab, no reader.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_SOURCE_CHARS, MAX_SOURCE_LINES, sourceLines } from "./source.ts";

const file = (text: string, name = "notice.txt") => [{ name, text }];

test("at most three lines, each cut at the limit, with control characters and hidden marks gone", () => {
  const many = Array.from({ length: 10 }, (_, i) => `CVE-2024-0001 line ${i}`).join("\n");
  assert.equal(sourceLines(file(many), [], ["CVE-2024-0001"]).length, MAX_SOURCE_LINES);
  const long = sourceLines(file(`CVE-2024-0001 ${"x".repeat(5000)}`), [], ["CVE-2024-0001"])[0].line;
  assert.ok(long.length <= MAX_SOURCE_CHARS && long.endsWith("…"));
  const hidden = sourceLines(file("CVE-2024-0001\u0000 a‮b​c\t\td"), [], ["CVE-2024-0001"])[0].line;
  assert.equal(hidden, "CVE-2024-0001 a b c d");
});

