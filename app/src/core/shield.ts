// Goal Y (#619): a shield is a stop-gap for a package that has a flaw and no installed fix: stop and disable one service from a short
// list, and/or remove one inbound rule of this project's own security group. It can be undone, and it is never called a fix.
// Pure: no network, no file system. It reads the text a server printed and builds the words the page shows.

/**
 * The services a shield may stop. The lab's fixed command refuses any other name too (its parameter lists these same names).
 * Never the remote shell, the Systems Manager agent or this project's own agent.
 */
export const SHIELD_SERVICES = ["httpd", "nginx", "tomcat", "vsftpd", "smb", "cups", "rpcbind", "df-shield-demo"] as const;
export type ShieldService = (typeof SHIELD_SERVICES)[number];
export const isShieldService = (name: string): name is ShieldService => (SHIELD_SERVICES as readonly string[]).includes(name);

export type Active = "active" | "inactive" | "failed" | "unknown";
export type Enabled = "enabled" | "disabled" | "static" | "other" | "unknown";
const ACTIVE: readonly string[] = ["active", "inactive", "failed", "unknown"];
const ENABLED: readonly string[] = ["enabled", "disabled", "static", "other", "unknown"];

/** What one server says about one service: running or not, set to start at boot or not, and the ports it listens on ("tcp:8080"). */
export interface ServiceState { name: ShieldService; active: Active; enabled: Enabled; ports: string[] }

/**
 * Reads the answer of the read-only command: `SHIELD <service> <active> <enabled> <ports or ->`, `ALL <every listening port or ->` (any process, so a socket unit that keeps the port open is seen), then `END`.
 * Cut or odd text is refused, never read as "stopped".
 */
export function parseShieldRead(text: string): { ok: true; state: ServiceState; anyPorts: string[] } | { ok: false; message: string } {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const bad = (message: string) => ({ ok: false as const, message });
  if (lines[lines.length - 1] !== "END") return bad("The answer was cut off, so nothing is known.");
  const row = lines.find((l) => l.startsWith("SHIELD "));
  if (!row) return bad("The answer had no service line.");
  const all = lines.find((l) => l.startsWith("ALL "));
  if (!all) return bad("The answer had no line of all listening ports.");
  const [, name, active, enabled, ports, ...extra] = row.split(" ");
  if (extra.length || !name || !isShieldService(name) || !ACTIVE.includes(active ?? "") || !ENABLED.includes(enabled ?? "") || !ports) return bad("The service line was not in the expected form.");
  const list = ports === "-" ? [] : ports.split(",");
  if (list.length > 20 || !list.every((p) => /^(tcp|udp):\d{1,5}$/.test(p) && Number(p.split(":")[1]) >= 1 && Number(p.split(":")[1]) <= 65535)) return bad("The port list was not in the expected form.");
  const everyone = all.split(" ");
  const anyList = everyone[1] === "-" ? [] : (everyone[1] ?? "").split(",");
  if (everyone.length !== 2 || anyList.length > 500 || !anyList.every((p) => /^(tcp|udp):\d{1,5}$/.test(p) && Number(p.split(":")[1]) <= 65535)) return bad("The line of all listening ports was not in the expected form.");
  return { ok: true, state: { name, active: active as Active, enabled: enabled as Enabled, ports: [...new Set(list)] }, anyPorts: [...new Set(anyList)] };
}

/** One inbound rule of this project's own security group, written exactly, so that it can be put back. The group is named, not numbered. */
export interface RuleRecord { groupName: string; proto: "tcp" | "udp"; from: number; to: number; cidr: string; description: string }

/** The rule in words, with no identifier: "tcp 8080 from 192.0.2.0/24". */
export const ruleText = (r: Pick<RuleRecord, "proto" | "from" | "to" | "cidr">): string =>
  `${r.proto} ${r.from === r.to ? r.from : `${r.from}-${r.to}`} from ${r.cidr}`;

/** What a shield would do to one server. `planId` is made by the bridge; the page only shows it back. */
export interface ShieldPlan {
  planId: string;
  server: string;
  /** Set when the service is on the list and this server has it running. */
  service?: ServiceState;
  /** Set when exactly one inbound rule of the project's own group lets the service's port in. */
  rule?: RuleRecord;
  /** How many running servers use the group of that rule: removing the rule changes the network of all of them. */
  sharedBy?: number;
  /** Why nothing, or only part, is on offer: said in words. */
  notes: string[];
  at: string;
}

/** The change in one sentence, for the approval and the Audit line. */
export function shieldWhat(p: Pick<ShieldPlan, "server" | "service" | "rule" | "sharedBy">): string {
  const parts = [
    p.service ? `stop and disable ${p.service.name}${p.service.enabled === "enabled" ? "" : " (it does not start at boot)"}` : "",
    p.rule ? `remove the inbound rule ${ruleText(p.rule)}${p.sharedBy && p.sharedBy > 1 ? ` (the group is used by ${p.sharedBy} servers, so it changes all of them)` : ""}` : "",
  ].filter(Boolean);
  return `Shield ${p.server}: ${parts.join(" and ") || "nothing"}`;
}

/** True when the plan has something to change. */
export const shieldOffered = (p: Pick<ShieldPlan, "service" | "rule">): boolean => !!(p.service && p.service.active === "active") || !!p.rule;

export const SHIELD_LIMITS =
  "A shield is not a fix. It stops one service from a short list and removes one inbound rule of this project's own security group; the flaw stays in the package. "
  + "It is not known that this blocks the flaw, or what else needs the service, beyond the checks shown. Only a rule for exactly that port is offered; IPv6 rules, rules that name another group and other ways in are not read. A service that a socket unit keeps open is shown as not shielded. The undo puts the service and the rule back as they were written here.";

export type StepStatus = "done" | "failed" | "unknown" | "not-started";
export interface ShieldStep { kind: "service" | "rule"; what: string; before: string; after: string; status: StepStatus }
export type UndoState = "offered" | "done" | "failed" | "unknown";

/** The proof of one shield, kept on its line of the log. */
export interface ShieldProof {
  server: string;
  steps: ShieldStep[];
  /** The service before and after, and the rule as it was written. These are what the undo uses. */
  service?: { was: ServiceState; now?: ServiceState };
  rule?: RuleRecord & { gone?: boolean };
  /** After the shield: no listener is left on the service's ports (read from the server's socket table). Null when it was not read. */
  listenerGone: boolean | null;
  /** The plan was read first and nothing was changed by that read. */
  dryRunAt: string;
  startedAt: string;
  finishedAt: string;
  approver: string;
  doer: string;
  reviewer: string;
  undo: { state: UndoState; at?: string; by?: string; note?: string };
}

const stateText = (s: ServiceState | undefined): string => (s ? `${s.active}, ${s.enabled === "enabled" ? "starts at boot" : s.enabled === "disabled" ? "does not start at boot" : s.enabled}` : "not read");

/** Builds the steps of a proof from what was read before and after. Pure: the bridge passes in the readings. */
export function shieldSteps(plan: Pick<ShieldPlan, "service" | "rule">, after: { service?: ServiceState; ruleGone?: boolean }, did: { service: StepStatus; rule: StepStatus }): ShieldStep[] {
  const out: ShieldStep[] = [];
  if (plan.service) out.push({ kind: "service", what: `Stop and disable ${plan.service.name}`, before: stateText(plan.service), after: stateText(after.service), status: did.service });
  if (plan.rule) out.push({ kind: "rule", what: `Remove the inbound rule ${ruleText(plan.rule)}`, before: "present", after: after.ruleGone === undefined ? "not read" : after.ruleGone ? "gone" : "still there", status: did.rule });
  return out;
}

/** True when every step was done and the read-back agrees: the service is stopped and not set to start, the rule is gone, no listener is left. */
export function shieldHolds(p: Pick<ShieldProof, "steps" | "service" | "rule" | "listenerGone">): boolean {
  if (!p.steps.length || !p.steps.every((s) => s.status === "done")) return false;
  if (p.service && !(p.service.now && p.service.now.active !== "active" && p.service.now.active !== "unknown" && p.service.now.enabled !== "enabled" && p.service.now.enabled !== "unknown")) return false;
  if (p.rule && p.rule.gone !== true) return false;
  return p.listenerGone !== false;
}

/** The line for the log and the page. Always says "Shielded, not fixed" when it held. */
export function shieldOutcome(p: ShieldProof): string {
  const done = p.steps.filter((s) => s.status === "done").map((s) => s.what.charAt(0).toLowerCase() + s.what.slice(1));
  if (shieldHolds(p)) return `Shielded, not fixed. ${done.join("; ")}. The read-back agrees${p.listenerGone ? " and no listener is left" : ""}. The flaw is still in the package. It can be undone.`;
  const bad = p.steps.filter((s) => s.status !== "done").map((s) => `${s.what}: ${s.status === "not-started" ? "not started" : s.status === "unknown" ? "result not known" : "failed"}`);
  return `Not shielded, or not shown to hold. ${[...done.map((d) => `Done: ${d}`), ...bad].join("; ")}.${p.steps.some((s) => s.status === "done" || s.status === "unknown") ? " Look at the proof; it can be undone." : ""}`;
}

/** Words for the undo's result. */
export function undoOutcome(state: UndoState, note: string): string {
  return state === "done" ? `Shield undone. ${note}` : state === "unknown" ? `The undo gave no clear answer: look. ${note}` : `The undo failed. ${note}`;
}

/** The service to restore: only what the shield changed (was running, was set to start). Nothing is invented. */
export function restoreParams(was: ServiceState): { wasActive: "yes" | "no"; wasEnabled: "enabled" | "disabled" | "none" } {
  return { wasActive: was.active === "active" ? "yes" : "no", wasEnabled: was.enabled === "enabled" ? "enabled" : was.enabled === "disabled" ? "disabled" : "none" };
}
