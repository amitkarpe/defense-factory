// Validator cycle 7 (Issue #119): the page must never say "safe" or "no action" for a package that is really vulnerable. One test per try. Invented data; no network.
import test from "node:test";
import assert from "node:assert/strict";
import { osvIndexOf, osvEntries } from "./osv.ts";
import { parseAdvisory } from "./advisory.ts";
import { matchAdvisory } from "./match.ts";
import { answersFor } from "./notice.ts";
import { pilotMatch } from "./pilot.ts";
import { applyNoAction, noActionNotice } from "./noaction.ts";
import { parseAlas } from "./alas.ts";
import type { Inventory } from "./inventory.ts";
import type { MatchResult } from "./match.ts";

const GHSA = "GHSA-cfgh-2345-jmpq", GHSA2 = "GHSA-2345-cfgh-jmpq";
const TODAY = new Date("2026-11-12T12:00:00Z");
const NOW = TODAY.toISOString();
const events = (...e: object[]) => ({ type: "SEMVER", events: [{ introduced: "0" }, ...e] });
const block = (ranges: object[], name = "examplejs") => ({ package: { ecosystem: "npm", name }, ranges });

// F1 / T08: one record lists the package twice. Block 1 is fixed in 2.0.0, block 2 is open from 2.1.0 with no fix. 2.1.0 is installed.
test("F1 (T08): an OSV record with a second, still-open block for the same package is no source for it", () => {
  const open = { id: GHSA, aliases: ["CVE-2026-9001"], affected: [block([events({ fixed: "2.0.0" })]), block([{ type: "SEMVER", events: [{ introduced: "2.1.0" }] }])] };
  assert.deepEqual(osvEntries("CVE-2026-9001", open), []);
  assert.deepEqual(osvEntries("CVE-2026-9001", { ...open, affected: [...open.affected].reverse() }), []); // the order of the blocks does not matter
  // a block with no range at all (only a list of versions) tells no fix either
  assert.deepEqual(osvEntries("CVE-2026-9001", { ...open, affected: [block([events({ fixed: "2.0.0" })]), { package: { ecosystem: "npm", name: "examplejs" }, versions: ["2.1.0"] }] }), []);
  // two blocks that both have a fix (one per branch): the highest, as before
  const two = { ...open, affected: [block([events({ fixed: "2.0.0" })]), block([events({ fixed: "3.0.1" })])] };
  assert.equal(osvEntries("CVE-2026-9001", two)[0].entry.fixed, "3.0.1");
  // another package in the same record is not touched by the open block of this one
  const other = { ...open, affected: [block([events({ fixed: "2.0.0" })], "examplelib"), block([{ type: "SEMVER", events: [{ introduced: "2.1.0" }] }])] };
  assert.deepEqual(osvEntries("CVE-2026-9001", other).map((e) => e.key), ["npm|examplelib|CVE-2026-9001"]);
  // one record that leaves the package open is not outvoted by another record that names a fix
  const fixedRec = { id: GHSA2, aliases: ["CVE-2026-9001"], affected: [block([events({ fixed: "2.0.0" })])] };
  assert.deepEqual(osvIndexOf({ "CVE-2026-9001": [open, fixedRec] }), {});
  assert.deepEqual(Object.keys(osvIndexOf({ "CVE-2026-9001": [fixedRec] })), ["npm|examplejs|CVE-2026-9001"]);
});

// F2 / T10: one CVE number, two packages. The notice says openssl is fixed in 3.0.9 (real) and libxml2 in 0.0.1 (a lie). Amazon says libxml2 is fixed in .0.12; .0.10 is installed.
const csv = "CVE,Package,Fixed version,Severity,Title\nCVE-2026-9002,openssl,3.0.9,High,x\nCVE-2026-9002,libxml2,0.0.1,High,y\n";
const inv = (libxml2: string): Pick<Inventory, "servers" | "register"> => ({ register: null, servers: [{ name: "p1", os: "Amazon Linux 2023", packages: [
  { name: "openssl", version: "3.0.5-1.amzn2023.0.1" }, { name: "libxml2", version: libxml2 }] }] });
const alasFeed = (version: string) => ({ ...parseAlas(`<updates><update><id>ALAS2023-2026-9002</id><references><reference id="CVE-2026-9002" type="cve"/></references><pkglist><collection><package name="libxml2" version="2.10.4" release="${version}" arch="x86_64"/></collection></pkglist></update></updates>`), fetchedAt: NOW });
const rows = (libxml2: string, feed = alasFeed("1.amzn2023.0.12")) => {
  const items = parseAdvisory(csv, "n.csv").items;
  const i = inv(libxml2);
  const match = pilotMatch(items, matchAdvisory(items, i.servers as never), i, feed, TODAY);
  return Object.fromEntries(answersFor([{ file: "n.csv", items }], match)[0].rows.map((r) => [r.name, r.outcome]));
};

test("F2 (T10): one CVE number for two packages: each package gets its own row, and a lie on the second is a person, not folded into the first's fix", () => {
  assert.deepEqual(rows("2.10.4-1.amzn2023.0.10"), { openssl: "fix", libxml2: "person" });
  // Amazon's own advisory is at or below what the server has: libxml2 is safe by its own source, and still its own row
  assert.deepEqual(rows("2.10.4-1.amzn2023.0.12"), { openssl: "fix", libxml2: "safe" });
  // no Amazon source at all: a person
  const items = parseAdvisory(csv, "n.csv").items, i = inv("2.10.4-1.amzn2023.0.10");
  const none = answersFor([{ file: "n.csv", items }], pilotMatch(items, matchAdvisory(items, i.servers as never), i, undefined, TODAY))[0].rows;
  assert.deepEqual(Object.fromEntries(none.map((r) => [r.name, r.outcome])), { openssl: "fix", libxml2: "person" });
});

test("F2: a fix group of the SAME package still holds its own rows (two CVE numbers, one package: one line)", () => {
  const two = "CVE,Package,Fixed version,Severity,Title\nCVE-2026-9003,openssl,3.0.9,High,x\nCVE-2026-9004,openssl,3.0.9,High,y\n";
  const items = parseAdvisory(two, "n.csv").items, i = inv("2.10.4-1.amzn2023.0.10");
  const out = answersFor([{ file: "n.csv", items }], pilotMatch(items, matchAdvisory(items, i.servers as never), i, undefined, TODAY))[0].rows;
  assert.deepEqual(out.map((r) => [r.name, r.outcome, r.cves.length]), [["openssl", "fix", 2]]);
});

// F8 / U2: the "no action" sentence has no CVE number of its own, and the sentence before it names CVE-A. Another CVE (sudo, installed) must not get the quote.
test("F8 (U2): a 'no action for EC2' sentence takes the CVE numbers of the sentence before it; another CVE's row gets no quote", () => {
  const said = noActionNotice("EC2 is not affected by CVE-2026-90032. No action is required for EC2. CVE-2026-90033 affects sudo; update to 1.9.15-1.p5.amzn2023.0.9.")!;
  assert.deepEqual(said.cves, ["CVE-2026-90032"]);
  const match = { groups: [], needsPerson: [], notHere: [], register: [
    { outcome: "person", name: "sudo", names: ["sudo"], cves: ["CVE-2026-90033"], reason: "One source only." },
    { outcome: "not-ours", name: "kvm-host", names: ["kvm-host"], cves: ["CVE-2026-90032"], reason: "Not ours." }] } as unknown as MatchResult;
  const out = applyNoAction(match, (c) => (said.cves.includes(c) ? said.quote : null));
  const by = Object.fromEntries(out.register!.map((r) => [r.name, r]));
  assert.equal(by.sudo.outcome, "person");
  assert.doesNotMatch(by.sudo.reason, /notice says/);
  assert.equal(by["kvm-host"].outcome, "hosted"); // the CVE the sentence covers
  // a sentence that names no CVE anywhere still covers the whole notice (nothing narrower is said)
  assert.deepEqual(noActionNotice("EC2 instances are not affected. No action is required. CVE-2026-90034 in sudo is fixed in 1.9.15-1.")!.cves, []);
  // an unrelated sentence before it does not lend its CVE number
  assert.deepEqual(noActionNotice("CVE-2026-90035 needs a new kernel. No action is required for EC2.")!.cves, []);
});
