import { plural } from "./plural.ts";

// Batches (Goal 17): a fix runs on the first server alone, then on two servers at a time.
// After each batch every server of the batch gets a health check. The next batch starts only when all are healthy.

/** Servers in one batch after the first one. */
export const BATCH_SIZE = 2;

/** The first server alone, so that a bad fix reaches one server only. Then `size` at a time. */
export function batchesOf<T>(servers: T[], size = BATCH_SIZE): T[][] {
  if (!servers.length) return [];
  const out: T[][] = [[servers[0]]];
  for (let i = 1; i < servers.length; i += size) out.push(servers.slice(i, i + size));
  return out;
}

/** What one server said in the health check. `answered` is false when the command did not come back. */
export interface HealthFacts { answered: boolean; /** What systemd says about the whole system: "running", "degraded", "starting"… */ state: string; /** The services that are in a failed state. */ failed: string[] }

/**
 * Reads the answer of the health document: one "health-state" line, and one "failed-unit" line for each failed service.
 * A "failed-job" line is a job that a timer starts: it runs again by itself, so it is not counted (for example the
 * scanner's own job, which can fail once right after a restart, before the network is up).
 */
export function parseHealth(output: string): HealthFacts {
  const state = /^health-state (\S+)$/m.exec(output)?.[1] ?? "";
  const failed = [...output.matchAll(/^failed-unit (\S+)$/gm)].map((m) => m[1]).sort();
  return { answered: !!state, state, failed };
}

/** True while a server is still coming up after a restart: ask again a little later. */
export const stillStarting = (h: HealthFacts): boolean => !h.answered || h.state === "starting" || h.state === "initializing";

/**
 * Why a server is not healthy after its batch, or "" when it is healthy.
 * Healthy means: it answers, it is not still starting, and no service failed that was running before the fix.
 * A service that had already failed before the fix is not held against the fix.
 */
export function healthProblem(before: HealthFacts | undefined, after: HealthFacts): string {
  if (!after.answered) return "It did not answer the health check.";
  if (stillStarting(after)) return "It is still starting.";
  const fresh = after.failed.filter((u) => !(before?.failed ?? []).includes(u));
  if (fresh.length) return `${fresh.length === 1 ? "A service" : "Services"} failed after the fix: ${fresh.join(", ")}.`;
  return "";
}

/** One batch of a fix, on the proof. "stopped": a fix did not complete in it. "unhealthy": the fixes completed, but the health check did not pass. */
export interface Batch { servers: string[]; state: "waiting" | "running" | "healthy" | "unhealthy" | "stopped" | "not-started"; note: string; /** The servers that were not healthy after their fix. */ sick?: string[] }

export const BATCH_LABEL: Record<Batch["state"], string> = { waiting: "⏳ Waiting", running: "⚙️ Running", healthy: "✅ Fixed, healthy", unhealthy: "⚠️ Fixed, but not healthy",
  stopped: "⚠️ Stopped", "not-started": "⏸️ Not started" };

/**
 * The lines of one batch on the proof. In a batch that was not healthy, only the servers that failed their health check
 * are "Fixed, but not healthy"; the others of that batch passed it (validation #75/1).
 */
export function batchLines(b: Batch): { servers: string[]; state: Batch["state"]; label: string }[] {
  const sick = (b.sick ?? []).filter((s) => b.servers.includes(s));
  const well = b.servers.filter((s) => !sick.includes(s));
  if (b.state !== "unhealthy" || !sick.length || !well.length) return [{ servers: b.servers, state: b.state, label: BATCH_LABEL[b.state] }];
  return [{ servers: sick, state: "unhealthy", label: BATCH_LABEL.unhealthy }, { servers: well, state: "healthy", label: BATCH_LABEL.healthy }];
}

/** The plan of a run, counted from its real batches: "4 servers in 3 batches: the first server alone, then 2 servers, then 1 server, with a health check after each batch". */
export function batchPlanText(servers: number, size = BATCH_SIZE): string {
  const batches = batchesOf(Array.from({ length: servers }), size);
  if (servers <= 1) return "1 server";
  if (servers <= size) return `${servers} servers, one after the other, with a health check in between`;
  return `${servers} servers in ${batches.length} batches: the first server alone, then ${batches.slice(1).map((b) => plural(b.length, "server")).join(", then ")}, with a health check after each batch`;
}
