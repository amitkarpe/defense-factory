// Routine patching (Goal 6): the Operations tab's weekly patching card.
// Reads Patch Manager, starts a scan on request, and after Approve installs the shown set:
// one server at a time, stop at the first problem, then read the state back from AWS.

import { createHash, randomUUID } from "node:crypto";
import { mergeMissing, nextDue, patchOutcome, patchSetText, patchSummary, readPatchState, PATCH_DOCUMENT,
  type MissingPatch, type PatchProof, type PatchResult, type PatchState } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { readIntel } from "./intel.ts";
import { leftOut, ratingRank, riskFirst } from "../app/src/core/risk.ts";
import { REGION, checkAccount, clean, instances, missingPatches, patchSchedule, patchStates, runPatchBaseline, type Instance } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { plural } from "../app/src/core/plural.ts";
import { cleanInstall, type AutoRun } from "../app/src/core/earned.ts";
import { hooks } from "./autohooks.ts";

const SCAN_WAIT_MS = Number(process.env.DF_PATCH_SCAN_WAIT_MS ?? 10 * 60_000);
const INSTALL_WAIT_MS = Number(process.env.DF_PATCH_INSTALL_WAIT_MS ?? 40 * 60_000);
/** A scan older than this is not a base for Approve: scan again first. */
const FRESH_MS = 60 * 60_000;
const SHOWN = 300;

export class PatchRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Job { kind: "scan" | "install"; state: "running" | "done"; results: PatchResult[]; proof?: PatchProof; entryId: string }
const jobs = new Map<string, Job>();
/** The snapshot of the last scan from this bridge: the install uses the same one, so every server gets the same approved list. */
let lastScan: { snapshot: string; at: number } | null = null;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
const digest = (missing: MissingPatch[]) => createHash("sha256").update(patchSetText(missing)).digest("hex");

/** True while a scan or an install runs. A fix from the Security tab waits for it, and the other way round. */
export const patchingBusy = () => [...jobs.values()].some((j) => j.state === "running");

/**
 * Reads the state until Patch Manager shows the new result for every named server. A server reports its
 * state a few seconds after its command ends, so one read right after the command can still be the old one.
 * Measured in the lab: the counts came first, the list of patches some seconds later.
 */
async function readAfter(list: Instance[], names: string[], operation: "Scan" | "Install", since: number): Promise<{ servers: PatchState[]; missing: MissingPatch[] } | null> {
  let last: { servers: PatchState[]; missing: MissingPatch[] } | null = null;
  for (let tries = 0; tries < 24; tries++) {
    try { last = await read(list); } catch { /* ask again */ }
    // The list of patches arrives a little after the counts. Both must be there, and they must agree.
    const listed = (name: string) => last?.missing.filter((p) => p.servers.includes(name)).length ?? -1;
    const fresh = (name: string) => { const s = last?.servers.find((x) => x.server === name);
      return !!s && s.operation === operation && !!s.at && Date.parse(s.at) >= since - (operation === "Install" ? 0 : 60_000) && listed(name) === s.missing + s.failed; };
    if (last && names.every(fresh)) return last;
    await new Promise((r) => setTimeout(r, 5000));
  }
  return last;
}

async function read(list: Instance[]): Promise<{ servers: PatchState[]; missing: MissingPatch[] }> {
  const [states, perServer] = await Promise.all([patchStates(list), missingPatches(list)]);
  return { servers: list.map((i) => readPatchState(i.name, states.get(i.name))), missing: mergeMissing(perServer) };
}

/** Everything the weekly patching card shows. Read-only. */
export async function patchingNow() {
  await checkAccount();
  const list = await instances();
  const [{ servers, missing }, schedule] = await Promise.all([read(list), patchSchedule()]);
  const lines = ledger.readAll();
  const lastInstall = lines.find((e) => e.kind === "patched" && e.patch);
  const scanTimes = [lines.find((e) => e.kind === "patch-scan")?.at, schedule?.lastRun, ...servers.filter((s) => s.operation === "Scan").map((s) => s.at)]
    .filter((t): t is string => !!t && !Number.isNaN(Date.parse(t))).sort();
  // Goal G M1: exploit intel for the CVE numbers (a separate list: MissingPatch feeds the patch-set digest and stays as it was).
  // Goal R (#605): it is read for EVERY missing patch first, so the cut to SHOWN keeps what attackers are known to use.
  const all = await readIntel(missing.flatMap((m) => m.cves));
  const ordered = riskFirst(missing, (m) => m.cves, all.intel, (m) => ratingRank(m.severity));
  const shown = ordered.slice(0, SHOWN);
  const left = ordered.length > shown.length ? leftOut(ordered.slice(SHOWN), (m) => m.cves, all.intel) : undefined;
  // One read answers at most 3000 numbers for EPSS: past that, the shown patches get their own read, so a shown row keeps its score.
  const onPage = new Set(shown.flatMap((m) => m.cves.map((c) => c.toUpperCase())));
  const { intel, sources: intelSources } = all.tooMany.length ? await readIntel([...onPage]) : { ...all, intel: all.intel.filter((i) => onPage.has(i.cve)) };
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  return {
    servers, missing: shown, ...(left ? { left } : {}), intel, intelSources, scope: { account: "lab", region: REGION }, patches: missing.length, set: digest(missing), summary: patchSummary(servers),
    schedule, lastScanAt: scanTimes.at(-1), lastInstallAt: lastInstall?.patch?.finishedAt, lastProof: lastInstall?.patch,
    due: nextDue(lastInstall?.patch?.finishedAt),
    ...(running ? { job: { id: running[0], kind: running[1].kind } } : {}),
  };
}

export function patchJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new PatchRefusal(404, "Not found.");
  return { kind: j.kind, state: j.state, results: j.results, proof: j.proof, entryId: j.entryId };
}

async function ready(otherWork: () => string | null): Promise<Instance[]> {
  await checkAccount(true);
  const busy = otherWork();
  if (busy) throw new PatchRefusal(409, busy);
  if (patchingBusy()) throw new PatchRefusal(409, "A scan or an install is already running.");
  const list = await instances();
  if (!list.length) throw new PatchRefusal(409, "No lab server is running.");
  return list;
}

/** A scan reports which approved patches are missing. It changes nothing on the servers. */
export async function startScan(who: string, approval: Approval, otherWork: () => string | null) {
  const list = await ready(otherWork);
  const snapshot = randomUUID();
  const since = Date.now();
  const entry = ledger.record({ kind: "patch-scan", mode: "LAB", who, approval, what: `Patch scan on ${plural(list.length, "server")}: ${list.map((i) => i.name).join(", ")}`, outcome: "Started" });
  const id = randomUUID();
  const job: Job = { kind: "scan", state: "running", results: list.map((i) => ({ server: i.name, status: "installing", note: "Scanning" })), entryId: entry.id };
  jobs.set(id, job);
  log(`patch scan ${id} started on ${list.map((i) => i.name).join(", ")}`);
  void (async () => {
    try {
      // A scan only reads, so the servers are scanned at the same time.
      await Promise.all(list.map(async (i, n) => {
        const r = await runPatchBaseline(i.id, "Scan", snapshot, false, SCAN_WAIT_MS, `defense-factory patch scan ${id.slice(0, 8)}`);
        job.results[n] = { server: i.name, status: r.status === "Success" ? "installed" : r.status === "Unknown" ? "unknown" : "failed",
          note: r.status === "Success" ? "Scanned" : r.error ?? "The scan did not complete." };
        log(`patch scan ${id} ${i.name}: ${r.status}${r.error ? ` (${r.error})` : ""}`);
      }));
      const ok = job.results.every((r) => r.status === "installed");
      if (ok) lastScan = { snapshot, at: Date.now() };
      // The job is done only when Patch Manager shows the new scan of every server: the page reads the state right after.
      const servers = (await readAfter(list, job.results.filter((r) => r.status === "installed").map((r) => r.server), "Scan", since))?.servers ?? [];
      ledger.patch(entry.id, { outcome: ok ? patchSummary(servers) : `The scan did not complete on ${job.results.filter((r) => r.status !== "installed").map((r) => r.server).join(", ")}.` });
    } catch (e) {
      ledger.patch(entry.id, { outcome: `The scan stopped: ${clean((e as Error).message)}` });
    } finally { job.state = "done"; }
    if (job.results.every((r) => r.status === "installed")) void hooks.scanned?.(); // Goal 32: a promoted weekly patch may start now
  })();
  return { jobId: id };
}

/**
 * Approve: install the shown set. `set` names the exact list the page showed; if the lab has another list now, nothing runs.
 * One server at a time. The next server starts only when the one before is done. Stop at the first problem.
 */
export async function startInstall(body: { set?: unknown; restart?: unknown }, who: string, approval: Approval, otherWork: () => string | null, auto?: AutoRun, still?: () => string | null) {
  const list = await ready(otherWork);
  const { servers: before, missing } = await read(list);
  if (before.some((s) => !s.operation)) throw new PatchRefusal(409, "A server was not scanned yet. Scan first.");
  if (!missing.length) throw new PatchRefusal(400, "No approved patch is missing. Nothing to install.");
  if (typeof body.set !== "string" || body.set !== digest(missing)) throw new PatchRefusal(409, "The list of patches changed. Scan again, then approve.");
  const restart = body.restart === true;
  // The install uses the scan's own snapshot: the exact patch list the approver saw. No fresh scan, no install (Codex P1 on PR 50).
  if (!lastScan || Date.now() - lastScan.at >= FRESH_MS) throw new PatchRefusal(409, "The scan is too old, or the bridge was restarted. Scan again, then approve.");
  const snapshot = lastScan.snapshot;
  const targets = list.filter((i) => before.some((s) => s.server === i.name && (s.missing > 0 || s.failed > 0)));

  // A start by itself asks once more, with no wait before the line is written: Stop, or another automatic run, may have come during the waits above.
  const stop = still?.();
  if (stop) throw new PatchRefusal(409, stop);
  // The decision is on disk before anything is sent to a server.
  const entry = ledger.record({ kind: "patched", mode: "LAB", who, approval,
    what: `Weekly patching: ${plural(missing.length, "patch")} on ${plural(targets.length, "server")} (${targets.map((i) => i.name).join(", ")}), ${restart ? "with a restart" : "no restart"}`, outcome: "Started", ...(auto ? { auto } : {}) });
  const id = randomUUID();
  const job: Job = { kind: "install", state: "running", results: targets.map((i) => ({ server: i.name, status: "waiting", note: "" })), entryId: entry.id };
  jobs.set(id, job);
  const startedAt = new Date().toISOString();
  log(`patch install ${id} started: ${entry.what} (${approval})`);
  void (async () => {
    let stopped = false;
    try {
      for (const [n, i] of targets.entries()) {
        if (stopped) { job.results[n] = { server: i.name, status: "not-started", note: "Not started, because the server before it did not complete." }; continue; }
        job.results[n] = { server: i.name, status: "installing", note: "" };
        const r = await runPatchBaseline(i.id, "Install", snapshot, restart, INSTALL_WAIT_MS, `defense-factory patch install ${id.slice(0, 8)}`);
        log(`patch install ${id} ${i.name}: ${r.status}${r.error ? ` (${r.error})` : ""}`);
        if (r.status === "Success") job.results[n] = { server: i.name, status: "installed", note: "Patch Manager reports the install as done." };
        else {
          stopped = true;
          job.results[n] = r.status === "Unknown"
            ? { server: i.name, status: "unknown", note: "We do not know if the install ran. It was not tried again." }
            : { server: i.name, status: "failed", note: `The install did not complete. It was not tried again. ${r.error ?? ""}`.trim() };
        }
      }
    } catch (e) {
      for (const r of job.results) if (r.status === "installing" || r.status === "waiting") { r.status = r.status === "installing" ? "unknown" : "not-started"; r.note = clean((e as Error).message); }
    }
    // The read-back: what Patch Manager holds for each server now. An install reports its state at the end, so wait for it briefly.
    const after = (await readAfter(list, job.results.filter((r) => r.status === "installed").map((r) => r.server), "Install", Date.parse(startedAt)))?.servers ?? before;
    const proof: PatchProof = { before, after, results: job.results.map((r) => ({ ...r })), restart, patches: missing.length, startedAt, finishedAt: new Date().toISOString(),
      approver: who, approval, doer: `AWS Systems Manager, AWS document ${PATCH_DOCUMENT} (install, ${restart ? "restart if needed" : "no restart"}, one snapshot for all servers)`,
      reviewer: "Patch state read back from AWS Patch Manager" };
    job.proof = proof;
    ledger.patch(entry.id, { outcome: patchOutcome(proof), patch: proof });
    log(`patch install ${id} finished: ${patchOutcome(proof)}`);
    job.state = "done";
    hooks.proved?.("weekly-patch");
    // Goal 32: a promoted monthly image may start now, but only after an install with no problem on every server, read back by Patch Manager (a partial, unread or unknown run starts nothing).
    if (cleanInstall(proof)) void hooks.installed?.();
  })();
  return { jobId: id };
}
