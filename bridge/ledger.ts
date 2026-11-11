// The durable log for lab runs: one JSON line per event, appended, never rewritten.
// It lives outside Git, on the owner's Mac, and survives a restart of the page.

import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import type { LedgerEntry } from "../app/src/core/ledger.ts";
import { sessionForLog } from "./identity.ts";

export const LEDGER_FILE = process.env.DF_LEDGER_FILE ?? `${homedir()}/.local/share/defense-factory/ledger.jsonl`;

type Line = { type: "entry"; entry: LedgerEntry } | { type: "patch"; id: string; patch: Partial<LedgerEntry> };

function write(line: Line): void {
  mkdirSync(dirname(LEDGER_FILE), { recursive: true, mode: 0o700 });
  appendFileSync(LEDGER_FILE, `${JSON.stringify(line)}\n`, { mode: 0o600 });
}

export function record(entry: Omit<LedgerEntry, "id" | "at">): LedgerEntry {
  const at = new Date().toISOString();
  // The name of the AWS session this line's work runs as (Goal 15). AWS's own record can then be found by this name.
  const awsSession = sessionForLog();
  const full: LedgerEntry = { ...entry, at, id: `${at}-${Math.random().toString(36).slice(2, 8)}`, ...(awsSession ? { awsSession } : {}) };
  write({ type: "entry", entry: full });
  return full;
}

/** Adds lines that came from a memory file, as they are (the caller checked them). */
export function append(entries: LedgerEntry[]): void {
  for (const entry of entries) write({ type: "entry", entry });
}

export function patch(id: string, change: Partial<LedgerEntry>): void {
  write({ type: "patch", id, patch: change });
}

/** All entries, newest first. A damaged line is skipped, not fatal. */
export function readAll(): LedgerEntry[] {
  let text = "";
  try { text = readFileSync(LEDGER_FILE, "utf8"); } catch { return []; }
  const byId = new Map<string, LedgerEntry>();
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    try {
      const line = JSON.parse(raw) as Line;
      if (line.type === "entry") byId.set(line.entry.id, line.entry);
      else if (line.type === "patch" && byId.has(line.id)) byId.set(line.id, { ...byId.get(line.id)!, ...line.patch });
    } catch { /* skip */ }
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
}
