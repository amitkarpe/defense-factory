// Runs one approved, frozen plan: apply each fix, then check again.
// The provider does the real work: the sample provider here, the lab provider in the bridge.

import type { FixGroup } from "./match.ts";

export type Mode = "MOCK" | "LAB";

export interface Target {
  server: string; pkg: string; fixedVersion: string;
  /** Every package to update, with its fixed version. Absent on sample data. */
  packages?: { name: string; fixed: string }[];
  /** True when the server must restart for the fix to take effect. */
  restart?: boolean;
  /** The CVE numbers this fix closes: for the proof, and for the scanner's second check. */
  cves?: string[];
  /** How the fix is done, in one line, for the proof. */
  how?: string;
}

/** What one fix really changed on one server, as the server reported it. */
export interface Change {
  /** Package name, version before, version after. Only packages whose version changed. */
  packages: { name: string; from: string; to: string }[];
  /** The server's own number for this change. A roll-back names it. */
  transaction?: number;
}

/** What the provider says after trying to apply a fix. */
export type ApplyOutcome = "applied" | "failed" | "unknown";
/** What a check sees. "scanning" means the scanner has not caught up yet. */
export type CheckOutcome = "fixed" | "still-affected" | "scanning";

export interface FixProvider {
  mode: Mode;
  apply(target: Target): Promise<ApplyOutcome>;
  check(target: Target): Promise<CheckOutcome>;
  /** Optional short fact from the last check, for the proof. Example: "Now 3.5.8-1." */
  evidence?(target: Target): string;
  /** Optional: what the fix changed on the server, also after a fix that did not complete. */
  change?(target: Target): Change | undefined;
}

export interface Plan {
  createdAt: string;
  files: string[];
  targets: Target[];
  /** SHA-256 of the exact selection. Approve covers this and nothing else. */
  digest: string;
}

/** "not-started": an earlier fix did not complete, so this one was never sent. "rolled-back": confirmed, then taken back on request. */
export type TargetStatus = "waiting" | "applying" | "checking" | "fixed" | "not-fixed" | "needs-person" | "not-started" | "rolled-back";

export interface TargetResult extends Target {
  status: TargetStatus;
  checks: number;
  note: string;
  change?: Change;
}

export interface RunOptions {
  /** How many times to check before saying "not fixed". */
  maxChecks?: number;
  /** Pause before each check, in milliseconds. Real scanners need minutes. */
  pauseMs?: number;
  onUpdate?: (results: TargetResult[]) => void;
  sleep?: (ms: number) => Promise<void>;
  /** Stop at the first fix that is not confirmed. The fixes after it are not sent. */
  stopOnProblem?: boolean;
}

export const NOT_STARTED = "Not started, because an earlier fix did not complete.";
/** True when a result is final and not a confirmed fix. */
export const isProblem = (r: TargetResult) => r.status === "not-fixed" || r.status === "needs-person";

export const DEFAULT_MAX_CHECKS = 3;

export function targetsOf(groups: FixGroup[]): Target[] {
  return groups.flatMap((g) => g.servers.map((s) => ({
    server: s.name, pkg: g.pkg, fixedVersion: g.fixedVersion,
    cves: g.cves, ...(g.packages ? { packages: g.packages } : {}), ...(g.restart ? { restart: true } : {}), ...(g.how ? { how: g.how } : {}),
  })));
}

export async function digestOf(files: string[], targets: Target[]): Promise<string> {
  const canonical = JSON.stringify({
    files: [...files].sort(),
    targets: [...targets].map((t) => `${t.server}|${t.pkg}|${t.fixedVersion}`).sort(),
  });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makePlan(files: string[], groups: FixGroup[], now = new Date()): Promise<Plan> {
  const targets = targetsOf(groups);
  return { createdAt: now.toISOString(), files, targets, digest: await digestOf(files, targets) };
}

/**
 * Applies every target once, then checks it again up to `maxChecks` times.
 * The check repeats; the fix never does. An unknown apply result is never
 * retried: it goes to a person.
 */
export async function runPlan(plan: Plan, provider: FixProvider, options: RunOptions = {}): Promise<TargetResult[]> {
  const maxChecks = options.maxChecks ?? DEFAULT_MAX_CHECKS;
  const pauseMs = options.pauseMs ?? 0;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const results: TargetResult[] = plan.targets.map((t) => ({ ...t, status: "waiting", checks: 0, note: "" }));
  const emit = () => options.onUpdate?.(results.map((r) => ({ ...r })));
  emit();

  let stopped = false;
  for (const result of results) {
    if (stopped) { result.status = "not-started"; result.note = NOT_STARTED; emit(); continue; }
    result.status = "applying";
    emit();
    let applied: ApplyOutcome;
    try { applied = await provider.apply(result); } catch { applied = "unknown"; }
    const change = provider.change?.(result);
    if (change) result.change = change;
    if (applied !== "applied" && options.stopOnProblem) stopped = true;
    if (applied === "failed") {
      result.status = "needs-person";
      result.note = "The fix did not complete. It was not tried again.";
      emit();
      continue;
    }
    if (applied === "unknown") {
      result.status = "needs-person";
      result.note = "We do not know if the fix ran. It was not tried again.";
      emit();
      continue;
    }

    result.status = "checking";
    let last: CheckOutcome = "scanning";
    for (let attempt = 1; attempt <= maxChecks; attempt++) {
      await sleep(pauseMs);
      result.checks = attempt;
      emit();
      try { last = await provider.check(result); } catch { last = "scanning"; }
      if (last === "fixed") break;
    }
    if (last === "fixed") {
      result.status = "fixed";
      result.note = result.checks > 1 ? `Confirmed on check ${result.checks}.` : "Confirmed on the first check.";
    } else {
      result.status = "not-fixed";
      result.note = last === "scanning"
        ? `The scanner had no answer after ${maxChecks} checks.`
        : `Still affected after ${maxChecks} checks.`;
    }
    const fact = provider.evidence?.(result);
    if (fact) result.note = `${result.note} ${fact}`;
    if (result.status !== "fixed" && options.stopOnProblem) stopped = true;
    emit();
  }
  return results;
}

/** Sample provider. Changes nothing anywhere. One server answers late, to show the re-check. */
export function mockProvider(slowServer = "lab-job-2"): FixProvider {
  const seen = new Map<string, number>();
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return {
    mode: "MOCK",
    async apply() { await wait(350); return "applied"; },
    async check(target) {
      const key = `${target.server}|${target.pkg}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      await wait(250);
      if (target.server === slowServer && n === 1) return "scanning";
      return "fixed";
    },
  };
}
