// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: an image that was not scanned is never "no finding"; one source alone is never green.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dbProblem, withDbCheck, reaches, baseOs, containerOutcome, containerProofOk, holding, containerSummary, newTagOf, packageRows, readTrivy, rebuildSetText, rebuildTargets, rebuildWhat, type ContainerProof, type ImageProof, type TrivyReport } from "./containers.ts";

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

// ---------- rebuild and proof ----------
const BASE = "2023.12.20261109.0";
const vuln = (pkg: string, v: string, fix: string, id = "CVE-2026-0001") => ({ id, pkg, v, fix, sev: "HIGH" });
const old = readTrivy(report([vuln("openssl-libs", "3.0.8-1.amzn2023.0.5", "3.0.8-1.amzn2023.0.9"), vuln("zlib", "1.2.11-1", "1.2.13-2", "CVE-2026-0002")]), "a-old", "sha256:aaaaaaaaaaaaaaaa", "t");
const withPkgs = (r: TrivyReport, pkgs: [string, string, string][]): TrivyReport => ({ ...r, Results: [{ ...(r.Results?.[0] ?? {}), Packages: pkgs.map(([Name, Version, Release]) => ({ Name, Version, Release })) }] });
const fresh = (vulns: Parameters<typeof report>[0], pkgs: [string, string, string][]) => readTrivy(withPkgs(report(vulns), pkgs), "a-old-on-" + BASE, "sha256:bbbbbbbbbbbb", "t", true);
const alasOf = (m: Record<string, string>) => (name: string, cve: string) => (m[`${name}|${cve}`] ? [m[`${name}|${cve}`]] : []);

test("readTrivy keeps the CVE numbers per library, and the installed libraries only when asked", () => {
  assert.deepEqual(old.packages.find((p) => p.name === "zlib")?.cves, ["CVE-2026-0002"]);
  assert.equal(old.installed, undefined);
  const n = fresh([], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"]]);
  assert.deepEqual(n.installed, { "openssl-libs": "3.0.8-1.amzn2023.0.12" });
});

test("rebuild targets: scanned, with findings, not on the newest base, not a rebuild, new tag free", () => {
  const onNew = readTrivy({ ...report([vuln("x", "1", "2")]), Metadata: { OS: { Family: "amazon", Name: "2023.12.20261109 (Amazon Linux)" } } }, "b", "sha256:bb", "t");
  const clean = readTrivy(report([]), "c", "sha256:cc", "t");
  const bad = readTrivy(null, "d", "sha256:dd", "t");
  const rebuilt = { ...old, tag: newTagOf("a-old", BASE) };
  assert.deepEqual(rebuildTargets([old, onNew, clean, bad], BASE).map((t) => t.newTag), [`a-old-on-${BASE}`]);
  assert.deepEqual(rebuildTargets([old, rebuilt], BASE), []);                      // the new tag exists already
  assert.deepEqual(rebuildTargets([rebuilt], BASE), []);                            // a rebuild is not rebuilt again
  assert.deepEqual(rebuildTargets([old], undefined), []);                           // no readable newest base: no offer
  assert.deepEqual(rebuildTargets([old], "latest; rm -rf /"), []);                  // a base tag is a tag, nothing else
  assert.equal(baseOs(BASE), "Amazon Linux 2023.12.20261109");
});

test("the approve covers the exact set; a changed digest or base is another set", () => {
  const [t] = rebuildTargets([old], BASE);
  assert.notEqual(rebuildSetText([t]), rebuildSetText([{ ...t, digest: "ffffffffffff" }]));
  assert.notEqual(rebuildSetText([t]), rebuildSetText([{ ...t, base: "2023.12.20261110.0" }]));
  assert.match(rebuildWhat([t]), /Rebuild 1 image on the newest Amazon Linux base \(2023\.12\.20261109\.0\): a-old as a-old-on-/);
  assert.match(rebuildWhat([t]), /Each old tag stays/);
});

test("proof rows: fixed only when the scan no longer lists it AND the new version reaches the stricter of Trivy and ALAS", () => {
  const now = fresh([], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"], ["zlib", "1.2.13", "3.amzn2023"]]);
  const feed = alasOf({ "openssl-libs|CVE-2026-0001": "3.0.8-1.amzn2023.0.10", "zlib|CVE-2026-0002": "1.2.13-2" });
  assert.deepEqual(packageRows(old, now, feed).map((r) => r.state), ["fixed", "fixed"]);
  // ALAS asks for more than Trivy: the stricter one wins.
  const strict = alasOf({ "openssl-libs|CVE-2026-0001": "3.0.8-1.amzn2023.0.99", "zlib|CVE-2026-0002": "1.2.13-2" });
  assert.equal(packageRows(old, now, strict).find((r) => r.name === "openssl-libs")?.state, "not-fixed");
  // Trivy still lists the library: not fixed, whatever the versions say.
  const still = fresh([vuln("zlib", "1.2.13-3", "1.2.14-1", "CVE-2026-0002")], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"], ["zlib", "1.2.13", "3"]]);
  assert.equal(packageRows(old, still, feed).find((r) => r.name === "zlib")?.state, "not-fixed");
});

test("proof rows: no second source, a library that is gone, and an image that could not be read are never fixed", () => {
  const now = fresh([], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"], ["zlib", "1.2.13", "3.amzn2023"]]);
  assert.deepEqual(packageRows(old, now, undefined).map((r) => r.state), ["one-source", "one-source"]);          // no fresh advisory list
  assert.deepEqual(packageRows(old, now, alasOf({})).map((r) => r.state), ["one-source", "one-source"]);        // the advisories name nothing
  const noFix = readTrivy(report([vuln("kernel", "6.1", "")]), "k", "sha256:kk", "t");                          // Trivy names no fixed version
  assert.equal(packageRows(noFix, fresh([], [["kernel", "6.1", "9"]]), alasOf({ "kernel|CVE-2026-0001": "6.1-1" }))[0].state, "one-source");
  const gone = fresh([], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"]]);
  assert.equal(packageRows(old, gone, alasOf({})).find((r) => r.name === "zlib")?.state, "gone");
  const unread = readTrivy(null, "x", "sha256:xx", "t");
  assert.deepEqual(packageRows(old, unread, undefined).map((r) => r.state), ["unread", "unread"]);
  const noList = readTrivy(report([]), "x", "sha256:xx", "t");                                                  // scanned, but the list of libraries was not asked for
  assert.deepEqual(packageRows(old, noList, alasOf({})).map((r) => r.state), ["unread", "unread"]);
});

test("the proof holds only when every library is fixed on the newest base; the outcome says what is not proven", () => {
  const now = fresh([], [["openssl-libs", "3.0.8", "1.amzn2023.0.12"], ["zlib", "1.2.13", "3.amzn2023"]]);
  const feed = alasOf({ "openssl-libs|CVE-2026-0001": "3.0.8-1.amzn2023.0.10", "zlib|CVE-2026-0002": "1.2.13-2" });
  const image = (rows = packageRows(old, now, feed), over: Partial<ImageProof> = {}): ImageProof => ({ tag: "a-old", newTag: newTagOf("a-old", BASE), base: BASE, oldDigest: "aaa", newDigest: "bbb", before: 2, after: 0, scanned: true, baseNow: baseOs(BASE), baseOk: true, rows, feed: "t", ...over });
  const proof = (images: ImageProof[], status: "rebuilt" | "failed" = "rebuilt"): Pick<ContainerProof, "results" | "images"> => ({ results: [{ tag: "a-old", newTag: images[0]?.newTag ?? "x", status, note: "" }], images });
  assert.equal(containerProofOk(proof([image()])), true);
  assert.match(containerOutcome(proof([image()])), /^1 of 1 image rebuilt\. a-old-on-.*: all 2 libraries that had a finding are at or above the fixed version in Trivy and in the Amazon Linux advisories\. The new scan lists no known vulnerability\.$/);
  const half = packageRows(old, now, undefined);
  assert.equal(containerProofOk(proof([image(half)])), false);
  assert.match(containerOutcome(proof([image(half)])), /2 of 2 libraries not proven \(only one source names a fixed version \(not proof\)\)/);
  assert.equal(containerProofOk(proof([image(undefined, { baseOk: false, baseNow: "Amazon Linux 2023.0.20230315" })])), false);
  assert.equal(containerProofOk(proof([image(undefined, { scanned: false })])), false);
  assert.equal(containerProofOk(proof([image([])])), false);                        // no row is not a proof
  assert.equal(containerProofOk(proof([image()], "failed")), false);
  assert.equal(containerProofOk({ results: [], images: [] }), false);
  assert.match(containerOutcome(proof([image(undefined, { after: 3 })])), /3 other known vulnerabilities left in the new image\./);
});

// ---------- cycle 9 safety rules (Issue #136) ----------
test("F2: a version with no release, or one that cannot be read, is never fixed; the epoch counts", () => {
  const feed = alasOf({ "openssl-libs|CVE-2026-0001": "3.0.8-1.amzn2023.0.9", "zlib|CVE-2026-0002": "1.2.13-2" });
  const noRelease = fresh([], [["openssl-libs", "3.0.8", ""], ["zlib", "1.2.13", "3.amzn2023"]]);                  // the new scan lists openssl with no release
  assert.equal(packageRows(old, noRelease, feed).find((r) => r.name === "openssl-libs")?.state, "unclear");
  const odd = fresh([], [["openssl-libs", "3.0.8 beta", "1.amzn2023.0.12"], ["zlib", "1.2.13", "3.amzn2023"]]);      // a space is not an rpm character
  assert.equal(packageRows(old, odd, feed).find((r) => r.name === "openssl-libs")?.state, "unclear");
  const noReleaseNeed = alasOf({ "openssl-libs|CVE-2026-0001": "3.0.8", "zlib|CVE-2026-0002": "1.2.13" });         // the fixed version itself has no release
  const oldNoRel = readTrivy(report([vuln("openssl-libs", "3.0.1-1", "3.0.8")]), "a-old", "sha256:aa", "t");
  assert.equal(packageRows(oldNoRel, fresh([], [["openssl-libs", "3.0.9", "1"]]), noReleaseNeed)[0].state, "unclear");
  assert.equal(containerProofOk({ results: [{ tag: "a-old", newTag: "n", status: "rebuilt", note: "" }], images: [{ tag: "a-old", newTag: "n", base: BASE, oldDigest: "a", newDigest: "b", before: 1, after: 0, scanned: true, baseNow: baseOs(BASE), baseOk: true, rows: packageRows(old, noRelease, feed), feed: "" }] }), false);
  assert.equal(reaches("1:3.0.8-1", "1:3.0.8-1", 1), true);
  assert.equal(reaches("3.0.8-1", "1:3.0.8-1", 1), false);                    // no epoch means 0: below epoch 1
  assert.equal(reaches("2:1.0-1", "1:3.0.8-1", 1), true);
  assert.equal(reaches("3.0.8-1", "3.0.8-1"), true);
});

test("F3: a report with an OS but no Results is could not be scanned, never an image with no finding", () => {
  const noResults = { Metadata: { OS: { Family: "amazon", Name: "2023 (Amazon Linux)" } } } as TrivyReport;
  for (const r of [noResults, { ...noResults, Results: [] }, { ...noResults, Results: null }]) {
    const s = readTrivy(r, "x", "sha256:aa", "t");
    assert.equal(s.scanned, false);
    assert.match(containerSummary([s], 0), /could not be scanned: x\. That is not an all-clear/);
  }
  assert.equal(readTrivy(report([]), "x", "sha256:aa", "t").scanned, true);          // a Results entry with no finding is a clean scan
});

test("F4: Trivy's fixed version is the highest by rpm order, not by text", () => {
  const s = readTrivy(report([
    { id: "CVE-1", pkg: "p", v: "1.0.1-1", fix: "1.0.9-1", sev: "HIGH" },
    { id: "CVE-2", pkg: "p", v: "1.0.1-1", fix: "1.0.10-1", sev: "HIGH" },
    { id: "CVE-3", pkg: "p", v: "1.0.1-1", fix: "1.0.9-1", sev: "LOW" },
  ]), "x", "sha256:aa", "t");
  assert.equal(s.packages[0].fixed, "1.0.10-1");
});

test("F5: a Trivy database that is stale, in the future or unreadable is no source: the scans are could not be scanned and nothing is offered", () => {
  const now = new Date("2026-11-12T00:00:00Z");
  assert.equal(dbProblem("2026-11-10T00:00:00Z", now).problem, undefined);
  assert.match(dbProblem("2026-11-03T00:00:00Z", now).problem ?? "", /9 days old: it is no source/);
  assert.match(dbProblem("2026-11-14T00:00:00Z", now).problem ?? "", /no readable date/);
  assert.match(dbProblem(undefined, now).problem ?? "", /no readable date/);
  const a = readTrivy(report([vuln("zlib", "1.2.11-1", "1.2.13-2")]), "a-old", "sha256:aaaaaaaaaaaa", "t");
  const stale = withDbCheck(a, dbProblem("2026-11-03T00:00:00Z", now).problem);
  assert.equal(stale.scanned, false);
  assert.match(stale.error ?? "", /no source/);
  assert.deepEqual(rebuildTargets([stale], BASE), []);
  assert.match(containerSummary([stale], 0), /could not be scanned: a-old/);
  assert.equal(withDbCheck(a, undefined), a);                                          // a fresh database changes nothing
});
