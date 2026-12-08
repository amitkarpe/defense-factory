// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a failed scan on one server fails the whole answer; it is never "no finding".
// Goal 29 (Issue #167): the open-source scanner (Trivy) behind the fixed command `scan-oss`.
// Part 1 reads the answers of the command. Part 2 runs the bridge against a fake program in place of `aws` (no AWS call):
// Amazon Inspector is "not subscribed" in that account, so the bridge picks Trivy, asks each server once per run, and never takes a failed run for "no finding".
import test from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cveChunks, itemsFromFindings, NO_PACKAGE, parseCisaList, parseOss, SCANNER_SOURCE, scanCoverage, withEpoch } from "./oss.ts";
import { matchFindings, type Finding } from "./lab.ts";

const OK = `oss-scanned 1 6539
oss-finding CVE-2025-15467 HIGH openssl 1:3.2.2-1.amzn2023.0.1 1:3.2.2-1.amzn2023.0.4
oss-finding CVE-2025-15467 HIGH openssl-libs 1:3.2.2-1.amzn2023.0.1 1:3.2.2-1.amzn2023.0.4
oss-finding CVE-2026-92392 CRITICAL curl-minimal 8.5.0-1.amzn2023.0.5 8.21.0-5.amzn2023.0.3
oss-finding CVE-2026-11111 LOW glibc 2.34-1.amzn2023 -
oss-end 4
`;

test("parseOss: one row for each CVE, packages joined, epoch 0 added, a finding with no fix has no package, the total is kept", () => {
  const r = parseOss(OK);
  assert.equal(r.total, 6539);
  assert.deepEqual(r.rows.map((x) => [x.cve, x.severity, x.packages.length]), [["CVE-2025-15467", "high", 2], ["CVE-2026-92392", "critical", 1], ["CVE-2026-11111", "low", 0]]);
  assert.deepEqual(r.rows[1].packages[0], { name: "curl-minimal", installed: "0:8.5.0-1.amzn2023.0.5", fixed: "0:8.21.0-5.amzn2023.0.3" });
  assert.deepEqual(r.rows[0].packages[0], { name: "openssl", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.4" });
  assert.equal(withEpoch("1.2-3"), "0:1.2-3");
  assert.equal(withEpoch("2:1.2-3"), "2:1.2-3");
});

test("parseOss: a failed run, an answer with no 'oss-scanned' line, and a scan that saw no package list are errors, never 'no finding'", () => {
  assert.throws(() => parseOss("oss-error checksum\n"), /failed \(checksum\)/);
  assert.throws(() => parseOss(""), /no answer that could be read/);
  assert.throws(() => parseOss("oss-finding CVE-2025-15467 HIGH openssl 1:1-1 1:2-2\n"), /no answer that could be read/);
  assert.throws(() => parseOss("oss-scanned 0 0\n"), /no operating system package list/);
  assert.deepEqual(parseOss("oss-scanned 1 12\noss-end 0\n"), { total: 12, rows: [], capped: 0, counts: null, printed: 0 }); // a clean server: the scan ran, reached its end line and nothing is open
  assert.equal(parseOss("oss-scanned 1 12\noss-capped 5573\noss-end 0\n").capped, 5573); // a cut tail is said, not hidden
  // Output cut short by Systems Manager: no end line, or fewer rows than the end line says, is an error.
  assert.throws(() => parseOss("oss-scanned 1 12\n"), /cut short \(no end line\)/);
  assert.throws(() => parseOss("oss-scanned 1 12\noss-finding CVE-2025-15467 HIGH openssl 1:1-1 1:2-2\n"), /cut short/);
  assert.throws(() => parseOss("oss-scanned 1 12\noss-finding CVE-2025-15467 HIGH openssl 1:1-1 1:2-2\noss-end 3\n"), /cut short \(1 of 3 rows\)/);
  assert.throws(() => parseOss("oss-error no operating system package list in the scan result\n"), /failed \(no operating system package list/);
});

test("parseOss: a line that is not a CVE row is ignored, and a version with odd characters gives no package", () => {
  const r = parseOss("oss-scanned 1 3\noss-finding NOT-A-CVE HIGH x 1-1 2-2\noss-finding CVE-2026-1234 HIGH x 1-1 2;rm\nnoise\noss-end 2\n");
  assert.deepEqual(r.rows, [{ cve: "CVE-2026-1234", severity: "high", packages: [] }]);
});

test("cveChunks: only CVE numbers, upper case, once each, at most 60 in a run", () => {
  const many = Array.from({ length: 150 }, (_, i) => `CVE-2026-${String(1000 + i)}`);
  const c = cveChunks(["cve-2026-1000", "CVE-2026-1000", "rm -rf", ...many]);
  assert.deepEqual(c.map((x) => x.length), [60, 60, 30]);
  assert.equal(c[0][0], "CVE-2026-1000");
});

test("parseCisaList: a good list is read; an empty list, a wrong-type entry or an invalid string makes the whole list unreadable", () => {
  const good = { cveID: "CVE-2025-1234", dateAdded: "2025-09-29" };
  assert.deepEqual([...parseCisaList({ vulnerabilities: [good, { cveID: "CVE-2024-0001", dateAdded: "2024-01-02T00:00:00Z" }] })], [["CVE-2025-1234", "2025-09-29"], ["CVE-2024-0001", "2024-01-02"]]);
  for (const bad of [null, {}, { vulnerabilities: [] }, { vulnerabilities: "x" },
    { vulnerabilities: [good, { cveID: {}, dateAdded: "2025-09-29" }] }, // wrong type
    { vulnerabilities: [good, { cveID: "CVE-2025-1234", dateAdded: 20250929 }] }, // wrong type
    { vulnerabilities: [good, { cveID: "not-a-cve", dateAdded: "yesterday" }] }, // invalid strings
    { vulnerabilities: [good, { cveID: "CVE-2025-1234" }] }, // missing date
    { vulnerabilities: [good, null] }]) assert.throws(() => parseCisaList(bad), /CISA list/);
});

// ---- part 2: the bridge with a fake aws ----
const dir = mkdtempSync(join(tmpdir(), "df-oss-"));
const fake = join(dir, "fake-aws"), log = join(dir, "calls.log"), account = join(dir, "account");
writeFileSync(account, "111111111111\n");
// The fake: Inspector is not subscribed; two running servers; each scan run answers at once. A server named "-b" answers with a failed run when /fail-b exists.
writeFileSync(fake, `#!/bin/sh
printf '%s\\n' "$*" >> "${log}"
case "$1 $2" in
  "sts get-caller-identity") echo '"111111111111"' ;;
  "inspector2 batch-get-account-status") echo "An error occurred (SubscriptionRequiredException) when calling the BatchGetAccountStatus operation: not subscribed" >&2; exit 254 ;;
  "ec2 describe-instances") echo '[["defense-factory-lab-worker1-a","i-aaa","2026-11-12T10:00:00Z","ami-1"],["defense-factory-lab-worker1-b","i-bbb","2026-11-12T10:00:00Z","ami-1"]]' ;;
  "ssm send-command") case "$*" in *i-bbb*) echo '"cmd-b"' ;; *) echo '"cmd-a"' ;; esac ;;
  "ssm get-command-invocation")
    case "$*" in
      *cmd-b*) if [ -e "${dir}/fail-b" ]; then printf '%s\\n' '["Failed","oss-error download",""]'; else printf '%s\\n' '["Success","oss-scanned 1 100\\noss-end 0\\n",""]'; fi ;;
      *) printf '%s\\n' '["Success","oss-scanned 1 200\\noss-finding CVE-2025-32462 HIGH sudo 1.9.15-1.p5.amzn2023.0.1 1.9.15-1.p5.amzn2023.0.2\\noss-end 1\\n",""]' ;;
    esac ;;
  "ssm describe-instance-information") echo '[["i-aaa","Online"],["i-bbb","Online"]]' ;;
  *) echo null ;;
esac
`);
chmodSync(fake, 0o755);
process.env.DF_AWS_COMMAND = fake;
process.env.DF_BRIDGE_ROLE = "off";
process.env.DF_LAB_PROFILE = "testprofile";
process.env.DF_LAB_ACCOUNT_FILE = account;
delete process.env.DF_SCANNER; // auto
const { findingsFor, instances, labServers, scanNow, scannerKind, scannerName, closedFindingsFor } = await import("../../../bridge/aws.ts");

test("auto: Inspector 'not subscribed' means Trivy; findings come from one run on each server, with the server's name", async () => {
  assert.equal(scannerName(), "Amazon Inspector"); // before the first answer
  assert.equal(await scannerKind(), "oss");
  assert.equal(scannerName(), "Trivy (open source)");
  const list = await instances();
  const f = await findingsFor(["CVE-2025-32462", "CVE-2026-92392"], list);
  assert.deepEqual(f, [{ server: "defense-factory-lab-worker1-a", cve: "CVE-2025-32462", severity: "high",
    packages: [{ name: "sudo", installed: "0:1.9.15-1.p5.amzn2023.0.1", fixed: "0:1.9.15-1.p5.amzn2023.0.2" }] }]);
  const calls = readFileSync(log, "utf8");
  assert.equal((calls.match(/ssm send-command/g) ?? []).length, 2); // one run for each server
  assert.match(calls, /Cves=\["CVE-2025-32462 CVE-2026-92392"\]|"Cves":\["CVE-2025-32462 CVE-2026-92392"\]/);
  assert.doesNotMatch(calls, /inspector2 list-findings/);
});

test("a run that failed on one server is an error for the whole answer: the scanner can never 'agree' on a server it did not read", async () => {
  writeFileSync(join(dir, "fail-b"), "");
  await assert.rejects(findingsFor(["CVE-2025-32462"], await instances()), /Trivy scan of defense-factory-lab-worker1-b did not run/);
});

test("scan again asks for nothing (Trivy looks each time it is asked); closed findings are none; the server list counts the findings of the last run", async () => {
  const before = readFileSync(log, "utf8").split("\n").length;
  const r = await scanNow("i-aaa", "test");
  assert.deepEqual(r, { asked: true, commandId: "", why: "" });
  assert.deepEqual(await closedFindingsFor(["CVE-2025-32462"], await instances()), []);
  assert.equal(readFileSync(log, "utf8").split("\n").slice(before).filter((l) => /send-command/.test(l)).length, 0);
  const s = await labServers(await instances());
  assert.equal(s.find((x) => x.name.endsWith("-a"))?.scanned, true);
  assert.equal(s.find((x) => x.name.endsWith("-a"))?.findings, 200);
});

// Goal C, milestone 3: a scan as a notice. One test for each field of a notice row (Issue #444), through the same `matchFindings` the Notice page uses.
const fx = (server: string, cve: string, severity: Finding["severity"], packages: Finding["packages"]): Finding => ({ server, cve, severity, packages });
const pk = (name: string, fixed: string, installed = "0:1.0-1") => ({ name, installed, fixed });
const group = (findings: Finding[]) => matchFindings(itemsFromFindings(findings), findings);

test("scan row, pkg: a CVE with two packages is one row and one group, named after the shortest package", () => {
  const f = fx("s1", "CVE-2025-15467", "high", [pk("openssl-libs", "0:3.2.2-4"), pk("openssl", "0:3.2.2-4")]);
  assert.equal(itemsFromFindings([f]).length, 1);
  const m = group([f]);
  assert.equal(m.groups.length, 1);
  assert.equal(m.groups[0].pkg, "openssl");
});

test("scan row, fixedVersion: two servers with different fixes give the higher one", () => {
  const m = group([fx("s1", "CVE-2025-1111", "high", [pk("curl", "0:8.4.0-1")]), fx("s2", "CVE-2025-1111", "high", [pk("curl", "0:8.5.0-1")])]);
  assert.equal(m.groups.length, 1);
  assert.match(m.groups[0].fixedVersion, /^8\.5\.0/);
});

test("scan row, urgency: critical is urgent, high and unknown are soon, low is routine", () => {
  const u = (sev: Finding["severity"]) => group([fx("s1", "CVE-2025-2222", sev, [pk("zlib", "0:1.3-1")])]).groups[0].urgency;
  assert.deepEqual([u("critical"), u("high"), u("unknown"), u("low")], ["urgent", "soon", "soon", "routine"]);
});

test("scan row, servers: each server keeps its own installed version", () => {
  const m = group([fx("s1", "CVE-2025-3333", "high", [pk("curl", "0:8.5.0-1", "0:8.3.0-1")]), fx("s2", "CVE-2025-3333", "high", [pk("curl", "0:8.5.0-1", "0:8.4.0-1")])]);
  assert.deepEqual(m.groups[0].servers.map((s) => s.name), ["s1", "s2"]);
  assert.deepEqual(m.groups[0].servers.map((s) => s.installed), ["8.3.0-1", "8.4.0-1"]);
});

test("scan row, cves: two CVEs of one package are sorted in one group", () => {
  const m = group([fx("s1", "CVE-2025-9999", "high", [pk("sudo", "0:1.9.15-2")]), fx("s1", "CVE-2025-1000", "high", [pk("sudo", "0:1.9.15-2")])]);
  assert.equal(m.groups.length, 1);
  assert.deepEqual(m.groups[0].cves, ["CVE-2025-1000", "CVE-2025-9999"]);
});

test("scan row, source: every row names the scanner, and a title is empty (a scan prints none)", () => {
  const items = itemsFromFindings([fx("s1", "CVE-2025-1", "high", [pk("a", "0:2-1")]), fx("s1", "CVE-2025-2", "low", [])]);
  assert.ok(items.every((i) => i.source === SCANNER_SOURCE && i.source === "Trivy (open source)" && i.title === ""));
});

test("scan row, no fix: it goes to 'needs a person', never to a fix, and names the CVE and that the scan names no package", () => {
  const m = group([fx("s1", "CVE-2026-11111", "low", [])]);
  assert.equal(m.groups.length, 0);
  assert.equal(m.needsPerson?.length, 1);
  assert.match(m.needsPerson![0].pkg, new RegExp(`^${NO_PACKAGE} \\(CVE-2026-11111\\)$`));
  assert.equal(m.needsPerson![0].reason, "No fixed version exists yet.");
});

test("scan row, a CVE that one server can fix and another cannot is a row that can be fixed", () => {
  const m = group([fx("s1", "CVE-2025-4444", "high", []), fx("s2", "CVE-2025-4444", "high", [pk("curl", "0:8.5.0-1")])]);
  assert.equal(m.groups.length, 1);
});

test("scan row, a cut-short answer is refused by the scan reader, never read as no finding", () => {
  assert.throws(() => parseOss("oss-scanned 1 12\noss-finding CVE-2025-15467 HIGH openssl 1:1-1 1:2-2\n"), /cut short/);
});

test("scan row, restart: a kernel finding is a restart group, so it starts unticked", () => {
  const m = group([fx("s1", "CVE-2026-72053", "high", [pk("kernel", "0:6.1.180-1")])]);
  assert.equal(m.groups[0].restart, true);
});

test("the sample scan file reads as 2 fix groups (a Medium one too), 1 restart group and 2 findings with no fix", () => {
  const text = readFileSync(new URL("../../../lab/scenarios/trivy-scan-sample.oss.txt", import.meta.url), "utf8");
  const scan = parseOss(text);
  const m = matchFindings(itemsFromFindings(scan.rows), scan.rows.map((r) => ({ ...r, server: "lab-web-1" })));
  assert.deepEqual(m.groups.map((g) => [g.pkg, g.restart]), [["openssl", false], ["zlib", false], ["kernel", true]]);
  assert.deepEqual(m.needsPerson?.map((p) => [p.pkg, p.severity, p.noFix]).sort(), [["glibc", "low", true], ["nss", "high", true]]);
});

// ---------- Goal H, milestone 1 (#551): the scanner's own totals ----------
const COUNTS = "oss-counts 12 1 3 4 3 1 5 7 9\n"; // distinct, critical, high, medium, low, unknown, with fix, no fix, CVE numbers
const withCounts = (line: string) => OK.replace("oss-finding CVE-2025-15467 HIGH openssl ", `${line}oss-finding CVE-2025-15467 HIGH openssl `);

test("parseOss: the oss-counts line is read; an answer with no line, or a line that does not add up, has no totals (not 0)", () => {
  assert.deepEqual(parseOss(withCounts(COUNTS)).counts, { distinct: 12, critical: 1, high: 3, medium: 4, low: 3, unknown: 1, withFix: 5, noFix: 7, cves: 9 });
  assert.equal(parseOss(OK).counts, null); // an older scan answer
  assert.equal(parseOss(withCounts("oss-counts 12 1 3 4 3 2 5 7 9\n")).counts, null); // severities add up to 13, not 12
  assert.equal(parseOss(withCounts("oss-counts 12 1 3 4 3 1 5 6 9\n")).counts, null); // with fix and no fix add up to 11
  assert.equal(parseOss(withCounts("oss-counts 12 1 3 4 3 1 5 7 13\n")).counts, null); // more CVE numbers than findings
  assert.equal(parseOss(withCounts("oss-counts 99999 1 3 4 3 1 5 7 9\n")).counts, null); // more findings than the scanner counted in all (6539)
  assert.equal(parseOss(withCounts("oss-counts 12 1 3 4\n")).counts, null); // too few numbers
  assert.equal(parseOss(withCounts("oss-counts 12 1 3 4 3 -1 5 7 9\n")).counts, null);
});

test("scanCoverage: says what the scanner found in all and what this answer leaves out; no totals is said, not guessed", () => {
  const scan = parseOss(withCounts("oss-counts 6539 12 1480 3100 1854 93 2300 4239 2433\n"));
  assert.equal(scan.printed, 4);
  assert.equal(scanCoverage(scan), "The scanner found 6,539 findings (2,433 different CVE numbers): 12 critical, 1,480 high, 3,100 medium, 1,854 low, 93 unknown; 2,300 have a fix and 4,239 have none. This answer holds 4 of them; 6,535 are not in it. The CISA list was not used to pick these rows, so a flaw that attackers use may be among those left out.");
  assert.match(scanCoverage(parseOss(OK)), /totals were not read, so how many findings this answer leaves out is not known/);
  assert.doesNotMatch(scanCoverage(parseOss(OK)), /\b0\b/);
  // nothing left out: no "are not in it"
  const all = parseOss("oss-scanned 1 4\noss-counts 4 0 4 0 0 0 4 0 4\noss-finding CVE-2025-1 HIGH a 1-1 1-2\noss-finding CVE-2025-2 HIGH a 1-1 1-2\noss-finding CVE-2025-3 HIGH a 1-1 1-2\noss-finding CVE-2025-4 HIGH a 1-1 1-2\noss-end 4\n");
  assert.match(scanCoverage(all), /This answer holds 4 of them\.$/);
});

// ---------- Goal H, milestone 2 (#551): every row, page by page ----------
import { mergeScanPages, SCAN_ROW_CEILING } from "./oss.ts";
const row = (n: number) => `oss-finding CVE-2025-${String(1000 + n)} HIGH pkg${n} 1-1 1-2`;
const page = (from: number, count: number, capped: number, counts = "oss-counts 450 0 450 0 0 0 450 0 450", digest = "oss-digest aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa") =>
  `oss-scanned 1 450\n${counts}\n${digest}\n${Array.from({ length: count }, (_, i) => row(from + i)).join("\n")}\n${capped ? `oss-capped ${capped}\n` : ""}oss-end ${count}\n`;

test("mergeScanPages: three pages become one answer that parseOss reads, with the totals and nothing left out", () => {
  const merged = mergeScanPages([page(0, 200, 250), page(200, 200, 50), page(400, 50, 0)]);
  const scan = parseOss(merged);
  assert.equal(scan.printed, 450);
  assert.equal(scan.capped, 0);
  assert.equal(scan.counts?.distinct, 450);
  assert.match(scanCoverage(scan), /This answer holds 450 of them\.$/);
});

test("mergeScanPages: a ceiling hit and a last page that was cut say how many rows are left out", () => {
  const merged = parseOss(mergeScanPages([page(0, 200, 250), page(200, 200, 50)], 300));
  assert.equal(merged.printed, 300);
  assert.equal(merged.capped, 100 + 50); // 100 rows over the ceiling (400 read - 300 kept) + 50 the last page left out
  assert.equal(SCAN_ROW_CEILING, 2000);
});

test("mergeScanPages: a bad page is an error, never 'no more findings'; pages of two scans do not mix", () => {
  assert.throws(() => mergeScanPages([]), /No scan page/);
  assert.throws(() => mergeScanPages([page(0, 200, 250), "oss-scanned 1 450\noss-finding CVE-2025-1000 HIGH a 1-1 1-2\n"]), /cut short/);
  assert.throws(() => mergeScanPages([page(0, 200, 250), "oss-error scan boom\n"]), /failed/);
  assert.throws(() => mergeScanPages([page(0, 200, 250), page(200, 50, 0).replace("oss-scanned 1 450", "oss-scanned 1 451")]), /do not belong together/);
  assert.throws(() => mergeScanPages([page(0, 200, 250), page(100, 200, 50)]), /overlap/); // the sort changed between pages
  assert.throws(() => mergeScanPages([page(0, 200, 0), page(200, 50, 0)]), /no more rows is followed/);
});

test("mergeScanPages: same totals but another list (one finding out, one in) is refused by the digest; several pages with no digest are refused", () => {
  const other = page(200, 50, 0, undefined, "oss-digest bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  assert.throws(() => mergeScanPages([page(0, 200, 250), other]), /the lists differ/);
  const none = (p: string) => p.replace(/oss-digest .*\n/, "");
  assert.throws(() => mergeScanPages([none(page(0, 200, 250)), none(page(200, 250, 0))]), /no digest/);
  assert.match(mergeScanPages([page(0, 200, 250), page(200, 250, 0)]), /^oss-digest a{32}$/m);
});

test("mergeScanPages: rows are cut by bytes too, and every row dropped is in the oss-capped number", () => {
  const merged = parseOss(mergeScanPages([page(0, 200, 250), page(200, 200, 50), page(400, 50, 0)], 2000, 5000));
  assert.ok(merged.printed < 450 && merged.printed > 0);
  assert.equal(merged.printed + merged.capped, 450);
});

// ---------- Goal H, milestone 3 (#551): the finding with no fixed version keeps its package, rating and a "no fix" mark ----------
test("a scanner finding with no fixed version names its package, and the matcher marks it no-fix with the scanner's rating", () => {
  const scan = parseOss("oss-scanned 1 3\noss-finding CVE-2026-33333 HIGH nss 3.90-1 -\noss-finding CVE-2026-11111 LOW glibc 2.34-1 -\noss-finding CVE-2026-22222 MEDIUM zlib 1.2.11-1 1.2.11-5\noss-end 3\n");
  const items = itemsFromFindings(scan.rows);
  assert.deepEqual(items.map((i) => i.pkg).sort(), ["glibc", "nss", "zlib"]);
  const match = matchFindings(items, scan.rows.map((r) => ({ ...r, server: "s1" })));
  assert.equal(match.groups.length, 1); // only zlib has something to install
  const noFix = match.needsPerson.filter((p) => p.noFix);
  assert.deepEqual(noFix.map((p) => [p.pkg, p.severity]).sort(), [["glibc", "low"], ["nss", "high"]]);
});

// Codex P1 on #554: one CVE with a package that has a fix and packages that have none keeps every unfixed package.
test("one CVE with a fixed package and two unfixed packages: one fix group, and a no-fix entry for each unfixed package", () => {
  const scan = parseOss("oss-scanned 1 3\noss-finding CVE-2026-44444 HIGH openssl 3.0-1 3.0-5\noss-finding CVE-2026-44444 HIGH openssl-libs 3.0-1 -\noss-finding CVE-2026-44444 HIGH openssl-devel 3.0-1 -\noss-end 3\n");
  assert.deepEqual(scan.rows[0].unfixedPackages, ["openssl-libs", "openssl-devel"]);
  const match = matchFindings(itemsFromFindings(scan.rows), scan.rows.map((r) => ({ ...r, server: "s1" })));
  assert.equal(match.groups.length, 1);
  assert.deepEqual(match.needsPerson.filter((p) => p.noFix).map((p) => p.pkg).sort(), ["openssl-devel", "openssl-libs"]);
});

// ---------- Goal R (#605): a flaw that attackers use is never past the cut ----------
test("the scan program on the server puts the CISA list first, and says rating order when it has no list", () => {
  const yaml = readFileSync(new URL("../../../lab/servers.yaml", import.meta.url), "utf8");
  const from = yaml.indexOf(`python3 - "{{ Cves }}" "{{ Offset }}" <<'PY'`);
  const program = yaml.slice(yaml.indexOf("\n", from) + 1, yaml.indexOf("\n                  PY\n", from)).replace(/^ {18}/gm, "");
  const dir = mkdtempSync(join(tmpdir(), "df-kev-"));
  const vuln = (id: string, severity: string) => ({ VulnerabilityID: id, Severity: severity, PkgName: "pkg", InstalledVersion: "1-1", FixedVersion: "1-2" });
  writeFileSync(join(dir, "last.json"), JSON.stringify({ Results: [{ Class: "os-pkgs", Type: "amazon", Vulnerabilities: [vuln("CVE-2026-1001", "CRITICAL"), vuln("CVE-2026-1002", "LOW")] }] }));
  writeFileSync(join(dir, "run.py"), program.replaceAll("/var/lib/defense-factory/trivy", dir));
  const run = () => execFileSync("python3", [join(dir, "run.py"), "", "0"], { encoding: "utf8" });
  assert.match(run(), /^oss-order rating$/m);
  assert.deepEqual(parseOss(run()).rows.map((r) => r.cve), ["CVE-2026-1001", "CVE-2026-1002"]);
  writeFileSync(join(dir, "kev.json"), JSON.stringify({ vulnerabilities: [{ cveID: "CVE-2026-1002" }, ...Array.from({ length: 600 }, (_, i) => ({ cveID: `CVE-2000-${1000 + i}` }))] }));
  const scan = parseOss(run());
  assert.deepEqual([scan.rows.map((r) => r.cve), scan.cisaFirst], [["CVE-2026-1002", "CVE-2026-1001"], 1]);
  // A later page alone never says that the rows on the list are in it (Codex P2 on #608), and a merge that starts there carries no order.
  const second = parseOss(execFileSync("python3", [join(dir, "run.py"), "", "1"], { encoding: "utf8" }));
  assert.deepEqual([second.laterPage, second.cisaFirst, second.rows.map((r) => r.cve)], [true, undefined, ["CVE-2026-1001"]]);
  const merged = mergeScanPages([execFileSync("python3", [join(dir, "run.py"), "", "1"], { encoding: "utf8" })]);
  assert.doesNotMatch(merged, /oss-order/);
  assert.equal(parseOss(merged).laterPage, true);
  assert.match(scanCoverage(parseOss(merged)), /This is a later page of a scan/);
  assert.match(scanCoverage({ ...scan, printed: 1, counts: { distinct: 2, critical: 1, high: 0, medium: 0, low: 1, unknown: 0, withFix: 2, noFix: 0, cves: 2 } }), /All 1 rows on the CISA list/);
});

test("mergeScanPages: ordered pages with a gap are refused, so no merge speaks for rows it does not hold (Codex P2 on #608)", () => {
  const ordered = (from: number, count: number, capped: number) =>
    page(from, count, capped).replace("oss-digest", `oss-order cisa 250\n${from ? `oss-offset ${from}\n` : ""}oss-digest`);
  assert.throws(() => mergeScanPages([ordered(0, 200, 250), ordered(400, 50, 0)]), /do not follow one another/);
  assert.equal(parseOss(mergeScanPages([ordered(0, 200, 250), ordered(200, 200, 50), ordered(400, 50, 0)])).cisaFirst, 250);
});
