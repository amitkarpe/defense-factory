// Team memory (Goal 31, Issue #168): the memory lines that answer "was this handled before?" are kept in one shared table
// in the lab account, so every lab (every worker) sees what another one handled. Pure: no network, no file system.
// The table only carries lines. What a line means is still decided by memory.ts, and a live finding still wins.

import type { LedgerEntry } from "./ledger.ts";
import { scrub } from "./reader.ts";
import { EXPORT_FORMAT, readImport, type MemoryFile } from "./transfer.ts";

/** The lines that change an answer of the memory: notices (and what they answered), fixes, and "hosted" / "not ours" confirmations. */
export const TEAM_KINDS: ReadonlySet<string> = new Set(["drop", "approved", "hosted", "not-ours"]);
const isJson = (text: string): boolean => { try { JSON.parse(text); return true; } catch { return false; } };
/** One table item holds at most 400 KB, and the CLI takes the item as an argument: a longer line stays on this Mac and is counted. */
export const MAX_LINE_CHARS = 60_000;

/** One item of the table: the line as text, with the lab that wrote it. */
export interface TeamItem { id: string; at: string; lab: string; line: string }

/**
 * The lines to put in the table now: lab lines made on this Mac (not imported ones), of the kinds above, that the table does not hold in this form yet.
 * `sent` maps a line's id to the text last sent: a line that a patch changed is sent again.
 * The table is shared, so the text is scrubbed first (account numbers, resource identifiers: the same filter as for the page and the log).
 * A line that is too long, or that is not valid JSON after the scrub, stays on this Mac and is counted.
 */
export function toSend(entries: LedgerEntry[], lab: string, sent: ReadonlyMap<string, string>): { items: TeamItem[]; tooBig: number } {
  const items: TeamItem[] = [];
  let tooBig = 0;
  for (const e of entries) {
    if (e.mode !== "LAB" || e.imported || !TEAM_KINDS.has(e.kind)) continue;
    const line = scrub(JSON.stringify(e));
    if (sent.get(e.id) === line) continue;
    if (line.length > MAX_LINE_CHARS || !isJson(line)) { tooBig += 1; continue; }
    items.push({ id: e.id, at: e.at, lab, line });
  }
  return { items, tooBig };
}

/** The items of the table as a memory file, for the same checks as any import. An item that is not JSON, or is not a memory kind, is left out and counted. */
export function toFile(items: TeamItem[], now = new Date()): { file: MemoryFile; unreadable: number } {
  const entries: LedgerEntry[] = [];
  let unreadable = 0;
  for (const it of items) {
    try {
      const e = JSON.parse(it.line) as LedgerEntry;
      // The table is shared: a line of another kind (a promotion, say) is never taken in, and the line's own id must be the item's key
      // (an item cannot stand in for another line, such as one made on this Mac).
      if (TEAM_KINDS.has(e?.kind) && e.id === it.id) entries.push(e); else unreadable += 1;
    } catch { unreadable += 1; }
  }
  return { file: { format: EXPORT_FORMAT, version: 1, exportedAt: now.toISOString(), entries }, unreadable };
}

/** The items from `dynamodb scan` output (`{Items: [{id: {S}, ...}]}`). An item that lacks a field is left out. */
export function readScan(out: unknown): TeamItem[] {
  const list = (out && typeof out === "object" && Array.isArray((out as { Items?: unknown }).Items)) ? (out as { Items: Record<string, { S?: string }>[] }).Items : [];
  const items: TeamItem[] = [];
  for (const raw of list) {
    const [id, at, lab, line] = [raw?.id?.S, raw?.at?.S, raw?.lab?.S, raw?.line?.S];
    if (typeof id === "string" && typeof at === "string" && typeof lab === "string" && typeof line === "string") items.push({ id, at, lab, line });
  }
  return items;
}

/** The item in the form `dynamodb put-item --item` takes. */
export const toDynamo = (it: TeamItem) => ({ id: { S: it.id }, at: { S: it.at }, lab: { S: it.lab }, line: { S: it.line } });

/** The same value with its keys in one order, as text: two copies of a line compare equal when they say the same. */
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v) ?? "null";
const withoutMark = (e: LedgerEntry): string => canon({ ...e, imported: undefined });

/** `readImport` takes at most 5,000 lines in one file: the table is read in batches of this size. */
export const PULL_BATCH = 1000;

/**
 * What to write to the local log after a scan of the table: lines this log does not have, and lines it took in before that another lab changed since
 * (a proof or a rollback came later). A line made on this Mac is never touched. `problems` holds what the import check said about a whole batch.
 */
export function pullPlan(items: TeamItem[], local: LedgerEntry[], now = new Date()): { add: LedgerEntry[]; unreadable: number; refused: number; problems: string[] } {
  const own = new Set(local.filter((e) => !e.imported).map((e) => e.id));
  const taken = new Map(local.filter((e) => e.imported).map((e) => [e.id, e]));
  const fresh = items.filter((it) => !own.has(it.id));
  const add: LedgerEntry[] = [];
  const problems: string[] = [];
  const skip = new Set(own); // the ids that this log made, and the ids taken in so far: a line with one of them is not taken in twice
  let unreadable = 0, refused = 0;
  for (let i = 0; i < fresh.length; i += PULL_BATCH) {
    const { file, unreadable: u } = toFile(fresh.slice(i, i + PULL_BATCH), now);
    unreadable += u;
    const read = readImport(file, skip, now); // the id checked here is the line's own, after the check of its shape
    if (read.problem) { problems.push(read.problem); continue; }
    refused += read.refused;
    for (const e of read.add) { skip.add(e.id); const had = taken.get(e.id); if (!had || withoutMark(had) !== withoutMark(e)) add.push(e); }
  }
  return { add, unreadable, refused, problems };
}
