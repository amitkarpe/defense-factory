// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a failed scan on one server fails the whole answer; it is never "no finding".
// Goal 29 (Issue #167): the open-source scanner (Trivy) behind the fixed command `scan-oss`.
// Part 1 reads the answers of the command. Part 2 runs the bridge against a fake program in place of `aws` (no AWS call):
// Amazon Inspector is "not subscribed" in that account, so the bridge picks Trivy, asks each server once per run, and never takes a failed run for "no finding".
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cveChunks, parseCisaList, parseOss, withEpoch } from "./oss.ts";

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
  assert.deepEqual(parseOss("oss-scanned 1 12\noss-end 0\n"), { total: 12, rows: [] }); // a clean server: the scan ran, reached its end line and nothing is open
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
