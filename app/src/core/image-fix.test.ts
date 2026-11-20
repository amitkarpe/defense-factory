// Safety rule (docs/TESTING.md): a candidate is never "better" on a scan that was not read, and never goes into a repository DF does not own.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ImageScan, Sev } from "./containers.ts";
import { judgeCandidate, proposeFix } from "./image-fix.ts";

const BASE = "2023.12.20261109.0";
const img = (tag: string, os: string, pk: { name: string; fixed: string; worst: Sev; cves: string[] }[], scanned = true): ImageScan => {
  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };
  for (const p of pk) counts[p.worst] += p.cves.length;
  return { tag, digest: "0123456789ab", pushed: "t", os, scanned, counts, total: pk.reduce((n, p) => n + p.cves.length, 0), packages: pk.map((p) => ({ name: p.name, installed: "1-1", fixed: p.fixed, count: p.cves.length, worst: p.worst, cves: p.cves })), ...(scanned ? {} : { error: "x" }) };
};
const old = img("app-old", "Amazon Linux 2023.01", [{ name: "openssl", fixed: "3-2", worst: "CRITICAL", cves: ["CVE-1", "CVE-2"] }]);

test("the table: base bump first, then a package upgrade, else none with the reason", () => {
  const a = proposeFix(old, "app", false, "df-candidates", BASE);
  assert.deepEqual([a.kind, a.candidate.repo, a.candidate.tag, a.source], ["base-bump", "df-candidates", `app-old-on-${BASE}`, { repo: "app", tag: "app-old" }]);
  const onNewest = img("app-new", `Amazon Linux ${BASE.split(".").slice(0, 3).join(".")}`, [{ name: "openssl", fixed: "3-2", worst: "HIGH", cves: ["CVE-3"] }]);
  const b = proposeFix(onNewest, "app", false, "df-candidates", BASE);
  assert.deepEqual([b.kind, b.candidate.tag, b.packages], ["package-upgrade", "app-new-fix-01234567", [{ name: "openssl", to: "3-2" }]]);
  const noFix = img("app-x", `Amazon Linux ${BASE.split(".").slice(0, 3).join(".")}`, [{ name: "openssl", fixed: "", worst: "HIGH", cves: ["CVE-4"] }]);
  assert.match(proposeFix(noFix, "app", false, "df-candidates", BASE).reason, /No fixed version/);
  assert.equal(proposeFix(img("c", "Amazon Linux 2023", [{ name: "z", fixed: "1", worst: "LOW", cves: ["CVE-5"] }]), "app", false, "df-candidates", BASE).kind, "none");
});

test("no proposal from a scan that did not run, and no candidate in a repository DF does not own", () => {
  const bad = proposeFix(img("a", "", [], false), "app", false, "df-candidates", BASE);
  assert.equal(bad.kind, "none");
  assert.match(bad.reason, /not an all-clear/);
  const same = proposeFix(old, "app", false, "app", BASE);
  assert.equal(same.kind, "none");
  assert.match(same.reason, /does not own/);
  assert.equal(proposeFix(old, "app", true, "app", BASE).kind, "base-bump");
  assert.equal(proposeFix(old, "app", false, "", BASE).kind, "none");
  assert.equal(proposeFix(old, "app", false, "df-candidates", "not-a-base").kind, "package-upgrade");
});

test("a candidate is better only with fewer critical and high findings and no new finding", () => {
  const fewer = img("c1", "x", [{ name: "openssl", fixed: "", worst: "CRITICAL", cves: ["CVE-1"] }]);
  assert.equal(judgeCandidate(old, fewer).verdict, "better");
  const withNew = img("c2", "x", [{ name: "openssl", fixed: "", worst: "HIGH", cves: ["CVE-1"] }, { name: "glibc", fixed: "", worst: "LOW", cves: ["CVE-NEW"] }]);
  const w = judgeCandidate(old, withNew);
  assert.deepEqual([w.verdict, w.newFindings], ["not-better", ["CVE-NEW"]]);
  assert.match(w.text, /did not have/);
  assert.equal(judgeCandidate(old, old).verdict, "not-better");
  assert.equal(judgeCandidate(old, img("c3", "x", [])).verdict, "better");
});

test("a candidate or a source that was not read is unread, never better", () => {
  assert.equal(judgeCandidate(old, img("c", "", [], false)).verdict, "unread");
  assert.equal(judgeCandidate(img("o", "", [], false), img("c", "x", [])).verdict, "unread");
});

test("an Inspector image gets no base bump, and a too long tag gets no package upgrade", () => {
  const ins = { ...old, source: "Inspector" as const };
  const a = proposeFix(ins, "app", false, "df-candidates", BASE);
  assert.deepEqual([a.kind, a.packages], ["package-upgrade", [{ name: "openssl", to: "3-2" }]]);
  const longTag = img("x".repeat(118), `Amazon Linux ${BASE.split(".").slice(0, 3).join(".")}`, [{ name: "openssl", fixed: "3-2", worst: "HIGH", cves: ["CVE-3"] }]);
  assert.equal(proposeFix(longTag, "app", false, "df-candidates", BASE).kind, "none");
});
