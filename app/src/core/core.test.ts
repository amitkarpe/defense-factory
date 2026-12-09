// Safety rule (docs/TESTING.md): The parser refuses what it cannot read. Here: CSV and JSON junk is refused; an unknown fix result goes to a person and is never retried.
import { test } from "node:test";
import { readEvents, trailSummary, trailWindow } from "./trail.ts";
import { findPerson, managersFor, readPeople, secondProblem, showPerson } from "./people.ts";
import { clockFor, criticalCves, criticalWhy, openClocks, SCAN_CLOCK_FROM, span } from "./critical.ts";
import { matchScan } from "./oss.ts";
import { proofCalls } from "./call.ts";
import assert from "node:assert/strict";
import { parseAdvisory, mergeAdvisories, MAX_BYTES } from "./advisory.ts";
import { compareVersions, matchAdvisory, countServers } from "./match.ts";
import { makePlan, runPlan, type FixProvider, type Plan } from "./run.ts";
import { scannerPause, showSeconds, summarize, undosFor } from "./ledger.ts";
import { LAB_ADVISORY_CSV, SAMPLE_ADVISORY_CSV, SAMPLE_SERVERS } from "./samplenotice.ts";
import { earlierNotices, handledBefore, readCompare, seenBefore } from "./memory.ts";
import { askRegister, parseRegister, registerRows, MAX_REGISTER_BYTES } from "./register.ts";
import { readFileSync } from "node:fs";
import { filterLog, makeExport, readImport, searchLog, searchWords } from "./transfer.ts";
import { answerSilent, answersFor, replyFor, showOutcomes } from "./notice.ts";
import { xlsxToCsv, declaredSize, MAX_XLSX_BYTES } from "./xlsx.ts";
import type { LedgerEntry } from "./ledger.ts";
import { findWaste, monthly, saved, tagGaps, tidyOutcome, tidyProofOk, tidySetText, tidyTargets, wasteSummary, type RawCosts } from "./costs.ts";
import { countRules, fixFor, fixOffers, fixSetText, fixTargets, groupFails, mergeCheck, readProwler, ruleOutcome, ruleProofOk, ruleRows, ruleSummary } from "./rules.ts";
import { BASE, OTHER, cannotMake, deletable, healthProblem, imageName, imageOutcome, imageSummary, missingMembers, newestImage, replaceTargets, rollbackTargets, IMAGE_NAME, LISTED_IMAGE_NAME, type ImageProof, type LabImage } from "./images.ts";
import { mergeMissing, nextDue, patchOutcome, patchParameters, patchSetText, patchSummary, readPatchState, readPatchTitle, showSchedule } from "./patching.ts";

test("reads CSV with quotes, other column names and bad rows", () => {
  const csv = 'CVE ID,Software,Fixed In,Rating,Summary\r\ncve-2023-38545,curl,v8.4.0,CRITICAL,"heap, overflow ""bad"""\r\n,openssl,3.0.7,High,x\r\nCVE-2022-3602,openssl,,High,x\r\nCVE-2022-3602,open ssl;rm,3.0.7,High,x\r\n';
  const r = parseAdvisory(csv, "a.csv");
  assert.equal(r.items.length, 1);
  assert.deepEqual({ ...r.items[0] }, { cve: "CVE-2023-38545", pkg: "curl", fixedVersion: "8.4.0", severity: "critical", title: 'heap, overflow "bad"', source: "a.csv" });
  assert.equal(r.problems.length, 3);
});

test("reads JSON, drops repeats, refuses junk and oversized files", () => {
  const json = JSON.stringify({ items: [{ cve: "CVE-2022-3602", package: "openssl", fixedVersion: "3.0.7" }, { cve: "CVE-2022-3602", package: "OpenSSL", fixed_version: "3.0.7" }, 7] });
  const r = parseAdvisory(json, "a.json");
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].severity, "unknown");
  assert.equal(r.problems.length, 1);
  assert.equal(parseAdvisory("{not json", "b.json").items.length, 0);
  assert.equal(parseAdvisory("hello world\nno columns", "c.csv").items.length, 0);
  assert.equal(parseAdvisory("x".repeat(MAX_BYTES + 1), "d.csv").problems.length, 1);
  assert.equal(mergeAdvisories([r, r]).items.length, 1);
});

test("compares versions and refuses to guess", () => {
  assert.equal(compareVersions("3.0.5", "3.0.7"), -1);
  assert.equal(compareVersions("4.17.21", "4.17.21"), 0);
  assert.equal(compareVersions("8.10.0", "8.4.0"), 1);
  assert.equal(compareVersions("1:3.0.5", "3.0.7"), -1);
  assert.equal(compareVersions("3.0", "3.0.0"), 0);
  assert.equal(compareVersions("3.0.rc1", "3.0.7"), null);
  assert.equal(compareVersions("latest", "3.0.7"), null);
});

test("sample advisory gives three groups, one person item, one package not here", () => {
  const { items } = parseAdvisory(SAMPLE_ADVISORY_CSV, "s.csv");
  const m = matchAdvisory(items, SAMPLE_SERVERS);
  assert.deepEqual(m.groups.map((g) => [g.pkg, g.urgency, g.servers.length, g.cves.length]),
    [["curl", "urgent", 2, 2], ["openssl", "soon", 3, 2], ["lodash", "routine", 2, 1]]);
  assert.equal(countServers(m.groups), 7);
  assert.deepEqual(m.needsPerson.map((p) => p.server), ["lab-db-1"]);
  assert.deepEqual(m.notHere, ["log4j-core"]);
});

function fake(apply: FixProvider["apply"], check: FixProvider["check"]): FixProvider & { applies: number; checks: number } {
  const p = { mode: "MOCK" as const, applies: 0, checks: 0,
    apply: async (t: Parameters<FixProvider["apply"]>[0]) => { p.applies++; return apply(t); },
    check: async (t: Parameters<FixProvider["check"]>[0]) => { p.checks++; return check(t); } };
  return p;
}
const plan = (): Plan => ({ createdAt: "t", files: ["f"], digest: "d", targets: [{ server: "s1", pkg: "curl", fixedVersion: "8.4.0" }] });
const noSleep = async () => {};

test("the check repeats until the scanner catches up; the fix runs once", async () => {
  let n = 0;
  const p = fake(async () => "applied", async () => (++n < 3 ? "scanning" : "fixed"));
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "fixed");
  assert.equal(r.checks, 3);
  assert.equal(p.applies, 1);
});

test("three checks, then not fixed, with no second fix attempt", async () => {
  const p = fake(async () => "applied", async () => "still-affected");
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "not-fixed");
  assert.equal(p.checks, 3);
  assert.equal(p.applies, 1);
  assert.deepEqual(summarize([r]), { fixed: 0, total: 1, open: [`s1: curl. ${r.note}`] });
});

test("an unknown fix result goes to a person and is never retried", async () => {
  const p = fake(async () => { throw new Error("timeout"); }, async () => "fixed");
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "needs-person");
  assert.equal(p.applies, 1);
  assert.equal(p.checks, 0);
});

test("the plan digest is stable for the same selection and changes with it", async () => {
  const { items } = parseAdvisory(SAMPLE_ADVISORY_CSV, "s.csv");
  const { groups } = matchAdvisory(items, SAMPLE_SERVERS);
  const a = await makePlan(["s.csv"], groups);
  const b = await makePlan(["s.csv"], [...groups].reverse());
  const c = await makePlan(["s.csv"], groups.slice(1));
  assert.equal(a.digest, b.digest);
  assert.notEqual(a.digest, c.digest);
  assert.equal(a.targets.length, 7);
});

import { compareVersionRelease, parseEvr, rpmvercmp } from "./rpm.ts";
import { dropAlreadyFixed, matchFindings, olderThanAdvisory, versionsOf, type Finding, type Installed } from "./lab.ts";

test("rpm version rules", () => {
  assert.equal(rpmvercmp("1.0", "1.0"), 0);
  assert.equal(rpmvercmp("1.0", "2.0"), -1);
  assert.equal(rpmvercmp("2.0.1", "2.0"), 1);
  assert.equal(rpmvercmp("5.5p1", "5.5p2"), -1);
  assert.equal(rpmvercmp("10", "9"), 1);
  assert.equal(rpmvercmp("1.0010", "1.9"), 1);
  assert.equal(rpmvercmp("a", "1"), -1);
  assert.equal(rpmvercmp("1.0~rc1", "1.0"), -1);
  assert.equal(rpmvercmp("1.0^git1", "1.0"), 1);
  assert.equal(rpmvercmp("1.amzn2023.0.4", "1.amzn2023.0.1"), 1);
  assert.deepEqual(parseEvr("1:3.2.2-1.amzn2023.0.4"), { epoch: 1, version: "3.2.2", release: "1.amzn2023.0.4" });
  assert.equal(compareVersionRelease(parseEvr("6.1.134-152.225.amzn2023"), parseEvr("1:6.1.180-225.360.amzn2023")), -1);
  assert.equal(compareVersionRelease(parseEvr("0:8.21.0-5.amzn2023.0.3"), parseEvr("8.21.0-5.amzn2023.0.3")), 0);
});

test("real findings: one group per package family, restart groups apart, highest fix wins", () => {
  const f = (server: string, cve: string, severity: Finding["severity"], packages: Finding["packages"]): Finding => ({ server, cve, severity, packages });
  const ssl = (fixed: string) => ["openssl", "openssl-libs"].map((name) => ({ name, installed: "1:3.2.2-1.amzn2023.0.1", fixed }));
  const findings = [
    f("lab-a", "CVE-1", "high", ssl("1:3.2.2-1.amzn2023.0.4")), f("lab-b", "CVE-1", "high", ssl("1:3.2.2-1.amzn2023.0.4")),
    f("lab-a", "CVE-2", "medium", ssl("1:3.5.8-1.amzn2023.0.1")),
    f("lab-a", "CVE-3", "high", [{ name: "kernel", installed: "0:6.1.134-152.225.amzn2023", fixed: "1:6.1.180-225.360.amzn2023" }]),
    f("lab-a", "CVE-9", "low", [{ name: "unzip", installed: "6.0-57", fixed: "6.0-58" }]),
  ];
  const item = (cve: string, pkg: string) => ({ cve, pkg, fixedVersion: "1", severity: "unknown" as const, title: "", source: "t" });
  const m = matchFindings([item("CVE-1", "openssl"), item("CVE-2", "OpenSSL"), item("CVE-3", "kernel"), item("CVE-404", "log4j-core")], findings);
  assert.deepEqual(m.groups.map((g) => [g.pkg, g.fixedVersion, g.servers.length, g.cves.length, !!g.restart, g.urgency]), [
    ["openssl", "3.5.8-1.amzn2023.0.1", 2, 2, false, "soon"],
    ["kernel", "6.1.180-225.360.amzn2023", 1, 1, true, "soon"],
  ]);
  assert.deepEqual(m.groups[0].packages?.map((p) => p.name), ["openssl", "openssl-libs"]);
  assert.deepEqual(m.notHere, ["log4j-core (CVE-404)"]);

  // The scanner lags. A server that already has the fix leaves the list; a kernel fix counts only once it is running.
  const now = new Map([
    ["lab-a", { kernel: "6.1.134-152.225.amzn2023", packages: new Map([["openssl", ["1:3.5.8-1.amzn2023.0.1"]], ["openssl-libs", ["1:3.5.8-1.amzn2023.0.1"]], ["kernel", ["0:6.1.134-152.225.amzn2023", "0:6.1.190-237.431.amzn2023"]]]) }],
  ]);
  const fresh = dropAlreadyFixed(m, now);
  assert.deepEqual(fresh.groups.map((g) => [g.pkg, g.servers.map((s) => s.name)]), [["openssl", ["lab-b"]], ["kernel", ["lab-a"]]]);
  assert.deepEqual(fresh.alreadyFixed, ["openssl on lab-a"]);

  // No false "all clear": the scanner lists the kernel CVE on lab-a only, but lab-b has the same old kernel.
  const both = new Map([
    ["lab-a", { kernel: "", packages: new Map([["kernel", ["0:6.1.134-152.225.amzn2023"]], ["unzip", ["6.0-58"]]]) }],
    ["lab-b", { kernel: "", packages: new Map([["kernel", ["0:6.1.134-152.225.amzn2023"]]]) }],
  ]);
  const rows = [{ ...item("CVE-3", "kernel"), fixedVersion: "6.1.180-225.360.amzn2023" }, { ...item("CVE-9", "unzip"), fixedVersion: "6.0-58" }, item("CVE-404", "log4j-core")];
  assert.deepEqual(olderThanAdvisory(rows, findings, both).map((p) => [p.server, p.pkg, p.cves]), [["lab-b", "kernel", ["CVE-3"]]]);
});

test("the wait for the scanner starts short, grows, and stays under the cap", () => {
  assert.deepEqual([0, 60_000, 240_000, 600_000, 3_600_000].map((ms) => scannerPause(ms)), [30_000, 30_000, 60_000, 150_000, 180_000]);
  assert.equal(scannerPause(0, 50), 50); // a short cap, as the tests use, wins
  assert.deepEqual([40, 89.6, 90, 372].map(showSeconds), ["40 seconds", "90 seconds", "about 2 minutes", "about 6 minutes"]);
});

test("a fix that does not complete stops the rest; only the confirmed change is offered for roll-back", async () => {
  const targets = ["sudo", "openssl", "curl"].map((pkg) => ({ server: "s1", pkg, fixedVersion: "2" }));
  let applies = 0;
  const p: FixProvider = {
    mode: "LAB",
    apply: async (t) => { applies++; return t.pkg === "openssl" ? "failed" : "applied"; },
    check: async () => "fixed",
    change: (t) => (t.pkg === "sudo" ? { transaction: 7, packages: [{ name: "sudo", from: "1", to: "2" }] } : undefined),
  };
  const results = await runPlan({ createdAt: "", files: [], targets, digest: "" }, p, { sleep: noSleep, stopOnProblem: true });
  assert.deepEqual(results.map((r) => r.status), ["fixed", "needs-person", "not-started"]);
  assert.equal(applies, 2); // curl was never sent
  assert.deepEqual(undosFor(results).map((u) => [u.server, u.pkg, u.transaction, u.state]), [["s1", "sudo", 7, "offered"]]);
  // A run where everything was confirmed offers nothing; a restart fix is left to a person.
  assert.deepEqual(undosFor(results.slice(0, 1)), []);
  assert.deepEqual(undosFor([{ ...results[0], restart: true }, results[1]]), []);
});

test("memory: handled before on the same server; a live finding, a new server and a roll-back are not", () => {
  const row = (cve: string, pkg: string) => ({ cve, pkg, fixedVersion: "2", severity: "high" as const, title: "", source: "a.csv" });
  const result = (server: string, pkg: string, cves: string[], status = "fixed") => ({ server, pkg, fixedVersion: "2", cves, status, checks: 1, note: "" });
  const entry = { id: "e1", at: "2026-11-10T10:00:05Z", kind: "approved", mode: "LAB", who: "", what: "", outcome: "",
    proof: { plan: { createdAt: "2026-11-10T10:00:00Z", files: ["a.csv"], targets: [], digest: "d" }, finishedAt: "2026-11-10T10:01:00Z", openItems: [],
      results: [result("lab-a", "sudo", ["CVE-1"]), result("lab-b", "sudo", ["CVE-1"]), result("lab-a", "openssl", ["CVE-2"]), result("lab-a", "curl", ["CVE-3"], "rolled-back")] } } as unknown as LedgerEntry;
  const items = [row("CVE-1", "sudo"), row("CVE-2", "openssl"), row("CVE-3", "curl"), row("CVE-4", "zlib")];
  const live = [{ name: "lab-a", launched: "2026-11-10T09:00:00Z" }, { name: "lab-b", launched: "2026-11-10T09:00:00Z" }];
  const none = { groups: [], needsPerson: [], notHere: [] };
  assert.deepEqual(handledBefore(items, [entry], live, none).map((h) => [h.pkg, h.cves, h.servers, h.at, h.entryId]),
    [["openssl", ["CVE-2"], ["lab-a"], "2026-11-10T10:01:00Z", "e1"], ["sudo", ["CVE-1"], ["lab-a", "lab-b"], "2026-11-10T10:01:00Z", "e1"]]);
  // The scanner lists CVE-2 again: the live finding wins, memory stays silent about it.
  const live2 = { ...none, groups: [{ id: "g", pkg: "openssl", fixedVersion: "3", urgency: "soon" as const, cves: ["CVE-2"], servers: [], why: "" }] };
  assert.deepEqual(handledBefore(items, [entry], live, live2).map((h) => h.pkg), ["sudo"]);
  // New servers with the old names were never fixed.
  assert.deepEqual(handledBefore(items, [entry], live.map((s) => ({ ...s, launched: "2026-11-11T09:00:00Z" })), none), []);
});

test("product register: hosted, needs a person, not ours; the six sample notices end where they must", () => {
  const register = parseRegister(readFileSync(new URL("../../../lab/scenarios/product-register.json", import.meta.url), "utf8"));
  assert.deepEqual(register.problems, []);
  const ask = (name: string) => { const a = askRegister(name, register); return [a.outcome, a.product?.name ?? "", a.product?.owner ?? ""]; };
  // Names as the AI agent wrote them for the sample notices.
  assert.deepEqual(ask("confluence data center and server"), ["hosted", "Confluence", "Collaboration team"]);
  assert.deepEqual(ask("gitlab"), ["person", "GitLab", "Platform team"]);
  assert.deepEqual(ask("GitLab Community Edition (CE)"), ["person", "GitLab", "Platform team"]);
  assert.deepEqual(ask("lodash"), ["person", "ops-report", "Development team"]); // a part of our own tool
  for (const name of ["cisco-ios-xe", "citrix-netscaler-adc-and-gateway", "microsoft-windows-tcp/ip", "log4j-core"]) assert.deepEqual(ask(name), ["not-ours", "", ""]);
  // Whole words only, and the longest name wins.
  assert.equal(askRegister("gitlabber", register).outcome, "not-ours");
  const two = parseRegister(JSON.stringify({ products: [{ name: "GitLab", patchedBy: "us" }, { name: "GitLab Runner", patchedBy: "vendor" }] }));
  assert.equal(askRegister("gitlab runner 16.2", two).product?.name, "GitLab Runner");
  assert.match(askRegister("tableau cloud", register).reason, /hosted\. The vendor runs and patches it\. No action is needed\./);
});

test("product register: a malformed file is refused or skipped line by line, never trusted", () => {
  assert.deepEqual(parseRegister("{not json").products, []);
  assert.equal(parseRegister("{not json").problems.length, 1);
  assert.equal(parseRegister("[1,2]").problems[0], 'The product register has no "products" list.');
  assert.equal(parseRegister("x".repeat(MAX_REGISTER_BYTES + 1)).problems.length, 1);
  const r = parseRegister(JSON.stringify({ products: [
    { name: "Good", patchedBy: "vendor", also: ["ok", 7, "bad;rm -rf"], owner: 5 },
    { name: "<script>", patchedBy: "us" }, { name: "NoOwner" }, { name: "good", patchedBy: "us" }, null, "text",
  ] }));
  assert.deepEqual(r.products.map((p) => [p.name, p.also, p.owner]), [["Good", ["ok"], ""]]);
  assert.equal(r.problems.length, 5);
});

test("product register: hosted and not-ours rows give no fix group, no target, and no call to a server", async () => {
  const register = parseRegister(readFileSync(new URL("../../../lab/scenarios/product-register.json", import.meta.url), "utf8"));
  const row = (pkg: string, cve: string) => ({ cve, pkg, fixedVersion: "1.0", severity: "critical" as const, title: "", source: "notice" });
  // The hosted-product notice, the other-products notice and both needs-a-person notices, as rows. The scanner lists none of them.
  const items = [row("confluence", "CVE-2023-22515"), row("cisco-ios-xe", "CVE-2023-20198"), row("citrix-netscaler-adc", "CVE-2023-4966"),
    row("gitlab", "CVE-2023-7028"), row("lodash", "CVE-2021-23337"), row("lodash", "CVE-2020-28500")];
  const match = matchFindings(items, []);
  assert.deepEqual(match.groups, []);
  const rows = registerRows(match.notHere, register);
  assert.deepEqual(rows.map((r) => [r.outcome, r.name, r.cves.length, r.owner ?? ""]), [
    ["person", "gitlab", 1, "Platform team"], ["person", "lodash", 2, "Development team"],
    ["hosted", "confluence", 1, "Collaboration team"],
    ["not-ours", "cisco-ios-xe", 1, ""], ["not-ours", "citrix-netscaler-adc", 1, ""],
  ]);
  for (const r of rows) assert.equal("servers" in r || "server" in r, false);
  // The only way to a server is a plan target. These rows make none, so the provider is never called.
  const plan = await makePlan(["notice.txt"], match.groups);
  assert.deepEqual(plan.targets, []);
  let calls = 0;
  const results = await runPlan(plan, { mode: "LAB", async apply() { calls++; return "applied"; }, async check() { calls++; return "fixed"; } });
  assert.deepEqual([results.length, calls], [0, 0]);
});

const scenario = (name: string) => new URL(`../../../lab/scenarios/${name}`, import.meta.url);
const bytes = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

test("Excel: the sample sheet reads like a CSV; the same CVE in two files is one row", async () => {
  const csv = await xlsxToCsv(bytes(readFileSync(scenario("vulnerability-sheet.xlsx"))));
  const sheet = parseAdvisory(csv, "vulnerability-sheet.xlsx");
  assert.deepEqual(sheet.problems, []);
  assert.deepEqual(sheet.items.map((i) => `${i.cve} ${i.pkg} ${i.fixedVersion} ${i.severity}`), [
    "CVE-2025-15467 openssl 3.2.2-1.amzn2023.0.4 high", "CVE-2026-92392 curl 8.21.0-5.amzn2023.0.3 high", "CVE-2025-32462 sudo 1.9.15-1.p5.amzn2023.0.2 high",
    "CVE-2023-22515 confluence 8.5.2 critical", "CVE-2023-20198 cisco-ios-xe 17.9.4a critical"]);
  // The page shows LAB_ADVISORY_CSV for "Use the example" and the lab drops the file: they must be the same text.
  assert.equal(LAB_ADVISORY_CSV, readFileSync(scenario("lab-advisory.csv"), "utf8"));
  const table = parseAdvisory(readFileSync(scenario("lab-advisory.csv"), "utf8"), "lab-advisory.csv");
  const both = mergeAdvisories([table, sheet]);
  assert.equal(both.items.length, table.items.length + 2); // three rows are in both files: counted once
  assert.equal(both.items.filter((i) => i.cve === "CVE-2025-15467").length, 1);
});

test("Excel: a malformed, cut, renamed or oversized file is refused with a plain sentence; nothing in it runs", async () => {
  const good = readFileSync(scenario("vulnerability-sheet.xlsx"));
  const refused = async (data: Buffer, why: RegExp) => assert.rejects(() => xlsxToCsv(bytes(data)), why);
  await refused(Buffer.from("cve,package\nCVE-2025-15467,openssl\n"), /not a readable Excel file/); // a CSV named .xlsx
  await refused(good.subarray(0, 400), /not a readable Excel file/);                                  // cut off
  await refused(Buffer.concat([good.subarray(0, 4), Buffer.alloc(600, 7)]), /not a readable Excel file/); // zip start, then junk
  await refused(Buffer.alloc(0), /not a readable Excel file/);
  await refused(Buffer.alloc(MAX_XLSX_BYTES + 1), /larger than 1 MB/);
  // A zip whose table of contents declares a huge unpacked size is refused before anything is unpacked.
  const bomb = Buffer.from(good);
  const dir = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  bomb.writeUInt32LE(0x7fffffff, dir + 24);
  assert.equal(declaredSize(bytes(bomb))! > 20 * 1024 * 1024, true);
  await refused(bomb, /unpacks to more than 20 MB/);
  // A formula cell is never worked out: the reader takes the saved value only. A cell that starts with "=" stays text and fails the row checks.
  assert.deepEqual(parseAdvisory("cve,package,fixed_version\n=1+1,=cmd|' /C calc'!A0,1.0\n", "x.xlsx").items, []);
});

test("every notice gets an answer: one line per product and outcome, per file; the log line counts them", () => {
  const register = parseRegister(readFileSync(scenario("product-register.json"), "utf8"));
  const row = (pkg: string, cve: string, source: string) => ({ cve, pkg, fixedVersion: "1.0", severity: "high" as const, title: "", source });
  const sheet = [row("openssl", "CVE-2025-15467", "sheet.xlsx"), row("confluence", "CVE-2023-22515", "sheet.xlsx"), row("cisco-ios-xe", "CVE-2023-20198", "sheet.xlsx")];
  const mail = [row("gitlab", "CVE-2023-7028", "mail.txt"), row("openssl", "CVE-2025-15467", "mail.txt"), row("bash", "CVE-2014-6271", "mail.txt")];
  const findings: Finding[] = [{ server: "lab-a", cve: "CVE-2025-15467", severity: "high", packages: [{ name: "openssl", installed: "1:3.2.2-1.amzn2023.0.2", fixed: "1:3.2.2-1.amzn2023.0.4" }] }];
  let match = matchFindings(mergeAdvisories([{ items: sheet, problems: [] }, { items: mail, problems: [] }]).items, findings);
  // bash is installed and safe (the bridge asked the server); the rest of the silent rows go to the register.
  const safe = match.notHere.filter((n) => n.startsWith("bash "));
  match = { ...match, notHere: [], safe, register: registerRows(match.notHere.filter((n) => !safe.includes(n)), register) };
  const answers = answersFor([{ file: "sheet.xlsx", items: sheet }, { file: "mail.txt", items: mail }], match);
  assert.deepEqual(answers.map((a) => a.rows.map((r) => `${r.outcome}:${r.name}`)), [
    ["fix:openssl", "hosted:Confluence", "not-ours:cisco-ios-xe"], ["fix:openssl", "person:GitLab", "safe:bash"]]);
  assert.equal(showOutcomes(answers), "Fix: 1 · Needs a person: 1 · Hosted, no action: 1 · Not ours: 1 · Already safe: 1");
});

test("the reply page: open until a person confirms or the fix is proven; each line names what was done", async () => {
  const answers = [{ file: "mail.txt", rows: [
    { outcome: "fix" as const, name: "openssl", cves: ["CVE-2025-15467"], appliesTo: "1 server: lab-a." },
    { outcome: "hosted" as const, name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "Hosted." },
    { outcome: "not-ours" as const, name: "cisco-ios-xe", cves: ["CVE-2023-20198"], appliesTo: "Not in the register." },
    { outcome: "person" as const, name: "GitLab", cves: ["CVE-2023-7028"], appliesTo: "We run it." }] }];
  const base = { mode: "LAB" as const, who: "TEST approval by agent", approval: "TEST" as const };
  const drop: LedgerEntry = { ...base, id: "d1", at: "2026-11-10T01:00:00Z", kind: "drop", what: "mail.txt", outcome: "", answers };
  assert.equal(replyFor([drop], "d1", "other.txt"), null);
  const first = replyFor([drop], "d1", "mail.txt")!;
  assert.deepEqual(first.lines.map((l) => l.closed), [false, false, false, false]);
  assert.match(first.lines[0].done, /Waiting for approval/);
  assert.match(first.lines[1].done, /Waiting for a person to confirm/);

  const plan = await makePlan(["mail.txt"], []);
  const proof = { plan, finishedAt: "2026-11-10T01:05:00Z", openItems: [], scanner: { state: "agrees" as const, at: "", note: "" },
    results: [{ server: "lab-a", pkg: "openssl", fixedVersion: "3.2.2", cves: ["CVE-2025-15467"], status: "fixed" as const, checks: 1, note: "" }] };
  const later: LedgerEntry[] = [
    { ...base, id: "a1", at: "2026-11-10T01:02:00Z", kind: "approved", what: "", outcome: "", notice: "d1", proof },
    { ...base, id: "h1", at: "2026-11-10T01:03:00Z", kind: "hosted", what: "", outcome: "", notice: "d1" },
    { ...base, id: "x9", at: "2026-11-10T01:04:00Z", kind: "not-ours", what: "", outcome: "", notice: "another-drop" }, // not this notice
    drop];
  const reply = replyFor(later, "d1", "mail.txt")!;
  assert.deepEqual(reply.lines.map((l) => [l.outcome, l.closed]), [["fix", true], ["hosted", true], ["not-ours", false], ["person", false]]);
  assert.match(reply.lines[0].done, /Fixed on 1 server \(lab-a\), and the version was read back\. The scanner agrees\./);
  assert.equal(reply.lines[0].proof, proof);
  assert.equal(reply.lines[1].at, "2026-11-10T01:03:00Z");
  assert.equal(reply.closed, false); // a person still has GitLab, and "not ours" is not confirmed
  assert.equal(reply.approval, "TEST");
});

test("a notice names a package by another name: installed and old means a person looks, never \"not ours\"", () => {
  // Found in the lab on 10 Nov 2026: the notice says "curl", Amazon Linux 2023 has it as curl-minimal, and the scanner was not finished.
  const now = new Map<string, Installed>([["lab-a", { kernel: "", packages: new Map(), provided: new Map([["curl", ["0:8.11.1-4.amzn2023.0.1"]]]) }]]);
  assert.deepEqual(versionsOf(now.get("lab-a")!, "curl"), ["0:8.11.1-4.amzn2023.0.1"]);
  assert.deepEqual(versionsOf(now.get("lab-a")!, "Curl"), ["0:8.11.1-4.amzn2023.0.1"]);
  assert.deepEqual(versionsOf(now.get("lab-a")!, "log4j-core"), []);
  const rows = [{ cve: "CVE-2026-92392", pkg: "curl", fixedVersion: "8.21.0-5.amzn2023.0.3", severity: "high" as const, title: "", source: "mail.txt" }];
  const behind = olderThanAdvisory(rows, [], now);
  assert.deepEqual(behind.map((p) => [p.server, p.pkg]), [["lab-a", "curl"]]);
  assert.match(behind[0].reason, /The scanner shows no finding, but 8\.11\.1-4\.amzn2023\.0\.1 is older/);
});

test("\"not ours\" needs an answer from every online server; with none online, a person checks", () => {
  // Found on 10 Nov 2026 with no lab server running: openssl, curl and sudo were called "not ours".
  const register = parseRegister(readFileSync(scenario("product-register.json"), "utf8"));
  const rows = ["openssl (CVE-2025-15467)", "confluence (CVE-2023-22515)", "microsoft-windows-tcp/ip (CVE-2024-38063)", "cisco-ios-xe (CVE-2023-20198)"];
  const canBePackage = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/.test(name);
  const none = answerSilent(rows, register, [], new Map(), canBePackage);
  assert.deepEqual(none.unchecked, ["openssl (CVE-2025-15467)", "cisco-ios-xe (CVE-2023-20198)"]);
  assert.deepEqual(none.register.map((r) => [r.outcome, r.name]), [["hosted", "confluence"], ["not-ours", "microsoft-windows-tcp/ip"]]); // the register needs no server; that name cannot be a package
  // One of two servers did not answer: still unchecked.
  const empty: Installed = { kernel: "", packages: new Map() };
  assert.deepEqual(answerSilent(rows, register, ["a", "b"], new Map([["a", empty]]), canBePackage).unchecked.length, 2);
  // Both answered: openssl is installed, and only the notice says it is fixed: one source, a person checks (Issue #99). cisco-ios-xe is on no server (not ours).
  const withSsl: Installed = { kernel: "", packages: new Map([["openssl", ["1:3.5.8-1"]]]) };
  const both = answerSilent(rows, register, ["a", "b"], new Map([["a", withSsl], ["b", empty]]), canBePackage);
  assert.deepEqual([both.safe, both.unchecked], [[], []]);
  assert.deepEqual(both.register.map((r) => [r.outcome, r.name]), [["person", "openssl"], ["hosted", "confluence"], ["not-ours", "cisco-ios-xe"], ["not-ours", "microsoft-windows-tcp/ip"]]);
  assert.match(both.register[0].reason, /^One source only\. .*3\.5\.8-1 is installed, and the scanner shows no finding/);
  // A second source that agrees makes it "already safe" again.
  const agreed = answerSilent(rows, register, ["a", "b"], new Map([["a", withSsl], ["b", empty]]), canBePackage, undefined, (name) => name === "openssl");
  assert.deepEqual([agreed.safe, agreed.register.map((r) => r.name)], [["openssl (CVE-2025-15467)"], ["confluence", "cisco-ios-xe", "microsoft-windows-tcp/ip"]]);
});

test("memory, the ten sample pairs: 2 of 7 repeats before Goal 5, 5 of 7 by facts alone; look-alikes stay apart", async () => {
  const register = parseRegister(readFileSync(scenario("product-register.json"), "utf8"));
  const { pairs } = JSON.parse(readFileSync(scenario("memory/pairs.json"), "utf8")) as { pairs: { id: number; a: string; aOutcome: string; kind: string; rows: [string, string][] }[] };
  const item = (cve: string, pkg: string, source: string) => ({ cve, pkg, fixedVersion: "1.0", severity: "high" as const, title: "", source });
  const base = { mode: "LAB" as const, who: "Ops engineer (you)", approval: "HUMAN" as const, what: "", outcome: "" };
  const live = [{ name: "lab-a", launched: "2026-11-01T00:00:00Z" }];
  const none = new Map<string, Installed>([["lab-a", { kernel: "", packages: new Map() }]]);
  const canBePackage = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/.test(name);

  // The log after the earlier notices (A): the PDF was fixed; the others got their answer, and the no-action ones their confirm.
  const fixed = [["CVE-2025-15467", "openssl"], ["CVE-2026-14457", "openssl"], ["CVE-2026-92392", "curl-minimal"], ["CVE-2025-32462", "sudo"]];
  const plan = await makePlan(["agency-notice.pdf"], []);
  const log: LedgerEntry[] = [{ ...base, id: "fix", at: "2026-11-10T01:00:00Z", kind: "approved", proof: { plan: { ...plan, createdAt: "2026-11-10T01:00:00Z" }, finishedAt: "2026-11-10T01:05:00Z", openItems: [],
    results: fixed.map(([cve, pkg]) => ({ server: "lab-a", pkg, fixedVersion: "1.0", cves: [cve], status: "fixed" as const, checks: 1, note: "" })) } }];
  const earlier: Record<string, [string, string][]> = {
    "hosted-product-notice.txt": [["CVE-2023-22515", "confluence-data-center-and-server"]],
    "other-products-notice.txt": [["CVE-2023-20198", "cisco-ios-xe"], ["CVE-2023-4966", "citrix-netscaler-adc-and-gateway"], ["CVE-2024-38063", "microsoft-windows-tcp/ip"]],
    "self-managed-notice.txt": [["CVE-2023-7028", "gitlab"]] };
  for (const [n, [file, rows]] of Object.entries(earlier).entries()) {
    const items = rows.map(([cve, pkg]) => item(cve, pkg, file));
    const m = matchFindings(items, []);
    const match = { ...m, notHere: [], ...answerSilent(m.notHere, register, ["lab-a"], none, canBePackage) };
    log.push({ ...base, id: `drop${n}`, at: `2026-11-10T02:0${n}:00Z`, kind: "drop", answers: answersFor([{ file, items }], match) });
    const outcome = match.register[0].outcome;
    if (outcome !== "person" && outcome !== "safe") log.push({ ...base, id: `ok${n}`, at: `2026-11-10T02:0${n}:30Z`, kind: outcome, notice: `drop${n}` });
  }

  // The later notice (B) of each pair: recognised by the old memory (fixes only), and by the notice-level memory?
  const result = (rows: [string, string][], notice: boolean): "recognised" | "new" | "no rows" => {
    if (!rows.length) return "no rows";
    const items = rows.map(([cve, pkg]) => item(cve, pkg, "b"));
    const m = matchFindings(items, []);
    const handled = handledBefore(items, log, live, m);
    const done = new Set(handled.flatMap((h) => h.cves));
    const silent = answerSilent(m.notHere.filter((n) => !done.has(/\((CVE-[\d-]+)\)$/.exec(n)![1])), register, ["lab-a"], none, canBePackage);
    const reg = notice ? seenBefore(silent.register, log) : silent.register;
    return reg.every((r) => r.before) && !silent.unchecked.length ? "recognised" : "new";
  };
  const before = Object.fromEntries(pairs.map((p) => [p.id, result(p.rows, false)]));
  const after = Object.fromEntries(pairs.map((p) => [p.id, result(p.rows, true)]));
  const same = pairs.filter((p) => p.kind === "same").map((p) => p.id);
  const alike = pairs.filter((p) => p.kind === "look-alike").map((p) => p.id);
  assert.deepEqual(same.filter((id) => before[id] === "recognised"), [1, 2]);           // before Goal 5: 2 of 7
  assert.deepEqual(same.filter((id) => after[id] === "recognised"), [1, 2, 4, 5, 6]);   // by facts alone: 5 of 7
  assert.deepEqual(same.filter((id) => after[id] === "no rows"), [3, 7]);               // no CVE number: milestone 3 (the AI agent compares)
  assert.deepEqual(alike.map((id) => after[id]), ["new", "no rows", "new"]);            // 8, 9, 10: never taken for the earlier notice
});

test("notice-level memory: only a person's confirm counts; a new CVE is a new row; a changed register starts again", () => {
  const base = { mode: "LAB" as const, who: "Ops engineer (you)", approval: "HUMAN" as const, what: "", outcome: "" };
  const row = (outcome: "hosted" | "not-ours" | "person", name: string, cves: string[], product?: string) => ({ outcome, name, names: [name], cves, reason: "", ...(product ? { product } : {}) });
  const drop: LedgerEntry = { ...base, id: "d1", at: "2026-11-01T00:00:00Z", kind: "drop", answers: [{ file: "first.txt", rows: [
    { outcome: "hosted", name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "" }, { outcome: "not-ours", name: "cisco-ios-xe", cves: ["CVE-2023-20198"], appliesTo: "" },
    { outcome: "person", name: "GitLab", cves: ["CVE-2023-7028"], appliesTo: "" }] }] };
  const asked = [row("hosted", "confluence", ["CVE-2023-22515", "CVE-2023-22518"], "Confluence"), row("not-ours", "cisco ios xe software", ["CVE-2023-20198"]), row("person", "gitlab-ee", ["CVE-2023-7028"], "GitLab")];
  // Seen, but never confirmed: "hosted" and "not ours" do not count. "Needs a person" is shown as seen before.
  assert.deepEqual(seenBefore(asked, [drop]).map((r) => [r.outcome, r.cves.length, !!r.before]), [["hosted", 2, false], ["not-ours", 1, false], ["person", 1, true]]);
  // After the confirms: the known CVE is confirmed before; the new Confluence CVE is its own row and needs its own confirm.
  const log: LedgerEntry[] = [drop, { ...base, id: "h", at: "2026-11-01T00:01:00Z", kind: "hosted", notice: "d1" }, { ...base, id: "n", at: "2026-11-01T00:02:00Z", kind: "not-ours", notice: "d1", who: "Ana" }];
  const now = seenBefore(asked, log);
  assert.deepEqual(now.map((r) => [r.outcome, r.cves, r.before?.confirmedAt ?? ""]), [
    ["hosted", ["CVE-2023-22515"], "2026-11-01T00:01:00Z"], ["hosted", ["CVE-2023-22518"], ""],
    ["not-ours", ["CVE-2023-20198"], "2026-11-01T00:02:00Z"], ["person", ["CVE-2023-7028"], ""]]);
  assert.deepEqual([now[2].before?.by, now[2].before?.file, now[3].before?.at], ["Ana", "first.txt", "2026-11-01T00:00:00Z"]);
  // The register now says we run Confluence ourselves: the old "hosted" confirm does not carry over.
  assert.equal(seenBefore([row("person", "confluence", ["CVE-2023-22515"], "Confluence")], log)[0].before, undefined);
  // A sample-data line, or a confirm for another drop, never counts.
  assert.equal(seenBefore([asked[1]], [{ ...drop, mode: "MOCK" }, log[2]])[0].before, undefined);
  // The reply for the repeat is closed with the earlier confirm; the chaser for GitLab stays open.
  const again: LedgerEntry = { ...base, id: "d2", at: "2026-11-09T00:00:00Z", kind: "handled", answers: [{ file: "again.txt", rows: [
    { outcome: "not-ours", name: "cisco ios xe software", cves: ["CVE-2023-20198"], appliesTo: "", seen: { dropId: "d1", file: "first.txt", at: drop.at, confirmed: true } },
    { outcome: "person", name: "GitLab", cves: ["CVE-2023-7028"], appliesTo: "", seen: { dropId: "d1", file: "first.txt", at: drop.at, confirmed: false } }] }] };
  const reply = replyFor([...log, again], "d2", "again.txt")!;
  assert.deepEqual(reply.lines.map((l) => [l.closed, l.at, l.by ?? ""]), [[true, "2026-11-01T00:02:00Z", "Ana"], [false, drop.at, ""]]);
  assert.match(reply.lines[0].done, /confirmed this before, for an earlier notice \(first\.txt\)/);
  assert.match(reply.lines[1].done, /Handed to a person before/);
});

test("the same advice in other words: which earlier notices are offered, and what counts as the agent's \"same\"", () => {
  const base = { mode: "LAB" as const, who: "", what: "", outcome: "", kind: "drop" as const };
  const it = (cve: string, pkg: string) => ({ cve, pkg, fixedVersion: "1.0", severity: "high" as const });
  const drop = (id: string, at: string, file: string, items: ReturnType<typeof it>[], more = {}): LedgerEntry => ({ ...base, id, at, answers: [{ file, rows: [], summary: `about ${file}`, ...(items.length ? { items } : {}), ...more }] });
  const log: LedgerEntry[] = [
    drop("d1", "2026-11-01T00:00:00Z", "agency.pdf", [it("CVE-1", "openssl"), it("CVE-2", "curl")]),
    drop("d2", "2026-11-02T00:00:00Z", "forward.txt", [it("CVE-2", "libcurl"), it("CVE-1", "openssl")]),   // the same CVE numbers again, other names: counts once
    drop("d3", "2026-11-03T00:00:00Z", "reminder.txt", [it("CVE-1", "openssl")], { sameAs: { dropId: "d1", file: "agency.pdf", at: "", reason: "" } }), // only matched by the agent: not a record
    drop("d4", "2026-11-04T00:00:00Z", "empty.txt", []),                                                    // nothing was read from it
    { ...drop("d5", "2026-11-05T00:00:00Z", "sample.csv", [it("CVE-9", "x")]), mode: "MOCK" },               // sample data never counts
    drop("d6", "2026-11-06T00:00:00Z", "hosted.txt", [it("CVE-3", "confluence")]),
  ];
  assert.deepEqual(earlierNotices(log).map((e) => [e.dropId, e.file, e.items.length]), [["d6", "hosted.txt", 1], ["d1", "agency.pdf", 2]]); // the first notice with those CVE numbers is the record
  assert.equal(earlierNotices(log, 1).length, 1);
  // Only a clear "same" with a valid number is same. Everything else is "different" or "not sure", and goes to a person.
  assert.deepEqual(readCompare({ match: "same", n: 2 }, 2), { match: "same", index: 1, reason: "" });
  for (const bad of [{ match: "same", n: 3 }, { match: "same", n: 0 }, { match: "same" }, { match: "same", n: "1" }, { match: "SAME", n: 1 }, { match: "yes", n: 1 }, null, "same", { n: 1 }])
    assert.equal(readCompare(bad, 2).match, "not-sure");
  assert.equal(readCompare({ match: "different", n: 0 }, 2).match, "different");
  // A notice that could not be read still gets an answer: a person reads it.
  const answers = answersFor([{ file: "odd.txt", items: [], unread: "No CVE number was found in this notice. A person reads it." }], { groups: [], needsPerson: [], notHere: [] });
  assert.deepEqual(answers[0].rows.map((r) => [r.outcome, r.name]), [["person", "The whole notice"]]);
  assert.equal(showOutcomes(answers), "Needs a person: 1");
});

test("ask the memory: a question finds the lines by product, CVE number, server or file", async () => {
  const base = { mode: "LAB" as const, who: "Ops engineer (you)", what: "", outcome: "" };
  const plan = await makePlan(["agency-notice.pdf"], []);
  const log: LedgerEntry[] = [
    { ...base, id: "3", at: "2026-11-10T03:00:00Z", kind: "hosted", what: "Confluence (CVE-2023-22515) from hosted-product-notice.txt", outcome: "Confirmed: hosted, no action.", notice: "2" },
    { ...base, id: "2", at: "2026-11-10T02:00:00Z", kind: "drop", what: "hosted-product-notice.txt", answers: [{ file: "hosted-product-notice.txt", rows: [{ outcome: "hosted", name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "" }] }] },
    { ...base, id: "1", at: "2026-11-10T01:00:00Z", kind: "approved", what: "openssl → 3.5.8 on 2 servers", outcome: "2 of 2 servers fixed and checked",
      proof: { plan, finishedAt: "", openItems: [], results: [{ server: "lab-a", pkg: "openssl", fixedVersion: "3.5.8", cves: ["CVE-2025-15467"], status: "fixed", checks: 1, note: "" }] } },
  ];
  assert.deepEqual(searchWords("What did we do about OpenSSL?"), ["openssl"]);
  assert.deepEqual(searchLog(log, "What did we do about OpenSSL?").map((e) => e.id), ["1"]);
  assert.deepEqual(searchLog(log, "cve-2025-15467").map((e) => e.id), ["1"]);   // a CVE number that is only inside the proof
  assert.deepEqual(searchLog(log, "confluence hosted").map((e) => e.id), ["3", "2"]);
  assert.deepEqual(searchLog(log, "agency-notice.pdf lab-a").map((e) => e.id), ["1"]);
  assert.deepEqual(searchLog(log, "postgresql"), []);
  assert.equal(searchLog(log, "what did we do?").length, 3); // no search word: everything
  assert.equal(filterLog(log, "", "").length, 3);
  assert.deepEqual(filterLog(log, "hosted", "").map((e) => e.kind), ["hosted"]);
  assert.deepEqual(filterLog(log, "", log[0].who).length > 0, true);
  assert.equal(filterLog(log, "hosted", "nobody").length, 0);
});

test("move the memory: a check of the servers of another Mac does not come in with its proof (Goal W)", () => {
  const plan = { files: ["a.csv"], createdAt: "2026-11-10T00:00:00Z", targets: [], digest: "d" };
  const still = { at: "2026-11-11T00:00:00Z", by: "Ana", state: "holds", rows: [] };
  const line: LedgerEntry = { id: "w1", at: "2026-11-10T01:00:00Z", kind: "approved", mode: "LAB", who: "Ana", what: "sudo", outcome: "1 of 1 servers fixed",
    proof: { plan, finishedAt: "2026-11-10T01:05:00Z", openItems: [], results: [{ server: "lab-a", pkg: "sudo", fixedVersion: "1", status: "fixed", checks: 1, note: "" }], still } as never };
  const back = readImport(JSON.parse(JSON.stringify(makeExport([line]))), new Set());
  assert.equal(back.add.length, 1);
  assert.ok(back.add[0].proof, "the proof itself comes in");
  assert.equal(back.add[0].proof?.still, undefined);
});

test("move the memory: an AI explanation line (with its trace id) survives an export and an import", () => {
  const line: LedgerEntry = { id: "2026-11-19T00:00:00.000Z-ex", at: "2026-11-19T00:00:00Z", kind: "explained", mode: "LAB", who: "Ana", what: "notice.csv", outcome: "The AI reader explained this row from its own fields. Nothing was written to a server.", agent: "AI agent. Trace 0123456789abcdef0123456789abcdef" };
  const back = readImport(JSON.parse(JSON.stringify(makeExport([line]))), new Set());
  assert.deepEqual([back.add.length, back.refused], [1, 0]);
  assert.equal(back.add[0].kind, "explained");
  assert.match(back.add[0].agent ?? "", /Trace 0123456789abcdef0123456789abcdef/);
});

test("move the memory: an export imported into an empty log gives the same memory; a bad file changes nothing", () => {
  const base = { mode: "LAB" as const, who: "Ana", what: "x", outcome: "y" };
  const rows = [{ outcome: "not-ours" as const, name: "cisco-ios-xe", cves: ["CVE-2023-20198"], appliesTo: "" }];
  const log: LedgerEntry[] = [
    { ...base, id: "2026-11-01T00:01:00.000Z-ok", at: "2026-11-01T00:01:00Z", kind: "not-ours", notice: "2026-11-01T00:00:00.000Z-d1", approval: "HUMAN" },
    { ...base, id: "2026-11-01T00:00:00.000Z-d1", at: "2026-11-01T00:00:00Z", kind: "drop", answers: [{ file: "first.txt", rows }] },
    { ...base, id: "s", at: "2026-11-01T00:00:00Z", kind: "drop", mode: "MOCK" },
  ];
  const file = JSON.parse(JSON.stringify(makeExport(log)));
  assert.equal(file.entries.length, 2); // sample-data lines are not exported
  const first = readImport(file, new Set(), new Date("2026-11-11T00:00:00Z"));
  assert.deepEqual([first.add.length, first.skipped, first.refused, first.problem], [2, 0, 0, ""]);
  assert.equal(first.add.every((e) => e.imported === "2026-11-11T00:00:00.000Z"), true);
  // The same answers from the imported log as from the original one.
  const asked = [{ outcome: "not-ours" as const, name: "cisco ios xe", names: ["cisco ios xe"], cves: ["CVE-2023-20198"], reason: "" }];
  assert.deepEqual(seenBefore(asked, first.add)[0].before, seenBefore(asked, log)[0].before);
  // A second import of the same file adds nothing.
  assert.deepEqual(readImport(file, new Set(first.add.map((e) => e.id))).add, []);
  // Files that are not a memory file, and lines that are not usable.
  for (const bad of [null, [], "text", {}, { format: "other", version: 1, entries: [] }, { format: "defense-factory-memory", version: 2, entries: [] }, { format: "defense-factory-memory", version: 1, entries: "x" }])
    assert.equal(readImport(bad, new Set()).problem, "This is not a Defense Factory memory file.");
  const odd = readImport({ format: "defense-factory-memory", version: 1, entries: [
    null, { ...log[0], id: "bad id with spaces" }, { ...log[0], kind: "root" }, { ...log[0], mode: "MOCK" }, { ...log[0], at: "yesterday" }, { ...log[0], what: 7 },
    { ...log[1], id: "keep", proof: { plan: "broken" }, answers: [{ file: "f", rows: [{ outcome: "run-this", name: "x", cves: [] }] }] },
  ] }, new Set());
  assert.deepEqual([odd.add.map((e) => e.id), odd.refused], [["keep"], 6]);
  assert.deepEqual([odd.add[0].proof, odd.add[0].answers], [undefined, undefined]); // the line is kept; the parts that cannot be read are dropped
});

test("patching: reads the scan of Patch Manager; one list for all servers; the proof line", () => {
  const raw = { Operation: "Scan", OperationEndTime: "2026-11-10T17:12:22Z", MissingCount: 98, InstalledCount: 11, InstalledPendingRebootCount: 0, FailedCount: 0, SecurityNonCompliantCount: 98, CriticalNonCompliantCount: 0 };
  const a = readPatchState("lab-a", raw);
  assert.deepEqual([a.operation, a.missing, a.security, a.installed, a.restartPending, a.failed], ["Scan", 98, 98, 11, 0, 0]);
  assert.deepEqual(readPatchState("lab-b", undefined), { server: "lab-b", missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 });
  assert.equal(patchSummary([readPatchState("lab-b", undefined)]), "Not scanned yet.");
  assert.equal(patchSummary([a, { ...a, server: "lab-b" }]), "2 servers miss up to 98 patches.");
  assert.deepEqual(readPatchTitle("bind-libs.x86_64:32:9.18.50-1.amzn2023.0.5"), { name: "bind-libs", version: "9.18.50-1.amzn2023.0.5" });
  assert.deepEqual(readPatchTitle("amd-ucode-firmware.noarch:0:20210208-117.amzn2023.0.7"), { name: "amd-ucode-firmware", version: "20210208-117.amzn2023.0.7" });
  assert.deepEqual(readPatchTitle("odd title"), { name: "odd title", version: "" });

  const row = (Title: string, Classification = "Security", CVEIds = "") => ({ Title, Classification, Severity: "Important", State: "Missing", CVEIds });
  const merged = mergeMissing(new Map([
    ["lab-b", [row("zlib.x86_64:0:1.3-2"), row("acl.x86_64:0:2.4.0-1", "Security", "CVE-2026-54369, not-a-cve"), { ...row("gone.x86_64:0:1"), State: "Installed" }]],
    ["lab-a", [row("acl.x86_64:0:2.4.0-1", "Security", "CVE-2026-54369"), row("tzdata.noarch:0:2026a-1", "Bugfix")]],
  ]));
  assert.deepEqual(merged.map((p) => [p.name, p.security, p.servers.join("+"), p.cves.join()]),
    [["acl", true, "lab-a+lab-b", "CVE-2026-54369"], ["zlib", true, "lab-b", ""], ["tzdata", false, "lab-a", ""]]);
  // The text of the set changes when a patch, a version or a server changes: Approve covers one exact set.
  assert.notEqual(patchSetText(merged), patchSetText(merged.slice(1)));
  assert.equal(patchSetText(merged), patchSetText([...merged].reverse()));

  const run = { startedAt: "2026-11-02T10:00:00Z", finishedAt: "2026-11-02T10:10:00Z" };
  const at = "2026-11-02T10:05:00Z";
  const after = [{ ...a, operation: "Install" as const, at, missing: 0, security: 0, restartPending: 31 }, { ...a, server: "lab-b", operation: "Install" as const, at, missing: 0, security: 0, restartPending: 31 }];
  const both = [{ server: "lab-a", status: "installed" as const, note: "" }, { server: "lab-b", status: "installed" as const, note: "" }];
  assert.equal(patchOutcome({ results: both, after, ...run }), "Installed and read back on 2 servers; restart pending: lab-a, lab-b.");
  // Issue #185: "read back" is said only when Patch Manager's state of each server is this run's Install. An old state, a scan, no state or a state from the future is not.
  const notRead = (over: object | null) => patchOutcome({ results: both, after: over === null ? [after[0]] : [after[0], { ...after[1], ...over }], ...run });
  const unreadText = "Installed on 2 servers, but Patch Manager's read-back is missing or old on lab-b; restart pending: lab-a, lab-b.";
  assert.equal(notRead({ at: "2026-01-01T00:00:00Z" }), unreadText);
  assert.equal(notRead({ operation: "Scan" }), unreadText);
  assert.equal(notRead(null), unreadText.replace("; restart pending: lab-a, lab-b", "; restart pending: lab-a"));
  assert.equal(notRead({ at: "2027-01-01T00:00:00Z" }), unreadText);
  assert.equal(notRead({ at: undefined }), unreadText);
  assert.equal(patchOutcome({ results: [{ server: "lab-a", status: "failed", note: "" }, { server: "lab-b", status: "not-started", note: "" }], after: [a, { ...a, server: "lab-b" }], ...run }),
    "Stopped. 0 of 2 servers patched; still missing patches: lab-a, lab-b.");
  assert.equal(patchSummary(after), "2 servers have every approved patch; 2 servers wait for a restart.");
});

test("patching: only three fixed parameters reach the AWS document; no restart unless ticked; due after 7 days", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.deepEqual(patchParameters("Scan", id, true), { Operation: ["Scan"], SnapshotId: [id], RebootOption: ["NoReboot"] }); // a scan never restarts
  assert.deepEqual(patchParameters("Install", id, false), { Operation: ["Install"], SnapshotId: [id], RebootOption: ["NoReboot"] });
  assert.deepEqual(patchParameters("Install", id, true).RebootOption, ["RebootIfNeeded"]);
  assert.throws(() => patchParameters("Install", "x; rm -rf /", false));
  const now = new Date("2026-11-11T00:00:00Z");
  assert.deepEqual(nextDue(undefined, now), { at: now.toISOString(), overdue: true });
  assert.deepEqual(nextDue("2026-11-10T00:00:00Z", now), { at: "2026-11-17T00:00:00.000Z", overdue: false });
  assert.equal(nextDue("2026-11-01T00:00:00Z", now).overdue, true);
  assert.equal(showSchedule("cron(0 2 ? * MON *)"), "every Monday at 10:00 SGT");
  assert.equal(showSchedule("cron(30 20 ? * SAT *)"), "every Sunday at 04:30 SGT");
  assert.equal(showSchedule("rate(7 days)"), "every 7 days");
  assert.equal(showSchedule("cron(0/5 * * * ? *)"), "cron(0/5 * * * ? *)");
});

test("monthly image: a patched builder only; the builder is replaced last; old images; the roll-back", () => {
  const state = (missing: number, restartPending = 0, failed = 0) => ({ server: "defense-factory-lab-a", operation: "Scan" as const, at: "2026-11-10T19:00:00Z", missing, security: missing, installed: 102, restartPending, failed });
  assert.equal(cannotMake(undefined), "Lab server a is not running.");
  assert.equal(cannotMake({ ...state(0), operation: undefined }), "Server a was not scanned yet. Scan it in Weekly patching first.");
  assert.equal(cannotMake(state(91)), "Server a misses 91 patches. Do the weekly patching first.");
  assert.equal(cannotMake(state(0, 97)), ""); // a pending restart is fine: the image copy restarts the builder

  const name = imageName(new Date("2026-11-10T19:35:01Z"));
  assert.equal(name, "defense-factory-image-20261110-193501");
  assert.ok(IMAGE_NAME.test(name) && !IMAGE_NAME.test("defense-factory-test-20261110") && !IMAGE_NAME.test(`${name}; rm`));
  // Goal 33 M4: an image of EC2 Image Builder is listed too, but the page never makes a name like it.
  assert.ok(LISTED_IMAGE_NAME.test(name) && LISTED_IMAGE_NAME.test("defense-factory-image-ib-2026-11-12T14-30-00.123Z") && !IMAGE_NAME.test("defense-factory-image-ib-2026-11-12T14-30-00.123Z"));
  for (const bad of ["defense-factory-image-ib-", "defense-factory-image-ib-a b", "defense-factory-image-ib-x;rm", "defense-factory-image-other", `defense-factory-image-ib-${"x".repeat(61)}`]) assert.ok(!LISTED_IMAGE_NAME.test(bad), bad);

  const image = (n: string, createdAt: string, usedBy: string[] = [], s: LabImage["state"] = "available"): LabImage => ({ name: n, createdAt, state: s, builder: "defense-factory-lab-a", installed: 102, usedBy });
  const oct = image("defense-factory-image-20261010-010000", "2026-10-10T01:00:00Z", ["defense-factory-lab-a"]);
  const sep = image("defense-factory-image-20260910-010000", "2026-09-10T01:00:00Z");
  const nov = image("defense-factory-image-20261110-193501", "2026-11-10T19:35:01Z");
  const bad = image("defense-factory-image-20261110-180000", "2026-11-10T18:00:00Z", [], "failed");
  const making = image("defense-factory-image-20261111-000000", "2026-11-11T00:00:00Z", [], "pending");
  assert.equal(newestImage([sep, nov, oct, making])?.name, nov.name); // an image that is not ready is never the newest
  // Old: no server runs from it and it is not the newest ready one. The image in use stays; so does an image that is being made.
  assert.deepEqual(deletable([sep, nov, oct, bad, making]), [bad.name, sep.name]);
  assert.deepEqual(deletable([nov]), []);

  const servers = [{ server: "defense-factory-lab-a", image: oct.name }, { server: "defense-factory-lab-b", image: BASE }, { server: "defense-factory-lab-c", image: OTHER }];
  assert.deepEqual(replaceTargets(servers, nov.name).map((s) => s.server), ["defense-factory-lab-b", "defense-factory-lab-a"]); // b first, the builder last; never a server on a foreign image
  assert.deepEqual(replaceTargets(servers.slice(0, 2), oct.name).map((s) => s.server), ["defense-factory-lab-b"]);
  // A stopped or missing server stops a replace and a roll-back before anything changes (Codex and gatekeeper on PR 200).
  assert.equal(missingMembers(2, ["a", "b"]), "");
  assert.equal(missingMembers(6, ["a", "b", "c", "d", "e", "f"]), "");
  assert.equal(missingMembers(6, ["a", "b", "c", "e", "f", null]), "d is not running; start it or shrink the fleet first. Nothing was changed.");
  assert.equal(missingMembers(4, ["a", "b"]), "c, d are not running; start them or shrink the fleet first. Nothing was changed.");
  assert.equal(missingMembers(2, ["a", "b", "c"]), ""); // a server beyond the fleet size is not a missing one
  assert.equal(imageSummary([], [nov]), "No lab server is running.");
  assert.equal(imageSummary(servers.slice(0, 2), []), "No image yet.");
  assert.equal(imageSummary(servers.slice(0, 2), [nov, oct]), "The newest image is ready. 2 servers do not run from it yet.");
  assert.equal(imageSummary(servers.slice(0, 1), [oct]), "1 server runs from the newest image.");
  assert.equal(imageSummary(servers.slice(0, 2), [nov, making]), "An image is being made.");

  // The health check of a new server: nothing missing and no restart pending. After a roll-back the old image may miss patches.
  assert.equal(healthProblem("replace", state(0)), "");
  assert.equal(healthProblem("replace", state(3)), "The new server misses 3 patches.");
  assert.equal(healthProblem("replace", state(0, 2)), "The new server waits for a restart for 2 patches.");
  assert.equal(healthProblem("replace", undefined), "The patch scan of the new server gave no result.");
  assert.equal(healthProblem("roll-back", state(91)), "");
  assert.equal(healthProblem("roll-back", state(91, 0, 1)), "1 patch failed on the new server.");

  const result = (server: string, status: ImageProof["results"][number]["status"], from = BASE) => ({ server, from, to: nov.name, status, note: "" });
  const proof = (results: ImageProof["results"]): ImageProof => ({ kind: "replace", image: nov.name, results, before: [], after: [], startedAt: "", finishedAt: "", approver: "x", approval: "TEST", doer: "", reviewer: "" });
  const done = proof([result("defense-factory-lab-b", "replaced"), result("defense-factory-lab-a", "replaced", oct.name)]);
  assert.equal(imageOutcome(done), "Replaced and checked 2 servers, one at a time.");
  // The roll-back: every server that changed goes back to the image it had; the newest change first.
  assert.deepEqual(rollbackTargets(done), [{ server: "defense-factory-lab-a", to: oct.name }, { server: "defense-factory-lab-b", to: BASE }]);
  const half = proof([result("defense-factory-lab-b", "failed"), result("defense-factory-lab-a", "not-started", oct.name)]);
  assert.equal(imageOutcome(half), "Stopped. 0 of 2 servers replaced; defense-factory-lab-b needs a look.");
  assert.deepEqual(rollbackTargets(half), [{ server: "defense-factory-lab-b", to: BASE }]); // a server that never started is left alone
  assert.deepEqual(rollbackTargets({ ...done, kind: "roll-back" }), []); // a roll-back is not rolled back
  assert.equal(imageOutcome({ ...done, kind: "roll-back" }), "Rolled back and checked 2 servers, one at a time.");
  assert.deepEqual(nextDue(nov.createdAt, new Date("2026-11-11T00:00:00Z"), 30), { at: "2026-12-10T19:35:01.000Z", overdue: false });
});

test("rule checks: reads Prowler; marks this project's resources; three fixed fixes, for our own resources only; the proof", () => {
  const finding = (rule: string, status: string, severity: string, type: string, name: string, labels: string[], meta: Record<string, unknown> = {}) => ({
    metadata: { event_code: rule }, status_code: status, severity, finding_info: { title: `Title of ${rule}` },
    resources: [{ type, name, labels, group: { name: rule.split("_")[0] }, data: { metadata: meta } }] });
  const OURS = ["project:defense-factory", "owner:amit"];
  const raw = [
    finding("ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389", "FAIL", "High", "AwsEc2SecurityGroup", "sg-0123456789abcdef0", [...OURS, "Name:defense-factory-lab-no-inbound"], { id: "sg-0123456789abcdef0" }),
    finding("ec2_securitygroup_allow_ingress_from_internet_to_any_port", "FAIL", "High", "AwsEc2SecurityGroup", "sg-0123456789abcdef0", [...OURS, "Name:defense-factory-lab-no-inbound"], { id: "sg-0123456789abcdef0" }),
    finding("ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389", "FAIL", "High", "AwsEc2SecurityGroup", "sg-0fedcba9876543210", ["project:other", "Name:someone-else"], { id: "sg-0fedcba9876543210" }),
    finding("cloudformation_stacks_termination_protection_enabled", "FAIL", "Medium", "AwsCloudFormationStack", "defense-factory-lab", OURS),
    finding("cloudformation_stacks_termination_protection_enabled", "PASS", "Medium", "AwsCloudFormationStack", "defense-factory-agent", OURS),
    finding("ec2_instance_detailed_monitoring_enabled", "FAIL", "Low", "AwsEc2Instance", "i-0123456789abcdef0", [...OURS, "Name:defense-factory-lab-a"], { id: "i-0123456789abcdef0", state: "running" }),
    finding("ec2_instance_detailed_monitoring_enabled", "FAIL", "Low", "AwsEc2Instance", "i-0aaaaaaaaaaaaaaa0", [...OURS, "Name:defense-factory-lab-a"], { id: "i-0aaaaaaaaaaaaaaa0", state: "terminated" }),
    finding("ec2_instance_port_rdp_exposed_to_internet", "FAIL", "Critical", "AwsEc2Instance", "i-0123456789abcdef0", [...OURS, "Name:defense-factory-lab-a"], { id: "i-0123456789abcdef0", state: "running" }),
    finding("iam_no_root_access_key", "FAIL", "Critical", "AwsIamUser", "root of 123456789012", []),
    finding("s3_bucket_default_encryption", "PASS", "Medium", "AwsS3Bucket", "harness_reader-mFhINhHNqZ", []),
    finding("Bad Rule; rm -rf", "FAIL", "High", "AwsS3Bucket", "x", OURS), { nothing: true }, null,
  ];
  const all = readProwler(raw);
  assert.equal(all.length, 9); // the deleted server and the three unreadable entries are left out
  assert.deepEqual(readProwler("not a list"), []);
  // A name a person can read, never an identifier: the Name tag first; an account number is masked.
  assert.deepEqual([...new Set(all.filter((f) => f.ours).map((f) => f.resource))].sort(), ["defense-factory-agent", "defense-factory-lab", "defense-factory-lab-a", "defense-factory-lab-no-inbound"]);
  assert.equal(all.find((f) => f.rule === "iam_no_root_access_key")?.resource, "root of (account)");
  assert.equal(all.find((f) => f.rule === "s3_bucket_default_encryption")?.resource, "harness_reader"); // the random id at the end is not shown

  // A fix only for a failed rule on a resource with this project's tag. The same rule on another project's resource is report only.
  assert.equal(fixFor("ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_22", "AwsEc2SecurityGroup"), "close-inbound");
  assert.equal(fixFor("ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_22", "AwsEc2Instance"), undefined);
  assert.equal(all.find((f) => f.resource === "someone-else")?.fix, undefined);
  const targets = fixTargets(all);
  assert.deepEqual(targets.map((t) => `${t.fix} ${t.resource}`), ["close-inbound defense-factory-lab-no-inbound", "protect-stack defense-factory-lab", "monitor-server defense-factory-lab-a"]); // one target, although two rules name the group
  const offers = fixOffers(all);
  assert.deepEqual(offers.map((o) => [o.fix, o.ticked, o.severity, o.rules.length]), [["close-inbound", true, "high", 2], ["protect-stack", true, "medium", 1], ["monitor-server", false, "low", 1]]);
  assert.notEqual(fixSetText(targets), fixSetText(targets.slice(1)));

  const counts = countRules(all);
  assert.deepEqual([counts.total, counts.pass, counts.fail, counts.critical, counts.high, counts.ours, counts.fixable], [9, 2, 7, 2, 3, 5, 4]);
  assert.equal(ruleSummary(counts), "7 failed findings in the lab account (2 critical, 3 high). 5 on this project's resources; 4 can be fixed here.");
  assert.equal(ruleSummary(countRules([])), "No rule was checked.");
  // Groups: worst first. The rest of the account is grouped the same way.
  assert.deepEqual(groupFails(all.filter((f) => !f.ours)).map((g) => [g.rule, g.count]), [["iam_no_root_access_key", 1], ["ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389", 1]]);
  assert.deepEqual(groupFails(all.filter((f) => f.ours && !f.fix)).map((g) => g.rule), ["ec2_instance_port_rdp_exposed_to_internet"]); // ours, but no fix of its own: a person looks

  // After the fixes: the group and the stack pass; the finding on the server passes with them; monitoring was not chosen.
  const chosen = targets.filter((t) => t.fix !== "monitor-server");
  const after = readProwler(raw.map((f) => { const r = f as { metadata?: { event_code: string }; resources?: { labels: string[] }[] };
    return r?.metadata && r.metadata.event_code !== "ec2_instance_detailed_monitoring_enabled" && r.resources?.[0].labels.includes("project:defense-factory") ? { ...r, status_code: "PASS" } : f; }));
  const rows = ruleRows(all, after, chosen);
  assert.deepEqual(rows.map((r) => [r.picked, r.after, r.resource]), [
    [true, "PASS", "defense-factory-lab-no-inbound"], [true, "PASS", "defense-factory-lab-no-inbound"], [true, "PASS", "defense-factory-lab"],
    [false, "PASS", "defense-factory-lab-a"], [false, "FAIL", "defense-factory-lab-a"]]);
  const results = chosen.map((t) => ({ fix: t.fix, resource: t.resource, status: "fixed" as const, note: "" }));
  assert.equal(ruleOutcome({ results, rows }), "2 fixes on 2 resources made. Prowler checked again: 3 of 3 approved findings pass now, and 1 more with them. 1 finding on this project's resources still fails.");
  assert.equal(ruleProofOk({ results, rows }), true);
  assert.equal(ruleProofOk({ results, rows: ruleRows(all, all, chosen) }), false); // Prowler still says fail: not a proof
  assert.equal(ruleProofOk({ results: [{ ...results[0], status: "unknown" }], rows }), false);
  // The new check of a few rules replaces the old findings of those rules only.
  const merged = mergeCheck(all, after, ["cloudformation_stacks_termination_protection_enabled"]);
  assert.deepEqual([merged.length, merged.filter((f) => f.rule.startsWith("cloudformation") && f.status === "FAIL").length, merged.filter((f) => f.status === "FAIL").length], [9, 0, 6]);
});

test("cost and tidy-up: what looks unused, in dollars; only this project's own disk or snapshot can be deleted; the proof", () => {
  const OURS = [{ Key: "project", Value: "defense-factory" }, { Key: "owner", Value: "amit" }, { Key: "ttl", Value: "none" }];
  const raw: RawCosts = {
    volumes: [
      { id: "vol-1", state: "available", size: 1, type: "gp3", created: "2026-11-10T22:00:00Z", tags: [...OURS, { Key: "Name", Value: "defense-factory-leftover-disk" }] },
      { id: "vol-2", state: "available", size: 100, type: "gp2", created: "2026-01-01T00:00:00Z", tags: [{ Key: "Name", Value: "old-data" }] },
      { id: "vol-3", state: "in-use", size: 30, type: "gp3", created: "2026-05-01T00:00:00Z", tags: null },
      { id: "vol-4", state: "in-use", size: 8, type: "gp3", created: "2026-11-10T22:00:00Z", tags: OURS },
    ],
    snapshots: [
      { id: "snap-1", size: 1, start: "2026-11-10T22:01:00Z", tags: [...OURS, { Key: "Name", Value: "defense-factory-leftover-snapshot" }] },
      { id: "snap-2", size: 8, start: "2026-11-10T21:00:00Z", tags: OURS }, // used by our monthly image: not a leftover
      { id: "snap-3", size: 50, start: "2026-02-01T00:00:00Z", tags: null },
    ],
    servers: [
      { id: "i-1", state: "stopped", launched: "2026-05-01T00:00:00Z", tags: [{ Key: "Name", Value: "poc-host" }], volumes: ["vol-3"] },
      { id: "i-2", state: "running", launched: "2026-11-10T22:00:00Z", tags: OURS, volumes: ["vol-4"] },
    ],
    addresses: [{ id: "eip-1", associated: true, tags: null }, { id: "eip-2", associated: false, tags: null }],
    images: [{ id: "ami-1", created: "2026-11-10T21:00:00Z", snapshots: ["snap-2", null], tags: OURS }, { id: "ami-2", name: "old-golden-image", created: "2026-03-01T00:00:00Z", snapshots: ["snap-4"], tags: null }],
  };
  raw.snapshots.push({ id: "snap-4", size: 30, start: "2026-03-01T00:00:00Z", tags: null }); // used by the old image: counted with the image, not twice
  const waste = findWaste(raw, new Date("2026-11-11T00:00:00Z"));
  // Ours first, then by cost. A disk in use, a snapshot an image uses, a running server and an address in use are not waste.
  assert.deepEqual(waste.map((w) => [w.kind, w.name, w.monthly, w.can]), [
    ["disk", "defense-factory-leftover-disk", 0.1, true], ["snapshot", "defense-factory-leftover-snapshot", 0.05, true],
    ["disk", "old-data", 12, false], ["address", "an address with no name", 3.65, false], ["stopped-server", "poc-host", 2.88, false], ["snapshot", "a snapshot with no name", 2.5, false], ["old-image", "old-golden-image", 1.5, false]]);
  assert.equal(waste.find((w) => w.kind === "snapshot")?.upTo, true); // a snapshot costs at most this
  const mine = tidyTargets(waste);
  assert.deepEqual(mine.map((w) => w.ref), ["vol-1", "snap-1"]); // nothing of other work, and never a server
  assert.equal(monthly(mine), 0.15);
  assert.equal(wasteSummary(waste), "Up to USD 22.68 a month goes to 7 things that look unused. 2 leftovers of this project can be deleted here: USD 0.15 a month.");
  assert.equal(wasteSummary(waste.filter((w) => !w.can)), "Up to USD 22.53 a month goes to 5 things that look unused. None of them is a leftover of this project.");
  assert.equal(wasteSummary([]), "Nothing looks unused. No money goes to leftovers.");
  assert.notEqual(tidySetText(mine), tidySetText(mine.slice(1)));
  assert.deepEqual(tagGaps(raw), [{ kind: "servers", missing: 1, of: 2 }, { kind: "disks", missing: 2, of: 4 }, { kind: "snapshots", missing: 2, of: 4 }, { kind: "images", missing: 1, of: 2 }]);

  const results = mine.map((w) => ({ kind: w.kind, name: w.name, size: w.size, monthly: w.monthly, status: "deleted" as const, note: "" }));
  assert.equal(tidyOutcome({ results, left: 0 }), "2 leftovers deleted. AWS read back: all of them are gone. Saves up to USD 0.15 a month.");
  assert.equal(tidyProofOk({ results, left: 0 }), true);
  assert.equal(tidyProofOk({ results, left: 1 }), false); // AWS still lists one: not a proof
  const half = [results[0], { ...results[1], status: "not-started" as const }];
  assert.equal(tidyOutcome({ results: half, left: 1 }), "Stopped. 1 of 2 leftovers deleted. AWS read back: 1 still there. Saves up to USD 0.10 a month.");
  assert.equal(saved({ results: half }), 0.1);
});

test("people: a local list; the second approval is a manager and another person", () => {
  const { people, problems } = readPeople({ people: [{ name: "Asha Rao", role: "ops" }, { name: " Ben  Lim ", role: "Manager" }, { name: "Asha Rao", role: "manager" }, { name: "", role: "ops" }, { name: "Cy Tan", role: "boss" }] });
  assert.deepEqual(people, [{ name: "Asha Rao", role: "ops" }, { name: "Ben Lim", role: "manager" }]);
  assert.equal(problems.length, 3); // the same name twice, no name, an unknown role
  assert.equal(showPerson(people[0]), "Asha Rao (Ops engineer)");
  assert.equal(findPerson(people, "Ben Lim")?.role, "manager");
  assert.equal(findPerson(people, "ben lim"), undefined); // the exact name, as it is on the list
  assert.deepEqual(managersFor(people, "Asha Rao").map((p) => p.name), ["Ben Lim"]);
  assert.deepEqual(managersFor(people, "Ben Lim"), []); // a manager cannot give both approvals
  assert.equal(secondProblem(people, "Asha Rao", "Ben Lim"), "");
  assert.match(secondProblem(people, "Ben Lim", "Ben Lim"), /another person/);
  assert.match(secondProblem(people, "Ben Lim", "Asha Rao"), /must come from a manager/);
  assert.match(secondProblem(people, "Asha Rao", "Nobody"), /people list/);
  assert.deepEqual(readPeople("x").people, []);
  assert.equal(readPeople([{ name: "Dev Nair", role: "ops" }]).people.length, 1); // a plain list is fine too
});

test("critical: rated critical or on the CISA list; the 72-hour and the 7-day clock, read from the log", () => {
  const crit = criticalCves([{ cve: "CVE-1", severity: "critical" }, { cve: "CVE-2", severity: "high" }, { cve: "CVE-3", severity: "high" }, { cve: "CVE-3", severity: "critical" }], new Map([["CVE-3", "2025-09-29"]]));
  assert.deepEqual(crit, [{ cve: "CVE-1", why: "rated" }, { cve: "CVE-3", why: "exploited", since: "2025-09-29" }]);
  assert.equal(criticalWhy(["CVE-2"], crit), "");
  assert.equal(criticalWhy(["CVE-1", "CVE-3"], crit), "CVE-1 is rated critical. CVE-3 is on the CISA list of flaws that attackers use (since 29 Sep 2025).");
  assert.deepEqual([span(59_000), span(61 * 60_000), span(26 * 3600_000), span(48 * 3600_000)], ["0 minutes", "1 hour", "1 day 2 hours", "2 days"]);

  const drop: LedgerEntry = { id: "d1", at: "2026-11-01T00:00:00.000Z", kind: "drop", mode: "LAB", who: "x", what: "n.csv, calm.csv", outcome: "",
    answers: [{ file: "n.csv", critical: [{ cve: "CVE-1", why: "rated" }], rows: [{ outcome: "fix", name: "rsync", cves: ["CVE-1"], appliesTo: "2 servers" }] }, { file: "calm.csv", rows: [] }] };
  assert.equal(clockFor([drop], "d1", "calm.csv"), null); // not critical: no clock
  let c = clockFor([drop], "d1", "n.csv", new Date("2026-11-01T01:00:00Z"))!;
  assert.deepEqual([c.reply.state, c.reply.text, c.fix.state, c.fix.text, c.open], ["running", "2 days 23 hours left", "running", "6 days 23 hours left", true]);
  assert.deepEqual(c.why, ["CVE-1 is rated critical."]);
  c = clockFor([drop], "d1", "n.csv", new Date("2026-11-04T05:00:00Z"))!;
  assert.deepEqual([c.reply.state, c.reply.text, c.fix.state], ["overdue", "Overdue by 5 hours", "running"]);
  assert.equal(openClocks([drop], new Date("2026-11-01T01:00:00Z")).length, 1);

  // The first approval of a critical fix starts nothing: the reply says that it waits for a manager.
  const first: LedgerEntry = { id: "a1", at: "2026-11-01T00:10:00.000Z", kind: "approved-1", mode: "LAB", who: "Asha Rao (Ops engineer)", what: "rsync", outcome: "", notice: "d1" };
  const waiting = replyFor([drop, first], "d1", "n.csv")!;
  assert.match(waiting.lines[0].done, /^First approval by Asha Rao \(Ops engineer\)\. It waits for the management approval\. Nothing has run yet\.$/);
  assert.equal(waiting.closed, false);

  const sent: LedgerEntry = { id: "r1", at: "2026-11-01T02:00:00.000Z", kind: "replied", mode: "LAB", who: "x", what: "n.csv", outcome: "", notice: "d1" };
  const fixed: LedgerEntry = { id: "a2", at: "2026-11-01T00:20:00.000Z", kind: "approved", mode: "LAB", who: "Ben Lim (Manager)", what: "rsync", outcome: "", notice: "d1",
    proof: { plan: { createdAt: "2026-11-01T00:20:00.000Z", files: ["n.csv"], targets: [], digest: "d" }, finishedAt: "2026-11-09T00:00:00.000Z", openItems: [],
      results: [{ server: "a", pkg: "rsync", fixedVersion: "1", cves: ["CVE-1"], status: "fixed", checks: 1, note: "" }] } };
  c = clockFor([drop, first, sent, fixed], "d1", "n.csv", new Date("2026-11-20T00:00:00Z"))!;
  assert.deepEqual([c.reply.state, c.reply.text, c.fix.state, c.fix.text, c.open], ["met", "Sent after 2 hours. In time.", "late", "Closed after 8 days: 1 day late.", false]);
  assert.deepEqual(openClocks([drop, first, sent, fixed]), []);
  // The reply was sent, but the fix is not done: the notice stays on the list, and after 7 days it is overdue.
  c = openClocks([drop, sent], new Date("2026-11-09T00:00:00Z"))[0];
  assert.deepEqual([c.reply.state, c.fix.state, c.fix.text], ["met", "overdue", "Overdue by 1 day"]);
  assert.equal(c.from, undefined); // a notice: the clocks count from the day it was received, which the page shows
});

test("critical: a recorded scan answer starts both clocks and says what they count from", () => {
  // As the lab reads one: the scanner's own rows, one critical finding with no fix.
  const { items, match } = matchScan("oss-scanned 1 1\noss-finding CVE-2099-0001 CRITICAL somepkg 1.0-1 -\noss-end 1\n");
  const [answer] = answersFor([{ file: "scan.txt", items, scan: true }], match);
  answer.critical = criticalCves(items, new Map());
  const drop: LedgerEntry = { id: "d1", at: "2026-11-01T00:00:00.000Z", kind: "drop", mode: "LAB", who: "x", what: "scan.txt", outcome: "", answers: [answer] };
  const c = clockFor([drop], "d1", "scan.txt", new Date("2026-11-01T01:00:00Z"))!;
  assert.deepEqual([c.reply.text, c.fix.text, c.receivedAt, c.from], ["2 days 23 hours left", "6 days 23 hours left", drop.at, SCAN_CLOCK_FROM]);
});

test("proof: each approved group keeps the call it had, and evidence that was not read is never a Defer", () => {
  const group = { id: "g1", why: "", pkg: "rsync", fixedVersion: "3.1", cves: ["CVE-2099-0001"], urgency: "urgent" as const, restart: false, servers: [{ name: "lab-web-1", installed: "3.0" }] };
  const listed = { cve: "CVE-2099-0001", kev: { state: "listed" as const, since: "2025-09-29" }, epss: { state: "not-read" as const } };
  assert.deepEqual(proofCalls([group], [listed]), ["rsync → 3.1: Patch now: CVE-2099-0001 is on the CISA list of flaws that attackers use (since 29 Sep 2025)."]);
  assert.match(proofCalls([{ ...group, urgency: "routine" }], [])[0], /^rsync → 3\.1: Plan: check missing evidence: /);
});

test("AWS's own record: the events of one session of the bridge role; changes in full, reads as a count; names only", () => {
  const event = (name: string, readOnly: boolean, session: string, more: object = {}) => ({ CloudTrailEvent: JSON.stringify({ eventTime: "2026-11-11T00:09:39Z", eventName: name, eventSource: "ssm.amazonaws.com", readOnly,
    userIdentity: { type: "AssumedRole", arn: `arn:aws:sts::123456789012:assumed-role/defense-factory-bridge/${session}` }, ...more }) });
  const raw = [
    event("SendCommand", false, "Asha-Rao", { requestParameters: { documentName: "defense-factory-update-packages", instanceIds: ["i-0123456789abcdef0"] } }),
    event("GetCommandInvocation", true, "Asha-Rao"),
    event("SendCommand", false, "Ben-Lim", { requestParameters: { documentName: "defense-factory-update-packages" } }), // another person's session
    event("UpdateStack", false, "Asha-Rao", { eventTime: "2026-11-11T00:01:00Z", eventSource: "cloudformation.amazonaws.com", errorCode: "AccessDenied",
      requestParameters: { stackName: "arn:aws:cloudformation:ap-southeast-1:123456789012:stack/defense-factory-lab/abc" } }),
    { CloudTrailEvent: "not json" },
    { CloudTrailEvent: JSON.stringify({ eventName: "SendCommand", readOnly: false, userIdentity: { type: "IAMUser", arn: "arn:aws:iam::123456789012:user/someone" } }) }, // not the role
  ];
  const { writes, reads } = readEvents(raw, "defense-factory-bridge", "Asha-Rao");
  assert.deepEqual(writes, [
    { at: "2026-11-11T00:01:00Z", name: "UpdateStack", service: "cloudformation", detail: "defense-factory-lab", failed: "AccessDenied" },
    { at: "2026-11-11T00:09:39Z", name: "SendCommand", service: "ssm", detail: "defense-factory-update-packages" },
  ]);
  assert.equal(reads, 1);
  assert.doesNotMatch(JSON.stringify(writes), /123456789012|i-0123/); // no account number, no identifier

  // An approval: the line is written before the work. The window runs from the start of the request to the end in the proof.
  const line: LedgerEntry = { id: "a", at: "2026-11-11T00:08:58.000Z", began: "2026-11-11T00:08:56.000Z", kind: "approved", mode: "LAB", who: "x", what: "rsync", outcome: "Started" };
  const running = trailWindow(line, new Date("2026-11-11T00:08:58.500Z")); // the work is not done: until now
  assert.deepEqual([running.from.toISOString(), running.to.toISOString(), running.final], ["2026-11-11T00:08:54.000Z", "2026-11-11T00:08:58.500Z", false]);
  const done: LedgerEntry = { ...line, outcome: "2 of 2 servers fixed and checked", ended: "2026-11-11T00:10:21.000Z",
    proof: { plan: { createdAt: line.at, files: [], targets: [], digest: "d" }, results: [], finishedAt: "2026-11-11T00:10:20.000Z", openItems: [] } };
  const later = trailWindow(done, new Date("2026-11-11T00:40:00Z"));
  assert.deepEqual([later.to.toISOString(), later.final], ["2026-11-11T00:10:26.000Z", true]);
  // A check: the line is written after the work, and nothing follows. The next action of the same person stays outside.
  const check = trailWindow({ ...line, kind: "cost-check", outcome: "x", began: "2026-11-11T00:08:50.000Z" }, new Date("2026-11-11T02:00:00Z"));
  assert.deepEqual([check.from.toISOString(), check.to.toISOString()], ["2026-11-11T00:08:48.000Z", "2026-11-11T00:08:59.000Z"]);

  assert.equal(trailSummary({ state: "found", writes, reads, role: "defense-factory-bridge", session: "Asha-Rao" }),
    "AWS recorded 2 changes and 1 read-only call by the role defense-factory-bridge, session Asha-Rao. 1 change failed.");
  assert.match(trailSummary({ state: "not-yet", writes: [], reads: 0 }), /a few minutes behind/);
  assert.match(trailSummary({ state: "no-name", writes: [], reads: 0 }), /ran as the lab user/);
});
