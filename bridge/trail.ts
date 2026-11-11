// AWS's own record of an action (Goal 15). Read-only: CloudTrail event history, looked up by the session name of the bridge role.
// No trail is created, and nothing is changed in AWS.

import * as ledger from "./ledger.ts";
import { aws } from "./aws.ts";
import { ROLE } from "./identity.ts";
import { CHECK_KINDS, readEvents, trailSummary, trailWindow, type RawEvent, type Trail } from "../app/src/core/trail.ts";

export class TrailRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

export async function trailFor(entryId: string): Promise<Trail> {
  const entry = ledger.readAll().find((e) => e.id === entryId);
  if (!entry || entry.mode !== "LAB") throw new TrailRefusal(404, "This line is not in the lab log.");
  if (entry.imported) throw new TrailRefusal(400, "This line came from another Mac. AWS's record of it is not in this account's reach from here.");
  if (entry.trail?.final) return entry.trail;
  const now = new Date();
  if (!entry.awsSession) {
    const t: Trail = { state: "no-name", writes: [], reads: 0, note: "", readAt: now.toISOString() };
    return { ...t, note: trailSummary(t) };
  }
  const w = trailWindow(entry, now);
  const data = await aws<{ Events?: RawEvent[] }>(["cloudtrail", "lookup-events", "--lookup-attributes", `AttributeKey=Username,AttributeValue=${entry.awsSession}`,
    "--start-time", w.from.toISOString(), "--end-time", w.to.toISOString(), "--max-items", "800"], 120_000);
  const { writes, reads } = readEvents(data?.Events ?? [], ROLE, entry.awsSession, CHECK_KINDS.has(entry.kind));
  const young = now.getTime() - Date.parse(entry.at) < 15 * 60_000;
  const t: Trail = { state: writes.length || reads ? "found" : young ? "not-yet" : "none", role: ROLE, session: entry.awsSession,
    from: w.from.toISOString(), to: w.to.toISOString(), writes: writes.slice(0, 80), reads, note: "", readAt: now.toISOString() };
  t.note = trailSummary(t, !w.final);
  // When the time of the action is over, the record is kept in the log: AWS keeps its history for 90 days only.
  if (w.final && t.state === "found") { t.final = true; ledger.patch(entry.id, { trail: t }); }
  return t;
}
