// Lambda functions (Goal 13): what a check of this lab's own sample functions says, in plain words. Pure logic.
// Two things are looked at: the runtime (is it past its end of support?) and the libraries inside the function's code (known vulnerabilities).
// The bridge reads the functions (read-only) and runs Trivy on the code. A second source, the OSV advisory database, is asked for every library.
// A scan that failed is never a clean function. "Not listed any more" is never proof.

import { plural } from "./plural.ts";
import { compareVersionRelease, parseEvr, stricter } from "./rpm.ts";

export type Sev = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
const ORDER: Sev[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"];
const sev = (s: unknown): Sev => (ORDER as string[]).includes(String(s).toUpperCase()) ? String(s).toUpperCase() as Sev : "UNKNOWN";
const worse = (a: Sev, b: Sev): Sev => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

/** The runtime a rebuilt function moves to. */
export const TARGET_RUNTIME = "python3.13";
/** The date AWS stopped supporting a runtime (from AWS's Lambda runtime support policy). A runtime that is not here is "not judged": it is never called current. */
export const DEPRECATED: Record<string, string> = { "python3.6": "2022-08-29", "python3.7": "2023-12-04", "python3.8": "2024-10-14", "python3.9": "2025-12-15", "python3.10": "2026-06-30" };
/** Runtimes that this project knows are supported today. */
export const SUPPORTED = new Set(["python3.11", "python3.12", "python3.13", "python3.14"]);
export type RuntimeStatus = "deprecated" | "supported" | "unknown";
export const runtimeStatus = (runtime: string): RuntimeStatus => (runtime in DEPRECATED ? "deprecated" : SUPPORTED.has(runtime) ? "supported" : "unknown");
/** "python3.13" to "3.13": what the function itself reports from the inside. */
export const runtimeVersion = (runtime: string): string => runtime.replace(/^python/, "");
export const NAME = /^[A-Za-z0-9._-]{1,64}$/;

/** The parts of Trivy's report on a folder of code that this project reads. */
export interface TrivyFs {
  SchemaVersion?: number;
  Results?: { Vulnerabilities?: { VulnerabilityID?: string; PkgName?: string; InstalledVersion?: string; FixedVersion?: string; Severity?: string }[] | null;
    Packages?: { Name?: string; Version?: string }[] | null }[] | null;
}
/** The parts of an OSV answer for one library and version. */
export interface OsvAnswer { vulns?: { id?: string; affected?: { package?: { name?: string; ecosystem?: string }; ranges?: { type?: string; events?: { introduced?: string; fixed?: string }[] }[] }[] }[] }

/** One library with a known vulnerability, by either source: what is installed and the version each source says fixes it. */
export interface LibFinding { name: string; installed: string; trivyFixed: string; osvFixed: string; ids: string[]; count: number; worst: Sev; trivy: boolean; osv: boolean }

/** One function of this lab, as the card shows it. No account number, no role, no environment values. */
export interface FnScan {
  name: string; runtime: string; status: RuntimeStatus; since?: string;
  /** The first 12 characters of the code hash. */
  codeSha: string; lastModified: string;
  /** True when the code was read and scanned. False: the numbers below mean nothing. */
  scanned: boolean; error?: string;
  libs: LibFinding[];
  /** Every library of the code, name to version. */
  installed?: Record<string, string>;
  /** False when the second source gave no answer for some library. */
  osvOk: boolean;
}

const norm = (n: string): string => n.toLowerCase().replace(/[-_.]+/g, "-");

/** The version of a library that fixes what OSV lists for the installed version: the highest "fixed" of the ranges that hold the installed version. */
export function osvFixedFor(a: OsvAnswer | null | undefined, name: string, installed: string): { ids: string[]; fixed: string } {
  const ids: string[] = []; let fixed = "";
  for (const v of a?.vulns ?? []) {
    let hit = false;
    for (const af of v.affected ?? []) {
      if (af.package?.ecosystem !== "PyPI" || norm(af.package.name ?? "") !== norm(name)) continue;
      for (const r of af.ranges ?? []) {
        if (r.type !== "ECOSYSTEM" && r.type !== "SEMVER") continue;
        let from = "0";
        for (const e of r.events ?? []) {
          if (e.introduced !== undefined) from = e.introduced;
          else if (e.fixed) {
            const inside = compareVersionRelease(parseEvr(installed), parseEvr(from)) >= 0 && compareVersionRelease(parseEvr(installed), parseEvr(e.fixed)) < 0;
            if (inside) { hit = true; fixed = fixed ? stricter(fixed, e.fixed) : e.fixed; }
          }
        }
      }
    }
    if (hit && v.id) ids.push(v.id);
  }
  return { ids, fixed };
}

/** The libraries of a Trivy report: every installed one, and the ones with findings. */
export function readTrivyFs(report: TrivyFs | null | undefined): { ok: boolean; installed: Record<string, string>; found: Map<string, LibFinding> } {
  const found = new Map<string, LibFinding>(), installed: Record<string, string> = {};
  // A report with no Results at all is a folder with no installed library (Trivy leaves the field out). It still has to be a Trivy report.
  if (!report || typeof report !== "object" || typeof report.SchemaVersion !== "number" || (report.Results != null && !Array.isArray(report.Results))) return { ok: false, installed, found };
  for (const r of report.Results ?? []) {
    for (const p of r.Packages ?? []) if (p.Name && p.Version) installed[p.Name] = p.Version;
    for (const v of r.Vulnerabilities ?? []) {
      const name = v.PkgName ?? "?", s = sev(v.Severity), cur = found.get(name);
      const base: LibFinding = { name, installed: v.InstalledVersion ?? "", trivyFixed: v.FixedVersion ?? "", osvFixed: "", ids: v.VulnerabilityID ? [v.VulnerabilityID] : [], count: 1, worst: s, trivy: true, osv: false };
      if (!cur) { found.set(name, base); continue; }
      cur.count++; cur.worst = worse(cur.worst, s);
      if (v.VulnerabilityID && !cur.ids.includes(v.VulnerabilityID)) cur.ids.push(v.VulnerabilityID);
      if (v.FixedVersion) cur.trivyFixed = cur.trivyFixed ? stricter(cur.trivyFixed, v.FixedVersion) : v.FixedVersion;
    }
  }
  return { ok: true, installed, found };
}

/** Puts the two sources together for one function: a library is listed when EITHER source lists it (the stricter reading). `osv` is each library's OSV answer, or null when OSV did not answer. */
export function readFunction(base: { name: string; runtime: string; codeSha: string; lastModified: string }, trivy: TrivyFs | null | undefined, osv: Record<string, OsvAnswer | null>): FnScan {
  const status = runtimeStatus(base.runtime), since = DEPRECATED[base.runtime];
  const head = { name: base.name, runtime: base.runtime, status, ...(since ? { since } : {}), codeSha: base.codeSha.replace(/=+$/, "").slice(0, 12), lastModified: base.lastModified };
  const t = readTrivyFs(trivy);
  if (!t.ok) return { ...head, scanned: false, error: "The scan did not give an answer that could be read.", libs: [], osvOk: false };
  const libs = new Map(t.found);
  let osvOk = true;
  for (const [name, version] of Object.entries(t.installed)) {
    const a = osv[name];
    if (a === null || a === undefined) { osvOk = false; continue; }
    const { ids, fixed } = osvFixedFor(a, name, version);
    if (!ids.length) continue;
    const cur = libs.get(name);
    if (cur) { cur.osv = true; cur.osvFixed = fixed; for (const i of ids) if (!cur.ids.includes(i)) cur.ids.push(i); }
    else libs.set(name, { name, installed: version, trivyFixed: "", osvFixed: fixed, ids, count: ids.length, worst: "UNKNOWN", trivy: false, osv: true });
  }
  return { ...head, scanned: true, libs: [...libs.values()].sort((a, b) => ORDER.indexOf(a.worst) - ORDER.indexOf(b.worst) || a.name.localeCompare(b.name)), installed: t.installed, osvOk };
}

/** A function needs work when its runtime is past support, or a library has a finding in either source. A function that could not be scanned still shows its runtime. */
export const needsWork = (f: FnScan): boolean => f.status === "deprecated" || (f.scanned && f.libs.length > 0);

/** What the page shows when a check ran: one line. A function that could not be read is named; it is never counted as clean. */
export function functionSummary(fns: FnScan[], otherFunctions: number): string {
  if (!fns.length) return `This lab has no sample functions yet.${otherFunctions ? ` ${plural(otherFunctions, "other function")} ${otherFunctions === 1 ? "is" : "are"} not touched.` : ""}`;
  const old = fns.filter((f) => f.status === "deprecated"), bad = fns.filter((f) => !f.scanned), lib = fns.filter((f) => f.scanned && f.libs.length), clean = fns.filter((f) => f.scanned && f.status !== "deprecated" && !f.libs.length);
  const parts = [`${plural(fns.length, "function")} in this lab.`];
  if (old.length) parts.push(`${plural(old.length, "function")} ${old.length === 1 ? "runs" : "run"} a runtime that AWS no longer supports: ${old.map((f) => `${f.name} (${f.runtime}, since ${f.since})`).join(", ")}.`);
  if (lib.length) parts.push(`${plural(lib.length, "function")} ${lib.length === 1 ? "holds" : "hold"} a library with known vulnerabilities: ${lib.map((f) => `${f.name} (${f.libs.map((l) => `${l.name} ${l.installed}`).join(", ")})`).join(", ")}.`);
  const unjudged = clean.filter((f) => f.status === "unknown" || !f.osvOk);
  if (clean.length - unjudged.length) parts.push(`${plural(clean.length - unjudged.length, "function")} ${clean.length - unjudged.length === 1 ? "has" : "have"} a supported runtime and no known vulnerability in either source.`);
  if (unjudged.length) parts.push(`${plural(unjudged.length, "function")} ${unjudged.length === 1 ? "has" : "have"} no finding, but one source did not answer or the runtime is not judged: ${unjudged.map((f) => f.name).join(", ")}. That is not an all-clear.`);
  if (bad.length) parts.push(`${plural(bad.length, "function")} could not be scanned: ${bad.map((f) => f.name).join(", ")}. That is not an all-clear.`);
  if (otherFunctions) parts.push(`${plural(otherFunctions, "other function")} ${otherFunctions === 1 ? "is" : "are"} not touched here.`);
  return parts.join(" ");
}

// ---------- the fix (one Approve), and the proof ----------

/** One function to fix: the runtime moves to TARGET_RUNTIME when it is past support; each library with a finding moves to its newest release. */
export interface FixTarget { name: string; codeSha: string; runtime: string; toRuntime?: string; libs: { name: string; installed: string }[] }

/** The functions that can be fixed: scanned (so the libraries are known) or at least with a deprecated runtime. */
export function fixTargets(fns: FnScan[]): FixTarget[] {
  return fns.filter((f) => NAME.test(f.name) && needsWork(f)).map((f) => ({ name: f.name, codeSha: f.codeSha, runtime: f.runtime, ...(f.status === "deprecated" ? { toRuntime: TARGET_RUNTIME } : {}),
    libs: f.scanned ? f.libs.map((l) => ({ name: l.name, installed: l.installed })) : [] }));
}
/** The text that the Approve covers: each function (by name and the start of its code hash), what it moves to, and the libraries. A changed set is refused. */
export const fixSetText = (targets: FixTarget[]): string => targets.map((t) => `${t.name}|${t.codeSha}|${t.runtime}>${t.toRuntime ?? "-"}|${t.libs.map((l) => `${l.name}@${l.installed}`).join(",")}`).sort().join("\n");

export function fixWhat(targets: FixTarget[]): string {
  if (!targets.length) return "No function to fix.";
  return `Fix ${plural(targets.length, "function")} of this lab: ${targets.map((t) => `${t.name}${t.toRuntime ? ` (runtime ${t.runtime} to ${t.toRuntime})` : ""}${t.libs.length ? ` (${t.libs.map((l) => l.name).join(", ")} to the newest release)` : ""}`).join("; ")}. Fixed AWS commands, one function at a time, on this lab's own functions only.`;
}

export interface FixResult { name: string; status: "waiting" | "working" | "done" | "failed" | "unknown" | "not-started"; note: string }

/** One library of the old code, and what both sources say about the new code. Same states as a container library. */
export interface LibRow { name: string; was: string; now: string; inside: string; trivy: string; osv: string; ids: string[]; state: "fixed" | "gone" | "one-source" | "not-fixed" | "unread" }

/** A plain PEP 440 release: digits and dots only ("2.8.0"). A pre-release (2.0.0rc1), post-release (1.0.post1), dev or local tag, or an epoch is not: the rpm-style compare orders those wrongly (Issue #141). */
export const isPlainRelease = (v: string): boolean => /^\d+(\.\d+)*$/.test(v);

/** Compares the old finding of a library with the new scan. fixed: present, listed by neither source now, BOTH sources named a fixed version, the version is at or above the stricter one, and the function itself reports that version from the inside. */
export function libRows(before: FnScan, after: { scanned: boolean; libs: LibFinding[]; installed?: Record<string, string>; osvOk: boolean }, inside: Record<string, string> | undefined): LibRow[] {
  return before.libs.map((l) => {
    const row = { name: l.name, was: l.installed, trivy: l.trivyFixed, osv: l.osvFixed, ids: l.ids, inside: inside?.[l.name] ?? "" };
    if (!after.scanned || !after.installed || !inside) return { ...row, now: "", state: "unread" as const };
    const now = after.installed[l.name] ?? "";
    if (!now) return { ...row, now, state: "gone" as const };
    if (after.libs.some((x) => x.name === l.name) || !after.osvOk) return { ...row, now, state: after.libs.some((x) => x.name === l.name) ? "not-fixed" as const : "unread" as const };
    if (!l.trivyFixed || !l.osvFixed) return { ...row, now, state: "one-source" as const };
    if (row.inside !== now) return { ...row, now, state: "not-fixed" as const };
    // Rule 1: the installed version of the new code must be a plain release. Rule 2: so must both fixed versions. Otherwise the order is a guess: "not read", never "fixed".
    if (![now, l.trivyFixed, l.osvFixed].every(isPlainRelease)) return { ...row, now, state: "unread" as const };
    return { ...row, now, state: compareVersionRelease(parseEvr(now), parseEvr(stricter(l.trivyFixed, l.osvFixed))) >= 0 ? "fixed" as const : "not-fixed" as const };
  });
}

/** The runtime row: AWS says the runtime now (source 1), the function says what it runs from the inside (source 2), and the new runtime is not past support. */
export interface RuntimeRow { was: string; now: string; inside: string; to: string; state: "fixed" | "not-fixed" | "unread" }
export function runtimeRow(was: string, to: string, now: string, inside: string): RuntimeRow {
  if (!now || !inside) return { was, now, inside, to, state: "unread" };
  return { was, now, inside, to, state: now === to && runtimeStatus(now) === "supported" && inside === runtimeVersion(to) ? "fixed" : "not-fixed" };
}

/** What was proven for one function. */
export interface FnProof { name: string; oldSha: string; newSha: string; scanned: boolean; invoked: boolean; runtime?: RuntimeRow; libs: LibRow[]; left: number; feed: string }
export interface FunctionProof { results: FixResult[]; functions: FnProof[]; startedAt: string; finishedAt: string; approver: string; approval: "HUMAN" | "TEST"; doer: string; reviewer: string }

export const functionProofOk = (p: Pick<FunctionProof, "results" | "functions">): boolean =>
  p.results.length > 0 && p.results.every((r) => r.status === "done") && p.functions.length === p.results.length
  && p.functions.every((f) => f.scanned && f.invoked && (!f.runtime || f.runtime.state === "fixed") && f.libs.every((r) => r.state === "fixed") && (f.runtime !== undefined || f.libs.length > 0));

const libs = (n: number): string => `${n} ${n === 1 ? "library" : "libraries"}`;
const STATE_TEXT: Record<LibRow["state"], string> = { fixed: "fixed", gone: "not in the new code any more (not proof: it may be renamed)", "one-source": "only one source names a fixed version (not proof)", "not-fixed": "not fixed", unread: "not read" };

export function functionOutcome(p: Pick<FunctionProof, "results" | "functions">): string {
  const made = p.results.filter((r) => r.status === "done").length;
  const head = `${made} of ${plural(p.results.length, "function")} fixed.${p.results.some((r) => r.status === "unknown" || r.status === "not-started") ? " Stopped." : ""}`;
  const parts = p.functions.map((f) => {
    if (!f.scanned) return `${f.name}: the new code could not be scanned. Not proven: check again.`;
    if (!f.invoked) return `${f.name}: the function could not be run to read its own version. Not proven.`;
    const bad: string[] = [];
    if (f.runtime && f.runtime.state !== "fixed") bad.push(`runtime ${f.runtime.now || "not read"} (it runs ${f.runtime.inside || "not read"}), not proven`);
    const open = f.libs.filter((r) => r.state !== "fixed");
    if (open.length) bad.push(`${open.length} of ${libs(f.libs.length)} not proven (${[...new Set(open.map((r) => STATE_TEXT[r.state]))].join("; ")})`);
    const left = f.left ? ` ${f.left} known ${f.left === 1 ? "vulnerability is" : "vulnerabilities are"} still listed in the new code.` : "";
    if (bad.length) return `${f.name}: ${bad.join("; ")}.${left}`;
    const did = [f.runtime ? `runs ${f.runtime.now}, and the function says so itself` : "", f.libs.length ? `all ${libs(f.libs.length)} that had a finding are at or above the fixed version in Trivy and in OSV` : ""].filter(Boolean).join("; ");
    return `${f.name}: ${did}.${left}`;
  });
  const failed = p.results.filter((r) => r.status === "failed" || r.status === "unknown" || r.status === "not-started").map((r) => `${r.name}: ${r.note}`);
  return [head, ...parts, ...failed].join(" ");
}
