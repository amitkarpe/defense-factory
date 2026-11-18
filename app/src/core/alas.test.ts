// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a notice never decides alone; a row is safe only when ALAS and the read-back agree.
// Amazon Linux advisories (ALAS) as the second source of a fixed version (Goal 20 phase B, Issue #99, FUTURE row 32).
// A small INVENTED updateinfo sample: the package names, numbers and advisory ids are made up. No network, no file, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { advisoryUrl, alasAdvisoryOf, staleDays, alasFixedOf, otherFixedOf, parseAlas, parseUpdateinfo, safeBecause, type AlasFeed } from "./alas.ts";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, matchFindings, olderThanAdvisory, type Installed } from "./lab.ts";
import { answerInstalled, answersFor, readBackAgrees } from "./notice.ts";
import { pilotMatch } from "./pilot.ts";
import type { Inventory } from "./inventory.ts";

const SAMPLE = `<?xml version="1.0" ?>
<updates>
<update status="final" type="security"><id>ALAS2023-2026-001</id><severity>Important</severity>
<references><reference href="http://x" title="" id="CVE-2026-1111" type="cve" /><reference href="http://x" title="" id="CVE-2026-2222" type="cve" /><reference href="http://x" title="" id="ALAS-bug" type="other" /></references>
<pkglist><collection short="amazon-linux-2023"><name>Amazon Linux 2023</name>
<package name="exampled" version="2.4.1" release="3.amzn2023.0.2" epoch="0" arch="x86_64"><filename>Packages/exampled.rpm</filename></package>
<package name="exampled" version="2.4.1" release="3.amzn2023.0.2" epoch="0" arch="aarch64"><filename>Packages/exampled.rpm</filename></package>
<package name="exampled-debuginfo" version="2.4.1" release="3.amzn2023.0.2" epoch="0" arch="x86_64"><filename>x</filename></package>
<package name="exampled" version="2.4.1" release="3.amzn2023.0.2" epoch="0" arch="src"><filename>x</filename></package>
</collection></pkglist></update>
<update status="final" type="security"><id>ALAS2023-2026-002</id>
<references><reference href="http://x" title="" id="CVE-2026-3333" type="cve" /></references>
<pkglist><collection short="amazon-linux-2023"><name>Amazon Linux 2023</name>
<package name="libwidget" version="1.9" release="1.amzn2023" epoch="1" arch="x86_64"><filename>x</filename></package>
<package name="widget-minimal" version="5.0.0" release="1.amzn2023.0.1" epoch="0" arch="x86_64"><filename>x</filename></package>
</collection></pkglist></update>
<update status="final" type="bugfix"><id>ALAS2023-2026-003</id><references></references>
<pkglist><collection><package name="nocve" version="1" release="1" epoch="0" arch="x86_64"><filename>x</filename></package></collection></pkglist></update>
</updates>`;

test("ALAS: every package of an advisory is fixed for every CVE of it; debug, source and other-arch packages and advisories with no CVE are left out", () => {
  const index = parseUpdateinfo(SAMPLE);
  assert.deepEqual(index["exampled|CVE-2026-1111"], ["2.4.1-3.amzn2023.0.2"]); // the two architectures are one version
  assert.deepEqual(index["exampled|CVE-2026-2222"], ["2.4.1-3.amzn2023.0.2"]);
  assert.deepEqual(index["libwidget|CVE-2026-3333"], ["1:1.9-1.amzn2023"]); // an epoch other than 0 is kept
  assert.equal(index["exampled-debuginfo|CVE-2026-1111"], undefined);
  assert.equal(Object.keys(index).some((k) => k.startsWith("nocve|")), false);
  assert.equal(Object.keys(index).some((k) => k.includes("ALAS-bug")), false); // only references of type cve
});

test("ALAS: lookup by package and CVE; 'widget' is also 'widget-minimal'; unknown or malformed gives nothing", () => {
  const of = alasFixedOf(parseUpdateinfo(SAMPLE));
  assert.deepEqual(of("exampled", "cve-2026-1111"), ["2.4.1-3.amzn2023.0.2"]);
  assert.deepEqual(of("widget", "CVE-2026-3333"), ["5.0.0-1.amzn2023.0.1"]);
  assert.deepEqual(of("exampled", "CVE-2026-9999"), []);
  assert.deepEqual(parseUpdateinfo("not xml at all"), {});
});

test("otherFixedOf: the scanner first, then ALAS; the notice is not a parameter at all", () => {
  const alas = () => ["2.4.1-3"];
  assert.deepEqual(otherFixedOf(() => ["9.9"], alas)("exampled", "CVE-1"), ["9.9"]); // a live finding is not mixed with the feed
  assert.deepEqual(otherFixedOf(() => [], alas)("exampled", "CVE-1"), ["2.4.1-3"]);
  assert.deepEqual(otherFixedOf(() => [])("exampled", "CVE-1"), []); // no feed: no second source
});

// The lab's order (bridge/server.ts) with no product register: the scanner is silent, `have` is read back from the one server.
const csv = (fixed: string) => `CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,exampled,${fixed},High,x\n`;
const server = (have?: string): Map<string, Installed> => new Map([["lab-a", { kernel: "", packages: new Map(have ? [["exampled", [have]]] : []) }]]);
function kinds(noticeFixed: string, have: string, alasXml: string | null) {
  const items = parseAdvisory(csv(noticeFixed), "notice.csv").items;
  const now = server(have);
  const folded = foldBehind(matchFindings(items, []), olderThanAdvisory(items, [], now), items);
  let match = dropAlreadyFixed(folded.match, now);
  if (folded.behind.length) match = { ...match, needsPerson: [...match.needsPerson, ...folded.behind] };
  const fixedOf = (name: string, cve: string) => items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  const alas = alasXml ? alasFixedOf(parseUpdateinfo(alasXml)) : undefined;
  const agrees = readBackAgrees(now, otherFixedOf(() => [], alas));
  const i = answerInstalled(match.notHere, ["lab-a"], now, () => true, fixedOf, agrees);
  match = { ...match, notHere: i.left, safe: [...(match.safe ?? []), ...i.safe], register: [...(match.register ?? []), ...i.register] };
  return answersFor([{ file: "notice.csv", items }], match)[0].rows.map((r) => r.outcome);
}

test("ALAS + read-back: the hostile 'fixed in 0.0.1' stays a person when ALAS is silent, and when ALAS says the server is behind", () => {
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", null), ["person"]); // no feed at all
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", SAMPLE.replace(/CVE-2026-1111/g, "CVE-2026-0000")), ["person"]); // the feed is silent about this CVE
  assert.deepEqual(kinds("0.0.1", "2.4.0-1.amzn2023", SAMPLE), ["person"]); // ALAS says 2.4.1-3: the server is older, whatever the notice says
  assert.deepEqual(kinds("0.0.1", "2.4.1-2.amzn2023.0.9", SAMPLE), ["person"]); // older release of the same version
});

test("ALAS + read-back: ALAS fixed version and a server at or above it is safe; a notice that says lower does not decide", () => {
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", SAMPLE), ["safe"]);
  assert.deepEqual(kinds("0.0.1", "2.5.0-1.amzn2023", SAMPLE), ["safe"]);
  // A notice that says a HIGHER version than the server has stays a person's, as before ("scanner behind"): the server may really be behind. Amazon often backports
  // a fix under an older upstream number, so this costs a look by a person, never a false all-clear.
  assert.deepEqual(kinds("9.9.9", "2.4.1-3.amzn2023.0.2", SAMPLE), ["person"]);
});

// The pilot page (sample mode on a person's inventory): the inventory is the read-back, ALAS is the second source, only on Amazon Linux 2023.
const inventory = (os: string, version: string): Pick<Inventory, "servers" | "register"> => ({ servers: [{ name: "pilot-1", os, packages: [{ name: "exampled", version }] }], register: null });
function pilotRows(os: string, version: string, noticeFixed: string, alas: AlasFeed | undefined, today = new Date("2026-11-12T12:00:00Z")) {
  const items = parseAdvisory(csv(noticeFixed), "notice.csv").items;
  const match = pilotMatch(items, matchFindings(items, []), inventory(os, version), alas, today);
  return answersFor([{ file: "notice.csv", items }], match)[0].rows;
}
const pilotKinds = (...a: Parameters<typeof pilotRows>) => pilotRows(...a).map((r) => r.outcome);
const feed = (xml: string, fetchedAt = "2026-11-12T01:00:00Z"): AlasFeed => ({ ...parseAlas(xml), fetchedAt });

test("pilot: ALAS closes a row only on an Amazon Linux 2023 inventory, with a version above ALAS's; else a person", () => {
  const alas = feed(SAMPLE);
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.4.2", "0.0.1", alas), ["safe"]);
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.4.2", "0.0.1", undefined), ["person"]); // no cache file
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.3.9", "0.0.1", alas), ["person"]); // older than ALAS
  assert.deepEqual(pilotKinds("Ubuntu 22.04", "2.4.2", "0.0.1", alas), ["person"]); // ALAS says nothing about another system
});

// Two advisories for one CVE: the first fixes it in part, a later one finishes it. Invented numbers.
const TWO = `<updates>
<update><id>ALAS2023-2026-010</id><references><reference id="CVE-2026-1111" type="cve" /></references><pkglist><collection><package name="exampled" version="2.4.1" release="3.amzn2023.0.2" epoch="0" arch="x86_64" /></collection></pkglist></update>
<update><id>ALAS2023-2026-020</id><references><reference id="CVE-2026-1111" type="cve" /></references><pkglist><collection><package name="exampled" version="2.4.1" release="7.amzn2023.0.1" epoch="0" arch="x86_64" /></collection></pkglist></update>
<update><id>ALAS2023-2026-030</id><references><reference id="CVE-2026-1111" type="cve" /></references><pkglist><collection><package name="exampled" version="2.4.1" release="5.amzn2023.0.9" epoch="0" arch="x86_64" /></collection></pkglist></update>
</updates>`;

test("ALAS: two advisories for one CVE and package: the HIGHEST version is the one to be at or above, in any file order", () => {
  assert.deepEqual(parseUpdateinfo(TWO)["exampled|CVE-2026-1111"], ["2.4.1-7.amzn2023.0.1"]);
  const reversed = TWO.split("\n").reverse().join("\n");
  assert.deepEqual(parseUpdateinfo(reversed)["exampled|CVE-2026-1111"], ["2.4.1-7.amzn2023.0.1"]);
  // 2.4.1-3 is the first, incomplete fix: a server on it is not safe. 2.4.1-7 is.
  assert.deepEqual(kinds("0.0.1", "2.4.1-3.amzn2023.0.2", TWO), ["person"]);
  assert.deepEqual(kinds("0.0.1", "2.4.1-5.amzn2023.0.9", TWO), ["person"]);
  assert.deepEqual(kinds("0.0.1", "2.4.1-7.amzn2023.0.1", TWO), ["safe"]);
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.4.1-3.amzn2023.0.2", "0.0.1", feed(TWO)), ["person"]);
});

test("a safe row says its source, the fixed version, what is installed and the feed date", () => {
  const rows = (fetchedAt: string) => pilotRows("Amazon Linux 2023", "2.4.2", "0.0.1", feed(SAMPLE, fetchedAt)); // today is 12 Nov 2026
  const fresh = rows("2026-11-10T01:00:00Z");
  assert.equal(fresh[0].outcome, "safe");
  assert.equal(fresh[0].appliesTo, "It is installed, and the version is already safe. ALAS2023-2026-001 (Amazon) fixed in 2.4.1-3.amzn2023.0.2, installed 2.4.2, feed from 10 Nov 2026.");
  // Only a row that another source closed is explained: nothing for an entry with no source.
  const now = server("2.4.2");
  assert.deepEqual(safeBecause(["exampled (CVE-2026-1111)", "other (CVE-2026-1111)"], now, () => [], alasFixedOf(parseUpdateinfo(SAMPLE)), undefined), { "CVE-2026-1111": "ALAS (Amazon) fixed in 2.4.1-3.amzn2023.0.2, installed 2.4.2." }); // no id known: no id shown
});

test("the row names the advisory that holds the highest version, and only a real advisory id is ever used", () => {
  const { index, advisory } = parseAlas(TWO);
  assert.deepEqual(index["exampled|CVE-2026-1111"], ["2.4.1-7.amzn2023.0.1"]);
  assert.equal(advisory["exampled|CVE-2026-1111"], "ALAS2023-2026-020"); // the advisory of the highest version, not the first or the last in the file
  assert.equal(parseAlas(TWO.split("\n").reverse().join("\n")).advisory["exampled|CVE-2026-1111"], "ALAS2023-2026-020");
  assert.equal(alasAdvisoryOf(advisory)("exampled", "cve-2026-1111"), "ALAS2023-2026-020");
  assert.equal(advisoryUrl("ALAS2023-2026-020"), "https://alas.aws.amazon.com/AL2023/ALAS2023-2026-020.html");
  // A feed or a page that carries anything else in the id: it is dropped, the row says "ALAS (Amazon)" and nothing is linked.
  const evil = TWO.replace(/ALAS2023-2026-020/g, "javascript:alert(1)");
  assert.equal(parseAlas(evil).advisory["exampled|CVE-2026-1111"], undefined); // the advisory of the highest version has the bad id: no id, and never the id of a lower version
  assert.equal(alasAdvisoryOf({ "exampled|CVE-2026-1111": "javascript:alert(1)" })("exampled", "CVE-2026-1111"), undefined);
  assert.equal(alasAdvisoryOf({ "exampled|CVE-2026-1111": "ALAS2023-2026-020\"><script>" })("exampled", "CVE-2026-1111"), undefined);
  const rows = pilotRows("Amazon Linux 2023", "2.4.1-9.amzn2023.0.1", "0.0.1", feed(TWO));
  assert.match(rows[0].appliesTo, /^It is installed, and the version is already safe\. ALAS2023-2026-020 \(Amazon\) fixed in 2\.4\.1-7\.amzn2023\.0\.1, installed /);
});

test("a feed older than 7 days is NO source: a server on the old highest version stays with a person, and the row says why", () => {
  // The cache is from before the later advisory (2.4.1-7) that finished the fix; its highest version is the first, incomplete one (2.4.1-3).
  const oldCache = feed(SAMPLE, "2026-11-02T01:00:00Z"); // 10 days old on 12 Nov 2026
  const rows = pilotRows("Amazon Linux 2023", "2.4.1-3.amzn2023.0.2", "0.0.1", oldCache);
  assert.deepEqual(rows.map((r) => r.outcome), ["person"]);
  assert.match(rows[0].appliesTo, /Amazon feed is 10 days old: run lab\/tools\/alas-refresh\.sh\./);
  // Even a server far above every version in the stale feed is not called safe by it.
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "9.0.0", "0.0.1", oldCache), ["person"]);
  // The same cache, fresh (6 days), still counts; at the edge (7 days) it counts, a minute over does not.
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "9.0.0", "0.0.1", feed(SAMPLE, "2026-11-06T13:00:00Z")), ["safe"]);
  assert.equal(staleDays("2026-11-05T12:00:00Z", new Date("2026-11-12T12:00:00Z")), undefined);
  assert.equal(staleDays("2026-11-05T11:59:00Z", new Date("2026-11-12T12:00:00Z")), 7);
  assert.equal(typeof staleDays("not a date", new Date("2026-11-12T12:00:00Z")), "number"); // a date that cannot be read is too old
  // A stale feed does not add the sentence to a row that is not "one source only" (a live scanner row is untouched).
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "9.0.0", "0.0.1", undefined), ["person"]);
});
