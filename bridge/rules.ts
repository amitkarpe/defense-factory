// Rule checks (Goal 9): the Operations tab's rule card.
// Prowler runs on this Mac, read-only, against the lab account. The page shows the failed rules in plain words.
// After Approve the bridge runs up to three fixed fixes, only on resources that carry this project's tag,
// one at a time, and then lets Prowler check the same rules again. Prowler's own "fixer" is never used.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { FIX, countRules, fixOffers, fixSetText, fixTargets, groupFails, madeText, mergeCheck, personGroups, readProwler, ruleFixWhat, ruleOutcome, ruleProofOk, ruleRows, ruleSummary, withoutFix,
  type FixId, type FixTarget, type RuleFinding, type RuleFixResult, type RuleProof } from "../app/src/core/rules.ts";
import { nextDue } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { PROFILE, REGION, blockPublic, bucketHasPolicy, bucketTls, bucketVersioning, checkAccount, clean, closeInbound, monitorServer, protectStack } from "./aws.ts";
import { awsEnv } from "./identity.ts";
import * as ledger from "./ledger.ts";
import { plural } from "../app/src/core/plural.ts";
import { LAB } from "./lab.ts";
import type { AutoRun } from "../app/src/core/earned.ts";
import { hooks } from "./autohooks.ts";

const PROWLER = process.env.DF_PROWLER ?? `${homedir()}/.local/bin/prowler`;
/** The findings stay on this Mac, next to the log, outside Git. Only the newest check is kept. */
const DIR = process.env.DF_RULES_DIR ?? join(dirname(ledger.LEDGER_FILE), "rules");
const LAST = join(DIR, "last-check.json");
const FULL_WAIT_MS = Number(process.env.DF_RULES_WAIT_MS ?? 25 * 60_000);
/** A check older than this is not a base for Approve: check again first. */
const FRESH_MS = 60 * 60_000;
const DAYS = 7;
const SHOWN = 60;

export class RuleRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Check { at: string; seconds: number; findings: RuleFinding[] }
interface Job { kind: "check" | "fix"; state: "running" | "done"; note: string; results: RuleFixResult[]; proof?: RuleProof; outcome?: string; ok?: boolean; entryId: string }
const jobs = new Map<string, Job>();
let last: Check | null | undefined;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
const digest = (targets: FixTarget[]) => createHash("sha256").update(fixSetText(targets)).digest("hex");

/** True while a rule check or a rule fix runs. Other work on the lab waits for it, and the other way round. */
export const rulesBusy = () => [...jobs.values()].some((j) => j.state === "running");

function lastCheck(): Check | null {
  if (last === undefined) {
    try { last = JSON.parse(readFileSync(LAST, "utf8")) as Check; } catch { last = null; }
  }
  return last;
}
function keep(check: Check): void {
  last = check;
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LAST, JSON.stringify(check));
}

/**
 * Runs Prowler: the fixed program, the lab profile, this one Region, JSON output into our own folder.
 * `rules`: only these rules (the names come from an earlier check and are letters, digits and underscores). Prowler only reads.
 */
const prowler = async (name: string, rules: string[], waitMs: number): Promise<RuleFinding[]> => noTlsFixOnPolicy(await runProwler(name, rules, waitMs));

/**
 * A bucket that already has a policy gets no HTTPS-only fix: the fix would replace that policy, and S3 cannot put "only if there is none".
 * Such a bucket is listed under "A person looks". A policy that cannot be read counts as a policy (cycle 8, F5).
 */
async function noTlsFixOnPolicy(findings: RuleFinding[]): Promise<RuleFinding[]> {
  const refs = [...new Set(findings.filter((f) => f.fix === "bucket-tls" && f.status === "FAIL").map((f) => f.ref))];
  const taken = new Set<string>();
  for (const ref of refs) { try { if (await bucketHasPolicy(ref)) taken.add(ref); } catch { taken.add(ref); } }
  return taken.size ? withoutFix(findings, "bucket-tls", taken) : findings;
}

function runProwler(name: string, rules: string[], waitMs: number): Promise<RuleFinding[]> {
  const out = join(DIR, name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const only = rules.filter((r) => /^[a-z0-9_]{3,120}$/.test(r));
  if (only.length !== rules.length) return Promise.reject(new Error("A rule name was not valid."));
  // Prowler runs as the bridge role when the lab account has it (Goal 15), else as the lab profile.
  return awsEnv().then((id) => new Promise<RuleFinding[]>((resolve, reject) => {
    execFile(PROWLER, ["aws", ...(id.profile ? ["--profile", PROFILE] : []), "--region", REGION, "--output-formats", "json-ocsf", "--output-directory", out, "--output-filename", "findings",
      "--no-banner", "--ignore-exit-code-3", ...(only.length ? ["--checks", ...only] : [])], { timeout: waitMs, maxBuffer: 64 * 1024 * 1024, env: id.env }, (err, _stdout, stderr) => {
      let findings: RuleFinding[] | null = null;
      try { findings = readProwler(JSON.parse(readFileSync(join(out, "findings.ocsf.json"), "utf8")), LAB.name); } catch { /* no file */ }
      // The raw file holds account numbers and identifiers. What the bridge keeps is the reduced list.
      rmSync(out, { recursive: true, force: true });
      if (findings) return resolve(findings);
      reject(new Error(err ? `Prowler did not finish: ${clean(String(stderr).split("\n").filter(Boolean).pop() ?? err.message)}` : "Prowler wrote no findings."));
    });
  }));
}

/** Everything the rule card shows. Read-only: it reads the last check from this Mac. */
export async function rulesNow() {
  await checkAccount();
  const check = lastCheck();
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  const lastFix = ledger.readAll().find((e) => e.kind === "rule-fix" && e.rules);
  const base = { installed: existsSync(PROWLER), due: nextDue(check?.at, new Date(), DAYS), lastProof: lastFix?.rules, ...(running ? { job: { id: running[0], kind: running[1].kind } } : {}) };
  if (!check) return { ...base, checked: false as const };
  const counts = countRules(check.findings);
  const mine = check.findings.filter((f) => f.ours);
  const rest = groupFails(check.findings.filter((f) => !f.ours));
  return {
    ...base, checked: true as const, at: check.at, seconds: check.seconds, counts, summary: ruleSummary(counts),
    /** Fixes on offer, for this project's resources. */
    offers: fixOffers(check.findings), set: digest(fixTargets(check.findings)),
    /** Failed rules on this project's resources that have no fix here: a person looks. */
    person: personGroups(mine),
    /** The rest of the account: report only. Rule names and counts, no resource names. */
    rest: rest.slice(0, SHOWN).map(({ rule, title, severity, service, count }) => ({ rule, title, severity, service, count })), restRules: rest.length,
    fresh: Date.now() - Date.parse(check.at) < FRESH_MS,
  };
}

export function ruleJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new RuleRefusal(404, "Not found.");
  return { kind: j.kind, state: j.state, note: j.note, results: j.results, proof: j.proof, outcome: j.outcome, ok: j.ok, entryId: j.entryId };
}

async function ready(otherWork: () => string | null): Promise<void> {
  await checkAccount(true);
  const busy = otherWork();
  if (busy) throw new RuleRefusal(409, busy);
  if (rulesBusy()) throw new RuleRefusal(409, "A rule check or a rule fix is already running.");
  if (!existsSync(PROWLER)) throw new RuleRefusal(409, "Prowler is not installed on this Mac. Install it: uv tool install --python 3.12 prowler");
}

/** One click: Prowler checks the whole lab account. It reads; it changes nothing. About five minutes. */
export async function startCheck(who: string, approval: Approval, otherWork: () => string | null) {
  await ready(otherWork);
  const entry = ledger.record({ kind: "rule-check", mode: "LAB", who, approval, what: "Rule check of the lab account with Prowler (read-only)", outcome: "Started" });
  const id = randomUUID();
  const job: Job = { kind: "check", state: "running", note: "Prowler reads the lab account. About five minutes. Nothing is changed.", results: [], entryId: entry.id };
  jobs.set(id, job);
  log(`rule check ${id} started`);
  void (async () => {
    const started = Date.now();
    try {
      const findings = await prowler("full", [], FULL_WAIT_MS);
      keep({ at: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000), findings });
      job.ok = true;
      job.outcome = ruleSummary(countRules(findings));
    } catch (e) { job.outcome = `The rule check stopped: ${clean((e as Error).message)}`; }
    ledger.patch(entry.id, { outcome: job.outcome });
    log(`rule check ${id} finished: ${job.outcome}`);
    job.state = "done";
    if (job.ok) void hooks.checked?.(); // Goal 32: a promoted rule fix may start now
  })();
  return { jobId: id };
}

const RUN: Record<FixId, (ref: string) => Promise<{ status: string; error?: string; removed?: number }>> = {
  "close-inbound": closeInbound, "protect-stack": protectStack, "monitor-server": monitorServer,
  "block-public": blockPublic, "bucket-tls": bucketTls, "bucket-versioning": bucketVersioning,
};
const DONE: Record<FixId, (r: { removed?: number }) => string> = {
  "close-inbound": (r) => (r.removed ? `${plural(r.removed, "inbound rule")} removed.` : "No inbound rule was open any more."),
  "protect-stack": () => "Termination protection is on.", "monitor-server": () => "Detailed monitoring is on.",
  "block-public": () => "Block Public Access is on. AWS shows it as on.", "bucket-tls": () => "The HTTPS-only rule is in. AWS shows it.", "bucket-versioning": () => "Versioning is on. AWS shows it as on.",
};

/**
 * Approve: run the chosen fixes. `set` names the exact fixes the page showed; if the last check offers another set, nothing runs.
 * One fix at a time. A fix that is refused before anything is sent is skipped; a fix with no clear answer stops the run. Then Prowler checks again every rule that failed on this project's resources.
 */
export async function startFix(body: { set?: unknown; fixes?: unknown }, who: string, approval: Approval, otherWork: () => string | null, auto?: AutoRun, still?: () => string | null) {
  await ready(otherWork);
  const check = lastCheck();
  if (!check) throw new RuleRefusal(409, "There is no rule check yet. Check first.");
  if (Date.now() - Date.parse(check.at) >= FRESH_MS) throw new RuleRefusal(409, "The last rule check is more than an hour old. Check again, then approve.");
  const all = fixTargets(check.findings);
  if (typeof body.set !== "string" || body.set !== digest(all)) throw new RuleRefusal(409, "The list of fixes changed. Look again, then approve.");
  const fixes = Array.isArray(body.fixes) ? body.fixes.filter((f): f is FixId => typeof f === "string" && f in FIX) : [];
  const targets = all.filter((t) => fixes.includes(t.fix));
  if (!targets.length) throw new RuleRefusal(400, "No fix was chosen.");
  const what = ruleFixWhat(targets);
  // A start by itself asks once more, with no wait before the line is written (Stop, or another automatic run, may have come during the waits above).
  const stop = still?.();
  if (stop) throw new RuleRefusal(409, stop);
  // The decision is on disk before anything is sent to AWS.
  const entry = ledger.record({ kind: "rule-fix", mode: "LAB", who, approval, what, outcome: "Started", ...(auto ? { auto } : {}) });
  const id = randomUUID();
  const job: Job = { kind: "fix", state: "running", note: "", results: targets.map((t) => ({ fix: t.fix, resource: t.resource, status: "waiting", note: "" })), entryId: entry.id };
  jobs.set(id, job);
  const startedAt = new Date().toISOString();
  log(`rule fix ${id} started: ${what} (${approval})`);
  void (async () => {
    let stopped = false;
    for (const [n, t] of targets.entries()) {
      const set = (status: RuleFixResult["status"], note: string) => { job.results[n] = { ...job.results[n], status, note }; };
      if (stopped) { set("not-started", "Not started, because an earlier fix gave no clear answer."); continue; }
      set("fixing", "");
      let r: { status: string; error?: string; removed?: number };
      try { r = await RUN[t.fix](t.ref); } catch (e) { r = { status: "Unknown", error: (e as Error).message }; }
      log(`rule fix ${id} ${t.fix} ${t.resource}: ${r.status}${r.error ? ` (${r.error})` : ""}`);
      if (r.status === "Success") set("fixed", DONE[t.fix](r));
      // A fix that was refused before anything was sent ("NotSent") does not stop the others: nothing changed there. A fix with no clear answer stops the run.
      else { if (r.status !== "NotSent") stopped = true; set(r.status === "NotSent" ? "failed" : "unknown", r.status === "NotSent" ? `Nothing was changed. ${clean(r.error ?? "")}`.trim() : "We do not know if the change was made. It was not tried again."); }
    }
    // The second look: Prowler checks again every rule that failed on this project's resources. A fix on a security group also answers the findings on its servers.
    job.note = "Prowler checks the same rules again.";
    const rules = [...new Set(check.findings.filter((f) => f.status === "FAIL" && f.ours).map((f) => f.rule))];
    let after: RuleFinding[] = [];
    let problem = "";
    try { after = await prowler("recheck", rules, 10 * 60_000); keep({ ...check, findings: mergeCheck(check.findings, after, rules) }); }
    catch (e) { problem = clean((e as Error).message); }
    const rows = ruleRows(check.findings, problem ? check.findings : after, targets);
    const proof: RuleProof = { results: job.results.map((r) => ({ ...r })), rows, startedAt, finishedAt: new Date().toISOString(), approver: who, approval,
      doer: "Fixed AWS calls of the bridge, each on a resource with this project's tag: remove open inbound rules; termination protection on; detailed monitoring on; for a sample bucket: Block Public Access on, an HTTPS-only rule, versioning on",
      reviewer: problem ? `Prowler did not check again: ${problem}` : `Prowler, read-only, checked ${plural(rules.length, "rule")} again` };
    job.proof = proof;
    job.ok = !problem && ruleProofOk(proof);
    job.outcome = problem ? `${madeText(proof.results)}. The second check did not run: check again.` : ruleOutcome(proof);
    ledger.patch(entry.id, { outcome: job.outcome, rules: proof });
    log(`rule fix ${id} finished: ${job.outcome}`);
    job.state = "done";
    hooks.proved?.("rule-fix");
  })();
  return { jobId: id };
}
