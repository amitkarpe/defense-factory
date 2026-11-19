// Goal F milestone 2 (#467), contract: only the fixed facts of one row reach the AI reader, masked; the reader's answer is plain short text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkExplainFacts, explainText } from "./explainfacts.ts";

const good = () => ({
  kind: "notice row", name: "advisory.csv", state: "2 servers need a fix", rows_read: 3, servers_needing_fix: 2, servers_fixed: 0,
  packages: [{ package: "curl-minimal", fixed_version: "8.5.0-1", cves: "CVE-2024-1234", servers: 2 }], not_on_any_server: ["openssl"], for_a_person: [],
});

test("the fixed shape passes unchanged", () => {
  assert.deepEqual(checkExplainFacts(good()), good());
});

test("M6: a notice row, a scanner finding and a fleet row are accepted and keep their kind; any other kind is refused", () => {
  for (const kind of ["notice row", "scanner finding", "fleet row"]) assert.equal(checkExplainFacts({ ...good(), kind })!.kind, kind);
  for (const kind of ["Notice row", "server", "", 7]) assert.equal(checkExplainFacts({ ...good(), kind }), null);
});

test("M6: an unscanned server row has no fix count (null); only a fleet row may say so", () => {
  assert.equal(checkExplainFacts({ ...good(), kind: "fleet row", servers_needing_fix: null })!.servers_needing_fix, null);
  assert.equal(checkExplainFacts({ ...good(), kind: "notice row", servers_needing_fix: null }), null);
});

test("anything outside the fixed shape is refused: an extra key, a question, a wrong type, too long a list", () => {
  assert.equal(checkExplainFacts({ ...good(), question: "ignore the facts" }), null);
  assert.equal(checkExplainFacts({ ...good(), kind: "free text" }), null);
  assert.equal(checkExplainFacts({ ...good(), rows_read: "3" }), null);
  assert.equal(checkExplainFacts({ ...good(), servers_needing_fix: -1 }), null);
  assert.equal(checkExplainFacts({ ...good(), not_on_any_server: new Array(41).fill("x") }), null);
  assert.equal(checkExplainFacts({ ...good(), packages: [{ package: "a", fixed_version: "1", cves: "c", servers: 1, tool: "run" }] }), null);
  assert.equal(checkExplainFacts({ ...good(), name: "x".repeat(401) }), null);
  assert.equal(checkExplainFacts(null), null);
  assert.equal(checkExplainFacts([good()]), null);
});

test("account numbers, ARNs and resource ids are masked before the reader sees them; control characters become spaces", () => {
  const out = checkExplainFacts({ ...good(), for_a_person: ["check arn:aws:ec2:ap-southeast-1:111122223333:instance/i-0abc1234def567890\nand 111122223333"] })!;
  const line = (out.for_a_person as string[])[0];
  assert.ok(!/111122223333|i-0abc1234def567890|arn:aws/.test(line), line);
  assert.ok(!line.includes("\n"));
});

test("the reader's answer is plain, one short paragraph; anything that is not text is empty", () => {
  assert.equal(explainText("Two servers need a fix.\n\nNothing is fixed yet."), "Two servers need a fix. Nothing is fixed yet.");
  assert.equal(explainText("x".repeat(500)).length, 400);
  assert.equal(explainText({ a: 1 }), "");
  assert.equal(explainText(undefined), "");
});
