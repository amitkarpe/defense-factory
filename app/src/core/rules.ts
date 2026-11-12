// Rule checks (Goal 9): what Prowler says about the lab account, in plain words, and the three fixed fixes
// for this project's own resources. Pure logic. The bridge runs Prowler (read-only) and the fixed operations.

import type { Approval } from "./ledger.ts";
import { plural } from "./plural.ts";
import { isSampleProof } from "./sample.ts";

export type RuleSeverity = "critical" | "high" | "medium" | "low" | "info";
const SEVERITIES: RuleSeverity[] = ["critical", "high", "medium", "low", "info"];
const rank = (s: RuleSeverity) => SEVERITIES.indexOf(s);

/** The limit of the HTTPS-only fix, in plain words. It is on the card, in the Audit line and in bridge/README.md (Validation cycle 8, F3). */
export const TLS_LIMIT = "S3 cannot add a policy only when there is none. The check is made again just before the change, so a policy that another person adds in that moment could be replaced. AWS is read back after the change.";

/** The fixes the bridge can run. Each is one fixed, reviewed AWS call on a resource this project made. The last three are for this project's sample S3 buckets (Goal 16). */
export type FixId = "close-inbound" | "protect-stack" | "monitor-server" | "block-public" | "bucket-tls" | "bucket-versioning";
export const FIX: Record<FixId, { label: string; note: string; ticked: boolean }> = {
  "close-inbound": { label: "Remove the inbound rules that are open to the whole internet", ticked: true,
    note: "On this project's security group. The lab servers need no inbound rule: they are reached through Systems Manager." },
  "protect-stack": { label: "Turn on termination protection", ticked: true,
    note: "On this project's stacks. A stack is then not deleted by accident. lab/lab.sh down turns it off first." },
  "monitor-server": { label: "Turn on detailed monitoring", ticked: false,
    note: "On this project's servers. It costs about USD 2 for one server in a month, so it is not ticked." },
  "block-public": { label: "Turn on Block Public Access for the bucket", ticked: true,
    note: "On this project's sample buckets. Nobody can then make the bucket or its files public by mistake. Files already in it are not changed." },
  "bucket-tls": { label: "Allow only encrypted (HTTPS) connections to the bucket", ticked: true,
    note: `On this project's sample buckets that have no bucket policy yet. One rule refuses plain HTTP. A bucket that already has a policy is left for a person. ${TLS_LIMIT}` },
  "bucket-versioning": { label: "Turn on versioning for the bucket", ticked: true,
    note: "On this project's sample buckets. Old versions of a file are kept, so an overwrite or a delete can be undone. Versioning can be paused later, not removed. An empty bucket costs nothing." },
};
/** The S3 rules that this project can fix, and the fix of each. Prowler names the rule; the bridge never reads a setting name from the page. */
const BUCKET_FIX: Record<string, FixId> = {
  s3_bucket_level_public_access_block: "block-public", s3_bucket_secure_transport_policy: "bucket-tls", s3_bucket_object_versioning: "bucket-versioning",
};

/** One Prowler finding, reduced to what the page needs. `ref` names the resource for a fix; it stays in the bridge. */
export interface RuleFinding {
  rule: string;
  title: string;
  severity: RuleSeverity;
  status: "FAIL" | "PASS" | "MANUAL";
  service: string;
  /** A name a person can read: the Name tag, or the name of the stack. Never an identifier. */
  resource: string;
  kind: string;
  /** True when the resource carries this project's tag. Only such a resource can get a fix. */
  ours: boolean;
  fix?: FixId;
  ref: string;
  /** True when the new check of this rule did not list the finding again. It stays FAIL: a finding is never dropped because a check missed it (cycle 8, F1). */
  unseen?: boolean;
}

/** One key for one resource under one rule. */
const keyOf = (f: Pick<RuleFinding, "rule" | "ref" | "resource">): string => `${f.rule}|${f.ref || f.resource}`;
const STRICT: Record<RuleFinding["status"], number> = { FAIL: 2, MANUAL: 1, PASS: 0 };
/** One row for each resource under each rule. When Prowler lists a resource more than once, the stricter row wins: FAIL, then MANUAL, then PASS (cycle 8, F2). */
export function strictest(findings: RuleFinding[]): RuleFinding[] {
  const by = new Map<string, RuleFinding>();
  for (const f of findings) { const old = by.get(keyOf(f)); if (!old || STRICT[f.status] > STRICT[old.status]) by.set(keyOf(f), f); }
  return [...by.values()];
}

const text = (v: unknown, max = 300): string => (typeof v === "string" ? v.slice(0, max) : "");
const record = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const OWN_TAG = "project:defense-factory";
const ID = /\b(i|ami|snap|sg|subnet|vpc|lt|vol|eni)-[0-9a-f]{8,17}\b/g;

/** The fix for a failed rule on a resource of this kind, when there is one. */
export function fixFor(rule: string, kind: string): FixId | undefined {
  if (kind === "AwsEc2SecurityGroup" && /^ec2_securitygroup_allow_ingress_from_internet_to_/.test(rule)) return "close-inbound";
  if (kind === "AwsCloudFormationStack" && rule === "cloudformation_stacks_termination_protection_enabled") return "protect-stack";
  if (kind === "AwsEc2Instance" && rule === "ec2_instance_detailed_monitoring_enabled") return "monitor-server";
  if (kind === "AwsS3Bucket") return BUCKET_FIX[rule];
  return undefined;
}

/**
 * Reads the findings file of Prowler (its JSON-OCSF output). A finding that cannot be read is skipped.
 * A server that is already deleted is left out: Prowler still lists it for a while.
 */
export function readProwler(raw: unknown, lab?: string): RuleFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: RuleFinding[] = [];
  for (const item of raw) {
    const f = record(item), resource = record((Array.isArray(f.resources) ? f.resources : [])[0]);
    const rule = text(record(f.metadata).event_code, 120);
    const status = text(f.status_code, 10);
    if (!/^[a-z0-9_]+$/.test(rule) || (status !== "FAIL" && status !== "PASS" && status !== "MANUAL")) continue;
    const meta = record(record(resource.data).metadata);
    const kind = text(resource.type, 80);
    if (kind === "AwsEc2Instance" && ["terminated", "shutting-down"].includes(text(meta.state, 20))) continue;
    const labels = (Array.isArray(resource.labels) ? resource.labels : []).filter((l): l is string => typeof l === "string");
    // In the lab, only this lab's resources are ours (Goal 19): another lab's security group or stack never gets a fix from here.
    const ours = labels.includes(OWN_TAG) && (!lab || labels.includes(`Lab:${lab}`));
    const nameTag = labels.find((l) => l.startsWith("Name:"))?.slice(5);
    const severity = text(f.severity, 20).toLowerCase();
    const fix = ours && status === "FAIL" ? fixFor(rule, kind) : undefined;
    const ref = kind === "AwsCloudFormationStack" ? text(resource.name, 128) : kind === "AwsS3Bucket" ? text(resource.name, 63) : text(meta.id, 40);
    out.push({
      rule, title: text(record(f.finding_info).title, 200) || rule, status, kind, ours,
      severity: (severity === "informational" ? "info" : SEVERITIES.includes(severity as RuleSeverity) ? severity : "info") as RuleSeverity,
      service: text(record(resource.group).name, 40),
      // A name, never an identifier: no account number, no resource id, and no random id at the end of a name (AWS adds one to some names).
      resource: (nameTag || text(resource.name, 120) || "a resource").replace(ID, "($1)").replace(/\b\d{12}\b/g, "(account)").replace(/-(?=[A-Za-z0-9]*[A-Z])(?=[A-Za-z0-9]*[a-z])[A-Za-z0-9]{10}$/, ""),
      ...(fix && ref ? { fix } : {}), ref,
    });
  }
  return out;
}

/** The failed findings of one rule. Prowler words a title as the rule itself ("EBS snapshot is encrypted"): here it is a rule that is not met. */
export interface RuleGroup { rule: string; title: string; severity: RuleSeverity; service: string; count: number; resources: string[]; fix?: FixId; unseen?: number }

export function groupFails(findings: RuleFinding[]): RuleGroup[] {
  const groups = new Map<string, RuleGroup>();
  for (const f of findings) {
    if (f.status !== "FAIL") continue;
    const g = groups.get(f.rule) ?? { rule: f.rule, title: f.title, severity: f.severity, service: f.service, count: 0, resources: [], ...(f.fix ? { fix: f.fix } : {}) };
    g.count += 1;
    if (f.unseen) g.unseen = (g.unseen ?? 0) + 1;
    if (!g.resources.includes(f.resource)) g.resources.push(f.resource);
    groups.set(f.rule, g);
  }
  return [...groups.values()].map((g) => ({ ...g, resources: g.resources.sort() })).sort((a, b) => rank(a.severity) - rank(b.severity) || b.count - a.count || a.rule.localeCompare(b.rule));
}

/** One fix the page offers: what it does, on which of our resources, and which failed rules it answers. */
export interface FixOffer { fix: FixId; label: string; note: string; ticked: boolean; targets: string[]; rules: string[]; severity: RuleSeverity }
/** The target of a fix, for the bridge. */
export interface FixTarget { fix: FixId; ref: string; resource: string }

export function fixTargets(findings: RuleFinding[]): FixTarget[] {
  const seen = new Set<string>();
  const order = Object.keys(FIX) as FixId[];
  return findings.filter((f) => f.status === "FAIL" && !f.unseen && f.ours && f.fix && f.ref && !seen.has(`${f.fix}|${f.ref}`) && !!seen.add(`${f.fix}|${f.ref}`))
    .map((f) => ({ fix: f.fix as FixId, ref: f.ref, resource: f.resource }))
    .sort((a, b) => order.indexOf(a.fix) - order.indexOf(b.fix) || a.resource.localeCompare(b.resource));
}

export function fixOffers(findings: RuleFinding[]): FixOffer[] {
  const targets = fixTargets(findings);
  return (Object.keys(FIX) as FixId[]).filter((fix) => targets.some((t) => t.fix === fix)).map((fix) => {
    const mine = findings.filter((f) => f.status === "FAIL" && !f.unseen && f.ours && f.fix === fix);
    return { fix, ...FIX[fix], targets: targets.filter((t) => t.fix === fix).map((t) => t.resource),
      rules: [...new Set(mine.map((f) => f.title))].sort(), severity: mine.map((f) => f.severity).sort((a, b) => rank(a) - rank(b))[0] };
  });
}

/** This project's failed findings that a person looks at: no fix here, or not seen again in the last re-check (so no fix is offered on it). */
export const personGroups = (findings: RuleFinding[]): RuleGroup[] => groupFails(findings.filter((f) => f.ours && (!f.fix || f.unseen)));

/** The fix is taken away from these findings (for example a bucket that already has a policy): they go to "a person looks". */
export function withoutFix(findings: RuleFinding[], fix: FixId, refs: Set<string>): RuleFinding[] {
  return findings.map((f) => { if (f.fix !== fix || !refs.has(f.ref)) return f; const { fix: _gone, ...rest } = f; return rest; });
}

/** One count for one approval: the same words on the button, the Audit line and the proof (cycle 8, F4). A fix is one change on one resource. */
export const fixCountText = (fixes: number, resources: string[]): string => `${plural(fixes, "fix")} on ${plural(new Set(resources).size, "resource")}`;

/** The Audit line of an approved set of rule fixes. Plain labels, not fix names. The HTTPS-only limit is in it when that fix is in the set. */
export function ruleFixWhat(targets: FixTarget[]): string {
  const kinds = (Object.keys(FIX) as FixId[]).filter((f) => targets.some((t) => t.fix === f));
  return `Rule fixes on this project's resources, ${fixCountText(targets.length, targets.map((t) => t.resource))}: ${kinds.map((f) => `${FIX[f].label.toLowerCase()} (${targets.filter((t) => t.fix === f).map((t) => t.resource).join(", ")})`).join("; ")}.`
    + (kinds.includes("bucket-tls") ? ` Limit of the HTTPS-only fix: ${TLS_LIMIT}` : "");
}

/** A short text that names the exact set of fixes on offer. Approve covers this set and nothing else. */
export const fixSetText = (targets: FixTarget[]): string => targets.map((t) => `${t.fix}|${t.ref}`).sort().join("\n");

export interface RuleCounts { total: number; pass: number; fail: number; critical: number; high: number; medium: number; low: number; ours: number; fixable: number; unseen: number }
export function countRules(findings: RuleFinding[]): RuleCounts {
  const fails = findings.filter((f) => f.status === "FAIL");
  const by = (s: RuleSeverity) => fails.filter((f) => f.severity === s).length;
  return { total: findings.length, pass: findings.filter((f) => f.status === "PASS").length, fail: fails.length, critical: by("critical"), high: by("high"), medium: by("medium"), low: by("low"),
    ours: fails.filter((f) => f.ours).length, fixable: fails.filter((f) => f.ours && f.fix && !f.unseen).length, unseen: fails.filter((f) => f.unseen).length };
}


/** One line for the page and the Audit tab. */
export function ruleSummary(c: RuleCounts, sample = false): string {
  if (!c.total) return "No rule was checked.";
  const worst = [c.critical ? `${c.critical} critical` : "", c.high ? `${c.high} high` : ""].filter(Boolean).join(", ");
  return `${plural(c.fail, "failed finding")} in the ${sample ? "sample" : "lab"} account${worst ? ` (${worst})` : ""}. ${c.ours} on this project's resources; ${c.fixable} can be fixed here.`
    + (c.unseen ? ` ${plural(c.unseen, "finding")} ${c.unseen === 1 ? "was" : "were"} not seen in the re-check and ${c.unseen === 1 ? "stays" : "stay"} on the list.` : "");
}

export type RuleFixStatus = "waiting" | "fixing" | "fixed" | "failed" | "unknown" | "not-started";
export interface RuleFixResult { fix: FixId; resource: string; status: RuleFixStatus; note: string }
/**
 * One finding of the proof: what Prowler said before the fix, and what it says after. "gone": the new check does not list it. "manual": the new check lists it as "a person looks". Neither is proof.
 * `picked`: the finding belongs to a fix that was approved. The other rows are the rest of this project's failed findings, for the whole picture.
 */
export interface RuleRow { rule: string; title: string; severity: RuleSeverity; resource: string; before: "FAIL"; after: "PASS" | "FAIL" | "gone" | "manual"; picked: boolean }

/** The proof of one approved set of rule fixes. */
export interface RuleProof {
  results: RuleFixResult[];
  rows: RuleRow[];
  startedAt: string;
  finishedAt: string;
  approver: string;
  approval: Approval;
  doer: string;
  reviewer: string;
}

/** The rows of the proof: every failed finding on this project's resources before the fix, with its state in the new check. */
export function ruleRows(before: RuleFinding[], after: RuleFinding[], chosen: FixTarget[]): RuleRow[] {
  const picked = new Set(chosen.map((t) => `${t.fix}|${t.ref}`));
  const now = new Map(strictest(after).map((f) => [keyOf(f), f.status]));
  return before.filter((f) => f.status === "FAIL" && f.ours)
    .map((f) => { const s = now.get(keyOf(f));
      return { rule: f.rule, title: f.title, severity: f.severity, resource: f.resource, before: "FAIL" as const, after: s === "PASS" || s === "FAIL" ? s : s === "MANUAL" ? "manual" as const : "gone" as const, picked: !!f.fix && picked.has(`${f.fix}|${f.ref}`) }; })
    .sort((a, b) => Number(b.picked) - Number(a.picked) || rank(a.severity) - rank(b.severity) || a.rule.localeCompare(b.rule) || a.resource.localeCompare(b.resource));
}

/** True when at least one fix ran, every approved fix ran, and every finding it was approved for passes now. No result at all is not a proof (a proof of nothing must not read as all clear). */
/** Only PASS proves a fix. A finding that Prowler does not list any more ("gone") is not proof: it needs another check (Codex P1 on PR 52). */
export const ruleProofOk = (proof: Pick<RuleProof, "results" | "rows">): boolean => proof.results.length > 0 && proof.results.every((r) => r.status === "fixed") && proof.rows.every((r) => !r.picked || r.after === "PASS");

/** "4 fixes on 2 resources made", or "3 of 4 fixes on 2 resources made": the same count as the button and the Audit line. */
export function madeText(results: Pick<RuleFixResult, "status" | "resource">[]): string {
  const done = results.filter((r) => r.status === "fixed").length, all = fixCountText(results.length, results.map((r) => r.resource));
  return `${done === results.length ? "" : `${done} of `}${all} made`;
}

/** On sample data the headline says "(sample)" and not "Prowler checked again": Prowler did not run. */
export function ruleOutcome(proof: Pick<RuleProof, "results" | "rows"> & { doer?: string }): string {
  const done = proof.results.filter((r) => r.status === "fixed").length;

  const picked = proof.rows.filter((r) => r.picked);
  const pass = picked.filter((r) => r.after === "PASS").length;
  const also = proof.rows.filter((r) => !r.picked && r.after === "PASS").length;
  const left = proof.rows.filter((r) => r.after === "FAIL").length;
  const unseen = proof.rows.filter((r) => r.after === "gone").length;
  const manual = proof.rows.filter((r) => r.after === "manual").length;
  const stopped = proof.results.some((r) => r.status === "not-started" || r.status === "unknown");
  const head = `${stopped ? "Stopped. " : ""}${madeText(proof.results)}`;
  const sample = isSampleProof(proof);
  const who = sample ? "The sample check" : "Prowler";
  // "No failed finding is left" is said only when every row passes: a finding that is not seen again is not a finding that is gone (cycle 8, F6).
  const open = [
    left ? `${plural(left, "finding")} on this project's resources still ${left === 1 ? "fails" : "fail"}.` : "",
    unseen ? `${plural(unseen, "finding")} ${unseen === 1 ? "was" : "were"} not seen in the new check: not proven yet, check again.` : "",
    manual ? `${plural(manual, "finding")} ${manual === 1 ? "is" : "are"} listed by ${who} for a person to look at: not proven.` : "",
  ].filter(Boolean).join(" ");
  return `${head}${sample ? " (sample)" : ""}. ${sample ? "Checked again" : "Prowler checked again"}: ${pass} of ${plural(picked.length, "approved finding")} ${pass === 1 ? "passes" : "pass"} now${also ? `, and ${also} more with them` : ""}. `
    + (open || "No failed finding is left on this project's resources.");
}

/**
 * After a fix: the new check of a few rules replaces the old findings of those rules. The rest of the last full check stays.
 * An old FAIL of a re-checked rule that the new check does not list is NOT dropped: it stays FAIL, marked `unseen`. So an empty or a partial
 * re-check never turns a card all-clear (cycle 8, F1). A duplicate row takes the stricter status (F2).
 */
export function mergeCheck(full: RuleFinding[], recheck: RuleFinding[], rules: string[]): RuleFinding[] {
  const redone = new Set(rules);
  const fresh = strictest(recheck.filter((f) => redone.has(f.rule)));
  const seen = new Set(fresh.map(keyOf));
  const unseen = full.filter((f) => redone.has(f.rule) && f.status === "FAIL" && !seen.has(keyOf(f))).map((f) => ({ ...f, unseen: true }));
  return [...full.filter((f) => !redone.has(f.rule)), ...fresh, ...unseen];
}
