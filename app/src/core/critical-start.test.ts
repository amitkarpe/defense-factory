// Goal AA (#617): where the critical clock starts, and one clock for each finding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockFor, mailDateOf, openClocks, startOf } from "./critical.ts";
import type { LedgerEntry } from "./ledger.ts";

const DAY = 86400_000;
const iso = (t: number) => new Date(t).toISOString();
const RECORDED = "2026-12-09T10:00:00.000Z";
const rec = Date.parse(RECORDED);

test("the mail's Date line is read from the head of the notice text; no usable date gives nothing", () => {
  assert.equal(mailDateOf("Subject: x\nFrom: a@b\nDate: Mon, 07 Dec 2026 10:00:00 +0000\n\nBody"), "2026-12-07T10:00:00.000Z");
  assert.equal(mailDateOf("Subject: x\nDate: not a date\n\nBody"), undefined);
  assert.equal(mailDateOf("cve,package\nCVE-2026-0001,openssl"), undefined);
  assert.equal(mailDateOf(`${"line\n".repeat(20)}Date: Mon, 07 Dec 2026 10:00:00 +0000`), undefined); // not in the head
  assert.equal(mailDateOf("Subject: x\nFrom: a@b\n\n> Date: Mon, 07 Dec 2026 10:00:00 +0000\nDate: Mon, 07 Dec 2026 10:00:00 +0000"), undefined); // after the head
});

test("the clock starts at the mail's date when it is believable, never later than the recording", () => {
  const two = iso(rec - 2 * DAY);
  assert.deepEqual(startOf(two, RECORDED), { at: two, from: "mail", text: "Counted from the mail's own date, 7 Dec 2026." });
  assert.deepEqual(startOf(undefined, RECORDED), { at: RECORDED, from: "recorded", text: "" });
  const future = startOf(iso(rec + 3 * DAY), RECORDED);
  assert.equal(future.from, "future");
  assert.equal(future.at, RECORDED);
  assert.match(future.text, /in the future/);
  // A few minutes ahead is clock difference, not a forged date.
  assert.equal(startOf(iso(rec + 5 * 60_000), RECORDED).from, "mail");
  assert.equal(Date.parse(startOf(iso(rec + 5 * 60_000), RECORDED).at) <= rec + 5 * 60_000, true);
});

test("a forged early date is capped at 30 days, and the page says so", () => {
  const s = startOf(iso(rec - 400 * DAY), RECORDED);
  assert.equal(s.from, "capped");
  assert.equal(s.at, iso(rec - 30 * DAY));
  assert.match(s.text, /at most 30 days/);
});

const drop = (id: string, at: string, file: string, cve: string, start?: ReturnType<typeof startOf>): LedgerEntry => ({
  id, at, kind: "drop", mode: "LAB", who: "x", what: file, outcome: "",
  answers: [{ file, critical: [{ cve, why: "rated" }], rows: [{ outcome: "fix", name: "rsync", cves: [cve], appliesTo: "2 servers" }], ...(start ? { start } : {}) }],
});

test("the reply page clock counts from the mail's date: about a day left for a mail dated two days ago", () => {
  const d = drop("d1", RECORDED, "n.eml", "CVE-2026-0001", startOf(iso(rec - 2 * DAY), RECORDED));
  const c = clockFor([d], "d1", "n.eml", new Date(rec + 60_000))!;
  assert.equal(c.receivedAt, iso(rec - 2 * DAY));
  assert.deepEqual([c.reply.state, c.reply.text], ["running", "23 hours left"]);
  assert.equal(c.fix.text, "4 days 23 hours left");
  assert.equal(c.from, "Counted from the mail's own date, 7 Dec 2026.");
  // No kept start: as before, from the recording, and no words.
  const plain = clockFor([drop("d2", RECORDED, "n.csv", "CVE-2026-0002")], "d2", "n.csv", new Date(rec + 60_000))!;
  assert.equal(plain.receivedAt, RECORDED);
  assert.equal(plain.from, undefined);
});

test("a later notice or scan of the same critical number joins the open clock; after the fix is done it starts afresh", () => {
  const first = drop("d1", iso(rec - 2 * DAY), "a.eml", "CVE-2026-0001");
  const later = drop("d2", RECORDED, "b.eml", "CVE-2026-0001");
  const other = drop("d3", RECORDED, "c.eml", "CVE-2026-0003");
  const now = new Date(rec + 60_000);
  const c = clockFor([first, later], "d2", "b.eml", now)!;
  assert.equal(c.receivedAt, first.at);
  assert.match(c.from!, /^Joined the clock of another notice \(a\.eml\) that is open for CVE-2026-0001: counted from 7 Dec 2026\.$/);
  // Another number does not join. The earlier notice itself has its own clock.
  assert.equal(clockFor([first, other], "d3", "c.eml", now)!.receivedAt, RECORDED);
  assert.equal(clockFor([first, later], "d1", "a.eml", now)!.receivedAt, first.at);
  // The earlier fix was done: a notice about the same number after it counts from its own start.
  const done: LedgerEntry = { id: "f1", at: iso(rec - 1 * DAY), kind: "approved", mode: "LAB", who: "m", what: "rsync", outcome: "", notice: "d1",
    proof: { plan: { createdAt: iso(rec - 1 * DAY), files: ["a.eml"], targets: [], digest: "d" }, finishedAt: iso(rec - 1 * DAY), openItems: [],
      results: [{ server: "a", pkg: "rsync", fixedVersion: "1", cves: ["CVE-2026-0001"], status: "fixed", checks: 1, note: "" }] } };
  assert.equal(clockFor([first, done, later], "d2", "b.eml", now)!.receivedAt, RECORDED);
  // An imported line is not this lab's notice.
  assert.equal(clockFor([{ ...first, imported: iso(rec) }, later], "d2", "b.eml", now)!.receivedAt, RECORDED);
  // The open list stays ordered by least time left: the joined clock is the nearer one.
  assert.deepEqual(openClocks([first, later, other], now).map((x) => x.file), ["a.eml", "b.eml", "c.eml"]);
});

test("closing the old notice later does not move the new one; two notices of one number share the earliest start", () => {
  const x = drop("d1", iso(rec - 5 * DAY), "x.eml", "CVE-2026-0001", startOf(iso(rec - 5 * DAY), iso(rec - 5 * DAY)));
  const y = drop("d2", iso(rec - 4 * DAY), "y.eml", "CVE-2026-0001", startOf(iso(rec - 8 * DAY), iso(rec - 4 * DAY)));
  const now = new Date(rec);
  // X was recorded first with the later start; Y's mail is older. Both count from Y's start: one clock.
  assert.equal(clockFor([x, y], "d1", "x.eml", now)!.receivedAt, iso(rec - 8 * DAY));
  assert.equal(clockFor([x, y], "d2", "y.eml", now)!.receivedAt, iso(rec - 8 * DAY));
  // X is closed after Y was recorded: Y still counts from the shared start, and X too.
  const done: LedgerEntry = { id: "f1", at: iso(rec - 1 * DAY), kind: "approved", mode: "LAB", who: "m", what: "rsync", outcome: "", notice: "d1",
    proof: { plan: { createdAt: iso(rec - 1 * DAY), files: ["x.eml"], targets: [], digest: "d" }, finishedAt: iso(rec - 1 * DAY), openItems: [],
      results: [{ server: "a", pkg: "rsync", fixedVersion: "1", cves: ["CVE-2026-0001"], status: "fixed", checks: 1, note: "" }] } };
  assert.equal(clockFor([x, y, done], "d2", "y.eml", now)!.receivedAt, iso(rec - 8 * DAY));
});
