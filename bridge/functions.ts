// Lambda functions (Goal 13): the Operations tab's Functions card.
// One click lists the functions of THIS LAB (defense-factory-<lab>-fn-*), reads each one's runtime, downloads its code and scans the libraries inside with Trivy
// (a throwaway container, the same pinned image as the container images) and asks OSV, a second source, about each library. Nothing is written to AWS by a check.
// Another function of the account is counted and never touched. The tags of a function are read first: a name that this lab uses without this project's tags is "another function".
// One Approve fixes the listed functions: the runtime moves to a supported one, and a library with a finding moves to its newest release (a new zip of the same code).
// The proof reads AWS again, runs the function to hear its own versions, scans the new code again and asks OSV again.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LIB_NAME, NAME, TARGET_RUNTIME, fixSetText, fixTargets, fixWhat, functionOutcome, functionProofOk, functionSummary, isPythonRuntime, lambdaWriteArgs, libRows, pipArgs, pipTarget, readFunction, revisionRefusal, runtimeRow, afterRuntimeMove, envCanon, guardRefusal, settingsText, type FixResult, type FixTarget, type FnProof,
  type FnScan, type FunctionProof, type OsvAnswer, type TrivyFs } from "../app/src/core/functions.ts";
import { nextDue } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { aws, checkAccount, clean } from "./aws.ts";
import { CACHE, TRIVY_IMAGE, trivyDb } from "./containers.ts";
import * as ledger from "./ledger.ts";
import { LAB } from "./lab.ts";

const DIR = process.env.DF_FUNCTIONS_DIR ?? join(dirname(ledger.LEDGER_FILE), "functions");
const LAST = join(DIR, "last-check.json");
const DOCKER = process.env.DF_DOCKER ?? "docker";
const DAYS = 7;
const FRESH_MS = 60 * 60_000;
export const PREFIX = `defense-factory-${LAB.name}-fn-`;
const setDigest = (targets: FixTarget[]): string => createHash("sha256").update(fixSetText(targets)).digest("hex");

export class FunctionRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Check { at: string; functions: FnScan[]; otherFunctions: number }
interface Job { state: "running" | "done"; error?: string; kind?: "check" | "fix"; results?: FixResult[]; proof?: FunctionProof; outcome?: string; ok?: boolean; entryId?: string }
const jobs = new Map<string, Job>();
let last: Check | null | undefined;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
export const functionsBusy = () => [...jobs.values()].some((j) => j.state === "running");

function lastCheck(): Check | null {
  if (last === undefined) { try { last = JSON.parse(readFileSync(LAST, "utf8")) as Check; } catch { last = null; } }
  return last;
}

/** Runs a command and gives its output. Never uses a shell. */
function run(cmd: string, args: string[], opts: { cwd?: string; timeout?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd: opts.cwd, timeout: opts.timeout ?? 5 * 60_000, maxBuffer: 256 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(clean(String(stderr).split("\n").filter(Boolean).slice(-2).join(" ") || err.message)));
      resolve(String(stdout));
    });
  });
}

/** True when the function carries this project's tag and this lab's Lab tag. Read on the function itself, not on a list. */
async function isOurs(arn: string): Promise<boolean> {
  const t = await aws<{ Tags?: Record<string, string> }>(["lambda", "list-tags", "--resource", arn]);
  return t?.Tags?.project === "defense-factory" && t.Tags.Lab === LAB.name;
}

interface Config { Runtime?: string; CodeSha256?: string; LastModified?: string; PackageType?: string; FunctionArn?: string; LastUpdateStatus?: string; RevisionId?: string; Architectures?: string[]; Layers?: unknown[]; Handler?: string; Role?: string; Environment?: { Variables?: Record<string, string> } }
/** A hash of the environment values: they are compared, never stored, shown or logged. */
const envHash = (c: Config): string => createHash("sha256").update(envCanon(c.Environment?.Variables)).digest("hex");
/** A hash of the handler, role, CPU, layers and environment. Kept in memory only (never in the check file, the page or a log): Approve compares it with a fresh read (Issue #148). */
const settingsHash = (c: Config): string => createHash("sha256").update(settingsText({ handler: c.Handler, role: c.Role, architectures: c.Architectures, layers: c.Layers as { Arn?: string }[] | undefined, env: c.Environment?.Variables })).digest("hex");
const settingsAtCheck = new Map<string, string>();
const readFn = (name: string) => aws<{ Configuration: Config; Code?: { Location?: string } }>(["lambda", "get-function", "--function-name", name]);

/** Downloads the code of a function and unpacks it into `into`. The link is short-lived and never leaves this function. */
async function fetchCode(location: string, into: string): Promise<void> {
  const res = await fetch(location, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error("The code could not be downloaded.");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 60 * 1024 * 1024) throw new Error("The code is too big to scan here.");
  mkdirSync(into, { recursive: true });
  const zip = `${into}.zip`;
  writeFileSync(zip, buf);
  try { await run("unzip", ["-q", "-o", zip, "-d", into]); } finally { rmSync(zip, { force: true }); }
}

/** Trivy rootfs on a folder of code (fs mode skips installed Python packages; rootfs reads their metadata), in a throwaway container. Read-only. A database older than 7 days is no source. */
async function trivyFs(dir: string): Promise<{ report: TrivyFs; db: string }> {
  mkdirSync(CACHE, { recursive: true });
  const name = `df-trivy-${randomUUID().slice(0, 8)}`;
  let out: string;
  try {
    out = await run(DOCKER, ["run", "--rm", "--name", name, "-v", `${CACHE}:/cache`, "-v", `${dir}:/src:ro`, TRIVY_IMAGE, "rootfs", "--scanners", "vuln", "--list-all-pkgs", "--format", "json", "--quiet", "--cache-dir", "/cache", "/src"]);
  } catch (e) { execFile(DOCKER, ["rm", "-f", name], () => undefined); throw e; }
  const db = trivyDb();
  if (db.problem) throw new Error(db.problem);
  try { return { report: JSON.parse(out) as TrivyFs, db: db.updated ?? "" }; } catch { throw new Error("The scan did not give an answer that could be read."); }
}

/** The second source: OSV, for one library and version. Undefined when it does not answer. */
async function osv(name: string, version: string): Promise<OsvAnswer | null> {
  try {
    const res = await fetch("https://api.osv.dev/v1/query", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ package: { name, ecosystem: "PyPI" }, version }), signal: AbortSignal.timeout(20_000) });
    return res.ok ? await res.json() as OsvAnswer : null;
  } catch { return null; }
}

/** Reads one function of this lab and scans it. */
async function scanOne(name: string): Promise<{ scan: FnScan; db: string; settings: string }> {
  const f = await readFn(name), c = f.Configuration, settings = settingsHash(c);
  const base = { name, runtime: c.Runtime ?? "", codeSha: c.CodeSha256 ?? "", lastModified: c.LastModified ?? "", layers: c.Layers?.length ?? 0 };
  const failed = (error: string): FnScan => ({ ...readFunction(base, null, {}), error });
  if (c.PackageType !== "Zip" || !c.Runtime || !f.Code?.Location) return { scan: failed("This function is not a zip function with a runtime."), db: "", settings };
  const work = mkdtempSync(join(mkdirSyncDir(), "scan-"));
  try {
    const dir = join(work, "code");
    await fetchCode(f.Code.Location, dir);
    const { report, db } = await trivyFs(dir);
    const installed = Object.entries(readInstalled(report)).slice(0, 40);
    const answers: Record<string, OsvAnswer | null> = {};
    for (const [n, v] of installed) answers[n] = await osv(n, v);
    return { scan: readFunction(base, report, answers), db, settings };
  } catch (e) { return { scan: failed(clean((e as Error).message)), db: "", settings }; }
  finally { rmSync(work, { recursive: true, force: true }); }
}
const mkdirSyncDir = (): string => { const d = join(DIR, "work"); mkdirSync(d, { recursive: true }); return d; };
const readInstalled = (r: TrivyFs): Record<string, string> => Object.fromEntries((r.Results ?? []).flatMap((x) => (x.Packages ?? []).filter((p) => p.Name && p.Version).map((p) => [p.Name!, p.Version!] as const)));

/** Reads this lab's functions and scans them. Read-only. */
async function check(): Promise<Check> {
  await checkAccount(true);
  const all = (await aws<{ n: string; a: string }[]>(["lambda", "list-functions", "--query", "Functions[].{n:FunctionName,a:FunctionArn}"])) ?? [];
  const mine: string[] = [];
  for (const f of all.filter((x) => x.n.startsWith(PREFIX) && NAME.test(x.n))) if (await isOurs(f.a)) mine.push(f.n);
  const functions: FnScan[] = [], recorded = new Map<string, string>();
  for (const n of mine.sort()) { const { scan, settings } = await scanOne(n); recorded.set(n, settings); log(`function check ${n}: ${scan.scanned ? `${scan.runtime}, ${scan.libs.length} libraries with findings` : `not scanned (${scan.error})`}`); functions.push(scan); }
  const made: Check = { at: new Date().toISOString(), functions, otherFunctions: all.length - mine.length };
  last = made;
  settingsAtCheck.clear(); for (const [k, v] of recorded) settingsAtCheck.set(k, v);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LAST, JSON.stringify(made));
  return made;
}

/** Everything the card shows. Read-only: it reads the last check from this Mac. */
export async function functionsNow() {
  await checkAccount();
  const c = lastCheck();
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  const base = { prefix: PREFIX, due: nextDue(c?.at, new Date(), DAYS), ...(running ? { job: { id: running[0] } } : {}) };
  if (!c) return { ...base, checked: false as const };
  const offers = fixTargets(c.functions);
  const proof = ledger.readAll().reverse().find((e) => e.kind === "function-fix" && e.functions)?.functions;
  return { ...base, checked: true as const, at: c.at, summary: functionSummary(c.functions, c.otherFunctions), functions: c.functions, otherFunctions: c.otherFunctions, target: TARGET_RUNTIME,
    offers, set: setDigest(offers), fresh: Date.now() - Date.parse(c.at) < FRESH_MS, ...(proof ? { proof } : {}) };
}

export function functionJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new FunctionRefusal(404, "Not found.");
  return { state: j.state, error: j.error, kind: j.kind, results: j.results, proof: j.proof, outcome: j.outcome, ok: j.ok, entryId: j.entryId };
}

export async function startFunctionCheck(who: string, approval: Approval) {
  await checkAccount(true);
  if (functionsBusy()) throw new FunctionRefusal(409, "A check is already running.");
  const id = randomUUID(), job: Job = { state: "running", kind: "check" };
  jobs.set(id, job);
  void (async () => {
    try {
      const made = await check();
      ledger.record({ kind: "function-check", mode: "LAB", who, approval, what: "Function check of this lab's own functions (read-only)", outcome: functionSummary(made.functions, made.otherFunctions) });
      log(`function check: ${functionSummary(made.functions, made.otherFunctions)}`);
    } catch (e) { job.error = clean((e as Error).message); log(`function check failed: ${job.error}`); }
    job.state = "done";
  })();
  return { jobId: id };
}

// ---------- the fix (one Approve) ----------

const wait = (name: string) => aws<null>(["lambda", "wait", "function-updated-v2", "--function-name", name], 5 * 60_000);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A new zip of the same code with the named libraries at their newest release. pip is told the Python of the runtime the function will have and its CPU (x86-64 or arm64), and to use ready-made wheels only (nothing is built or run). */
async function newZip(oldLocation: string, libs: string[], target: { python: string; platform: string }, work: string, say: (n: string) => void): Promise<string> {
  const tree = join(work, "tree");
  await fetchCode(oldLocation, tree);
  for (const l of libs) {
    if (!LIB_NAME.test(l)) throw new Error("A library name is not one that this fix accepts.");
    const own = new RegExp(`^${esc(l.replace(/[-.]/g, "_"))}(-[^/]*\\.dist-info)?$`, "i");
    for (const e of readdirSync(tree)) if (own.test(e)) rmSync(join(tree, e), { recursive: true, force: true });
  }
  say(`Getting the newest release of ${libs.join(", ")}.`);
  await run("python3", pipArgs(target, tree, libs));
  const zip = join(work, "new.zip");
  await run("zip", ["-qr", zip, "."], { cwd: tree });
  return zip;
}

interface Inside { python: string; libs: Record<string, string> }
/** The function runs and says its own versions. The sample functions answer {"python": "3.13.1", "<library>": "<version>"}. */
async function listen(name: string, work: string): Promise<Inside | undefined> {
  const out = join(work, "invoke.json");
  try {
    const r = await aws<{ StatusCode?: number; FunctionError?: string }>(["lambda", "invoke", "--function-name", name, out], 90_000);
    if (r?.StatusCode !== 200 || r.FunctionError) return undefined;
    const body = JSON.parse(readFileSync(out, "utf8")) as Record<string, unknown>;
    const { python, ...rest } = body;
    if (typeof python !== "string") return undefined;
    return { python: python.split(".").slice(0, 2).join("."), libs: Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === "string")) as Record<string, string> };
  } catch { return undefined; }
}

/** `f0` is the read that the guard just made: its revision id goes to every write, so a deploy by someone else in between is refused by AWS and never overwritten (Issue #144, F5). */
async function fixOne(t: FixTarget, before: FnScan, say: (n: string) => void, f0: { Configuration: Config; Code?: { Location?: string } }): Promise<{ proof: FnProof }> {
  const work = mkdtempSync(join(mkdirSyncDir(), "fix-"));
  let started = false, wrote = false;
  try {
    // Nothing is sent before these are known (F3, F4): the Python and the CPU for pip, and that this is a Python function.
    const target = t.libs.length ? pipTarget(t.toRuntime ?? f0.Configuration.Runtime ?? "", f0.Configuration.Architectures) : undefined;
    if (t.libs.length && (!isPythonRuntime(f0.Configuration.Runtime ?? "") || !target)) throw Object.assign(new Error("The runtime or the CPU of this function is not one that the library fix can build for. Nothing was changed."), { changeStarted: false });
    let revision = f0.Configuration.RevisionId, location = f0.Code?.Location;
    if (!revision) throw Object.assign(new Error("AWS gave no revision for this function. Nothing was changed."), { changeStarted: false });
    if (t.toRuntime) {
      say(`Moving the runtime to ${t.toRuntime}.`);
      started = true;
      await aws<unknown>(lambdaWriteArgs("runtime", t.name, t.toRuntime, revision));
      wrote = true;
      await wait(t.name);
      if (t.libs.length) {
        // AWS itself changes the RevisionId when our update becomes Active (validator, Issue #146), so a different revision alone proves nothing.
        // The function is read again and the new revision is taken only when the runtime, the CPU, the layers and the approved code are what our update set.
        const g = await readFn(t.name);
        const r = afterRuntimeMove({ runtime: t.toRuntime, codeSha: t.codeSha, architectures: f0.Configuration.Architectures, layers: f0.Configuration.Layers as { Arn?: string }[] | undefined,
            handler: f0.Configuration.Handler, role: f0.Configuration.Role, envHash: envHash(f0.Configuration) },
          { revision: g.Configuration.RevisionId, runtime: g.Configuration.Runtime, codeSha: g.Configuration.CodeSha256, architectures: g.Configuration.Architectures, layers: g.Configuration.Layers as { Arn?: string }[] | undefined, status: g.Configuration.LastUpdateStatus,
            handler: g.Configuration.Handler, role: g.Configuration.Role, envHash: envHash(g.Configuration) });
        if (!r.ok) throw Object.assign(new Error(r.message), { changeStarted: true, known: true });
        revision = r.revision; location = g.Code?.Location;
      }
    }
    if (t.libs.length) {
      if (!location) throw new Error("The code could not be read.");
      const zip = await newZip(location, t.libs.map((l) => l.name), target!, work, say);
      say("Putting the new code in.");
      started = true;
      await aws<unknown>(lambdaWriteArgs("code", t.name, zip, revision));
      wrote = true;
      await wait(t.name);
    }
  } catch (e) {
    const msg = clean((e as Error).message), cs = (e as { changeStarted?: boolean }).changeStarted;
    const refused = cs === undefined ? revisionRefusal(msg, wrote) : undefined;
    if (refused) throw Object.assign(new Error(refused.message), { changeStarted: refused.changeStarted });
    throw Object.assign(new Error(msg), { changeStarted: cs ?? started, ...((e as { known?: boolean }).known ? { known: true } : {}) });
  }
  finally { rmSync(work, { recursive: true, force: true }); }
  // The read-back: AWS says the runtime and the code now; the function says its own versions; Trivy and OSV look at the new code.
  say("Reading it back, running it, and scanning the new code.");
  const w2 = mkdtempSync(join(mkdirSyncDir(), "proof-"));
  try {
    const g = await readFn(t.name), c = g.Configuration;
    if (t.libs.length && c.CodeSha256?.replace(/=+$/, "").slice(0, 12) === before.codeSha) throw Object.assign(new Error("AWS still lists the old code after the change."), { changeStarted: true });
    const inside = await listen(t.name, w2);
    let after: FnScan = { ...readFunction({ name: t.name, runtime: c.Runtime ?? "", codeSha: c.CodeSha256 ?? "", lastModified: c.LastModified ?? "" }, null, {}), error: "The new code could not be scanned." };
    let db = "";
    try {
      if (!g.Code?.Location) throw new Error("no code");
      const dir = join(w2, "code");
      await fetchCode(g.Code.Location, dir);
      const s = await trivyFs(dir); db = s.db;
      const answers: Record<string, OsvAnswer | null> = {};
      for (const [n, v] of Object.entries(readInstalled(s.report)).slice(0, 40)) answers[n] = await osv(n, v);
      after = readFunction({ name: t.name, runtime: c.Runtime ?? "", codeSha: c.CodeSha256 ?? "", lastModified: c.LastModified ?? "" }, s.report, answers);
    } catch { /* the proof says the new code could not be scanned */ }
    const proof: FnProof = { name: t.name, oldSha: before.codeSha, newSha: after.codeSha, scanned: after.scanned, invoked: !!inside, osvOk: after.osvOk,
      ...(t.toRuntime ? { runtime: runtimeRow(t.runtime, t.toRuntime, c.Runtime ?? "", inside?.python ?? "") } : {}),
      libs: libRows(before, after, inside?.libs), left: after.libs.reduce((n, l) => n + l.count, 0),
      feed: `Trivy database updated ${db || "(date not read)"}. OSV asked now` };
    return { proof };
  } finally { rmSync(w2, { recursive: true, force: true }); }
}

/** One Approve: fix the listed functions of this lab, one at a time, then read AWS back, run each function, scan the new code and ask OSV again. */
export async function startFunctionFix(body: { set?: unknown }, who: string, approval: Approval) {
  await checkAccount(true);
  if (functionsBusy()) throw new FunctionRefusal(409, "A check or a fix is already running.");
  const c = lastCheck();
  if (!c) throw new FunctionRefusal(409, "There is no check of this lab's functions yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= FRESH_MS) throw new FunctionRefusal(409, "The last function check is more than an hour old. Check again, then approve.");
  const targets = fixTargets(c.functions);
  if (typeof body.set !== "string" || body.set !== setDigest(targets)) throw new FunctionRefusal(409, "The list of functions changed. Look again, then approve.");
  if (!targets.length) throw new FunctionRefusal(400, "No function to fix.");
  const what = fixWhat(targets);
  // The decision is on disk before anything is sent to AWS.
  const entry = ledger.record({ kind: "function-fix", mode: "LAB", who, approval, what, outcome: "Started" });
  const id = randomUUID();
  const results: FixResult[] = targets.map((t) => ({ name: t.name, status: "waiting", note: "" }));
  const job: Job = { state: "running", kind: "fix", results, entryId: entry.id };
  jobs.set(id, job);
  const startedAt = new Date().toISOString();
  log(`function fix ${id} started: ${what} (${approval})`);
  void (async () => {
    const functions: FnProof[] = [];
    let stopped = false;
    for (const [n, t] of targets.entries()) {
      const set = (status: FixResult["status"], note: string) => { results[n] = { ...results[n], status, note }; };
      if (stopped) { set("not-started", "Not started, because an earlier function gave no clear answer."); continue; }
      set("working", "");
      try {
        // Guard, read from AWS now: the function is ours, and it is still the code and runtime that were approved.
        const f = await readFn(t.name);
        if (!f.Configuration.FunctionArn || !(await isOurs(f.Configuration.FunctionArn))) throw Object.assign(new Error("This is not a function of this lab. Nothing was changed."), { changeStarted: false });
        const refusal = guardRefusal({ codeSha: t.codeSha, runtime: t.runtime }, { codeSha: f.Configuration.CodeSha256, runtime: f.Configuration.Runtime }, settingsAtCheck.get(t.name), settingsHash(f.Configuration));
        if (refusal) throw Object.assign(new Error(refusal), { changeStarted: false }); // before any write
        const before = c.functions.find((x) => x.name === t.name)!;
        const { proof } = await fixOne(t, before, (note) => set("working", note), f);
        functions.push(proof);
        set("done", "Changed and read back. See the proof for what was proven.");
        log(`function fix ${id} ${t.name}: written`);
      } catch (e) {
        const started = (e as { changeStarted?: boolean }).changeStarted !== false;
        const note = clean((e as Error).message);
        log(`function fix ${id} ${t.name}: ${note}`);
        if (started && (e as { known?: boolean }).known) set("failed", note); // the state is known: the runtime moved, the library did not
        else if (started) { stopped = true; set("unknown", `${note} We do not know how far the change went. It was not tried again.`); } else set("failed", note);
      }
    }
    const proof: FunctionProof = { results: results.map((r) => ({ ...r })), functions, startedAt, finishedAt: new Date().toISOString(), approver: who, approval,
      doer: "Fixed AWS Lambda commands of the bridge on this Mac, on this lab's own functions only: move the runtime, and put in a new zip of the same code with the newest release of the library",
      reviewer: `AWS read back, the function run to say its own versions, Trivy (pinned by digest) on the new code, and OSV as the second source` };
    job.proof = proof;
    job.ok = functionProofOk(proof);
    job.outcome = functionOutcome(proof);
    ledger.patch(entry.id, { outcome: job.outcome, functions: proof });
    log(`function fix ${id} finished: ${job.outcome}`);
    try { await check(); } catch (e) { log(`function check after the fix failed: ${clean((e as Error).message)}`); }
    job.state = "done";
  })();
  return { jobId: id };
}
