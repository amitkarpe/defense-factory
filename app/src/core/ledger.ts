// The log behind the Audit tab: every drop and every decision leaves a line.
// Step 1 keeps it in this browser only. A real, durable ledger comes with the lab steps.

import type { Mode, Plan, TargetResult } from "./run.ts";

export type EntryKind = "drop" | "approved" | "declined";

export interface Proof {
  plan: Plan;
  results: TargetResult[];
  finishedAt: string;
  openItems: string[];
}

export interface LedgerEntry {
  id: string;
  at: string;
  kind: EntryKind;
  mode: Mode;
  who: string;
  what: string;
  outcome: string;
  proof?: Proof;
}

export interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

const KEY = "defense-factory.ledger.v1";
export const OPERATOR = "Ops engineer (you)";

export function readLedger(store: Store): LedgerEntry[] {
  try {
    const raw = store.getItem(KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? (data as LedgerEntry[]) : [];
  } catch { return []; }
}

export function addEntry(store: Store, entry: Omit<LedgerEntry, "id" | "at" | "who"> & { at?: string }): LedgerEntry[] {
  const at = entry.at ?? new Date().toISOString();
  const full: LedgerEntry = { ...entry, at, who: OPERATOR, id: `${at}-${Math.random().toString(36).slice(2, 8)}` };
  const next = [full, ...readLedger(store)].slice(0, 200);
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the page still works */ }
  return next;
}

export function updateEntry(store: Store, id: string, patch: Partial<Pick<LedgerEntry, "outcome" | "proof">>): LedgerEntry[] {
  const next = readLedger(store).map((e) => (e.id === id ? { ...e, ...patch } : e));
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the page still works */ }
  return next;
}

export function clearLedger(store: Store): void {
  try { store.removeItem(KEY); } catch { /* nothing to clear */ }
}

export function summarize(results: TargetResult[]): { fixed: number; total: number; open: string[] } {
  const servers = new Map<string, boolean>();
  const open: string[] = [];
  for (const r of results) {
    const ok = r.status === "fixed";
    servers.set(r.server, (servers.get(r.server) ?? true) && ok);
    if (!ok) open.push(`${r.server}: ${r.pkg}. ${r.note}`);
  }
  return { fixed: [...servers.values()].filter(Boolean).length, total: servers.size, open };
}
