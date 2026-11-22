// Routine patching (Goal 6): what AWS Patch Manager says about each lab server, and the proof of one install.
// Pure logic. The bridge reads AWS and sends the one AWS document; this file only reads and counts.

import type { Approval } from "./ledger.ts";
import { plural } from "./plural.ts";
import { isSampleProof } from "./sample.ts";

/** What Patch Manager knows about one server after its last scan or install. */
export interface PatchState {
  server: string;
  /** "Scan" or "Install": what ran last. Absent when the server was never scanned. */
  operation?: "Scan" | "Install";
  /** When that ended. */
  at?: string;
  /** Approved patches that are not installed. */
  missing: number;
  /** Of the missing ones: how many are security patches. */
  security: number;
  /** Approved patches that are installed. */
  installed: number;
  /** Installed, but the server must restart before they take effect. */
  restartPending: number;
  failed: number;
}

/** One missing patch, as the page shows it. */
export interface MissingPatch { name: string; version: string; severity: string; security: boolean; cves: string[]; servers: string[];
  /** Does the patch take effect only after a restart? Patch Manager does not say; absent means not known. */
  restart?: boolean }

/** The row of `describe-instance-patch-states` that the bridge passes in. */
export interface RawPatchState {
  Operation?: string; OperationEndTime?: string; MissingCount?: number; InstalledCount?: number; InstalledPendingRebootCount?: number;
  FailedCount?: number; SecurityNonCompliantCount?: number; CriticalNonCompliantCount?: number; SnapshotId?: string;
}
/** One row of `describe-instance-patches`. */
export interface RawPatch { Title?: string; KBId?: string; Classification?: string; Severity?: string; State?: string; CVEIds?: string }

const count = (n: unknown) => (typeof n === "number" && n > 0 ? Math.floor(n) : 0);

export function readPatchState(server: string, raw: RawPatchState | undefined): PatchState {
  if (!raw) return { server, missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 };
  const missing = count(raw.MissingCount);
  return {
    server, operation: raw.Operation === "Install" ? "Install" : raw.Operation === "Scan" ? "Scan" : undefined, at: raw.OperationEndTime,
    missing, security: Math.min(missing + count(raw.FailedCount), count(raw.SecurityNonCompliantCount) + count(raw.CriticalNonCompliantCount)),
    installed: count(raw.InstalledCount), restartPending: count(raw.InstalledPendingRebootCount), failed: count(raw.FailedCount),
  };
}

/** "acl.x86_64:0:2.4.0-1.amzn2023.0.1" gives name "acl" and version "2.4.0-1.amzn2023.0.1". */
export function readPatchTitle(title: string): { name: string; version: string } {
  const m = /^(.+?)\.(?:x86_64|aarch64|noarch|i686):(?:\d+:)?(.+)$/.exec(title.trim());
  return m ? { name: m[1], version: m[2] } : { name: title.trim().slice(0, 120), version: "" };
}

/** One list for all servers: each patch once, with the servers that miss it. Security patches first, then by name. */
export function mergeMissing(perServer: Map<string, RawPatch[]>): MissingPatch[] {
  const byKey = new Map<string, MissingPatch>();
  for (const [server, rows] of perServer) {
    for (const row of rows) {
      if (!row.Title || (row.State !== "Missing" && row.State !== "Failed")) continue;
      const { name, version } = readPatchTitle(row.Title);
      const key = `${name}|${version}`;
      const have = byKey.get(key) ?? { name, version, severity: row.Severity ?? "", security: row.Classification === "Security",
        cves: (row.CVEIds ?? "").split(",").map((c) => c.trim()).filter((c) => /^CVE-\d{4}-\d{4,}$/.test(c)), servers: [] };
      if (!have.servers.includes(server)) have.servers.push(server);
      byKey.set(key, have);
    }
  }
  return [...byKey.values()].map((p) => ({ ...p, servers: p.servers.sort() }))
    .sort((a, b) => Number(b.security) - Number(a.security) || a.name.localeCompare(b.name));
}

/** A short text that names the exact shown set. Approve covers this set and nothing else. */
export function patchSetText(missing: MissingPatch[]): string {
  return missing.map((p) => `${p.name}|${p.version}|${p.servers.join(",")}`).sort().join("\n");
}

export type PatchStatus = "waiting" | "installing" | "installed" | "failed" | "unknown" | "not-started";
export interface PatchResult { server: string; status: PatchStatus; note: string }

/** The proof of one approved install: the state before, the state after (read back from AWS), and who approved. */
export interface PatchProof {
  before: PatchState[];
  after: PatchState[];
  results: PatchResult[];
  /** True when the servers were allowed to restart. */
  restart: boolean;
  /** How many patches the approved set had. */
  patches: number;
  startedAt: string;
  finishedAt: string;
  approver: string;
  approval: Approval;
  doer: string;
  reviewer: string;
}


/** One line for a list of servers: "2 servers miss 98 patches (98 security)". */
export function patchSummary(states: PatchState[]): string {
  const scanned = states.filter((s) => s.operation);
  if (!scanned.length) return "Not scanned yet.";
  const missing = Math.max(...scanned.map((s) => s.missing));
  const behind = scanned.filter((s) => s.missing > 0).length;
  const pending = scanned.filter((s) => s.restartPending > 0).length;
  const failed = scanned.filter((s) => s.failed > 0).length;
  const parts: string[] = [];
  if (behind) parts.push(`${plural(behind, "server")} ${behind === 1 ? "misses" : "miss"} up to ${plural(missing, "patch")}`);
  else parts.push(`${plural(scanned.length, "server")} ${scanned.length === 1 ? "has" : "have"} every approved patch`);
  if (pending) parts.push(`${plural(pending, "server")} ${pending === 1 ? "waits" : "wait"} for a restart`);
  if (failed) parts.push(`${plural(failed, "server")} with a failed patch`);
  return `${parts.join("; ")}.`;
}

/** How far the AWS clock and this Mac's clock may differ when the end of a read-back is compared with the start and end of a run. */
const SKEW_MS = 60_000;

/**
 * Does this state belong to THIS install? Patch Manager's last state of the server must be an Install that ended between the start of the run and its end
 * (a Scan, an older Install, a state from the future or no state at all is not a read-back of this run).
 */
export function readBackOf(s: PatchState | undefined, run: { startedAt: string; finishedAt: string }): boolean {
  if (!s || s.operation !== "Install" || !s.at) return false;
  const at = Date.parse(s.at);
  return at >= Date.parse(run.startedAt) && at <= Date.parse(run.finishedAt) + SKEW_MS; // a date that does not parse gives false
}

/** The servers that this run installed, but whose read-back is not a read-back of this run. */
export const unreadServers = (proof: Pick<PatchProof, "results" | "after" | "startedAt" | "finishedAt">): string[] =>
  proof.results.filter((r) => r.status === "installed" && !readBackOf(proof.after.find((s) => s.server === r.server), proof)).map((r) => r.server);

/** The outcome line of an install, for the Audit tab. "Read back" is said only when Patch Manager's state of every server is this run's. */
export function patchOutcome(proof: Pick<PatchProof, "results" | "after" | "startedAt" | "finishedAt"> & { doer?: string }): string {
  const done = proof.results.filter((r) => r.status === "installed").length;
  const total = proof.results.length;
  const pending = proof.after.filter((s) => s.restartPending > 0).map((s) => s.server);
  const left = proof.after.filter((s) => s.missing > 0 || s.failed > 0).map((s) => s.server);
  const unread = unreadServers(proof);
  const head = done !== total ? `Stopped. ${done} of ${plural(total, "server")} patched`
    : unread.length ? `Installed on ${plural(total, "server")}, but Patch Manager's read-back is missing or old on ${unread.join(", ")}`
    : `Installed and read back on ${plural(total, "server")}`;
  const parts = [head + (isSampleProof(proof) ? " (sample)" : "")];
  if (left.length) parts.push(`still missing patches: ${left.join(", ")}`);
  if (pending.length) parts.push(`restart pending: ${pending.join(", ")}`);
  return `${parts.join("; ")}.`;
}

/** The weekly rhythm: an install is due 7 days after the last one, or now when there was none. */
export function nextDue(lastInstallAt: string | undefined, now = new Date(), days = 7): { at: string; overdue: boolean } {
  if (!lastInstallAt || Number.isNaN(Date.parse(lastInstallAt))) return { at: now.toISOString(), overdue: true };
  const due = new Date(Date.parse(lastInstallAt) + days * 24 * 3600 * 1000);
  return { at: due.toISOString(), overdue: due.getTime() <= now.getTime() };
}

export const PATCH_DOCUMENT = "AWS-RunPatchBaseline";
/** The only parameters the bridge may send with the AWS patch document. */
export function patchParameters(operation: "Scan" | "Install", snapshot: string, restart: boolean): Record<string, string[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(snapshot)) throw new Error("The snapshot id is not valid.");
  return { Operation: [operation], SnapshotId: [snapshot], RebootOption: [operation === "Install" && restart ? "RebootIfNeeded" : "NoReboot"] };
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** A schedule for people, in Singapore time: "every Monday at 10:00 SGT". Anything else is shown as it is. */
export function showSchedule(expression: string): string {
  const rate = /^rate\((\d+) (day|days|hour|hours)\)$/.exec(expression);
  if (rate) return `every ${rate[1] === "1" ? rate[2].replace(/s$/, "") : `${rate[1]} ${rate[2]}`}`;
  const cron = /^cron\((\d{1,2}) (\d{1,2}) \? \* (SUN|MON|TUE|WED|THU|FRI|SAT) \*\)$/.exec(expression);
  if (!cron) return expression;
  const total = Number(cron[2]) + 8; // UTC to Singapore time
  const day = (["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].indexOf(cron[3]) + (total >= 24 ? 1 : 0)) % 7;
  return `every ${DAYS[day]} at ${String(total % 24).padStart(2, "0")}:${cron[1].padStart(2, "0")} SGT`;
}
