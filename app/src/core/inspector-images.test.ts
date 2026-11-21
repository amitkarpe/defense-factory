// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: an image that Inspector has not finished, answered in part,
// or gave a finding that cannot be read, is "could not be scanned". It is never "no finding".
import { test } from "node:test";
import assert from "node:assert/strict";
import { containerSummary, rebuildTargets } from "./containers.ts";
import { osOf, readInspector, type InspectorFinding, type InspectorImageReport } from "./inspector-images.ts";

const finding = (id: string, pkg: string, version: string, fix: string | undefined, severity: string, extra: Partial<InspectorFinding> = {}): InspectorFinding => ({
  severity, status: "ACTIVE",
  packageVulnerabilityDetails: { vulnerabilityId: id, vulnerablePackages: [{ name: pkg, version, release: "1.amzn2023", epoch: 0, fixedInVersion: fix }] },
  resources: [{ details: { awsEcrContainerImage: { platform: "AMAZON_LINUX_2023" } } }],
  ...extra,
});
const report = (list: InspectorFinding[] | null | undefined, status = "COMPLETE", more?: string): InspectorImageReport => ({
  imageScanStatus: { status }, imageScanFindings: { enhancedFindings: list, imageScanCompletedAt: "2026-11-12T00:00:00Z" }, ...(more ? { nextToken: more } : {}),
});
const read = (r: InspectorImageReport | null | undefined) => readInspector(r, "app-old", "sha256:0123456789abcdef", "2026-11-12T00:00:00Z");

test("Inspector's findings are read into counts and libraries, worst first, as the same ImageScan as Trivy's", () => {
  const s = read(report([
    finding("CVE-1", "openssl-libs", "3.0.1", "0:3.0.8-1.amzn2023", "HIGH"),
    finding("CVE-2", "openssl-libs", "3.0.1", "0:3.0.9-1.amzn2023", "CRITICAL"),
    finding("CVE-3", "zlib", "1.2", undefined, "LOW"),
    finding("CVE-4", "bash", "5.1", "0:5.2-1.amzn2023", "INFORMATIONAL"),
  ]));
  assert.equal(s.scanned, true);
  assert.equal(s.os, "Amazon Linux 2023");
  assert.equal(s.digest, "0123456789ab");
  assert.deepEqual([s.total, s.counts.CRITICAL, s.counts.HIGH, s.counts.LOW, s.counts.UNKNOWN], [4, 1, 1, 1, 1]);
  assert.deepEqual(s.packages.map((p) => [p.name, p.installed, p.count, p.worst, p.fixed]), [
    ["openssl-libs", "3.0.1-1.amzn2023", 2, "CRITICAL", "0:3.0.9-1.amzn2023"],
    ["zlib", "1.2-1.amzn2023", 1, "LOW", ""],
    ["bash", "5.1-1.amzn2023", 1, "UNKNOWN", "0:5.2-1.amzn2023"],
  ]);
});

test("a suppressed or closed finding is not an open one", () => {
  const s = read(report([finding("CVE-1", "zlib", "1.2", "1.3", "HIGH", { status: "SUPPRESSED" }), finding("CVE-2", "zlib", "1.2", "1.3", "HIGH", { status: "CLOSED" })]));
  assert.equal(s.scanned && s.total === 0, true);
});

test("an image that Inspector did not finish, or answered in part, is never an image with no finding", () => {
  for (const bad of [null, undefined, {}, report([], "PENDING"), report([], "IN_PROGRESS"), report([], "FAILED"), report(null), report(undefined), report([], "COMPLETE", "next-page"),
    report([{ severity: "HIGH", status: "ACTIVE", packageVulnerabilityDetails: { vulnerabilityId: "CVE-9", vulnerablePackages: [] } }]),
    report([{ severity: "HIGH", status: "ACTIVE", packageVulnerabilityDetails: null }]),
    report([null as never])]) {
    const s = read(bad as never);
    assert.equal(s.scanned, false, JSON.stringify(bad));
    assert.equal(s.total, 0);
    assert.ok(s.error);
  }
  const bad = read(report([], "PENDING")), good = read(report([]));
  const line = containerSummary([bad, good], 0);
  assert.match(line, /could not be scanned: app-old\. That is not an all-clear/);
  assert.match(line, /Inspector found no known vulnerability in 1 image \(one source; not an all-clear yet\)/);
});

test("an image read from Inspector is never offered for a base rebuild (it gives no exact base release)", () => {
  const open = read(report([finding("CVE-1", "zlib", "1.2", "1.3", "HIGH")]));
  assert.deepEqual(rebuildTargets([open], "2023.12.20261109.0"), []);
  assert.deepEqual(rebuildTargets([read(report([], "FAILED"))], "2023.12.20261109.0"), []);
});

test('Inspector\'s "NotAvailable" is no fixed version', () => {
  const s = read(report([finding("CVE-1", "zlib", "1.2", "NotAvailable", "CRITICAL")]));
  assert.equal(s.packages[0].fixed, "");
});

test("the OS comes only from a platform that is known", () => {
  assert.equal(osOf("AMAZON_LINUX_2023"), "Amazon Linux 2023");
  assert.equal(osOf("DEBIAN_12"), "");
  assert.equal(osOf(undefined), "");
});

test("an image Inspector scans with enhanced scanning (status ACTIVE) is read", () => {
  const s = read(report([finding("CVE-1", "zlib", "1.2", "1.3", "HIGH")], "ACTIVE"));
  assert.equal(s.scanned, true);
  assert.equal(s.total, 1);
});

test("one finding that names two libraries is one vulnerability, and each library keeps its row", () => {
  const two: InspectorFinding = finding("CVE-1", "libx", "1.0", "1.1", "HIGH");
  two.packageVulnerabilityDetails!.vulnerablePackages!.push({ name: "liby", version: "2.0", release: "1.amzn2023", epoch: 0, fixedInVersion: "2.1" });
  const s = read(report([two]));
  assert.deepEqual([s.total, s.counts.HIGH, s.packages.length], [1, 1, 2]);
});

test("a finding with no vulnerability id is unread, never counted", () => {
  const s = read(report([finding("", "zlib", "1.2", "1.3", "HIGH")]));
  assert.equal(s.scanned, false);
});

test("a fixed version of a low finding is not offered as the fix of a critical one", () => {
  const s = read(report([finding("CVE-1", "libz", "1.0", undefined, "CRITICAL"), finding("CVE-2", "libz", "1.0", "1.5", "LOW")]));
  assert.deepEqual(s.packages.map((p) => [p.worst, p.fixed]), [["CRITICAL", ""]]);
  const t = read(report([finding("CVE-1", "libz", "1.0", "1.4", "CRITICAL"), finding("CVE-3", "libz", "1.0", "1.6", "HIGH"), finding("CVE-2", "libz", "1.0", undefined, "LOW")]));
  assert.equal(t.packages[0].fixed.includes("1.6"), true);
});

test("the summary line names what Inspector found and could not scan, so it never says 'none' over a second source", () => {
  const trivyClean = { ...read(report([])), source: "Trivy" as const, tag: "a-old" };
  const found = read(report([finding("CVE-1", "zlib", "1.2", "1.3", "CRITICAL")]));
  const unread = { ...read(report([], "PENDING")), tag: "b-current" };
  const line = containerSummary([trivyClean], 0, [], [{ ...found, tag: "a-old" }, unread]);
  assert.match(line, /Amazon Inspector found known vulnerabilities in 1 image: a-old \(1, 1 critical\)/);
  assert.match(line, /Amazon Inspector could not scan 1 image: b-current\. That is not an all-clear/);
  assert.doesNotMatch(containerSummary([trivyClean], 0), /Amazon Inspector/);
});

test("a scan that finished less than an hour ago is not counted: Inspector may still be adding findings", () => {
  const r = report([finding("CVE-1", "zlib", "1.2", "1.3", "HIGH")]);
  const at = (iso: string) => readInspector({ ...r, imageScanFindings: { ...r.imageScanFindings, imageScanCompletedAt: iso } }, "app-old", "sha256:0123456789abcdef", "2026-11-12T00:00:00Z", new Date("2026-11-12T01:30:00Z"));
  const fresh = at("2026-11-12T01:00:00Z");
  assert.equal(fresh.scanned, false);
  assert.match(fresh.error ?? "", /30 minutes ago and may still be adding findings: it is not counted yet, so it is not clean/);
  assert.equal(at("2026-11-12T00:30:00Z").scanned, true); // exactly an hour ago: settled
  const none = readInspector({ imageScanStatus: { status: "ACTIVE" }, imageScanFindings: { enhancedFindings: [] } }, "t", "sha256:aa", "x");
  assert.equal(none.scanned, false); // no completion time: never counted
});

test("Goal E: a clean image (no list from the registry) is clean only when Inspector's own coverage says this digest is actively scanned", () => {
  const hex = "ab".repeat(32), r = report(undefined);
  const rd = (second: Parameters<typeof readInspector>[5]) => readInspector(r, "cand", `sha256:${hex}`, "2026-11-12T00:00:00Z", new Date("2026-11-13T00:00:00Z"), second);
  const cov = { resourceId: `repo/sha256:${hex}`, lastScannedAt: "2026-11-12T00:00:00Z", scanStatus: { statusCode: "ACTIVE", reason: "SUCCESSFUL" } };
  // as read in the real lab: a finished push scan of a SCAN_ON_PUSH repository is INACTIVE with this reason
  assert.equal(rd({ coverage: [{ ...cov, scanStatus: { statusCode: "INACTIVE", reason: "SCAN_FREQUENCY_SCAN_ON_PUSH" } }], findings: [] }).scanned, true);
  const mine = (f: InspectorFinding, h = `sha256:${hex}`): InspectorFinding => ({ ...f, resources: [{ details: { awsEcrContainerImage: { platform: "AMAZON_LINUX_2023", imageHash: h } } }] });
  const ok = rd({ coverage: [cov], findings: [] });
  assert.equal(ok.scanned && ok.total === 0, true);
  const withOne = rd({ coverage: [cov], findings: [mine(finding("CVE-1", "zlib", "1.2", "1.3", "HIGH")), mine(finding("CVE-9", "zlib", "1.2", "1.3", "HIGH"), "sha256:" + "cd".repeat(32))] });
  assert.equal(withOne.scanned && withOne.total === 1, true); // the finding of another image of the repo is not this image's
  // a finding that names no image hash cannot be placed: the read is not counted
  assert.equal(rd({ coverage: [cov], findings: [finding("CVE-2", "zlib", "1.2", "1.3", "HIGH", { resources: [] })] }).scanned, false);
  // findings of other images only: this one has none
  const others = rd({ coverage: [cov], findings: [mine(finding("CVE-9", "zlib", "1.2", "1.3", "HIGH"), "sha256:" + "cd".repeat(32))] });
  assert.equal(others.scanned && others.total === 0, true);
  for (const second of [
    undefined,
    { coverage: [], findings: [] },
    { coverage: [{ ...cov, scanStatus: { statusCode: "INACTIVE", reason: "UNSUPPORTED_OS" } }], findings: [] },
    { coverage: [{ ...cov, lastScannedAt: undefined }], findings: [] },
    { coverage: [{ ...cov, resourceId: "repo/sha256:" + "cd".repeat(32) }], findings: [] },
    { coverage: [cov], findings: undefined },
    { coverage: null, findings: [] },
  ]) assert.equal(rd(second).scanned, false);
  // a young read stays "not yet", even with a second read
  assert.equal(readInspector(r, "cand", `sha256:${hex}`, "x", new Date("2026-11-12T00:10:00Z"), { coverage: [cov], findings: [] }).scanned, false);
});
