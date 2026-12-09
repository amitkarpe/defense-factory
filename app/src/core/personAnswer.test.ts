// Safety rule (docs/TESTING.md): a person's answer shows only for the same product and CVE number, and a confirm never
// answers more than the first answer did.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decidedIn } from "./decided.ts";
import type { LedgerEntry } from "./ledger.ts";
import { CONFIRM_DIFFERS, CONFIRM_ENDED, CONFIRM_GONE, CONFIRM_TEST, answerFor, answerWords, answersIn, confirmProblem, noteOfAnswer, parseAnswer, type AnswerRecord } from "./personAnswer.ts";
import { searchLog } from "./transfer.ts";

const NOW = new Date("2026-12-09T04:00:00Z");
const record: AnswerRecord = { product: "SampleProduct", cves: ["CVE-2026-0001", "CVE-2026-0002"], label: "SampleProduct (2 CVEs)", reason: "not-used", sentence: "We do not load that module.", days: 30, on: ["web-1"] };
const ID = "a".repeat(32);
const line = (r = record, at = NOW, over: Partial<LedgerEntry> = {}): LedgerEntry => ({ id: "l1", at: at.toISOString(), kind: "review-answer", mode: "LAB", who: "Dana", what: r.label, outcome: "A person answered this row.", review: noteOfAnswer(r, ID, at), ...over });
const kept = answersIn([line()]);

test("a record needs a known reason, a sentence, real CVE numbers and 1 to 90 days", () => {
  assert.equal(parseAnswer(record).ok, true);
  assert.equal(parseAnswer({ ...record, days: undefined }).ok, true);
  for (const bad of [{ reason: "safe" }, { reason: "toString" }, { sentence: " " }, { sentence: "a\nb" }, { cves: [] }, { cves: ["CVE-1"] }, { days: 91 }, { days: "7" }, { product: "" }, { confirms: "x" }])
    assert.equal(parseAnswer({ ...record, ...bad }).ok, false, JSON.stringify(bad));
});

test("the same product and CVE number show the answer, and the numbers it does not name are said", () => {
  const found = answerFor(kept, { product: "sampleproduct", cves: ["CVE-2026-0002", "CVE-2026-0009"] })!;
  assert.deepEqual([found.covered, found.missing], [["CVE-2026-0002"], ["CVE-2026-0009"]]);
  const words = answerWords(found, NOW).join("\n");
  assert.match(words, /A person's answer: The affected part is not used here\. We do not load that module\./);
  assert.match(words, /Dana, 9 Dec/);
  assert.match(words, /It does not name CVE-2026-0009\./);
  assert.doesNotMatch(words, /safe/i);
  assert.equal(answerFor(kept, { product: "OtherProduct", cves: ["CVE-2026-0001"] }), null);
  assert.equal(answerFor(kept, { product: "SampleProduct", cves: ["CVE-2026-0003"] }), null);
  assert.match(answerWords(found, new Date("2027-02-01T00:00:00Z")).join("\n"), /It ended on/);
});

test("a confirm repeats a standing answer and never answers more", () => {
  const confirm = { ...record, cves: ["CVE-2026-0001"], confirms: ID };
  assert.equal(confirmProblem(confirm, kept, NOW), "");
  assert.equal(confirmProblem(record, [], NOW), "");
  assert.equal(confirmProblem(confirm, [], NOW), CONFIRM_GONE);
  assert.equal(confirmProblem(confirm, kept, new Date("2027-02-01T00:00:00Z")), CONFIRM_ENDED);
  for (const bad of [{ cves: ["CVE-2026-0003"] }, { reason: "planned" as const }, { sentence: "Another." }, { product: "Other" }, { on: ["db-2"] }, { on: ["web-1", "db-2"] }, { on: [] }])
    assert.equal(confirmProblem({ ...confirm, ...bad }, kept, NOW), CONFIRM_DIFFERS);
});

test("an answer for one server is not confirmed for another, and a test answer is not a person's", () => {
  const web = { product: "SampleProduct", cves: ["CVE-2026-0001"], on: ["db-2"] };
  assert.equal(answerFor(kept, web, NOW)!.answer.id, ID); // it is shown, with the row it was given for
  const own = { ...kept[0], id: "c".repeat(32), on: ["db-2"], at: "2026-12-01T00:00:00Z" };
  assert.equal(answerFor([...kept, own], web, NOW)!.answer.id, own.id); // one for this server comes first
  assert.equal(answerFor([{ ...own, until: "2026-12-02T00:00:00Z" }, ...kept], web, NOW)!.answer.id, ID); // one that stands comes before one that ended
  const test = [{ ...kept[0], test: true as const }];
  const confirm = { ...record, confirms: ID };
  assert.equal(confirmProblem(confirm, test, NOW), CONFIRM_TEST);
  assert.equal(confirmProblem(confirm, test, NOW, true), "");
});

test("sample lines say nothing about a lab; history and search find an answer, and search not by its sentence", () => {
  assert.deepEqual(answersIn([line(record, NOW, { mode: "MOCK" })]), []);
  const d = decidedIn([line()], "LAB", NOW)[0];
  assert.deepEqual([d.kind, d.pkgs, d.cves], ["answer", ["SampleProduct"], record.cves]);
  assert.equal(searchLog([line()], "CVE-2026-0002").length, 1);
  assert.equal(searchLog([line()], "module").length, 0);
});
