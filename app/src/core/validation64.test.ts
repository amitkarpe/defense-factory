// Validation cycle 3, part B (Issue #64): findings 3 and 5, both seen in the lab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { personItems } from "./match.ts";
import { openCounts, summaryCountOk, type LeftOut } from "./ledger.ts";

test("#64/3: one package that needs a person on two servers is one item, as the counter says", () => {
  const cves = ["CVE-2024-6387"], reason = "The scanner shows no finding, but the installed version is older than the advisory's.";
  assert.equal(personItems([{ server: "defense-factory-lab-a", pkg: "openssh", reason, cves }, { server: "defense-factory-lab-b", pkg: "openssh", reason, cves }]), 1);
  assert.equal(personItems([{ server: "a", pkg: "openssh", reason, cves }, { server: "a", pkg: "sudo", reason, cves }, { server: "b", pkg: "OpenSSH", reason, cves }]), 2);
  assert.equal(personItems([]), 0);
});

test("#64/5: an AI summary with a wrong number of open items is left out; the right number or no number is kept", () => {
  // The lab run: 2 skipped on purpose and 2 that need a person. The AI wrote "two items remain open".
  assert.equal(summaryCountOk("Two servers were fully fixed, but two items remain open due to skips or older versions still present.", 4), false);
  assert.equal(summaryCountOk("Two servers were fully fixed. Four items remain open: two skipped on purpose and two that need a person.", 4), true);
  assert.equal(summaryCountOk("Two servers were fully fixed; 4 items are still open.", 4), true);
  assert.equal(summaryCountOk("Two servers were fully fixed. Some items are still open.", 4), true);
  assert.equal(summaryCountOk("Both servers were fixed and no items remain open.", 0), true);
  assert.equal(summaryCountOk("Both servers were fixed and no items remain open.", 3), false);
  // A breakdown after the open count is fine; a "no …" before it is not the open count.
  assert.equal(summaryCountOk("Four items remain open: two packages skipped on purpose and two problems that need a person.", 4), true);
  assert.equal(summaryCountOk("There were no new items, and 4 items remain open.", 4), true);
  // A count of other things, or in a sentence that does not speak of open items, is not checked.
  assert.equal(summaryCountOk("Two servers were fixed. Two packages were updated on each.", 4), true);

  const left = (kind: LeftOut["kind"]): LeftOut => ({ kind, what: "x", servers: [], cves: [], note: "" });
  assert.deepEqual(openCounts(["lab-b: curl. Not fixed."], [left("skipped"), left("skipped"), left("person"), left("person")]),
    { still_open_total: 5, not_fixed: 1, skipped_on_purpose: 2, needs_a_person: 2, could_not_read: 0 });
});
