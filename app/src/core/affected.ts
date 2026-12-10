// Goal AD (#625): "which of my servers have this flaw?" from the text a person already has (rpm -qa, dpkg-query, or
// Systems Manager inventory), with no cloud call and no account. Pure: text and the Amazon Linux advisory index in,
// answers out. An answer is "affected", "not affected" or "a person decides". "Not affected" is what rpm's own version
// order says about the packages Amazon names; a case that order cannot settle is a person's.

import { alasAdvisoryOf, type AlasFeed } from "./alas.ts";
import { compareVersionRelease, parseEvr } from "./rpm.ts";

export const MAX_LIST_BYTES = 8 * 1024 * 1024;

export type ListKind = "rpm" | "dpkg" | "ssm";
/** `epoch` only when the list says it (rpm with a format). Plain `rpm -qa` and Systems Manager do not. */
export interface ListedPackage { name: string; version: string; epoch?: number }
export interface PackageList {
  server: string;
  os: "Amazon Linux 2023" | "Debian or Ubuntu" | "not known";
  kind: ListKind;
  packages: ListedPackage[];
  /** When the server was read, when the list says it (Systems Manager). */
  takenAt?: string;
  /** Lines that were not read, in the words of the file (line number and the start of the line). */
  unread: string[];
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+:~^-]{0,59}$/;
const ARCH = /\.(x86_64|aarch64|noarch|i686|src)$/;

const unreadLine = (n: number, line: string): string => `line ${n}: ${line.replace(/[^\x20-\x7e]/g, "?").slice(0, 60)}`;

/** One line of a package list: `name  epoch  version-release` (rpm with a format), `name  version` (dpkg-query), or
 * `name-version-release.arch` (plain rpm -qa). Undefined when it is none of these. */
function lineOf(line: string): (ListedPackage & { kind: ListKind }) | undefined {
  const cols = line.split(/\s+/);
  if (cols.length === 3 && /^(\(none\)|\d+)$/.test(cols[1])) {
    return NAME.test(cols[0]) && VERSION.test(cols[2]) && cols[2].includes("-") ? { name: cols[0], version: cols[2], epoch: Number(cols[1]) || 0, kind: "rpm" } : undefined;
  }
  if (cols.length === 2) {
    const name = cols[0].replace(/:[a-z0-9]+$/, "");
    return NAME.test(name) && VERSION.test(cols[1]) && /\d/.test(cols[1]) ? { name, version: cols[1], kind: "dpkg" } : undefined;
  }
  if (cols.length !== 1) return undefined;
  const bare = cols[0].replace(ARCH, "");
  const release = bare.lastIndexOf("-");
  const version = bare.lastIndexOf("-", release - 1);
  if (version <= 0) return undefined;
  const name = bare.slice(0, version), evr = bare.slice(version + 1);
  return NAME.test(name) && VERSION.test(evr) && /^\d/.test(evr) ? { name, version: evr, kind: "rpm" } : undefined;
}

/** Systems Manager inventory, as `aws ssm list-inventory-entries --type-name AWS:Application` prints it. */
function fromSsm(data: { Entries: unknown[] }): Pick<PackageList, "packages" | "unread"> {
  const packages: ListedPackage[] = [], unread: string[] = [];
  for (const [i, entry] of data.Entries.entries()) {
    const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const name = typeof e.Name === "string" ? e.Name : "";
    const version = typeof e.Version === "string" ? e.Version : "";
    const release = typeof e.Release === "string" && e.Release ? `-${e.Release}` : "";
    if (NAME.test(name) && VERSION.test(`${version}${release}`)) packages.push({ name, version: `${version}${release}` });
    else unread.push(`entry ${i + 1}: ${name.replace(/[^\x20-\x7e]/g, "?").slice(0, 60) || "no name"}`);
  }
  return { packages, unread };
}

/** The list of one server. The server's name is the caller's (the file name). */
export function parsePackageList(server: string, text: string): PackageList {
  const none: PackageList = { server, os: "not known", kind: "rpm", packages: [], unread: [] };
  if (text.length > MAX_LIST_BYTES) return { ...none, unread: ["the file is larger than 8 MB"] };
  let packages: ListedPackage[] = [], unread: string[] = [], kind: ListKind = "rpm", takenAt: string | undefined;
  if (text.trimStart().startsWith("{")) {
    let data: { Entries?: unknown; NextToken?: unknown; CaptureTime?: unknown };
    try { data = JSON.parse(text); } catch { return { ...none, unread: ["the file is not valid JSON"] }; }
    if (!Array.isArray(data.Entries)) return { ...none, unread: ["the JSON has no \"Entries\" list"] };
    ({ packages, unread } = fromSsm({ Entries: data.Entries }));
    kind = "ssm";
    if (typeof data.CaptureTime === "string" && !Number.isNaN(Date.parse(data.CaptureTime))) takenAt = data.CaptureTime;
    // A page of a longer answer: the rest of the packages is not here, so nothing may be called "not installed".
    if (data.NextToken) return { server, os: "not known", kind, packages, unread: [...unread, "the file is only the first page of the inventory (it has a NextToken)"] };
  } else {
    const kinds = { rpm: 0, dpkg: 0, ssm: 0 };
    for (const [i, raw] of text.split("\n").entries()) {
      const line = raw.trim();
      // gpg-pubkey lines are the signing keys rpm keeps in the same list: not software, so nothing to answer for.
      if (!line || line.startsWith("gpg-pubkey")) continue;
      const found = lineOf(line);
      if (!found) { unread.push(unreadLine(i + 1, line)); continue; }
      kinds[found.kind] += 1;
      packages.push({ name: found.name, version: found.version, ...(found.epoch === undefined ? {} : { epoch: found.epoch }) });
    }
    kind = kinds.dpkg > kinds.rpm ? "dpkg" : "rpm";
  }
  const amazon = packages.filter((p) => p.version.includes("amzn2023")).length;
  const os = amazon > packages.length / 2 ? "Amazon Linux 2023" : kind === "dpkg" ? "Debian or Ubuntu" : "not known";
  return { server, os, kind, packages, unread, ...(takenAt ? { takenAt } : {}) };
}

const KERNEL_TOOLS = /^(kernel-(tools|libbpf|headers|devel)|bpftool|perf|python3-perf)(-.+)?$/;
const lineOfVersion = (version: string): string => version.split(".").slice(0, 2).join(".");
const majorOfVersion = (version: string): string => version.split(".")[0];
/** In every Amazon Linux. A list without them was filtered or cut, so a package that is not in it may still be installed. */
const ALWAYS_THERE = ["bash", "glibc", "system-release"];
const newerLine = (f: Finding): boolean => lineOfVersion(parseEvr(f.installed).version) !== lineOfVersion(parseEvr(f.fixed).version);

export type Verdict = "affected" | "not affected" | "a person decides";
export interface Finding { name: string; installed: string; fixed: string; advisory?: string; older: boolean; unproven?: "epoch" | "major" }
export interface Answer { cve: string; server: string; verdict: Verdict; why: string; findings: Finding[] }

/** Every CVE of the index with the packages and fixed versions Amazon names for it. */
export function fixesByCve(index: AlasFeed["index"]): Map<string, [name: string, fixed: string][]> {
  const out = new Map<string, [string, string][]>();
  for (const [key, versions] of Object.entries(index)) {
    const bar = key.indexOf("|");
    const cve = key.slice(bar + 1);
    (out.get(cve) ?? out.set(cve, []).get(cve)!).push([key.slice(0, bar), versions[0]]);
  }
  return out;
}

/** One server against one CVE. */
export function answerFor(list: PackageList, cve: string, fixes: [string, string][] | undefined, advisory?: AlasFeed["advisory"]): Answer {
  const base = { cve, server: list.server, findings: [] as Finding[] };
  const person = (why: string): Answer => ({ ...base, verdict: "a person decides", why });
  if (list.os !== "Amazon Linux 2023") return person(`The list is not from Amazon Linux 2023 (${list.os}), and only Amazon's advisories are read.`);
  if (!fixes?.length) return person("Amazon Linux names no fix for this CVE: it may not be affected, not fixed yet, or not an Amazon package.");
  const idOf = alasAdvisoryOf(advisory);
  const findings: Finding[] = [];
  for (const [name, fixed] of fixes) {
    for (const p of list.packages.filter((q) => q.name === name)) {
      const id = idOf(name, cve);
      const have = parseEvr(p.version), want = parseEvr(fixed);
      const older = compareVersionRelease(have, want) < 0;
      // A higher number is not always proof of the fix. A newer MAJOR version has no fix of its own in the advisory
      // (openssh 9 against a fix for 8). A lower epoch is older for rpm, whatever the number says. When the list has no
      // epoch, only the kernel's tools are read that way (openssl-libs has an epoch that a plain list does not show).
      const epochShort = p.epoch === undefined
        ? KERNEL_TOOLS.test(name) && want.epoch > 0 && lineOfVersion(have.version) !== lineOfVersion(want.version)
        : want.epoch > p.epoch;
      const unproven = older ? undefined : epochShort ? "epoch" : majorOfVersion(have.version) !== majorOfVersion(want.version) ? "major" : undefined;
      findings.push({ name, installed: p.version, fixed, ...(id ? { advisory: id } : {}), older, ...(unproven ? { unproven } : {}) });
    }
  }
  const whole = ALWAYS_THERE.every((n) => list.packages.some((p) => p.name === n));
  const names = fixes.map(([n]) => n);
  const named = `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
  const notWhole = `The list does not look whole: ${ALWAYS_THERE.join(", ")} are in every Amazon Linux and not all are in it.`;
  if (!findings.length) {
    if (!whole) return person(notWhole);
    return list.unread.length
      ? person(`None of the packages the advisory names (${named}) was found, but ${list.unread.length} lines of the list were not read.`)
      : { ...base, verdict: "not affected", why: `None of the packages the advisory names is installed (${named}).` };
  }
  // A name with an older and a new enough version (more than one kernel): the list does not say which one runs.
  const old = findings.filter((f) => f.older);
  const surelyOld = old.filter((f) => !findings.some((g) => g.name === f.name && !g.older));
  const words = (f: Finding) => `${f.name} ${f.installed} is older than ${f.fixed}${f.advisory ? ` (${f.advisory})` : ""}`;
  if (surelyOld.length) {
    return { ...base, findings, verdict: "affected", why: `${surelyOld.slice(0, 3).map(words).join("; ")}${surelyOld.length > 3 ? `; and ${surelyOld.length - 3} more` : ""}.` };
  }
  if (old.length) {
    return { ...base, findings, verdict: "a person decides", why: `${words(old[0])}, and a new enough ${old[0].name} is installed too: the list does not say which one runs.` };
  }
  const doubt = findings.find((f) => f.unproven);
  if (doubt) {
    const why = doubt.unproven === "epoch" ? "rpm counts it as older (the fix has a higher epoch)" : "it is a newer major version, and Amazon names no fix for it";
    return { ...base, findings, verdict: "a person decides", why: `${doubt.name} ${doubt.installed} has a higher number than the fix names (${doubt.fixed}), but that is not proof: ${why}.` };
  }
  if (!whole) return { ...base, findings, verdict: "a person decides", why: notWhole };
  if (list.unread.length) return { ...base, findings, verdict: "a person decides", why: `The packages found are new enough, but ${list.unread.length} lines of the list were not read.` };
  const first = findings.find(newerLine) ?? findings[0];
  const line = newerLine(first) ? ` It is a newer version line than the fix names: the server's own package tool counts it as fixed.` : "";
  return { ...base, findings, verdict: "not affected", why: `${first.name} ${first.installed} is ${first.fixed} or newer${findings.length > 1 ? `, and the other ${findings.length - 1} named packages are new enough` : ""}.${line}` };
}
