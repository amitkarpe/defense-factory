// The notice's own lines beside a "hosted" or "not ours" row (threat model R5, step 2). Pure: no lab, no reader.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_SOURCE_CHARS, MAX_SOURCE_LINES, sourceLines } from "./source.ts";

const file = (text: string, name = "notice.txt") => [{ name, text }];

test("a line with the CVE number comes before a line with only the name", () => {
  const out = sourceLines(file("Confluence is popular.\nCVE-2023-22515 hits Confluence Data Center.\nOther line."), ["Confluence"], ["CVE-2023-22515"]);
  assert.deepEqual(out.map((l) => l.line), ["CVE-2023-22515 hits Confluence Data Center.", "Confluence is popular."]);
});

test("a name is a whole word, in any case; a part of a longer word does not count", () => {
  assert.equal(sourceLines(file("We run LOG4J here."), ["log4j"], []).length, 1);
  assert.equal(sourceLines(file("opensslx is not openssl"), ["openssl"], []).length, 1);
  assert.equal(sourceLines(file("opensslx only"), ["openssl"], []).length, 0);
});

test("a name or a number that the notice does not hold gives no line: the page says so", () => {
  assert.deepEqual(sourceLines(file("Nothing useful in this notice."), ["confluence"], ["CVE-2023-22515"]), []);
  // The reader invented the row: the number is not in the text.
  assert.deepEqual(sourceLines(file("CVE-2024-0001 in curl"), ["curl"], ["CVE-2099-9999"]).map((l) => l.line), ["CVE-2024-0001 in curl"]);
  assert.deepEqual(sourceLines(file("CVE-2024-0001"), [], ["CVE-2099-9999"]), []);
});

test("names shorter than three characters are not searched", () => {
  assert.deepEqual(sourceLines(file("go is a language"), ["go"], []), []);
});

test("regular expression characters in a name or number do nothing", () => {
  assert.deepEqual(sourceLines(file("anything at all"), [".*", "(a|b)+"], [".*"]), []);
  assert.equal(sourceLines(file("libstdc++ is old"), ["libstdc++"], []).length, 1);
});

test("at most three lines, each cut at the limit, with control characters and hidden marks gone", () => {
  const many = Array.from({ length: 10 }, (_, i) => `CVE-2024-0001 line ${i}`).join("\n");
  assert.equal(sourceLines(file(many), [], ["CVE-2024-0001"]).length, MAX_SOURCE_LINES);
  const long = sourceLines(file(`CVE-2024-0001 ${"x".repeat(5000)}`), [], ["CVE-2024-0001"])[0].line;
  assert.ok(long.length <= MAX_SOURCE_CHARS && long.endsWith("…"));
  const hidden = sourceLines(file("CVE-2024-0001\u0000 a‮b​c\t\td"), [], ["CVE-2024-0001"])[0].line;
  assert.equal(hidden, "CVE-2024-0001 a b c d");
});

test("the same line in the same file shows once; two files keep their own names", () => {
  const out = sourceLines([...file("CVE-2024-0001 x\nCVE-2024-0001 x", "a.txt"), ...file("CVE-2024-0001 x", "b.txt")], [], ["CVE-2024-0001"]);
  assert.deepEqual(out.map((l) => l.file), ["a.txt", "b.txt"]);
});

test("Windows and old Mac line ends, and blank lines", () => {
  assert.deepEqual(sourceLines(file("a\r\n\r\nCVE-2024-0001 b\rc"), [], ["CVE-2024-0001"]).map((l) => l.line), ["CVE-2024-0001 b"]);
});
