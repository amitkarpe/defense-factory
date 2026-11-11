// Goal 20 (Issue #99, pilot rows A6, A9, A10): a GitHub advisory, a Microsoft export, and a notice that says "no action".
// Small invented samples only: no real account data.
import test from "node:test";
import assert from "node:assert/strict";
import { parseAdvisory } from "./advisory.ts";
import { noActionNotice, noActionReason } from "./noaction.ts";
import { answersFor } from "./notice.ts";

const GHSA = {
  ghsa_id: "GHSA-aaaa-bbbb-cccc", cve_id: "CVE-2026-1111", severity: "high", summary: "examplelib allows code injection",
  identifiers: [{ type: "GHSA", value: "GHSA-aaaa-bbbb-cccc" }, { type: "CVE", value: "CVE-2026-1111" }],
  vulnerabilities: [
    { package: { ecosystem: "npm", name: "examplelib" }, first_patched_version: "2.5.0", vulnerable_version_range: ">= 2.0.0, < 2.5.0" },
    { package: { ecosystem: "npm", name: "examplelib-es" }, first_patched_version: "2.5.0", vulnerable_version_range: "< 2.5.0" },
  ],
};

test("A6: a GitHub advisory is read: CVE, package, ecosystem, fixed version", () => {
  const r = parseAdvisory(JSON.stringify(GHSA), "ghsa.json");
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.items.map((i) => [i.cve, i.pkg, i.fixedVersion, i.severity, i.ecosystem]),
    [["CVE-2026-1111", "examplelib", "2.5.0", "high", "npm"], ["CVE-2026-1111", "examplelib-es", "2.5.0", "high", "npm"]]);
  assert.match(r.items[0].title, /code injection/);
});

test("A6: a list of advisories is read, and the CVE number comes from identifiers when cve_id is absent", () => {
  const second = { ...GHSA, cve_id: null, ghsa_id: "GHSA-dddd-eeee-ffff", identifiers: [{ type: "CVE", value: "CVE-2026-2222" }], vulnerabilities: [GHSA.vulnerabilities[0]] };
  const r = parseAdvisory(JSON.stringify([GHSA, second]), "list.json");
  assert.deepEqual(r.items.map((i) => i.cve), ["CVE-2026-1111", "CVE-2026-1111", "CVE-2026-2222"]);
});

test("A6: an advisory with no CVE number, or a package with no patched version, is a plain problem, never a row", () => {
  const noCve = { ...GHSA, cve_id: null, identifiers: [{ type: "GHSA", value: GHSA.ghsa_id }] };
  assert.equal(parseAdvisory(JSON.stringify(noCve), "x.json").items.length, 0);
  const unpatched = { ...GHSA, vulnerabilities: [{ package: { ecosystem: "npm", name: "examplelib" }, first_patched_version: null }, GHSA.vulnerabilities[1]] };
  const r = parseAdvisory(JSON.stringify(unpatched), "y.json");
  assert.deepEqual(r.items.map((i) => i.pkg), ["examplelib-es"]);
  assert.match(r.problems.join("\n"), /no fixed version for examplelib/);
});

const MS = [
  "Release date,Product,Platform,Impact,Max Severity,Article,Details",
  '"Nov 10, 2026",Windows 10 Version 1607 for 32-bit Systems,,Remote Code Execution,Critical,5000001,CVE-2026-100001',
  '"Nov 10, 2026",Windows 10 Version 1607 for x64-based Systems,,Remote Code Execution,Critical,5000001,CVE-2026-100001',
  '"Nov 10, 2026",Windows 11 Version 24H2 for ARM64-based Systems,,Elevation of Privilege,Important,5000002,CVE-2026-100002',
  '"Nov 10, 2026",Microsoft Office LTSC 2021 for 64-bit editions,,Remote Code Execution,Critical,,CVE-2026-100003',
].join("\n");

test("A9: a Microsoft export is read: CVE, product, KB, severity; the bit sizes are one product", () => {
  const r = parseAdvisory(MS, "ms.csv");
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.items.map((i) => [i.cve, i.pkg, i.fixedVersion, i.severity]), [
    ["CVE-2026-100001", "windows", "5000001", "critical"],
    ["CVE-2026-100002", "windows", "5000002", "high"],
    ["CVE-2026-100003", "office", "0", "critical"],
  ]);
  assert.match(r.items[0].title, /Remote Code Execution, KB5000001/);
});

test("A9: a row with no CVE number in Details is a problem, and a table with a Product column but no KB column is still refused", () => {
  const r = parseAdvisory(MS.replace("CVE-2026-100003", "see the bulletin"), "ms.csv");
  assert.equal(r.items.length, 2);
  assert.match(r.problems.join("\n"), /no valid CVE number for office/);
  assert.match(parseAdvisory("vulnerability_id,product,patched_in\nCVE-2026-1,foo,1.0\n", "o.csv").problems[0], /no column for package and fixed_version/);
});

const BULLETIN = "Bulletin 1: a flaw in the Linux kernel networking path (CVE-2026-99998) affects self-managed KVM hosts. "
  + "AWS-managed compute services, including Amazon EC2 instances and AWS Lambda, are not affected. There is no action required for customers using these services. "
  + "Customers who run their own KVM hosts should install kernel 6.1.200 or later.";

test("A10: a notice that says no action is needed for EC2 gives the quoted sentence", () => {
  const q = noActionNotice(BULLETIN)!;
  assert.match(q, /Amazon EC2 instances.*not affected\. There is no action required for customers using these services\.$/);
  assert.equal(noActionReason(q), `No action: the notice says so. “${q}”`);
  assert.equal(noActionNotice("No customer action is required for Amazon EC2."), "No customer action is required for Amazon EC2.");
});

test("A10: no quote when the sentence is about another service, has a condition, or no service we use is named", () => {
  assert.equal(noActionNotice("EC2 instances must be patched. No action is required for AWS Lambda."), null);
  assert.equal(noActionNotice("No action is required for Amazon EC2 unless you use a custom kernel."), null);
  assert.equal(noActionNotice("The vendor has patched it. No action is needed."), null); // the hosted look-alike stays a person's call
  assert.equal(noActionNotice("Self-managed EC2 hosts must update the kernel. There is no action required for customers using these services."), null);
  assert.equal(noActionNotice("Install openssl 3.0.9 on every EC2 instance."), null);
});

test("A10: the row is 'Hosted, no action', carries the quote, and is never a fix", () => {
  const q = noActionNotice(BULLETIN)!;
  const item = { cve: "CVE-2026-99998", pkg: "kernel", fixedVersion: "6.1.200", severity: "high" as const, title: "", source: "b.eml" };
  const match = { groups: [], needsPerson: [], notHere: [], register: [{ outcome: "hosted", name: "kernel", names: ["kernel"], cves: ["CVE-2026-99998"], reason: noActionReason(q) }] };
  const [a] = answersFor([{ file: "b.eml", items: [item] }], match as never);
  assert.equal(a.rows.length, 1);
  assert.equal(a.rows[0].outcome, "hosted");
  assert.match(a.rows[0].appliesTo, /^No action: the notice says so\. “.*no action required.*”$/);
});
