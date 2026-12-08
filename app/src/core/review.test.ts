// Goal P, milestones 1 and 2 (#593): one verdict and five answers from data already held. No answer is never "safe".
import assert from "node:assert/strict";
import test from "node:test";
import type { CveIntel } from "./intel.ts";
import { NOT_KNOWN, reviewKey, scoreCard, verdictOf, type Verdict, type VerdictInput } from "./review.ts";

const SHOWN = ["web-1"];

test("verdict: only an answered check can confirm or close; every doubt is Needs review", () => {
  const rows: [string, VerdictInput, Verdict][] = [
    ["shown on a named target", { answered: true, shownOn: SHOWN }, "confirmed"],
    ["answered and shows it is safe", { answered: true, shownOn: [], safeBecause: "No server has the package." }, "not-actionable"],
    ["no answer, although shown before", { answered: false, shownOn: SHOWN }, "needs-review"],
    ["no answer, although called safe", { answered: false, shownOn: [], safeBecause: "No server has the package." }, "needs-review"],
    ["answer missing from the data", { shownOn: SHOWN } as VerdictInput, "needs-review"],
    ["a doubt", { answered: true, shownOn: SHOWN, doubt: "The scanner is behind." }, "needs-review"],
    ["shown and also called safe", { answered: true, shownOn: SHOWN, safeBecause: "Already installed." }, "needs-review"],
    ["no known fix", { answered: true, shownOn: SHOWN, hasFix: false }, "needs-review"],
    ["no named target and no safe answer", { answered: true, shownOn: [] }, "needs-review"],
    ["a blank target name is no target", { answered: true, shownOn: [" "] }, "needs-review"],
    ["a blank reason does not close", { answered: true, shownOn: [], safeBecause: " " }, "needs-review"],
  ];
  for (const [name, input, want] of rows) {
    const got = verdictOf(input);
    assert.equal(got.verdict, want, name);
    assert.ok(got.reason.trim(), name);
  }
  assert.match(verdictOf({ answered: true, shownOn: ["a", "b", "c", "d", "e", "f", "g"] }).reason, /a, b, c, d, e and 2 more\./);
});

test("score card: always five answers, and what no data gives says not known", () => {
  const unread: CveIntel = { cve: "CVE-2026-0001", kev: { state: "not-read" }, epss: { state: "not-read" } };
  const empty = scoreCard({ answered: true, severity: "unknown", intel: [unread], shownOn: [] });
  assert.deepEqual(empty.map((l) => l.question), ["impact", "likelihood", "protection", "recoverability", "confidence"]);
  assert.deepEqual(empty.map((l) => l.answer), Array(5).fill(NOT_KNOWN));
  assert.equal(scoreCard({ answered: true, intel: [], shownOn: [] })[1].answer, NOT_KNOWN);
  // A word that is no rating, and a check that did not answer, give no claim.
  for (const severity of ["UNTRIAGED", "Unspecified", "N/A", "-"]) assert.equal(scoreCard({ answered: true, severity, intel: [], shownOn: [] })[0].answer, NOT_KNOWN, severity);
  assert.equal(scoreCard({ answered: false, intel: [], shownOn: SHOWN, readAt: "2026-12-09T01:00:00Z" })[4].answer, NOT_KNOWN);
  // Data that is missing or of the wrong kind never throws.
  assert.equal(verdictOf({ answered: true } as VerdictInput).verdict, "needs-review");
  assert.equal(verdictOf({ answered: true, shownOn: [null] as unknown as string[] }).verdict, "needs-review");
  assert.deepEqual(scoreCard({ answered: true } as Parameters<typeof scoreCard>[0]).map((l) => l.answer), Array(5).fill(NOT_KNOWN));

  assert.equal(verdictOf({ answered: true, shownOn: [], safeBecause: 7, doubt: null } as unknown as VerdictInput).verdict, "needs-review");
  assert.deepEqual(scoreCard({ answered: true, severity: 7, intel: null, shownOn: [] } as unknown as Parameters<typeof scoreCard>[0]).map((l) => l.answer), Array(5).fill(NOT_KNOWN));
  // One name twice is one target, and a word the call rule does not know is no rating here either.
  assert.match(scoreCard({ answered: true, intel: [], shownOn: ["web-1", " web-1 "] })[4].answer, /^Shown on 1 target,/);
  assert.equal(scoreCard({ answered: true, severity: "Informational", intel: [], shownOn: [] })[0].answer, NOT_KNOWN);

  const full = scoreCard({
    answered: true,
    severity: "High",
    intel: [{ cve: "CVE-2026-0001", kev: { state: "not-listed" }, epss: { state: "scored", score: 0.2, percentile: 0.9, date: "2026-12-01" } }],
    restart: true,
    shownOn: ["web-1", "web-2"],
    readAt: "2026-12-09T01:00:00Z",
  });
  assert.match(full[0].answer, /^Rated high by its source\./);
  assert.match(full[1].answer, /Not on the CISA list · EPSS 20%/);
  assert.equal(full[2].answer, NOT_KNOWN);
  assert.match(full[3].answer, /needs a restart/);
  assert.match(full[4].answer, /^Shown on 2 targets, read 9 Dec 2026 \(SGT\)\./);
  // 18:41 UTC is already the next day in Singapore.
  assert.match(scoreCard({ answered: true, intel: [], shownOn: SHOWN, readAt: "2026-12-08T18:41:00Z" })[4].answer, /read 9 Dec 2026 \(SGT\)/);
  assert.match(scoreCard({ answered: true, intel: [], restart: false, shownOn: SHOWN })[3].answer, /^No restart needed\./);
  assert.match(scoreCard({ answered: true, intel: [], shownOn: SHOWN })[4].answer, /time of the read not known/);
});

test("a row key keeps two versions apart, and a broken intel item does not break the card", () => {
  assert.notEqual(reviewKey("patch", "a@1.0~rc1"), reviewKey("patch", "a@1.0^rc1"));
  assert.notEqual(reviewKey("patch", "a~"), reviewKey("patch", "a+7e+"));
  const long = "x".repeat(300);
  assert.notEqual(reviewKey("patch", `${long}1`), reviewKey("patch", `${long}2`));
  assert.equal(reviewKey("patch", `${long}1`).length <= 200, true);
  assert.match(reviewKey("patch", "a@1.0~rc1"), /^[a-z]+:[A-Za-z0-9._:@/+-]+$/);
  assert.equal(scoreCard({ answered: true, intel: [null, {}] as unknown as CveIntel[], shownOn: [] })[1].answer, NOT_KNOWN);
});
