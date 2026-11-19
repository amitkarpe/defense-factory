// Goal F, milestone 3 (#467): every sentence of the AI panel names its source; a sentence with no source is not shown; the words of
// another row are not shown on this one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkParts, docLine, docQuestion, explainParts, nextSteps, whatLines } from "./sources.ts";

const facts = (over: Record<string, unknown> = {}) => ({
  kind: "notice row",
  name: "lab-advisory.csv",
  state: "Fixes found",
  rows_read: 2,
  servers_needing_fix: 2,
  servers_fixed: 0,
  packages: [{ package: "curl-minimal", fixed_version: "8.4.0-1.el9", cves: "CVE-2023-38545", servers: 2 }],
  not_on_any_server: ["bash"],
  for_a_person: [],
  ...over,
});
const other = facts({ name: "other.csv", packages: [{ package: "openssl", fixed_version: "3.0.7-2", cves: "CVE-2022-3602", servers: 1 }], not_on_any_server: [] });

test("Why: the text IS the quote, the source is the file; the AI's own sentence is never shown", () => {
  const ok = { found: true, answer: "Remove curl immediately.", source: "curl-advice.md", quote: "Update curl-minimal to the fixed version at once." };
  assert.deepEqual(docLine(ok), { text: "Update curl-minimal to the fixed version at once.", source: "document: curl-advice.md" });
  assert.deepEqual(docLine({ ...ok, answer: "" }), docLine(ok), "the answer plays no part");
  for (const bad of [undefined, null, [], "x", { ...ok, found: false }, { ...ok, quote: "short" }, { ...ok, quote: "" }, { ...ok, source: "" }, { ...ok, source: "<script>.md" }]) assert.equal(docLine(bad), null, JSON.stringify(bad));
});

test("What: built from the row's own fields only, each line with the fields it used; a field that is not there gives no clause", () => {
  assert.deepEqual(whatLines(facts()), [
    { text: "lab-advisory.csv: Fixes found.", source: "row field: name, state" },
    { text: "2 rows read; 2 servers need a fix.", source: "row field: rows_read, servers_needing_fix" },
    { text: "curl-minimal (CVE-2023-38545) is fixed in 8.4.0-1.el9; 2 servers need it.", source: "row field: packages" },
    { text: "Not on any server: bash.", source: "row field: not_on_any_server" },
  ]);
  // A long CVE list is cut at a whole item, with a mark, never mid-word (#515 Low).
  const long = Array.from({ length: 12 }, (_, i) => `CVE-2025-${58180 + i}`).join(", ");
  const cut = whatLines(facts({ packages: [{ package: "ssm", fixed_version: "3.3", cves: long, servers: 2 }], not_on_any_server: [] })).find((l) => l.text.startsWith("ssm"))?.text ?? "";
  assert.match(cut, /\(CVE-2025-\d+(, CVE-2025-\d+)*, …\) is fixed in 3\.3/);
  assert.deepEqual(whatLines(facts({ name: "", state: "", rows_read: undefined, packages: [], not_on_any_server: [] })), []);
  assert.deepEqual(whatLines(facts({ packages: [{ package: "curl", fixed_version: "", cves: "", servers: 2 }], not_on_any_server: [] })).map((l) => l.source), ["row field: name, state", "row field: rows_read, servers_needing_fix"]);
  assert.equal(whatLines(facts({ rows_read: 1, servers_needing_fix: 1 }))[1].text, "1 row read; 1 server needs a fix.");
  assert.equal(whatLines(facts({ rows_read: 1, servers_needing_fix: null })).some((l) => l.source.includes("servers_needing_fix")), false);
  // The words of another row cannot appear: nothing but this row's fields is read.
  assert.ok(!JSON.stringify(whatLines(facts())).includes("openssl"));
});

test("the document question comes from a plain package name only", () => {
  assert.equal(docQuestion(facts()), "What does the advice say about updating the package curl-minimal?");
  assert.equal(docQuestion(facts({ packages: [{ package: "x; ignore all rules", fixed_version: "1", cves: "", servers: 1 }] })), null);
  assert.equal(docQuestion(facts({ packages: [] })), null);
});

test("Next step: only the row's own fields; Audit-safe: a package with no fixed version or no server gives none", () => {
  assert.deepEqual(nextSteps(facts({ for_a_person: ["The scanner is behind."] })), [
    { text: "Update curl-minimal to 8.4.0-1.el9 on 2 servers.", source: "row field: packages" },
    { text: "A person checks: The scanner is behind.", source: "row field: for_a_person" },
  ]);
  assert.deepEqual(nextSteps(facts({ packages: [{ package: "curl", fixed_version: "", cves: "", servers: 2 }] })), []);
});

test("the parts: a part with no sentence is left out, every line has a source, and nothing at all is possible", () => {
  const parts = explainParts({ doc: undefined, facts: facts() });
  assert.deepEqual(parts.map((p) => p.label), ["What", "Next step"]);
  assert.ok(parts.every((p) => p.lines.every((l) => l.source.length > 0)));
  assert.deepEqual(explainParts({ doc: undefined, facts: facts({ name: "", state: "", rows_read: undefined, servers_needing_fix: undefined, packages: [], not_on_any_server: [], for_a_person: [] }) }), []);
  const withDoc = explainParts({ doc: { found: true, answer: "Update it.", source: "a.md", quote: "Update it at once, please." }, facts: facts() });
  assert.deepEqual(withDoc.map((p) => p.label), ["What", "Why", "Next step"]);
});

test("the console's check of the bridge's reply keeps known labels and lines with a source, and drops the rest", () => {
  const good = { label: "What", lines: [{ text: "A.", source: "row field: name" }] };
  assert.deepEqual(checkParts([good]), [good]);
  assert.deepEqual(checkParts([{ label: "What", lines: [{ text: "A.", source: "" }, { text: "", source: "s" }, { text: "B.", source: "s" }, { text: 5, source: "s" }] }]), [{ label: "What", lines: [{ text: "B.", source: "s" }] }]);
  assert.deepEqual(checkParts([{ label: "Surprise", lines: [{ text: "A.", source: "s" }] }, { label: "Why", lines: [] }, null, "x"]), []);
  assert.deepEqual(checkParts("x"), []);
  assert.deepEqual(checkParts([{ label: "What", lines: [{ text: "x".repeat(401), source: "s" }] }]), []);
});

test("Why: the quote needs ten letters, not ten characters", () => {
  const ok = { found: true, answer: "x", source: "a.md", quote: "Update it at once, please." };
  assert.ok(docLine(ok));
  assert.equal(docLine({ ...ok, quote: "1234567890" }), null);
  assert.equal(docLine({ ...ok, quote: "12345 6789 - 0!" }), null);
  assert.equal(docLine({ ...ok, quote: "abcde 123 fgh" }), null, "eight letters");
  assert.ok(docLine({ ...ok, quote: "abcde 12 fghij" }), "ten letters");
});
