// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: an unknown runtime is never current; a function that could not be scanned is never clean.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPlainRelease, functionOutcome, functionProofOk, functionSummary, libRows, osvFixedFor, readFunction, runtimeRow, runtimeStatus, type FnScan, type TrivyFs } from "./functions.ts";

const base = { name: "f", runtime: "python3.13", codeSha: "abc=", lastModified: "2026-11-12T00:00:00Z" };
const trivy = (vulns: { pkg: string; v: string; fix?: string }[]): TrivyFs => ({ SchemaVersion: 2, Results: [{ Packages: vulns.map((x) => ({ Name: x.pkg, Version: x.v })), Vulnerabilities: vulns.map((x, i) => ({ VulnerabilityID: `CVE-${i}`, PkgName: x.pkg, InstalledVersion: x.v, FixedVersion: x.fix, Severity: "HIGH" })) }] });
const osv = (fixed: string) => ({ vulns: [{ id: "GHSA-1", affected: [{ package: { name: "urllib3", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed }] }] }] }] });

test("a runtime not in either table is unknown, never current", () => {
  assert.equal(runtimeStatus("python3.8"), "deprecated");
  assert.equal(runtimeStatus("python3.13"), "supported");
  assert.equal(runtimeStatus("python4.0"), "unknown");
});

test("a report with no packages at all is an empty folder; a report that is not Trivy's is not an answer", () => {
  assert.equal(readFunction(base, { SchemaVersion: 2 }, {}).scanned, true);
  assert.equal(readFunction(base, {} as TrivyFs, {}).scanned, false);
  assert.equal(readFunction(base, null, {}).scanned, false);
});

test("a library is listed when either source lists it, and OSV that does not answer is not an all-clear", () => {
  const both = readFunction(base, trivy([{ pkg: "urllib3", v: "1.26.4", fix: "1.26.5" }]), { urllib3: osv("2.8.0") });
  assert.deepEqual(both.libs.map((l) => [l.trivy, l.osv, l.trivyFixed, l.osvFixed]), [[true, true, "1.26.5", "2.8.0"]]);
  const osvOnly = readFunction(base, { SchemaVersion: 2, Results: [{ Packages: [{ Name: "urllib3", Version: "1.26.4" }] }] }, { urllib3: osv("2.8.0") });
  assert.equal(osvOnly.libs.length, 1);
  const silent = readFunction(base, { SchemaVersion: 2, Results: [{ Packages: [{ Name: "urllib3", Version: "1.26.4" }] }] }, { urllib3: null });
  assert.equal(silent.osvOk, false);
  assert.match(functionSummary([silent], 0), /not an all-clear/);
});

test("a library is fixed only with both sources, the stricter version, and the function saying so from the inside", () => {
  const before = readFunction(base, trivy([{ pkg: "urllib3", v: "1.26.4", fix: "1.26.5" }]), { urllib3: osv("2.8.0") });
  const clean = (v: string) => ({ scanned: true, libs: [], osvOk: true, installed: { urllib3: v } });
  assert.equal(libRows(before, clean("2.8.0"), { urllib3: "2.8.0" })[0].state, "fixed");
  assert.equal(libRows(before, clean("1.26.6"), { urllib3: "1.26.6" })[0].state, "not-fixed"); // above Trivy's version, below OSV's
  assert.equal(libRows(before, clean("2.8.0"), { urllib3: "1.26.4" })[0].state, "not-fixed"); // the file says 2.8.0, the function runs 1.26.4
  assert.equal(libRows(before, { scanned: true, libs: [], osvOk: true, installed: {} }, { urllib3: "2.8.0" })[0].state, "gone");
  assert.equal(libRows(before, clean("2.8.0"), undefined)[0].state, "unread");
  const oneSource = readFunction(base, trivy([{ pkg: "urllib3", v: "1.26.4" }]), { urllib3: osv("2.8.0") });
  assert.equal(libRows(oneSource, clean("2.8.0"), { urllib3: "2.8.0" })[0].state, "one-source");
});

test("OSV fixed version applies only when the installed version is in the range", () => {
  assert.equal(osvFixedFor(osv("2.8.0"), "urllib3", "1.26.4").fixed, "2.8.0");
  assert.equal(osvFixedFor(osv("2.8.0"), "urllib3", "2.9.0").ids.length, 0);
});

test("a runtime is fixed only when AWS and the function agree; a proof with any open row is not ok", () => {
  assert.equal(runtimeRow("python3.8", "python3.13", "python3.13", "3.13").state, "fixed");
  assert.equal(runtimeRow("python3.8", "python3.13", "python3.13", "3.8").state, "not-fixed");
  assert.equal(runtimeRow("python3.8", "python3.13", "python3.13", "").state, "unread");
  const f = (state: "fixed" | "not-fixed") => ({ name: "f", oldSha: "a", newSha: "b", scanned: true, invoked: true, osvOk: true, runtime: runtimeRow("python3.8", "python3.13", state === "fixed" ? "python3.13" : "python3.8", "3.13"), libs: [], left: 0, feed: "" });
  const results = [{ name: "f", status: "done" as const, note: "" }];
  assert.equal(functionProofOk({ results, functions: [f("fixed")] }), true);
  assert.equal(functionProofOk({ results, functions: [f("not-fixed")] }), false);
  assert.match(functionOutcome({ results, functions: [f("not-fixed")] }), /not proven/);
});

test("a function that could not be scanned is never counted as clean", () => {
  const bad: FnScan = readFunction(base, null, {});
  assert.match(functionSummary([bad], 2), /could not be scanned/);
});

// Issue #141: the version compare is rpm-style, not PEP 440. A version that is not a plain release is never "fixed".
test("PEP 440 rule 1: a pre-, post-, dev or local version in the new code is never fixed", () => {
  const before = readFunction(base, trivy([{ pkg: "urllib3", v: "0.9", fix: "1.0" }]), { urllib3: osv("1.0") });
  const clean = (v: string) => ({ scanned: true, libs: [], osvOk: true, installed: { urllib3: v } });
  assert.equal(libRows(before, clean("1.0"), { urllib3: "1.0" })[0].state, "fixed"); // the plain release still works
  for (const v of ["1.0rc1", "1.0.post1", "1.0.dev1", "1.0+local", "1!1.0"]) assert.equal(libRows(before, clean(v), { urllib3: v })[0].state, "unread", v);
});

test("PEP 440 rule 2: a fixed version that is not a plain release is never proof", () => {
  const before = readFunction(base, trivy([{ pkg: "urllib3", v: "1.26.4", fix: "2.0.0rc1" }]), { urllib3: osv("2.0.0") });
  const clean = (v: string) => ({ scanned: true, libs: [], osvOk: true, installed: { urllib3: v } });
  assert.equal(libRows(before, clean("2.8.0"), { urllib3: "2.8.0" })[0].state, "unread");
  assert.equal(isPlainRelease("2.8.0"), true);
  assert.equal(isPlainRelease("2.0.0rc1"), false);
});
