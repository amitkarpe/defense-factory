// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a closed finding alone never closes a row.
// Amazon Inspector's closed findings as a source of the fixed version (Goal 20 phase B step 3, Issue #99). Invented names and numbers; no network, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { closedFixed, closedFixedOf, type ClosedFinding } from "./inspector.ts";
import { otherFixedOf, pickFixed, safeBecause } from "./alas.ts";
import { stricter } from "./rpm.ts";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, matchFindings, olderThanAdvisory, type Installed } from "./lab.ts";
import { answerInstalled, answersFor, readBackAgrees } from "./notice.ts";

const TODAY = new Date("2026-11-12T12:00:00Z");
const row = (fixed: string, updatedAt = "2026-11-11T08:00:00Z", cve = "CVE-2026-1111", name = "exampled"): ClosedFinding => ({ cve, updatedAt, packages: [{ name, fixed }] });
const csv = (fixed: string) => `CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,exampled,${fixed},High,x\n`;
const server = (have: string): Map<string, Installed> => new Map([["lab-a", { kernel: "", packages: new Map([["exampled", [have]]]) }]]);

/** The lab path of the bridge: the notice, one server, the sources in order scanner (none), closed finding, ALAS (none). */
/** `alasFixed` undefined: no usable ALAS (stale or missing). `[]`: a fresh ALAS that is silent about this CVE. */
function kinds(noticeFixed: string, have: string, rows: ClosedFinding[], alasFixed?: string[]) {
  const items = parseAdvisory(csv(noticeFixed), "notice.csv").items;
  const now = server(have);
  const folded = foldBehind(matchFindings(items, []), olderThanAdvisory(items, [], now), items);
  let match = dropAlreadyFixed(folded.match, now);
  if (folded.behind.length) match = { ...match, needsPerson: [...match.needsPerson, ...folded.behind] };
  const fixedOf = (name: string, cve: string) => items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  const closed = closedFixedOf(closedFixed(rows, TODAY));
  const agrees = readBackAgrees(now, otherFixedOf(() => [], alasFixed ? () => alasFixed : undefined, closed));
  const i = answerInstalled(match.notHere, ["lab-a"], now, () => true, fixedOf, agrees);
  match = { ...match, notHere: i.left, safe: [...(match.safe ?? []), ...i.safe], register: [...(match.register ?? []), ...i.register] };
  return answersFor([{ file: "notice.csv", items }], match)[0].rows.map((r) => r.outcome);
}

test("closed findings: the highest fixed version wins; a record older than 7 days, an unreadable date, a bad version and a bad CVE are left out", () => {
  const got = closedFixed([row("0:2.4.1-3.amzn2023.0.2"), row("0:2.4.1-7.amzn2023.0.1"), row("0:2.4.1-5.amzn2023.0.9")], TODAY);
  assert.deepEqual(got["exampled|CVE-2026-1111"], ["0:2.4.1-7.amzn2023.0.1"]);
  assert.deepEqual(closedFixed([row("0:2.4.1-3", "2026-11-04T08:00:00Z")], TODAY), {}); // 8 days
  assert.deepEqual(Object.keys(closedFixed([row("0:2.4.1-3", "2026-11-05T12:00:00Z")], TODAY)), ["exampled|CVE-2026-1111"]); // exactly 7 days counts
  assert.deepEqual(closedFixed([row("0:2.4.1-3", "not a date")], TODAY), {});
  assert.deepEqual(closedFixed([row("<script>")], TODAY), {});
  assert.deepEqual(closedFixed([row("", undefined)], TODAY), {});
  assert.deepEqual(closedFixed([row("0:2.4.1-3", undefined, "CVE-bad")], TODAY), {});
  assert.deepEqual(closedFixedOf(got)("exampled", "cve-2026-1111"), ["0:2.4.1-7.amzn2023.0.1"]);
  assert.deepEqual(closedFixedOf(got)("other", "CVE-2026-1111"), []);
  // "curl" in a notice is "curl-minimal" on Amazon Linux 2023; the name that is installed is the one Amazon Inspector wrote.
  assert.deepEqual(closedFixedOf(closedFixed([row("0:8.21.0-5.amzn2023.0.1", undefined, "CVE-2026-1111", "curl-minimal")], TODAY))("curl", "CVE-2026-1111"), ["0:8.21.0-5.amzn2023.0.1"]);
});

test("closed findings + read-back: a notice that says '0.0.1' stays a person unless Amazon Inspector names a fixed version and the server is at or above it", () => {
  const closed = [row("0:2.4.1-3.amzn2023.0.2")];
  // A closed finding counts together with a FRESH ALAS (here one that is silent about this CVE), never alone (Issue #119, F5).
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", [], []), ["person"]); // no closed finding: one source only
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", closed, []), ["safe"]);
  assert.deepEqual(kinds("0.0.1", "2.5.0-1.amzn2023", closed, []), ["safe"]);
  assert.deepEqual(kinds("0.0.1", "2.4.1-2.amzn2023.0.9", closed, []), ["person"]); // the server is below Amazon Inspector's fixed version
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", [row("0:2.4.1-3.amzn2023.0.2", "2026-10-01T00:00:00Z")], []), ["person"]); // an old record is no source
  // A first, partial fix and a later one: the server on the first is not safe.
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", [row("0:2.4.1-3.amzn2023.0.2"), row("0:2.4.1-7.amzn2023.0.1")], []), ["person"]);
});

test("F5 (validator cycle 7): a closed finding alone never closes a row: with ALAS stale or missing a re-fix could be hidden, so the row is a person", () => {
  const closed = [row("0:2.4.1-3.amzn2023.0.2")];
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", closed), ["person"]); // no usable ALAS
  assert.deepEqual(kinds("0.0.1", "2.5.0-1.amzn2023", closed), ["person"]); // even a server above the closed fix
  const pick = pickFixed(() => [], undefined, closedFixedOf(closedFixed(closed, TODAY)));
  assert.equal(pick("exampled", "CVE-2026-1111"), undefined);
  // the live scanner finding still answers alone
  assert.deepEqual(pickFixed((n) => (n === "exampled" ? ["0:3.0.0-1"] : []), undefined, closedFixedOf({}))("exampled", "CVE-2026-1111"), { fixed: ["0:3.0.0-1"], from: "live" });
});

test("F7 (validator cycle 7): a fixed version with no release does not win a tie against one with a release", () => {
  assert.equal(stricter("1.9.15", "1.9.15-1.p5.amzn2023.0.3"), "1.9.15-1.p5.amzn2023.0.3");
  assert.equal(stricter("1.9.15-1.p5.amzn2023.0.3", "1.9.15"), "1.9.15-1.p5.amzn2023.0.3");
  assert.equal(stricter("1.9.15-1", "1.9.15-1"), "1.9.15-1");
  assert.equal(stricter("1.9.14-9", "1.9.15"), "1.9.15"); // a higher version still wins on its own
  const closed = closedFixedOf(closedFixed([row("1.9.15")], TODAY));
  const alas = () => ["1.9.15-1.p5.amzn2023.0.3"];
  assert.deepEqual(pickFixed(() => [], alas, closed)("exampled", "CVE-2026-1111"), { fixed: ["1.9.15-1.p5.amzn2023.0.3"], from: "alas" });
  assert.deepEqual(kinds("0.0.1", "1.9.15-1.p5.amzn2023.0.1", [row("1.9.15")], ["1.9.15-1.p5.amzn2023.0.3"]), ["person"]); // server below ALAS's release
  assert.deepEqual(kinds("0.0.1", "1.9.15-1.p5.amzn2023.0.3", [row("1.9.15")], ["1.9.15-1.p5.amzn2023.0.3"]), ["safe"]);
  // two closed findings: the one with a release is the one to be at or above
  assert.deepEqual(closedFixed([row("1.9.15"), row("1.9.15-1.p5.amzn2023.0.3")], TODAY)["exampled|CVE-2026-1111"], ["1.9.15-1.p5.amzn2023.0.3"]);
  assert.deepEqual(closedFixed([row("1.9.15-1.p5.amzn2023.0.3"), row("1.9.15")], TODAY)["exampled|CVE-2026-1111"], ["1.9.15-1.p5.amzn2023.0.3"]);
});

test("the sources: a live finding answers alone; a closed finding and ALAS give the highest of the two, and the row says which", () => {
  const live = (n: string) => (n === "exampled" ? ["0:3.0.0-1"] : []);
  const closed = closedFixedOf(closedFixed([row("0:2.4.1-3.amzn2023.0.2")], TODAY));
  const alas = () => ["2.0.0-1"];
  assert.deepEqual(otherFixedOf(live, alas, closed)("exampled", "CVE-2026-1111"), ["0:3.0.0-1"]);
  assert.deepEqual(otherFixedOf(() => [], alas, closed)("exampled", "CVE-2026-1111"), ["0:2.4.1-3.amzn2023.0.2"]);
  assert.deepEqual(otherFixedOf(() => [], alas, closedFixedOf({}))("exampled", "CVE-2026-1111"), ["2.0.0-1"]);
  const now = server("2.4.2");
  assert.deepEqual(safeBecause(["exampled (CVE-2026-1111)"], now, () => [], alas, "2026-11-11T00:00:00Z", () => "ALAS2023-2026-001", closed),
    { "CVE-2026-1111": "Amazon Inspector's closed finding for this CVE fixed in 0:2.4.1-3.amzn2023.0.2, installed 2.4.2." });
  assert.match(safeBecause(["exampled (CVE-2026-1111)"], now, () => [], alas, "2026-11-11T00:00:00Z", () => "ALAS2023-2026-001", closedFixedOf({}))["CVE-2026-1111"], /^ALAS2023-2026-001 \(Amazon\) fixed in 2\.0\.0-1, installed 2\.4\.2, feed from 11 Nov 2026\.$/);
});

test("a closed finding does not hide a later re-fix that ALAS names: the highest of the two counts", () => {
  const closed = [row("0:2.4.1-3.amzn2023.0.2")];
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", closed, ["0:2.4.1-7.amzn2023.0.1"]), ["person"]); // closed 1-3, ALAS 1-7, server 1-3
  assert.deepEqual(kinds("0.0.1", "2.4.1-7.amzn2023.0.1", closed, ["0:2.4.1-7.amzn2023.0.1"]), ["safe"]);
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", closed, ["0:2.4.1-2.amzn2023.0.1"]), ["safe"]); // ALAS lower: the closed finding is the highest
  const c = closedFixedOf(closedFixed(closed, TODAY)), now = server("2.4.2"), alas = () => ["0:2.4.1-7.amzn2023.0.1"];
  assert.deepEqual(otherFixedOf(() => [], alas, c)("exampled", "CVE-2026-1111"), ["0:2.4.1-7.amzn2023.0.1"]);
  assert.match(safeBecause(["exampled (CVE-2026-1111)"], now, () => [], alas, "2026-11-11T00:00:00Z", () => "ALAS2023-2026-001", c)["CVE-2026-1111"], /^ALAS2023-2026-001 \(Amazon\) fixed in 0:2\.4\.1-7\.amzn2023\.0\.1, installed 2\.4\.2, feed from 11 Nov 2026\.$/);
  const live = (n: string) => (n === "exampled" ? ["0:1.0.0-1"] : []);
  assert.deepEqual(otherFixedOf(live, alas, c)("exampled", "CVE-2026-1111"), ["0:1.0.0-1"]); // only the live finding answers alone
});
