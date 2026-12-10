// Goal AD (#625): "which of my servers have this flaw?" with no cloud call and no account. It reads package lists that a
// person made (rpm -qa, dpkg-query, or Systems Manager inventory), one file for each server, and the cached public
// Amazon Linux 2023 advisories (lab/tools/alas-refresh.sh). Nothing is sent anywhere. Start it with ./affected.sh.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { answerFor, fixesByCve, MAX_LIST_BYTES, parsePackageList, type Answer, type PackageList } from "../../app/src/core/affected.ts";
import { feedStaleDays } from "../../app/src/core/alas.ts";
import { compareVersionRelease, parseEvr } from "../../app/src/core/rpm.ts";
import { loadAlas } from "../../bridge/alas.ts";

const USE = `Usage:
  ./affected.sh CVE-2024-6387 [more CVEs] my-servers/*.txt       which servers have these flaws
  ./affected.sh --all my-servers/*.txt                           every flaw Amazon names a fix for, per server

  Make one file for each server (its name is the server's name), in my-servers/ or outside this repository:
    rpm -qa --qf '%{NAME}\\t%{EPOCH}\\t%{VERSION}-%{RELEASE}\\n' > web1.txt     Amazon Linux (the exact one)
    rpm -qa > web1.txt                                           also read; it does not show the epoch
    dpkg-query -W > web1.txt                                     Debian or Ubuntu (read, but not answered)
    lab/tools/ssm-inventory.sh INSTANCE_ID web1.json                Systems Manager inventory, all pages

  --out FILE        where the report is saved (default: affected-report.md in this folder)
  --inventory FILE  also save the lists as the pilot inventory (lab/pilot/README.md)`;

const older = (a: string, b: string): boolean => compareVersionRelease(parseEvr(a), parseEvr(b)) < 0;
const stop = (why: string): never => { console.error(`STOP: ${why}`); process.exit(1); };

const argv = process.argv.slice(2);
const cves: string[] = [], files: string[] = [];
let all = false, out = "affected-report.md", inventory = "";
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--help" || a === "-h") { console.log(USE); process.exit(0); }
  else if (a === "--all") all = true;
  else if (a === "--out") out = argv[++i] ?? stop("--out needs a file name.");
  else if (a === "--inventory") inventory = argv[++i] ?? stop("--inventory needs a file name.");
  else if (/^CVE-\d{4}-\d{4,7}$/i.test(a)) cves.push(a.toUpperCase());
  else if (a.startsWith("-")) stop(`${a} is not an option.\n${USE}`);
  else files.push(a);
}
if (!files.length || (!all && !cves.length)) stop(`Name at least one CVE (or --all) and one list file.\n${USE}`);

// This repository is public. A list, the report or the inventory names real servers, so none of them may be a file that
// Git would take: inside this repository, only a place that Git ignores (my-servers/).
const repo = realpathSync.native(join(import.meta.dirname, "..", ".."));
for (const file of [...files, out, ...(inventory ? [inventory] : [])]) {
  let full = resolve(file);
  try { full = join(realpathSync.native(dirname(full)), basename(full)); } catch { continue; }
  if (!full.startsWith(`${repo}/`)) continue;
  try { execFileSync("git", ["-C", repo, "check-ignore", "-q", full], { stdio: "ignore" }); } catch (error) {
    if ((error as { status?: number }).status === 1) stop(`${file} is inside this public repository and Git would take it. Put your lists in my-servers/ (Git ignores it) or outside the repository.`);
  }
}
for (const file of [out, ...(inventory ? [inventory] : [])]) {
  if (files.some((f) => resolve(f) === resolve(file))) stop(`${file} is one of your lists. Choose another name for what is saved.`);
}

const lists: PackageList[] = files.map((file) => {
  let text = "";
  try {
    const info = statSync(file);
    if (!info.isFile() || info.size > MAX_LIST_BYTES) stop(`${file} is not a file under 8 MB.`);
    text = readFileSync(file, "utf8");
  } catch { stop(`${file} cannot be read.`); }
  const list = parsePackageList(basename(file).replace(/\.[^.]+$/, ""), text);
  if (!list.packages.length) stop(`${file} has no line that is a package. ${list.unread[0] ?? "The file is empty."}`);
  return list;
});
const twice = lists.map((l) => l.server).find((n, i, a) => a.indexOf(n) !== i);
if (twice) stop(`Two files are named ${twice}. Each server needs its own name.`);

const feed = loadAlas() ?? stop("There is no Amazon Linux advisory file. Run lab/tools/alas-refresh.sh (a public download, no account).");
const old = feedStaleDays(feed);
if (old !== undefined) stop(`The advisory file is old (${Number.isFinite(old) ? `${old} days` : "no readable date"}). Run lab/tools/alas-refresh.sh --force.`);

const fixes = fixesByCve(feed.index);
const asked = all ? [...fixes.keys()].sort() : [...new Set(cves)];
const answers: Answer[] = asked.flatMap((cve) => lists.map((l) => answerFor(l, cve, fixes.get(cve), feed.advisory)));

const sgt = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Singapore", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} SGT`;
const cell = (s: string) => s.replace(/\|/g, "\\|");
const report: string[] = [
  all ? "# What these servers are missing" : `# Which servers have ${asked.join(", ")}?`,
  "",
  `Made ${sgt(new Date().toISOString())}. Source: Amazon Linux 2023 security advisories, fetched ${sgt(feed.fetchedAt)}. Read on this computer; nothing was sent anywhere.`,
  "",
  "| Server | Operating system | Packages read | Lines not read |",
  "|---|---|---|---|",
  ...lists.map((l) => `| ${cell(l.server)}${l.takenAt ? ` (read ${sgt(l.takenAt)})` : ""} | ${l.os} | ${l.packages.length} | ${l.unread.length} |`),
];
if (all) {
  for (const l of lists) {
    const mine = answers.filter((a) => a.server === l.server);
    if (l.os !== "Amazon Linux 2023") { report.push("", `## ${l.server}: a person decides`, "", mine[0]?.why ?? ""); continue; }
    const hit = mine.filter((a) => a.verdict === "affected");
    const byPackage = new Map<string, { installed: string; fixed: string; cves: string[] }>();
    for (const a of hit) for (const f of a.findings.filter((x) => x.older)) {
      const row = byPackage.get(f.name) ?? byPackage.set(f.name, { installed: f.installed, fixed: f.fixed, cves: [] }).get(f.name)!;
      row.cves.push(a.cve);
      if (f.fixed !== row.fixed && !row.fixed.includes(f.fixed)) row.fixed = `${row.fixed}, ${f.fixed}`;
    }
    report.push("", `## ${l.server}: ${hit.length} flaws in ${byPackage.size} packages`, "");
    if (byPackage.size) report.push("| Package | Installed | Fixed in (any of) | Flaws |", "|---|---|---|---|",
      ...[...byPackage].sort(([a], [b]) => a.localeCompare(b)).map(([n, r]) => `| ${n} | ${r.installed} | ${r.fixed} | ${r.cves.length}: ${r.cves.slice(0, 4).join(", ")}${r.cves.length > 4 ? ", …" : ""} |`));
    const unsure = mine.filter((a) => a.verdict === "a person decides").length;
    if (unsure) report.push("", `${unsure} more flaws need a person (for example a newer kernel installed next to an old one).`);
  }
} else {
  for (const cve of asked) {
    report.push("", `## ${cve}`, "", "| Server | Answer | Why |", "|---|---|---|",
      ...answers.filter((a) => a.cve === cve).map((a) => `| ${cell(a.server)} | **${a.verdict}** | ${cell(a.why)} |`));
  }
}
report.push("", "## What this does not say", "",
  "- It compares installed version numbers with the versions Amazon names. It does not say the flaw can be exploited, and it does not see a fix put in by hand.",
  "- A flaw Amazon names no fix for is never called \"not affected\".",
  "- A newer minor version than the fix names (openssl 3.2 against a fix for 3.0) counts as fixed, as the server's own package tool counts it. The answer says so. A newer major version is a person's.",
  "- Patch Manager can differ: it waits 7 days before it lists a new advisory, and its list of CVE numbers for one package can be shorter than the server's own list.",
  "- Only packages in the lists are seen: not libraries inside applications, and not containers.");
const unread = lists.filter((l) => l.unread.length);
if (unread.length) report.push("", "## Lines that were not read", "", ...unread.flatMap((l) => l.unread.slice(0, 20).map((u) => `- ${l.server}: ${u}`)));

writeFileSync(out, `${report.join("\n")}\n`, { mode: 0o600 });
if (inventory) {
  // One line for one package on one server (the pilot's rule). With two versions the older one is kept: it never looks fixed when it may not be.
  const servers = lists.map((l) => {
    const packages = new Map<string, string>();
    for (const p of l.packages) {
      const had = packages.get(p.name);
      if (had === undefined || older(p.version, had)) packages.set(p.name, p.version);
    }
    return { name: l.server, os: l.os, packages: [...packages].map(([name, version]) => ({ name, version })) };
  });
  writeFileSync(inventory, `${JSON.stringify({ note: "Made by affected.sh from package lists. Keep it out of Git.", servers })}\n`, { mode: 0o600 });
}

for (const l of lists) {
  const mine = answers.filter((a) => a.server === l.server);
  const n = (v: string) => mine.filter((a) => a.verdict === v).length;
  console.log(all ? `${l.server}: ${n("affected")} flaws with a fix to install, ${n("a person decides")} for a person` : mine.map((a) => `${a.server}  ${a.cve}  ${a.verdict.toUpperCase()}  ${a.why}`).join("\n"));
  if (l.unread.length) console.log(`  ${l.unread.length} lines of ${l.server} were not read (listed in the report).`);
}
console.log(`\nReport saved: ${out}${inventory ? `\nInventory saved: ${inventory}` : ""}`);
