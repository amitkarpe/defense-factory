// Cost and tidy-up (Goal 10): the Operations tab's cost card.
// One click reads the lab account: disks no server uses, snapshots no image uses, stopped servers, unused addresses,
// and resources with no lifecycle tags, with the cost of each in dollars. After Approve the bridge deletes this
// project's own leftovers (a disk or a snapshot with this project's tag), one at a time, and reads AWS back.
// Everything of other work is a list for a person. Nothing of it is changed.

import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { findWaste, monthly, tagGaps, tidyOutcome, tidyProofOk, tidySetText, tidyTargets, usd, wasteLabel, wasteSummary,
  type TidyProof, type TidyResult, type Waste } from "../app/src/core/costs.ts";
import { nextDue } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { checkAccount, clean, costsRaw, deleteLeftoverDisk, deleteLeftoverSnapshot } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { plural } from "../app/src/core/plural.ts";
import { LAB } from "./lab.ts";

/** The last check stays on this Mac, next to the log, outside Git. */
const DIR = process.env.DF_COSTS_DIR ?? join(dirname(ledger.LEDGER_FILE), "costs");
const LAST = join(DIR, "last-check.json");
/** The list for the owner: what other work leaves behind, with the identifiers a person needs to act. On this Mac only. */
const LIST = join(DIR, "list-for-the-owner.txt");
const FRESH_MS = 60 * 60_000;
const DAYS = 7;

export class CostRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Check { at: string; waste: Waste[]; gaps: { kind: string; missing: number; of: number }[] }
interface Job { state: "running" | "done"; results: TidyResult[]; proof?: TidyProof; outcome?: string; ok?: boolean; entryId: string }
const jobs = new Map<string, Job>();
let last: Check | null | undefined;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
const digest = (targets: Waste[]) => createHash("sha256").update(tidySetText(targets)).digest("hex");
/** What the page gets: no identifier. */
const shown = ({ ref: _ref, ...w }: Waste) => w;

/** True while a tidy-up runs. Other work on the lab waits for it, and the other way round. */
export const costsBusy = () => [...jobs.values()].some((j) => j.state === "running");

function lastCheck(): Check | null {
  if (last === undefined) { try { last = JSON.parse(readFileSync(LAST, "utf8")) as Check; } catch { last = null; } }
  return last;
}

/** Reads the lab account now and keeps the result. Read-only. */
async function check(): Promise<Check> {
  const raw = await costsRaw();
  const made: Check = { at: new Date().toISOString(), waste: findWaste(raw, new Date(), LAB.name), gaps: tagGaps(raw) };
  last = made;
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LAST, JSON.stringify(made));
  const others = made.waste.filter((w) => !w.can);
  writeFileSync(LIST, [`Defense Factory, cost check of ${made.at}. Things that look unused and are not this project's to delete.`, "Nothing here was changed. Prices are list prices; a snapshot costs at most the amount shown.", "",
    ...others.map((w) => `${wasteLabel(w.kind)} | ${w.name} | ${w.ref} | ${w.size ? `${w.size} GiB` : ""} | ${w.upTo ? "up to " : ""}${usd(w.monthly)} a month`)].join("\n") + "\n");
  return made;
}

/** Everything the cost card shows. Read-only: it reads the last check from this Mac. */
export async function costsNow() {
  await checkAccount();
  const c = lastCheck();
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  const lastTidy = ledger.readAll().find((e) => e.kind === "tidied" && e.tidy);
  const base = { due: nextDue(c?.at, new Date(), DAYS), lastProof: lastTidy?.tidy, ...(running ? { job: { id: running[0] } } : {}) };
  if (!c) return { ...base, checked: false as const };
  const mine = tidyTargets(c.waste), others = c.waste.filter((w) => !w.can);
  return { ...base, checked: true as const, at: c.at, summary: wasteSummary(c.waste), total: monthly(c.waste), mine: mine.map(shown), mineTotal: monthly(mine), set: digest(mine),
    others: others.map(shown), othersTotal: monthly(others), gaps: c.gaps, fresh: Date.now() - Date.parse(c.at) < FRESH_MS, listFile: LIST.replace(homedir(), "~") };
}

export function costJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new CostRefusal(404, "Not found.");
  return { state: j.state, results: j.results, proof: j.proof, outcome: j.outcome, ok: j.ok, entryId: j.entryId };
}

/** One click: read the lab account again. A few seconds. It changes nothing. */
export async function startCostCheck(who: string, approval: Approval) {
  await checkAccount(true);
  if (costsBusy()) throw new CostRefusal(409, "A tidy-up is running. Wait until it is done.");
  const made = await check();
  ledger.record({ kind: "cost-check", mode: "LAB", who, approval, what: "Cost check of the lab account (read-only)", outcome: wasteSummary(made.waste) });
  log(`cost check: ${wasteSummary(made.waste)}`);
  return costsNow();
}

const DELETE = { disk: deleteLeftoverDisk, snapshot: deleteLeftoverSnapshot };

/**
 * Approve: delete this project's leftovers. `set` names the exact list the page showed; if the last check has another list, nothing runs.
 * One at a time, stop at the first problem. A delete is sent once. Then AWS is read back.
 */
export async function startTidy(body: { set?: unknown }, who: string, approval: Approval, otherWork: () => string | null) {
  await checkAccount(true);
  const busy = otherWork();
  if (busy) throw new CostRefusal(409, busy);
  if (costsBusy()) throw new CostRefusal(409, "A tidy-up is already running.");
  const c = lastCheck();
  if (!c) throw new CostRefusal(409, "There is no cost check yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= FRESH_MS) throw new CostRefusal(409, "The last cost check is more than an hour old. Check again, then approve.");
  const targets = tidyTargets(c.waste);
  if (!targets.length) throw new CostRefusal(400, "There is no leftover of this project to delete.");
  if (typeof body.set !== "string" || body.set !== digest(targets)) throw new CostRefusal(409, "The list of leftovers changed. Look again, then approve.");
  // The decision is on disk before anything is sent to AWS.
  const entry = ledger.record({ kind: "tidied", mode: "LAB", who, approval,
    what: `Tidy-up: delete ${plural(targets.length, "leftover")} of this project (${targets.map((w) => w.name).join(", ")}), ${usd(monthly(targets))} a month`, outcome: "Started" });
  const id = randomUUID();
  const job: Job = { state: "running", results: targets.map((w) => ({ kind: w.kind, name: w.name, size: w.size, monthly: w.monthly, status: "waiting", note: "" })), entryId: entry.id };
  jobs.set(id, job);
  const startedAt = new Date().toISOString();
  log(`tidy-up ${id} started: ${entry.what} (${approval})`);
  void (async () => {
    let stopped = false;
    for (const [n, w] of targets.entries()) {
      const set = (status: TidyResult["status"], note: string) => { job.results[n] = { ...job.results[n], status, note }; };
      if (stopped) { set("not-started", "Not started, because the one before it did not complete."); continue; }
      set("deleting", "");
      let r: { status: string; error?: string };
      try { r = await DELETE[w.kind as "disk" | "snapshot"](w.ref); } catch (e) { r = { status: "Unknown", error: (e as Error).message }; }
      log(`tidy-up ${id} ${w.kind} ${w.name}: ${r.status}${r.error ? ` (${r.error})` : ""}`);
      if (r.status === "Success") set("deleted", "Deleted.");
      else { stopped = true; set(r.status === "NotSent" ? "failed" : "unknown", r.status === "NotSent" ? `Nothing was deleted. ${clean(r.error ?? "")}`.trim() : "We do not know if it was deleted. It was not tried again."); }
    }
    // The read-back: a new look at the lab account. An approved leftover that is still listed was not deleted.
    let left = targets.length, problem = "";
    try { const now = await check(); const there = new Set(now.waste.map((w) => `${w.kind}|${w.ref}`)); left = targets.filter((w) => there.has(`${w.kind}|${w.ref}`)).length; }
    catch (e) { problem = clean((e as Error).message); }
    const proof: TidyProof = { results: job.results.map((r) => ({ ...r })), left, startedAt, finishedAt: new Date().toISOString(), approver: who, approval,
      doer: "Fixed AWS calls of the bridge, each on a resource with this project's tag: delete a disk that no server uses; delete a snapshot that no image uses",
      reviewer: problem ? `AWS was not read back: ${problem}` : "The lab account, read again from AWS after the deletes" };
    job.proof = proof;
    job.ok = !problem && tidyProofOk(proof);
    job.outcome = problem ? `${proof.results.filter((r) => r.status === "deleted").length} of ${plural(proof.results.length, "leftover")} deleted. AWS was not read back: check again.` : tidyOutcome(proof);
    ledger.patch(entry.id, { outcome: job.outcome, tidy: proof });
    log(`tidy-up ${id} finished: ${job.outcome}`);
    job.state = "done";
  })();
  return { jobId: id };
}
