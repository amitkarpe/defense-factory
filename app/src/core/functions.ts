// Lambda functions (Goal 13): what a check of this lab's own sample functions says, in plain words. Pure logic.
// Two things are looked at: the runtime (is it past its end of support?) and the libraries inside the function's code (known vulnerabilities).
// The bridge reads the functions (read-only) and runs Trivy on the code. A second source, the OSV advisory database, is asked for every library.
// A scan that failed is never a clean function. "Not listed any more" is never proof.

import { plural } from "./plural.ts";
import { comparePep440, parsePep440 } from "./pep440.ts";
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
/** A library name pip is given: it starts with a letter or a digit, so it can never be read as an option such as --pre (Issue #144, F7). */
export const LIB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Only a Python function gets a library fix: the fix is pip, and a package of the same name on PyPI is not the npm or Maven library that was found (Issue #144, F4). */
export const isPythonRuntime = (runtime: string): boolean => /^python3\.\d{1,2}$/.test(runtime);

/** What pip is told for a function: the Python of the runtime the function will have, and the CPU it runs on. Undefined when either cannot be read: then nothing is changed (Issue #144, F3). */
export function pipTarget(runtime: string, architectures: string[] | undefined): { python: string; platform: string } | undefined {
  if (!isPythonRuntime(runtime)) return undefined;
  const arch = architectures?.length ? architectures : ["x86_64"]; // Lambda reports x86_64 or arm64; an old answer without the field is x86_64
  if (arch.length !== 1 || (arch[0] !== "x86_64" && arch[0] !== "arm64")) return undefined;
  return { python: runtimeVersion(runtime), platform: arch[0] === "arm64" ? "manylinux2014_aarch64" : "manylinux2014_x86_64" };
}

/** The parts of Trivy's report on a folder of code that this project reads. */
export interface TrivyFs {
  SchemaVersion?: number;
  Results?: { Vulnerabilities?: { VulnerabilityID?: string; PkgName?: string; InstalledVersion?: string; FixedVersion?: string; Severity?: string }[] | null;
    Packages?: { Name?: string; Version?: string }[] | null }[] | null;
}
/** The parts of an OSV answer for one library and version. */
export interface OsvAnswer { vulns?: { id?: string; affected?: { package?: { name?: string; ecosystem?: string }; versions?: string[]; ranges?: { type?: string; events?: { introduced?: string; fixed?: string; last_affected?: string; limit?: string }[] }[] }[] }[] }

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
  /** How many Lambda layers the function uses. Layers are not downloaded or scanned (Issue #144, F6). Absent in a check made before that. */
  layers?: number;
}

const norm = (n: string): string => n.toLowerCase().replace(/[-_.]+/g, "-");

/** The version of a library that fixes what OSV lists for the installed version. OSV already answered for this name and version, so a vulnerability it lists is a finding
 * unless it is PROVEN not to hold: every affected entry of the package is read as PEP 440 versions and the installed version is outside all of its ranges and its versions list.
 * A vulnerability with no fixed version (only "introduced", only "last_affected", or only a versions list), a range that cannot be read, or an installed version that is not a PEP 440 version
 * stays a finding, with no fixed version named. A pre-release (1.0rc1) is below its release, a post-release (1.0.post1) is above it (Issue #146, G3). Never an all-clear by guessing (Issue #144, F1 and F2). `fixed` is the highest fixed version of the ranges that hold the installed version. */
export function osvFixedFor(a: OsvAnswer | null | undefined, name: string, installed: string): { ids: string[]; fixed: string } {
  const ids: string[] = []; let fixed = "";
  const readable = (v: string): boolean => { const p = parsePep440(v); return !!p && !p.local; }; // a local version (1.0+x) is built by someone else: its place is not guessed. The rest is judged with the full PEP 440 order; judged with the full PEP 440 order (1.0.post1 is above 1.0; 1.0rc1 is below it), Issue #146 G3
  const cmp = (x: string, y: string): number => comparePep440(x, y)!;
  for (const v of a?.vulns ?? []) {
    const mine = (v.affected ?? []).filter((af) => af.package?.ecosystem === "PyPI" && norm(af.package.name ?? "") === norm(name));
    let hit = mine.length === 0; // OSV listed it for this package; if its record does not say how, it is not proven away
    for (const af of mine) {
      const ranges = (af.ranges ?? []).filter((r) => r.type === "ECOSYSTEM" || r.type === "SEMVER");
      // Anything that cannot be judged (no ranges and no versions list, another range type, an unreadable version) counts as affected.
      if ((af.ranges ?? []).length > ranges.length || (!(af.ranges ?? []).length && !(af.versions ?? []).length) || !readable(installed)) { hit = true; continue; }
      // A versions list is read with the same zero padding as a range: 1.0 is 1.0.0 (Codex, Issue #144). A listed version that is not the installed one (a pre-release, a post-release) is a different version.
      for (const lv of af.versions ?? []) if (lv === installed || comparePep440(lv, installed) === 0) hit = true;
      for (const r of ranges) {
        let from = "";
        for (const e of r.events ?? []) {
          const edge = e.introduced ?? e.fixed ?? e.last_affected;
          if (edge !== undefined && !readable(edge)) { hit = true; from = ""; continue; }
          if (e.introduced !== undefined) from = e.introduced;
          else if (e.fixed || e.last_affected) {
            const inside = from !== "" && cmp(installed, from) >= 0 && (e.fixed ? cmp(installed, e.fixed) < 0 : cmp(installed, e.last_affected!) <= 0);
            if (inside) { hit = true; if (e.fixed) fixed = fixed && cmp(fixed, e.fixed) >= 0 ? fixed : e.fixed; }
            from = "";
          }
        }
        if (from !== "" && cmp(installed, from) >= 0) hit = true; // introduced, and no fix and no last_affected after it: still affected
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
export function readFunction(base: { name: string; runtime: string; codeSha: string; lastModified: string; layers?: number }, trivy: TrivyFs | null | undefined, osv: Record<string, OsvAnswer | null>): FnScan {
  const status = runtimeStatus(base.runtime), since = DEPRECATED[base.runtime];
  const head = { name: base.name, runtime: base.runtime, status, ...(since ? { since } : {}), codeSha: base.codeSha.replace(/=+$/, "").slice(0, 12), lastModified: base.lastModified, ...(base.layers ? { layers: base.layers } : {}) };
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

/** What a check reads and what it does not (Issue #144, F6). */
export const LIMIT = "Only the function's own code ($LATEST) is read: layers and older published versions are not scanned.";

/** What the page shows when a check ran: one line. A function that could not be read is named; it is never counted as clean. */
export function functionSummary(fns: FnScan[], otherFunctions: number): string {
  if (!fns.length) return `This lab has no sample functions yet.${otherFunctions ? ` ${plural(otherFunctions, "other function")} ${otherFunctions === 1 ? "is" : "are"} not touched.` : ""}`;
  const old = fns.filter((f) => f.status === "deprecated"), bad = fns.filter((f) => !f.scanned), lib = fns.filter((f) => f.scanned && f.libs.length), clean = fns.filter((f) => f.scanned && f.status !== "deprecated" && !f.libs.length);
  const parts = [`${plural(fns.length, "function")} in this lab.`];
  if (old.length) parts.push(`${plural(old.length, "function")} ${old.length === 1 ? "runs" : "run"} a runtime that AWS no longer supports: ${old.map((f) => `${f.name} (${f.runtime}, since ${f.since})`).join(", ")}.`);
  if (lib.length) parts.push(`${plural(lib.length, "function")} ${lib.length === 1 ? "holds" : "hold"} a library with known vulnerabilities: ${lib.map((f) => `${f.name} (${f.libs.map((l) => `${l.name} ${l.installed}`).join(", ")})`).join(", ")}.`);
  const unjudged = clean.filter((f) => f.status === "unknown" || !f.osvOk || !!f.layers);
  if (clean.length - unjudged.length) parts.push(`${plural(clean.length - unjudged.length, "function")} ${clean.length - unjudged.length === 1 ? "has" : "have"} a supported runtime and no known vulnerability in either source.`);
  if (unjudged.length) parts.push(`${plural(unjudged.length, "function")} ${unjudged.length === 1 ? "has" : "have"} no finding, but one source did not answer, the runtime is not judged, or it uses a layer (layers are not scanned): ${unjudged.map((f) => f.name).join(", ")}. That is not an all-clear.`);
  if (bad.length) parts.push(`${plural(bad.length, "function")} could not be scanned: ${bad.map((f) => f.name).join(", ")}. That is not an all-clear.`);
  if (otherFunctions) parts.push(`${plural(otherFunctions, "other function")} ${otherFunctions === 1 ? "is" : "are"} not touched here.`);
  parts.push(LIMIT);
  return parts.join(" ");
}

// ---------- the fix (one Approve), and the proof ----------

/** The pip command for the new zip. Wheels only (nothing is built or run), the runtime's Python and CPU, and "--" before the names so that a name is never read as an option (Issue #144, F3 and F7). */
export function pipArgs(target: { python: string; platform: string }, tree: string, libs: string[]): string[] {
  return ["-I", "-m", "pip", "install", "--quiet", "--no-deps", "--upgrade", "--no-compile", "--only-binary=:all:", "--python-version", target.python, "--implementation", "cp",
    "--platform", target.platform, "--platform", "any", "--target", tree, "--", ...libs];
}

/** The two writes to a function. Both carry the revision that was read at the guard: if someone else changed the function since, AWS refuses the write (Issue #144, F5). */
export function lambdaWriteArgs(kind: "runtime" | "code", name: string, value: string, revision: string): string[] {
  return kind === "runtime" ? ["lambda", "update-function-configuration", "--function-name", name, "--runtime", value, "--revision-id", revision]
    : ["lambda", "update-function-code", "--function-name", name, "--zip-file", `fileb://${value}`, "--revision-id", revision];
}

/** What AWS's refusal of a stale revision means for the card: that write did not happen and nothing of the other person's was overwritten. An earlier write of this fix (the runtime) did happen. */
export function revisionRefusal(message: string, wrote: boolean): { message: string; changeStarted: boolean } | undefined {
  if (!/PreconditionFailed/i.test(message)) return undefined;
  return { message: `The function was changed by someone else during the fix, so AWS refused our write and nothing of theirs was overwritten.${wrote ? " The runtime had already been moved." : ""}`, changeStarted: wrote };
}

/** The environment of a function as one text with the keys in order, for hashing. The values are never shown, stored or logged: only a hash of this text is compared. */
export const envCanon = (vars: Record<string, string> | undefined): string => JSON.stringify(Object.entries(vars ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** The settings of a function that the approval does not cover by name: handler, role, CPU, layers and the environment, as one text. Hashed by the caller; never shown, stored or logged (Issue #148). */
export const settingsText = (c: { handler?: string; role?: string; architectures?: string[]; layers?: { Arn?: string }[]; env?: Record<string, string> }): string =>
  JSON.stringify([c.handler ?? "", c.role ?? "", (c.architectures?.length ? c.architectures : ["x86_64"]).join(","), layerKey(c.layers), envCanon(c.env)]);

/** The guard before ANY write (Issue #148): the function is still the approved code and runtime, and its settings are the ones that the check recorded (as a hash). Returns the refusal, or undefined to go on.
 * `recorded` is undefined when no check of this session recorded it (the bridge was restarted): then the approval is not trusted either. */
export function guardRefusal(approved: { codeSha: string; runtime: string }, fresh: { codeSha?: string; runtime?: string }, recorded: string | undefined, freshSettings: string): string | undefined {
  if ((fresh.codeSha ?? "").replace(/=+$/, "").slice(0, 12) !== approved.codeSha || fresh.runtime !== approved.runtime) return "The function is not the one that was approved. Nothing was changed.";
  if (recorded === undefined) return "No check of this session recorded the settings of this function. Check again, then approve. Nothing was changed.";
  if (recorded !== freshSettings) return "The function's settings changed since the check. Check again, then approve. Nothing was changed.";
  return undefined;
}

/** The layers of a function as a comparable text: the layer ARNs, in order. */
export const layerKey = (layers: { Arn?: string }[] | undefined): string => (layers ?? []).map((l) => l?.Arn ?? "?").join(",");

/** The result of the check after our own runtime move. `revision` is the one the code write may use. `changedByOther` is false when the only thing that differs is AWS's own bookkeeping. */
export type AfterRuntimeMove = { ok: true; revision: string } | { ok: false; message: string; changedByOther: boolean };

/** What the function must still be after our own runtime move, before the build (Issue #146, G1). AWS itself changes the RevisionId when our update becomes Active, so a different
 * revision alone is NOT a stranger's change. The post-wait revision is taken for the code write only when the update finished (Successful) and everything we can compare still
 * matches what our update set: the runtime, the CPU, the layers, the handler, the role, a hash of the environment and the approved code. Any other difference stops the fix before the build, and nothing more is written. The window that
 * is left (a writer who changes nothing we compare) is as small as --revision-id can make it. */
export function afterRuntimeMove(expect: { runtime: string; codeSha: string; architectures: string[] | undefined; layers: { Arn?: string }[] | undefined; handler?: string; role?: string; envHash?: string },
  now: { revision?: string; runtime?: string; codeSha?: string; architectures?: string[]; layers?: { Arn?: string }[]; status?: string; handler?: string; role?: string; envHash?: string }): AfterRuntimeMove {
  const arch = (a: string[] | undefined): string => (a?.length ? a : ["x86_64"]).join(",");
  const moved = `The runtime was moved to ${expect.runtime}; the library was not changed.`;
  if (now.runtime !== expect.runtime || arch(now.architectures) !== arch(expect.architectures) || layerKey(now.layers) !== layerKey(expect.layers)
    || now.handler !== expect.handler || now.role !== expect.role || now.envHash !== expect.envHash)
    return { ok: false, changedByOther: true, message: `The function was changed by someone else after our runtime move (its runtime, CPU, layers, handler, role or environment are not what we set). ${moved} Check again.` };
  if ((now.codeSha ?? "").replace(/=+$/, "").slice(0, 12) !== expect.codeSha) return { ok: false, changedByOther: true, message: `The code was changed by someone else after our runtime move. ${moved} Check again.` };
  if (now.status !== "Successful") return { ok: false, changedByOther: false, message: `The runtime update did not finish cleanly (AWS says ${now.status ?? "nothing"}). ${moved} Check again.` };
  if (!now.revision) return { ok: false, changedByOther: false, message: `AWS gave no revision after the runtime move. ${moved} Check again.` };
  return { ok: true, revision: now.revision };
}

/** One function to fix: the runtime moves to TARGET_RUNTIME when it is past support; each library with a finding moves to its newest release. */
export interface FixTarget { name: string; codeSha: string; runtime: string; toRuntime?: string; libs: { name: string; installed: string }[]; scanned: boolean }

/** The functions that can be fixed: scanned (so the libraries are known) or at least with a deprecated runtime. */
export function fixTargets(fns: FnScan[]): FixTarget[] {
  return fns.filter((f) => NAME.test(f.name) && needsWork(f)).map((f) => ({ name: f.name, codeSha: f.codeSha, runtime: f.runtime, ...(f.status === "deprecated" ? { toRuntime: TARGET_RUNTIME } : {}),
    libs: f.scanned && isPythonRuntime(f.runtime) ? f.libs.map((l) => ({ name: l.name, installed: l.installed })) : [], scanned: f.scanned }))
    .filter((t) => t.toRuntime || t.libs.length); // a function that only has a finding in a library that is not Python's is looked at by a person: nothing is offered
}
/** The text that the Approve covers: each function (by name and the start of its code hash), what it moves to, and the libraries. A changed set is refused. */
export const fixSetText = (targets: FixTarget[]): string => targets.map((t) => `${t.name}|${t.codeSha}|${t.runtime}>${t.toRuntime ?? "-"}|${t.libs.map((l) => `${l.name}@${l.installed}`).join(",")}`).sort().join("\n");

export function fixWhat(targets: FixTarget[]): string {
  if (!targets.length) return "No function to fix.";
  return `Fix ${plural(targets.length, "function")} of this lab: ${targets.map((t) => `${t.name}${t.toRuntime ? ` (runtime ${t.runtime} to ${t.toRuntime})` : ""}${t.libs.length ? ` (${t.libs.map((l) => l.name).join(", ")} to the newest release, which can be a major change)` : ""}${t.scanned ? "" : " (its libraries could not be scanned: only the runtime moves)"}`).join("; ")}. Fixed commands, one function at a time, on this lab's own functions only.`;
}

export interface FixResult { name: string; status: "waiting" | "working" | "done" | "failed" | "unknown" | "not-started"; note: string }

/** One library of the old code, and what both sources say about the new code. Same states as a container library. */
export interface LibRow { name: string; was: string; now: string; inside: string; trivy: string; osv: string; ids: string[]; state: "fixed" | "gone" | "one-source" | "not-fixed" | "unread" }

/** Compares two PLAIN releases the PEP 440 way: trailing zero segments do not count, so 1.0 equals 1.0.0 (rpm order puts 1.0 below 1.0.0). Callers check isPlainRelease first. */
export const comparePlain = (x: string, y: string): number => {
  const canon = (v: string): string => v.split(".").map((n) => String(Number(n))).join(".").replace(/(\.0)+$/, "");
  return compareVersionRelease(parseEvr(canon(x)), parseEvr(canon(y)));
};

/** A plain PEP 440 release: digits and dots only ("2.8.0"). A pre-release (2.0.0rc1), post-release (1.0.post1), dev or local tag, or an epoch is not: the rpm-style compare orders those wrongly (Issue #141). */
export const isPlainRelease = (v: string): boolean => /^\d{1,15}(\.\d{1,15})*$/.test(v); // up to 15 digits a part: a longer number is not exact in a JS number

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
    return { ...row, now, state: comparePlain(now, comparePlain(l.trivyFixed, l.osvFixed) >= 0 ? l.trivyFixed : l.osvFixed) >= 0 ? "fixed" as const : "not-fixed" as const };
  });
}

/** The runtime row: AWS says the runtime now (source 1), the function says what it runs from the inside (source 2), and the new runtime is not past support. */
export interface RuntimeRow { was: string; now: string; inside: string; to: string; state: "fixed" | "not-fixed" | "unread" }
export function runtimeRow(was: string, to: string, now: string, inside: string): RuntimeRow {
  if (!now || !inside) return { was, now, inside, to, state: "unread" };
  return { was, now, inside, to, state: now === to && runtimeStatus(now) === "supported" && inside === runtimeVersion(to) ? "fixed" : "not-fixed" };
}

/** What was proven for one function. */
export interface FnProof { name: string; oldSha: string; newSha: string; scanned: boolean; invoked: boolean;
  /** True when OSV answered for every library of the new code. Without it a runtime-only fix has no library coverage: "runtime proven, libraries not judged" (Codex, Issue #144). */
  osvOk: boolean; runtime?: RuntimeRow; libs: LibRow[]; left: number; feed: string }
export interface FunctionProof { results: FixResult[]; functions: FnProof[]; startedAt: string; finishedAt: string; approver: string; approval: "HUMAN" | "TEST"; doer: string; reviewer: string }

/** One function is PROVEN fixed only when the new code was scanned and run, the runtime and every library are fixed, and no known vulnerability is still listed (left is 0). A write that went through is not a proof. */
export const fnProven = (f: FnProof): boolean =>
  f.scanned && f.invoked && f.osvOk && f.left === 0 && (!f.runtime || f.runtime.state === "fixed") && f.libs.every((r) => r.state === "fixed") && (f.runtime !== undefined || f.libs.length > 0);

export const functionProofOk = (p: Pick<FunctionProof, "results" | "functions">): boolean =>
  p.results.length > 0 && p.results.every((r) => r.status === "done") && p.functions.length === p.results.length && p.functions.every(fnProven);

/** The word for one function's write on the card: "fixed" only when that function's proof passes; a write that went through but is not proven is "changed" (Codex, Issue #144). */
export function resultWord(r: FixResult, proof: FnProof | undefined): string {
  if (r.status !== "done") return ({ waiting: "waiting", working: "working", failed: "not fixed", unknown: "unclear", "not-started": "not started" } as Record<string, string>)[r.status];
  return proof && fnProven(proof) ? "fixed" : proof ? "changed, not proven" : "changed";
}

const libs = (n: number): string => `${n} ${n === 1 ? "library" : "libraries"}`;
const STATE_TEXT: Record<LibRow["state"], string> = { fixed: "fixed", gone: "not in the new code any more (not proof: it may be renamed)", "one-source": "only one source names a fixed version (not proof)", "not-fixed": "not fixed", unread: "not read" };

export function functionOutcome(p: Pick<FunctionProof, "results" | "functions">): string {
  const made = p.results.filter((r) => r.status === "done").length, proven = p.functions.filter((f) => fnProven(f) && p.results.some((r) => r.name === f.name && r.status === "done")).length;
  const head = `${proven} of ${plural(p.results.length, "function")} proven fixed${made > proven ? ` (${made} changed, ${made - proven} not proven)` : ""}.${p.results.some((r) => r.status === "unknown" || r.status === "not-started") ? " Stopped." : ""}`;
  const parts = p.functions.map((f) => {
    if (!f.scanned) return `${f.name}: the new code could not be scanned. Not proven: check again.`;
    if (!f.invoked) return `${f.name}: the function could not be run to read its own version. Not proven.`;
    const bad: string[] = [];
    if (!f.osvOk) bad.push(`OSV did not answer for every library of the new code, so the libraries are not judged${f.runtime?.state === "fixed" ? " (the runtime is proven)" : ""}`);
    if (f.runtime && f.runtime.state !== "fixed") bad.push(`runtime ${f.runtime.now || "not read"} (it runs ${f.runtime.inside || "not read"}), not proven`);
    const open = f.libs.filter((r) => r.state !== "fixed");
    if (open.length) bad.push(`${open.length} of ${libs(f.libs.length)} not proven (${[...new Set(open.map((r) => STATE_TEXT[r.state]))].join("; ")})`);
    const left = f.left ? ` ${f.left} known ${f.left === 1 ? "vulnerability is" : "vulnerabilities are"} still listed in the new code.` : "";
    if (bad.length) return `${f.name}: ${bad.join("; ")}.${left}`;
    const did = [f.runtime ? `runs ${f.runtime.now}, and the function says so itself` : "", f.libs.length ? `${f.libs.length === 1 ? "the 1 library that had" : `all ${f.libs.length} libraries that had`} a finding ${f.libs.length === 1 ? "is" : "are"} at or above the fixed version in Trivy and in OSV` : ""].filter(Boolean).join("; ");
    return `${f.name}: ${did}.${left}`;
  });
  const failed = p.results.filter((r) => r.status === "failed" || r.status === "unknown" || r.status === "not-started").map((r) => `${r.name}: ${r.note}`);
  return [head, ...parts, ...failed].join(" ");
}
