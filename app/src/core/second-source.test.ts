// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a row is safe only when every installed copy is at or above a fixed version that the notice did not write.
// Cut down from the full file: the other cases are walked by the ALAS and OSV pilot steps.
import test from "node:test";
import assert from "node:assert/strict";
import type { Installed } from "./lab.ts";
import { readBackAgrees } from "./notice.ts";

test("readBackAgrees: needs a fixed version from another source; every installed copy must be at or above one; nothing to compare is not agreement", () => {
  const two = new Map<string, Installed>([["a", { kernel: "", packages: new Map([["x", ["2.0-1"]]]) }], ["b", { kernel: "", packages: new Map([["x", ["1.0-1"]]]) }]]);
  assert.equal(readBackAgrees(two, () => ["2.0-1"])("x", "CVE-1"), false); // one copy is below
  assert.equal(readBackAgrees(two, () => ["1.0-1"])("x", "CVE-1"), true);
  assert.equal(readBackAgrees(two, () => ["3.0-1", "1.0-1"])("x", "CVE-1"), true); // at or above one of the named lines
  assert.equal(readBackAgrees(two, () => [])("x", "CVE-1"), false); // no source other than the notice
  assert.equal(readBackAgrees(two, () => ["1.0-1"])("y", "CVE-1"), false); // not installed
});
