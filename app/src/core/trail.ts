// AWS's own record of an action (Goal 15): CloudTrail event history, the free 90 days that every account has.
// The bridge only reads it; no trail is created. Pure: no network, no file system.

import type { LedgerEntry } from "./ledger.ts";
import { plural } from "./plural.ts";

/** One event, as `aws cloudtrail lookup-events` gives it. `CloudTrailEvent` is the full record, as JSON text. */
export interface RawEvent { EventName?: string; EventTime?: string | number; EventSource?: string; ReadOnly?: string; Username?: string; CloudTrailEvent?: string }

/** One change that AWS recorded. Names only: no account number and no resource identifier. */
export interface TrailEvent { at: string; name: string; service: string; detail: string; failed?: string }

/**
 * "found": AWS has events for this action. "not-yet": none so far, and the action is young (the history is a few minutes behind).
 * "none": none, and it is not young any more. "no-name": the action did not run as the bridge role, so it has no session name.
 */
export interface Trail {
  state: "found" | "not-yet" | "none" | "no-name";
  role?: string; session?: string; from?: string; to?: string;
  /** The calls that changed something, oldest first. */
  writes: TrailEvent[];
  /** How many read-only calls AWS recorded in the same time. */
  reads: number;
  note: string;
  readAt: string;
  /** True when the time of the action is over and the record was kept in the log. */
  final?: boolean;
}

const safe = (text: unknown): string => String(text ?? "").replace(/arn:aws[^\s"']*/g, "").replace(/\b\d{12}\b/g, "")
  .replace(/\b(i|ami|snap|sg|subnet|vpc|lt|vol|eni)-[0-9a-f]{8,17}\b/g, "").replace(/[^A-Za-z0-9 _.:/-]/g, "").trim().slice(0, 80);

/** What an event was about, when it can be said with a name: the Systems Manager document, or the stack. */
function detailOf(event: { requestParameters?: Record<string, unknown> | null }): string {
  const p = event.requestParameters ?? {};
  if (typeof p.documentName === "string") return safe(p.documentName);
  if (typeof p.stackName === "string") return safe(p.stackName.includes("/") ? p.stackName.split("/")[1] : p.stackName);
  return "";
}

/**
 * Systems Manager documents of this project that only read a server (lab/servers.yaml: "Changes nothing").
 * AWS marks every SendCommand as a write; a send of one of these counts as a read-only call (validation #64/4).
 */
/** The check documents of any lab stack (Goal 19: defense-factory-lab-<name>-check-packages), and the names before Goal 19. */
export const CHECK_DOCUMENT = /^defense-factory(?:-lab-[a-z][a-z0-9]{1,11})?-(?:check-packages|scan-now|scan-oss|listeners|libraries|shield-read)$/;

/**
 * Log lines of a check that changes nothing. A patch scan sends AWS-RunPatchBaseline with Operation=Scan, and AWS hides
 * the parameters of a send, so for these lines every send counts as a read-only call (validation #64/4).
 */
export const CHECK_KINDS = new Set<LedgerEntry["kind"]>(["patch-scan", "rule-check", "cost-check", "container-check", "function-check"]);

/**
 * The health check after a fix (lab/servers.yaml: "Changes nothing"). A send of it is a read-only call too (validation #75/4).
 * The name is defense-factory-health, or defense-factory-lab-<name>-health for a named lab (Goal 19).
 */
export const HEALTH_DOCUMENT = /^defense-factory(?:-lab-[a-z][a-z0-9]{1,11})?-health$/;

/**
 * The events of one session of the bridge role: the changes in full, the reads as a count.
 * `check`: the line is a check (CHECK_KINDS). A send that AWS refused stays in the list, so its failure shows.
 */
export function readEvents(raw: RawEvent[], role: string, sessionName: string, check = false): { writes: TrailEvent[]; reads: number } {
  const writes: TrailEvent[] = [];
  let reads = 0;
  for (const r of raw) {
    let full: { eventTime?: string; eventName?: string; eventSource?: string; readOnly?: boolean; errorCode?: string; userIdentity?: { type?: string; arn?: string }; requestParameters?: Record<string, unknown> | null };
    try { full = JSON.parse(r.CloudTrailEvent ?? "") as typeof full; } catch { continue; }
    if (full.userIdentity?.type !== "AssumedRole" || !String(full.userIdentity.arn ?? "").endsWith(`:assumed-role/${role}/${sessionName}`)) continue;
    if (full.eventName === "SendCommand" && !full.errorCode && HEALTH_DOCUMENT.test(String(full.requestParameters?.documentName ?? ""))) { reads += 1; continue; }
    if (full.readOnly !== false) { reads += 1; continue; }
    if (full.eventName === "SendCommand" && !full.errorCode && (check || CHECK_DOCUMENT.test(String(full.requestParameters?.documentName ?? "")))) { reads += 1; continue; }
    writes.push({ at: String(full.eventTime ?? ""), name: safe(full.eventName), service: safe(String(full.eventSource ?? "").replace(/\.amazonaws\.com$/, "")),
      detail: detailOf(full), ...(full.errorCode ? { failed: safe(full.errorCode) } : {}) });
  }
  return { writes: writes.sort((a, b) => a.at.localeCompare(b.at)), reads };
}

/**
 * The time to look at for one log line: from the start of its request to the end of its work.
 * The line may be written before the work (an approval) or after it (a check), so both ends come from the log:
 * `began`, and the latest of the line's own time, its first change (`ended`) and the end time in its proof.
 * `final` is true when the work ended more than 15 minutes ago: AWS's history has caught up by then.
 */
export function trailWindow(entry: LedgerEntry, now = new Date()): { from: Date; to: Date; final: boolean } {
  const at = Date.parse(entry.at);
  const began = entry.began ? Date.parse(entry.began) : at - 30_000;
  const proofEnd = [entry.proof?.finishedAt, entry.patch?.finishedAt, entry.image?.finishedAt, entry.rules?.finishedAt, entry.tidy?.finishedAt, entry.containers?.finishedAt, entry.functions?.finishedAt]
    .map((t) => (t ? Date.parse(t) : NaN)).filter((t) => !Number.isNaN(t));
  const end = Math.max(at, entry.ended ? Date.parse(entry.ended) : at, ...proofEnd);
  // A fix asks the scanner to look again right after its proof is written: a few seconds more for a line with a proof.
  const slack = proofEnd.length ? 5000 : 1000;
  return { from: new Date(began - 2000), to: new Date(Math.min(now.getTime(), end + slack)), final: now.getTime() - end > 15 * 60_000 };
}


/** One sentence for the page. `young` is true while AWS's history may still be catching up (the work ended less than 15 minutes ago). */
export function trailSummary(t: Pick<Trail, "state" | "writes" | "reads" | "session" | "role">, young = false): string {
  if (t.state === "no-name") return "This action ran as the lab user, not as the bridge role. AWS's record cannot be tied to it by a session name.";
  if (t.state === "not-yet") return "AWS has no event for this action yet. Its event history is a few minutes behind. Look again in five minutes.";
  if (t.state === "none") return `AWS recorded no call by the session ${t.session} in this time.`;
  const failed = t.writes.filter((w) => w.failed).length;
  return `AWS recorded ${plural(t.writes.length, "change")} and ${plural(t.reads, "read-only call")} by the role ${t.role}, session ${t.session}.${failed ? ` ${plural(failed, "change")} failed.` : ""}${young ? " AWS shows its record after up to 15 minutes. Read again later." : ""}`;
}
