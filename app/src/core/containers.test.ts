import { test } from "node:test";
import assert from "node:assert/strict";
import { containerSummary, holding, readTrivy, type TrivyReport } from "./containers.ts";

const report = (vulns: { id: string; pkg: string; v: string; fix?: string; sev: string }[]): TrivyReport => ({
  Metadata: { OS: { Family: "amazon", Name: "2023 (Amazon Linux)" } },
  Results: [{ Vulnerabilities: vulns.map((x) => ({ VulnerabilityID: x.id, PkgName: x.pkg, InstalledVersion: x.v, FixedVersion: x.fix, Severity: x.sev })) }],
});

test("a report is read into counts and libraries, worst first", () => {
  const s = readTrivy(report([
    { id: "CVE-1", pkg: "openssl-libs", v: "3.0.1-1", fix: "3.0.8-1", sev: "HIGH" },
    { id: "CVE-2", pkg: "openssl-libs", v: "3.0.1-1", fix: "3.0.9-1", sev: "CRITICAL" },
    { id: "CVE-3", pkg: "zlib", v: "1.2-1", sev: "LOW" },
  ]), "a-old", "sha256:0123456789abcdef", "2026-11-12T00:00:00Z");
  assert.equal(s.scanned, true);
  assert.equal(s.os, "Amazon Linux 2023");
  assert.equal(s.digest, "0123456789ab");
  assert.equal(s.total, 3);
  assert.equal(s.counts.CRITICAL, 1);
  assert.deepEqual(s.packages.map((p) => [p.name, p.count, p.worst, p.fixed]), [["openssl-libs", 2, "CRITICAL", "3.0.9-1"], ["zlib", 1, "LOW", ""]]);
});

test("a scan that did not run is never an image with no finding", () => {
  for (const bad of [null, undefined, {}, { Results: [] }]) {
    const s = readTrivy(bad as never, "x", "sha256:aa", "t");
    assert.equal(s.scanned, false);
  }
  const bad = readTrivy(null, "a-old", "sha256:aa", "t"), good = readTrivy(report([]), "b", "sha256:bb", "t");
  const line = containerSummary([bad, good], 0);
  assert.match(line, /could not be scanned: a-old\. That is not an all-clear/);
  assert.match(line, /Trivy found no known vulnerability in 1 image \(one source; not an all-clear yet\)/);
  assert.doesNotMatch(line, /had none/);
  assert.equal(good.scanned && good.total === 0, true);
});

test("holding finds a library by part of its name, in scanned images only", () => {
  const a = readTrivy(report([{ id: "C", pkg: "openssl-libs", v: "1", fix: "2", sev: "HIGH" }]), "a", "sha256:aa", "t");
  const b = readTrivy(report([]), "b", "sha256:bb", "t");
  const bad = readTrivy(null, "c", "sha256:cc", "t");
  assert.deepEqual(holding([a, b, bad], "SSL").map((h) => h.image.tag), ["a"]);
  assert.deepEqual(holding([a, b, bad], " "), []);
});

test("the summary names images with findings, and says other repos are not scanned", () => {
  const a = readTrivy(report([{ id: "C", pkg: "p", v: "1", sev: "CRITICAL" }, { id: "D", pkg: "q", v: "1", sev: "HIGH" }]), "a-old", "sha256:aa", "t");
  assert.equal(containerSummary([a], 3), "1 image in this lab's repo. 1 image has known vulnerabilities: a-old (2, 1 critical). 3 other repos are not scanned here.");
  assert.match(containerSummary([], 1), /no sample images yet\. 1 other repo is not scanned/);
});

test("the scan runs as a throwaway container: --rm, a pinned digest, a read-only job, and the ECR login never in the command line", async () => {
  const { trivyArgs, TRIVY_IMAGE } = await import("../../../bridge/containers.ts");
  const args = trivyArgs("123.dkr.ecr.ap-southeast-1.amazonaws.com/defense-factory-x-images:a-old", "df-trivy-test");
  assert.equal(args[0], "run");
  assert.ok(args.includes("--rm"));
  assert.match(TRIVY_IMAGE, /@sha256:[0-9a-f]{64}$/);
  assert.ok(args.includes(TRIVY_IMAGE));
  assert.deepEqual(args.slice(args.indexOf("-e"), args.indexOf("-e") + 4), ["-e", "TRIVY_USERNAME", "-e", "TRIVY_PASSWORD"]);   // by name: the value comes from the environment
  assert.ok(args.every((a) => !a.includes("=") || a.includes("/cache") || a.startsWith("--")));                                   // no NAME=value pair in the list
  assert.deepEqual(args.slice(args.indexOf("--scanners"), args.indexOf("--scanners") + 2), ["--scanners", "vuln"]);
  assert.ok(!args.includes("--privileged") && !args.some((a) => a.includes("docker.sock")));                                       // no socket, no extra rights
});
