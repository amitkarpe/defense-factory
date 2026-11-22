// Proposed restart groups (Goal G, milestone 3, Issue #545). Pure: the Patch-now rows, grouped so a manager can see which servers could
// share one change window. It is a PLAN to look at, not a measurement: no downtime saved is claimed, and nothing is started from it.
// A server is known by where it is (account, region) and its name, never by its name alone, so two accounts never merge into one group.

/** Does the fix take effect only after a restart? "unknown" when nothing says so (Patch Manager lists no restart need per patch). */
export type RestartNeed = "yes" | "no" | "unknown";
export interface ServerRef { account: string; region: string; name: string }
/** One Patch-now row: what it is called on the page, the servers that have it, its restart need, and a deadline when one is recorded. */
export interface PlanRow { id: string; servers: ServerRef[]; restart: RestartNeed; deadline?: string }

export interface RestartGroup {
  account: string;
  region: string;
  restart: RestartNeed;
  /** Server names, sorted. */
  servers: string[];
  /** The ids of the rows behind this group, so every group can be traced to its rows. */
  rows: string[];
  /** The earliest recorded deadline of those rows (ISO), or null when none was recorded. */
  deadline: string | null;
}
export interface RestartPlan { groups: RestartGroup[]; servers: number; rows: number }

const serverKey = (s: ServerRef): string => JSON.stringify([s.account, s.region, s.name]);
const ORDER: Record<RestartNeed, number> = { yes: 0, unknown: 1, no: 2 };
/** One server takes part in many rows: it needs a restart when any row says yes; else not known when any row is not known; else no. */
const merge = (a: RestartNeed, b: RestartNeed): RestartNeed => (ORDER[a] <= ORDER[b] ? a : b);
const day = (v: string | undefined): string | null => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/**
 * Group by (account, region, restart need of the server). A server appears in exactly one group. Order: restart yes first, then unknown, then no;
 * inside, the earliest deadline first (none last), then account, region and the first server name, so the same input gives the same answer.
 */
export function restartGroups(rows: PlanRow[]): RestartPlan {
  const servers = new Map<string, { ref: ServerRef; need: RestartNeed; rows: string[]; deadline: string | null }>();
  for (const row of rows) {
    const deadline = day(row.deadline);
    for (const ref of row.servers) {
      const k = serverKey(ref);
      const s = servers.get(k) ?? { ref, need: row.restart, rows: [], deadline: null };
      s.need = servers.has(k) ? merge(s.need, row.restart) : row.restart;
      if (!s.rows.includes(row.id)) s.rows.push(row.id);
      if (deadline && (!s.deadline || deadline < s.deadline)) s.deadline = deadline;
      servers.set(k, s);
    }
  }
  const groups = new Map<string, RestartGroup>();
  for (const s of servers.values()) {
    const k = JSON.stringify([s.ref.account, s.ref.region, s.need]);
    const g = groups.get(k) ?? { account: s.ref.account, region: s.ref.region, restart: s.need, servers: [], rows: [], deadline: null };
    g.servers.push(s.ref.name);
    for (const r of s.rows) if (!g.rows.includes(r)) g.rows.push(r);
    if (s.deadline && (!g.deadline || s.deadline < g.deadline)) g.deadline = s.deadline;
    groups.set(k, g);
  }
  const out = [...groups.values()].map((g) => ({ ...g, servers: g.servers.sort(), rows: g.rows.sort() }));
  out.sort((a, b) =>
    ORDER[a.restart] - ORDER[b.restart] || (a.deadline ?? "￿").localeCompare(b.deadline ?? "￿") ||
    a.account.localeCompare(b.account) || a.region.localeCompare(b.region) || a.servers[0].localeCompare(b.servers[0]));
  return { groups: out, servers: servers.size, rows: new Set(rows.filter((r) => r.servers.length).map((r) => r.id)).size };
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** The one line the page shows: counts of servers and proposed groups. No savings are claimed. */
export const planLine = (p: RestartPlan): string => `${count(p.servers, "server")}, ${count(p.groups.length, "proposed restart group")}`;
export const PLAN_NOTE = "A plan to look at, not measured downtime saved. A restart need that is not known is shown as unknown. Nothing starts from this list; a fix keeps its own Approve.";
export const NEED_WORDS: Record<RestartNeed, string> = { yes: "Restart needed", no: "No restart needed", unknown: "Restart not known" };
