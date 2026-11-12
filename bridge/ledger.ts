// The durable log for lab runs: one JSON line per event, appended, never rewritten.
// It lives outside Git, on the owner's Mac, and survives a restart of the page.

import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import type { LedgerEntry } from "../app/src/core/ledger.ts";
import { beganForLog, sessionForLog } from "./identity.ts";
import { labDataDir } from "../app/src/core/labname.ts";
import { DEFAULT_LAB, LAB } from "./lab.ts";

// Goal 19: the default lab keeps the owner's log; another lab's bridge keeps its own (labs/<name>/ledger.jsonl).
export const LEDGER_FILE = process.env.DF_LEDGER_FILE ?? `${labDataDir(LAB, { default: DEFAULT_LAB }, `${homedir()}/.local/share/defense-factory`)}/ledger.jsonl`;

type Line = { type: "entry"; entry: LedgerEntry } | { type: "patch"; id: string; patch: Partial<LedgerEntry> };

let afterWrite: (() => void) | undefined;
/** Something to do after every line (team memory sends it on). */
export function onWrite(fn: () => void): void { afterWrite = fn; }

function write(line: Line): void {
  mkdirSync(dirname(LEDGER_FILE), { recursive: true, mode: 0o700 });
  appendFileSync(LEDGER_FILE, `${JSON.stringify(line)}\n`, { mode: 0o600 });
  afterWrite?.();
}

export function record(entry: Omit<LedgerEntry, "id" | "at">): LedgerEntry {
  const at = new Date().toISOString();
  // The name of the AWS session this line's work runs as (Goal 15). AWS's own record can then be found by this name.
  // `began` is when the request began: the line itself may be written before or after the work.
  const awsSession = sessionForLog();
  const began = beganForLog();
  const full: LedgerEntry = { ...entry, at, id: `${at}-${Math.random().toString(36).slice(2, 8)}`,
    ...(awsSession ? { awsSession, ...(began ? { began: new Date(began).toISOString() } : {}) } : {}) };
  write({ type: "entry", entry: full });
  return full;
}

/** Adds lines that came from a memory file, as they are (the caller checked them). */
export function append(entries: LedgerEntry[]): void {
  for (const entry of entries) write({ type: "entry", entry });
}

export function patch(id: string, change: Partial<LedgerEntry>): void {
  // The first change of a line marks the end of its work (`ended`). Keeping AWS's own record is not work.
  write({ type: "patch", id, patch: "trail" in change ? change : { ...change, ended: new Date().toISOString() } });
}

/** All entries, newest first. A damaged line is skipped, not fatal. A file that cannot be read gives an empty list. */
export function readAll(): LedgerEntry[] {
  try { return readStrict(); } catch { return []; }
}

/**
 * The same, but a file that exists and cannot be read throws. A log that is not there yet is empty. A caller that must not
 * mistake "could not read" for "nothing set" (the restart window, Goal 33) uses this one.
 */
export function readStrict(): LedgerEntry[] {
  let text = "";
  try { text = readFileSync(LEDGER_FILE, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
  const byId = new Map<string, LedgerEntry>();
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    try {
      const line = JSON.parse(raw) as Line;
      if (line.type === "entry") byId.set(line.entry.id, line.entry);
      else if (line.type === "patch" && byId.has(line.id)) {
        const now = byId.get(line.id)!;
        byId.set(line.id, { ...now, ...line.patch, ...(now.ended ? { ended: now.ended } : {}) }); // the first `ended` stays
      }
    } catch { /* skip */ }
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
}
