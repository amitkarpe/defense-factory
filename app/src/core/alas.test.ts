// Amazon Linux advisories (ALAS) as the second source of a fixed version (Goal 20 phase B, Issue #99, FUTURE row 32).
// A small INVENTED updateinfo sample: the package names, numbers and advisory ids are made up. No network, no file, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { alasFixedOf, otherFixedOf, parseUpdateinfo } from "./alas.ts";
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
function pilotKinds(os: string, version: string, noticeFixed: string, alas: ReturnType<typeof parseUpdateinfo> | undefined) {
  const items = parseAdvisory(csv(noticeFixed), "notice.csv").items;
  const match = pilotMatch(items, matchFindings(items, []), inventory(os, version), alas);
  return answersFor([{ file: "notice.csv", items }], match)[0].rows.map((r) => r.outcome);
}

test("pilot: ALAS closes a row only on an Amazon Linux 2023 inventory, with a version above ALAS's; else a person", () => {
  const alas = parseUpdateinfo(SAMPLE);
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.4.2", "0.0.1", alas), ["safe"]);
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.4.2", "0.0.1", undefined), ["person"]); // no cache file
  assert.deepEqual(pilotKinds("Amazon Linux 2023", "2.3.9", "0.0.1", alas), ["person"]); // older than ALAS
  assert.deepEqual(pilotKinds("Ubuntu 22.04", "2.4.2", "0.0.1", alas), ["person"]); // ALAS says nothing about another system
});
