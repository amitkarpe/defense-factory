// One consolidated change window, counted against the ungrouped plan (Goal K, milestone 1, Issue #567). Pure, no node: module (the page bundles it).
// It COUNTS from the Patch-now rows. It measures no downtime and claims no minutes saved; nothing starts from it, and a fix keeps its own Approve.
// Baseline (version 1): one change for each (row, server) pair, as the Approve rules work today. A window is one change for each server.
import { restartGroups, type PlanRow, type RestartNeed } from "./restartgroups.ts";

export const WINDOW_RULE_VERSION = 1;

/** What one plan needs. `restarts` is "yes"; `possible` is "not known" (Patch Manager lists no restart need per patch), so a count is "at most". */
export interface PlanCount { changes: number; restarts: number; possible: number }
export interface WindowCompare {
  servers: number;
  /** Each Patch-now row is its own change on each server that has it. */
  ungrouped: PlanCount;
  /** One change for each server; one restart for a server that any row says needs one. */
  window: PlanCount;
}

const key = (s: { account: string; region: string; name: string }): string => JSON.stringify([s.account, s.region, s.name]);
const add = (c: PlanCount, need: RestartNeed): void => {
  c.changes++;
  if (need === "yes") c.restarts++;
  else if (need === "unknown") c.possible++;
};

export function compareWindow(rows: PlanRow[]): WindowCompare {
  const ungrouped: PlanCount = { changes: 0, restarts: 0, possible: 0 };
  const seen = new Set<string>();
  for (const row of rows)
    for (const s of row.servers) {
      const k = JSON.stringify([row.id, key(s)]);
      if (seen.has(k)) continue;
      seen.add(k);
      add(ungrouped, row.restart);
    }
  // The server's own need is the strongest of its rows (the same merge as the proposed restart groups), so the two views never disagree.
  const window: PlanCount = { changes: 0, restarts: 0, possible: 0 };
  const plan = restartGroups(rows);
  for (const g of plan.groups) for (let i = 0; i < g.servers.length; i++) add(window, g.restart);
  return { servers: plan.servers, ungrouped, window };
}

const n = (v: number, one: string, many = `${one}s`): string => `${v} ${v === 1 ? one : many}`;
const part = (c: PlanCount): string => `${n(c.changes, "change")}, ${n(c.restarts, "restart")}${c.possible ? ` (${c.possible} more possible)` : ""}`;

/** The one line the page shows. */
export const compareLine = (c: WindowCompare): string => `Ungrouped: ${part(c.ungrouped)}. One window: ${part(c.window)}.`;
export const WINDOW_NOTE =
  "Counted from the rows on this page, not measured. It says nothing about minutes of downtime. A restart need that is not known is shown as \"possible\", so a count is at most. Nothing starts from this list; a fix keeps its own Approve.";
