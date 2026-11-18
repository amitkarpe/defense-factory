// Safety rule (docs/TESTING.md): a fixed version that two advisories name is the highest of them; ALAS closes a row only on an Amazon Linux 2023 inventory.
// Cut down from the full file: only the cases that no browser step or other test reaches.
// Amazon Linux advisories (ALAS) as the second source of a fixed version (Goal 20 phase B, Issue #99, FUTURE row 32).
// A small INVENTED updateinfo sample: the package names, numbers and advisory ids are made up. No network, no file, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { alasFixedOf, otherFixedOf, parseAlas, parseUpdateinfo, type AlasFeed } from "./alas.ts";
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

