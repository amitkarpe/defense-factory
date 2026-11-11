// The Low findings of validation cycles 4 and 5 (Issues #75 and #80), on fake data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { howFixed } from "./match.ts";
import { batchesOf, batchPlanText } from "./batches.ts";
import { snapshotLine, summaryCountOk, whoShown, type Undo } from "./ledger.ts";
import { readEvents } from "./trail.ts";
import { mailNote } from "./eml.ts";
import { answersFor, countOutcomes, showOutcomes } from "./notice.ts";
import type { MatchResult } from "./match.ts";

test("#75/3 and #91: the fix row says batches and names no number; the plan is counted from the real batches", () => {
  const row = howFixed("wget", undefined, true);
  assert.equal(row, "AWS Systems Manager runs the fixed update command (dnf) in batches, with a health check after each, then reads the version back.");
  assert.doesNotMatch(row, /\d|one server at a time|at a time/); // a fixed "2 at a time" was wrong for 2 servers (1 + 1)
  assert.doesNotMatch(howFixed("kernel", undefined, true, true), /one server at a time/);
  assert.match(howFixed("kernel", undefined, true, true), /It restarts each server, then reads the version back\.$/);
  // The plan comes from batchesOf: the same batches that the run does.
  for (const n of [2, 3, 4, 5, 6]) {
    const sizes = batchesOf(Array.from({ length: n })).map((b) => b.length);
    const text = batchPlanText(n);
    if (n <= 2) assert.match(text, /one after the other/);
    else assert.ok(text.includes(`${n} servers in ${sizes.length} batches: the first server alone, then ${sizes.slice(1).map((k) => `${k} server${k === 1 ? "" : "s"}`).join(", then ")},`), text);
  }
  assert.equal(batchPlanText(3), "3 servers in 2 batches: the first server alone, then 2 servers, with a health check after each batch");
  assert.equal(batchPlanText(4), "4 servers in 3 batches: the first server alone, then 2 servers, then 1 server, with a health check after each batch");
});

test("#75/4: a send of the health check is a read-only call, for the old name and for a named lab", () => {
  const send = (doc: string, extra = {}) => ({ CloudTrailEvent: JSON.stringify({ eventTime: "2026-11-11T00:09:39Z", eventName: "SendCommand", eventSource: "ssm.amazonaws.com", readOnly: false,
    userIdentity: { type: "AssumedRole", arn: "arn:aws:sts::1:assumed-role/defense-factory-bridge/s" }, requestParameters: { documentName: doc }, ...extra }) });
  const { writes, reads } = readEvents([send("defense-factory-health"), send("defense-factory-lab-validator-health"), send("defense-factory-update-packages"), send("someone-else-health")], "defense-factory-bridge", "s");
  assert.equal(reads, 2);
  assert.deepEqual(writes.map((w) => w.detail), ["defense-factory-update-packages", "someone-else-health"]);
  // A health send that AWS refused stays in the list, so its failure shows.
  assert.deepEqual(readEvents([send("defense-factory-health", { errorCode: "AccessDenied" })], "defense-factory-bridge", "s").writes.map((w) => w.failed), ["AccessDenied"]);
});

test("#75/5: the proof says that snapshots were taken, and what became of them", () => {
  assert.equal(snapshotLine({}), "");
  assert.equal(snapshotLine({ snapshotsTaken: 4, snapshotsDeleted: 4 }), "📸 Before the fix, a snapshot of the disk was taken on 4 servers. No roll-back was needed, so they were deleted.");
  assert.equal(snapshotLine({ snapshotsTaken: 1, snapshotsDeleted: 1 }), "📸 Before the fix, a snapshot of the disk was taken on 1 server. No roll-back was needed, so it was deleted.");
  assert.equal(snapshotLine({ snapshotsTaken: 3 }), "📸 Before the fix, a snapshot of the disk was taken on 3 servers. They are kept while a roll-back is open.");
  const done: Undo = { server: "b", pkg: "wget", transaction: 0, packages: [], how: "snapshot", state: "done", note: "" };
  assert.match(snapshotLine({ snapshotsTaken: 3, snapshotsDeleted: 3, undo: [done] }), /The roll-back is done, so they were deleted\.$/);
  assert.match(snapshotLine({ snapshotsTaken: 4, snapshotsDeleted: 3 }), /3 of 4 were deleted\. A person checks the rest/);
});

test("#61/10: a line with no approval never shows the words 'approval by agent'", () => {
  assert.equal(whoShown({ kind: "drop", who: "TEST approval by agent" }), "Test agent");
  assert.equal(whoShown({ kind: "cost-check", who: "TEST approval by agent, as Sample Ops One (Ops engineer)" }), "Sample Ops One (Ops engineer)");
  assert.equal(whoShown({ kind: "drop", who: "Ops engineer (you)" }), "Ops engineer (you)");
  // A line that carries an approval keeps it.
  assert.equal(whoShown({ kind: "approved", who: "TEST approval by agent" }), "TEST approval by agent");
});

test("#80/2: two notices that could not be read are two items, in the counter as in the headline", () => {
  const none: MatchResult = { groups: [], needsPerson: [], notHere: [] };
  const answers = answersFor([{ file: "headers-only.eml", items: [], unread: "No CVE number was found." }, { file: "deep-forward.eml", items: [], unread: "No CVE number was found." }], none);
  assert.equal(countOutcomes(answers).person, 2);
  assert.equal(showOutcomes(answers), "Needs a person: 2");
  assert.equal(countOutcomes(answers.slice(0, 1)).person, 1);
});

test("#80/3: a mail whose attachment could not be read does not say that it was read", () => {
  const mail = { subject: "broken", from: "", skipped: [] as string[] };
  assert.equal(mailNote("broken-mime.eml", mail, 0, 1), '✉️ broken-mime.eml: "broken". 1 attachment could not be read.');
  assert.equal(mailNote("m.eml", mail, 2, 1), '✉️ m.eml: "broken". 2 attachments were read. 1 attachment could not be read.');
  assert.equal(mailNote("m.eml", { subject: "", from: "Desk", skipped: ["logo.png (this kind of file is not read)"] }, 1, 0),
    "✉️ m.eml: a mail from Desk. 1 attachment was read. Not read: logo.png (this kind of file is not read).");
  assert.equal(mailNote("m.eml", mail, 0, 0), '✉️ m.eml: "broken". No attachment was read.');
});

test("Codex on PR 78: a server count after the verb is checked too", () => {
  const counts = { open: 2, fixed: 2 };
  assert.equal(summaryCountOk("The fix patched three servers.", 2, counts), false);
  assert.equal(summaryCountOk("The fix patched two servers.", 2, counts), true);
  assert.equal(summaryCountOk("wget was fixed on three servers.", 2, counts), false);
  assert.equal(summaryCountOk("wget was fixed on two servers.", 2, counts), true);
  // A count further on in the sentence is not the object of the verb.
  assert.equal(summaryCountOk("wget was fixed, and the run touched four servers.", 2, counts), true);
});
