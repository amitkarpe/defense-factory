// The shield (Goal Y, #619). A stop-gap for a package that has a flaw and no installed fix: stop and disable ONE service from a short list,
// and/or remove ONE inbound rule of this project's own security group. Never called a fix. Order, always:
//   1. plan  (dry run): reads the service and the rule; changes nothing; the page shows the exact change;
//   2. apply (after Approve): reads again, refuses if anything changed since the plan, writes the decision to the log, changes, reads back;
//   3. undo  (after Approve): puts the service and the rule back as they were recorded, reads back.
// Only on this lab's own servers and this project's own security groups. No other command is sent from here.

import { LAB } from "./lab.ts";
import { randomUUID } from "node:crypto";
import { checkAccount, clean, groupUsers, instances, ownRulesFor, removeOwnRule, restoreOwnRule, ruleThere, shieldRead, shieldService } from "./aws.ts";
import * as ledger from "./ledger.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { isShieldService, ruleText, shieldHolds, shieldOffered, shieldOutcome, shieldSteps, shieldWhat, undoOutcome,
  type ServiceState, type ShieldPlan, type ShieldProof, type ShieldService, type StepStatus } from "../app/src/core/shield.ts";

export class ShieldRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** A plan is a base for Approve for this long. After that: look again. */
const PLAN_MS = 30 * 60_000;
interface Kept { plan: ShieldPlan; instanceId: string; made: number }
const plans = new Map<string, Kept>();
let busy = false;
/** True while a shield or an undo runs. Other work on the servers waits for it. */
export const shieldBusy = () => busy;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
const serverOf = async (name: string) => {
  if (!/^[\w.:-]{1,80}$/.test(name)) throw new ShieldRefusal(400, "Name one server.");
  const one = (await instances()).find((i) => i.name === name);
  // A name that is not of this lab's stack was never ours (a watched server, or a typing mistake), so the refusal says that.
  if (!one) throw name.startsWith(`${LAB.stack}-`) ? new ShieldRefusal(409, `${name} is not running any more.`) : new ShieldRefusal(403, `${name} is not one of this lab's servers. The product changes only the servers it set up. Nothing was sent.`);
  return one;
};

/** The dry run: what a shield would do to one server for one service. It reads (one read-only command and AWS describe calls) and changes nothing. */
export async function shieldPlan(server: string, service: string): Promise<ShieldPlan> {
  await checkAccount(true);
  const inst = await serverOf(server);
  const notes: string[] = [];
  const plan: ShieldPlan = { planId: randomUUID(), server, notes, at: new Date().toISOString() };
  if (!isShieldService(service)) {
    notes.push(`${service.slice(0, 60)} is not on the list of services a shield may stop.`);
  } else {
    const read = await shieldRead(inst.id, service);
    if (!read.ok) notes.push(read.message);
    else if (read.state.active !== "active") notes.push(`${service} is not running on ${server} (${read.state.active}), so there is nothing to stop.`);
    else {
      plan.service = read.state;
      if (!read.state.ports.length) notes.push("No listening port was found for this service, so no inbound rule is offered.");
      else {
        const found = (await Promise.all(read.state.ports.map((p) => { const [proto, port] = p.split(":"); return ownRulesFor(inst.id, proto as "tcp" | "udp", Number(port)); }))).flat();
        const unique = [...new Map(found.map((r) => [`${r.record.groupName}|${r.record.proto}|${r.record.from}|${r.record.to}|${r.record.cidr}`, r])).values()];
        if (unique.length === 1) { plan.rule = unique[0].record; plan.sharedBy = await groupUsers(unique[0].groupId); }
        else if (unique.length > 1) notes.push(`${unique.length} inbound rules of this project's own groups let it in. A person chooses; none is offered here.`);
        else notes.push("No inbound rule of this project's own security groups lets in exactly that port.");
      }
    }
  }
  if (shieldOffered(plan)) plans.set(plan.planId, { plan, instanceId: inst.id, made: Date.now() });
  for (const [id, k] of plans) if (Date.now() - k.made > PLAN_MS) plans.delete(id);
  log(`shield plan ${server} ${isShieldService(service) ? service : "(not listed)"}: ${shieldOffered(plan) ? shieldWhat(plan) : "nothing on offer"}`);
  return plan;
}

const stepOf = (s: string): StepStatus => (s === "Success" ? "done" : s === "Unknown" ? "unknown" : "failed");
/** The service as the server says it now, or undefined when it could not be read. */
const readNow = async (instanceId: string, name: ShieldService): Promise<{ state: ServiceState; anyPorts: string[] } | undefined> => { const r = await shieldRead(instanceId, name); return r.ok ? { state: r.state, anyPorts: r.anyPorts } : undefined; };
const stateNow = async (instanceId: string, name: ShieldService): Promise<ServiceState | undefined> => (await readNow(instanceId, name))?.state;
/** A step that was sent counts as a change even when its answer was not clear: the undo checks the real state first. */
const touched = (s: { status: string }) => s.status === "done" || s.status === "unknown";
const same = (a: ServiceState | undefined, b: ServiceState | undefined) => !!a && !!b && a.active === b.active && a.enabled === b.enabled;

/** Approve: the shield of one plan. Refused when the server changed since the plan. The decision is on disk before anything is sent. */
export async function shieldApply(body: { planId?: unknown; what?: unknown }, who: string, approval: Approval, otherWork: () => string | null): Promise<{ entryId: string; outcome: string; ok: boolean }> {
  const kept = typeof body.planId === "string" ? plans.get(body.planId) : undefined;
  if (!kept) throw new ShieldRefusal(409, "This shield is not known any more. Look again, then ask.");
  if (Date.now() - kept.made > PLAN_MS) { plans.delete(kept.plan.planId); throw new ShieldRefusal(409, "The look is more than 30 minutes old. Look again, then ask."); }
  if (busy) throw new ShieldRefusal(409, "A shield or an undo is already running. Wait until it is done.");
  const other = otherWork();
  if (other) throw new ShieldRefusal(409, other);
  const { plan, instanceId } = kept;
  // The approver read these words. They must be the plan's own: the person who asked cannot show one change and ask for another.
  if (body.what !== shieldWhat(plan)) throw new ShieldRefusal(409, "The words of the request are not this shield's own. Look again, then ask.");
  busy = true;
  try {
    await checkAccount(true);
    // The server must still be what the dry run saw: the service as it was, the rule still there.
    const now = plan.service ? await stateNow(instanceId, plan.service.name) : undefined;
    if (plan.service && !same(now, plan.service)) throw new ShieldRefusal(409, "The service changed since the look. Look again, then ask.");
    if (plan.rule && !(await ruleThere(instanceId, plan.rule))) throw new ShieldRefusal(409, "The rule changed since the look. Look again, then ask.");
    plans.delete(plan.planId);
    const startedAt = new Date().toISOString();
    const entry = ledger.record({ kind: "shielded", mode: "LAB", who, approval, what: shieldWhat(plan), outcome: "Started" });
    log(`shield ${plan.server}: started (${approval}); ${shieldWhat(plan)}`);
    try {
    const did: { service: StepStatus; rule: StepStatus } = { service: "not-started", rule: "not-started" };
    if (plan.service) {
      const r = await shieldService(instanceId, plan.service.name, "stop");
      did.service = stepOf(r.status);
      log(`shield ${plan.server}: stop ${plan.service.name}: ${r.status}${r.error ? ` (${clean(r.error).slice(0, 200)})` : ""}`);
    }
    // A rule is removed only when the service step was done (or there is no service step): a step with no clear answer stops the run.
    if (plan.rule && (!plan.service || did.service === "done")) {
      const r = await removeOwnRule(instanceId, plan.rule);
      did.rule = stepOf(r.status);
      log(`shield ${plan.server}: remove rule ${ruleText(plan.rule)}: ${r.status}${r.error ? ` (${clean(r.error).slice(0, 200)})` : ""}`);
    }
    // The read-back: the server's own answer and AWS's own answer, after the change.
    const afterRead = plan.service ? await readNow(instanceId, plan.service.name) : undefined;
    const after = afterRead?.state;
    let ruleGone: boolean | undefined;
    if (plan.rule) { try { ruleGone = !(await ruleThere(instanceId, plan.rule)); } catch { ruleGone = undefined; } }
    const proof: ShieldProof = {
      server: plan.server,
      steps: shieldSteps(plan, { service: after, ruleGone }, did),
      ...(plan.service ? { service: { was: plan.service, ...(after ? { now: after } : {}) } } : {}),
      ...(plan.rule ? { rule: { ...plan.rule, ...(ruleGone === undefined ? {} : { gone: ruleGone }) } } : {}),
      listenerGone: plan.service ? (afterRead ? !plan.service.ports.some((p) => afterRead.anyPorts.includes(p)) && afterRead.state.active !== "active" : null) : null,
      dryRunAt: plan.at, startedAt, finishedAt: new Date().toISOString(), approver: who,
      doer: "Fixed commands: the shield-service command of the lab's Systems Manager (stop and disable one service of the list) and one AWS call that removes one inbound rule of this project's own security group.",
      reviewer: "The server's own state and AWS's own rule list, read again after the change",
      undo: { state: "offered" },
    };
    const ok = shieldHolds(proof);
    const outcome = shieldOutcome(proof);
    // A shield that changed nothing (no step done, and the service reads back as it was) has nothing to undo. A step with no clear answer that changed the service can be undone.
    const changed = proof.steps.some(touched) || (!!plan.service && !!after && !same(after, plan.service));
    if (!changed) proof.undo = { state: "failed", note: "Nothing was changed, so there is nothing to undo." };
    ledger.patch(entry.id, { outcome, shield: proof });
    log(`shield ${plan.server}: finished: ${outcome}`);
    return { entryId: entry.id, outcome, ok };
    } catch (e) {
      // An error after the start: the line must not stay at "Started". The server and the rule are read by a person; nothing is guessed.
      ledger.patch(entry.id, { outcome: `Not shown to hold. An error stopped the shield after it started: ${clean((e as Error).message).slice(0, 200)}. Look at the server and the rule by hand.` });
      throw e;
    }
  } finally { busy = false; }
}

/** Approve: the undo of one shield. Puts the service and the rule back as they were recorded, then reads back. */
export async function shieldUndo(body: { entryId?: unknown }, who: string, approval: Approval, otherWork: () => string | null): Promise<{ entryId: string; outcome: string; ok: boolean }> {
  const orig = typeof body.entryId === "string" ? ledger.readAll().find((e) => e.id === body.entryId && e.kind === "shielded" && !e.imported) : undefined;
  const proof = orig?.shield;
  if (!orig || !proof) throw new ShieldRefusal(404, "This shield is not in the log of this Mac.");
  if (proof.undo.state === "done") throw new ShieldRefusal(409, "This shield was already undone.");
  if (proof.undo.state === "unknown") throw new ShieldRefusal(409, "An earlier undo gave no clear answer. A person looks at the server first.");
  const serviceMoved = !!proof.service?.now && !same(proof.service.now, proof.service.was);
  if (!proof.steps.some(touched) && !serviceMoved) throw new ShieldRefusal(409, "This shield changed nothing, so there is nothing to undo.");
  if (busy) throw new ShieldRefusal(409, "A shield or an undo is already running. Wait until it is done.");
  const other = otherWork();
  if (other) throw new ShieldRefusal(409, other);
  busy = true;
  try {
    await checkAccount(true);
    const inst = await serverOf(proof.server);
    const entry = ledger.record({ kind: "unshielded", mode: "LAB", who, approval, what: `Undo the shield on ${proof.server}`, outcome: "Started", notice: orig.notice });
    const notes: string[] = [];
    let serviceOk = true, ruleOk = true;
    if (proof.service && (proof.steps.some((s) => s.kind === "service" && touched(s)) || serviceMoved)) {
      const r = await shieldService(inst.id, proof.service.was.name, "restore", proof.service.was);
      serviceOk = r.status === "Success";
      log(`shield undo ${proof.server}: restore ${proof.service.was.name}: ${r.status}`);
      const now = await stateNow(inst.id, proof.service.was.name);
      const back = same(now, proof.service.was);
      serviceOk = serviceOk && back;
      notes.push(`${proof.service.was.name}: ${back ? "back as it was" : r.status === "Success" ? "not as it was (read back)" : "not restored"}`);
    }
    if (proof.rule && proof.steps.some((s) => s.kind === "rule" && touched(s))) {
      const rec = { groupName: proof.rule.groupName, proto: proof.rule.proto, from: proof.rule.from, to: proof.rule.to, cidr: proof.rule.cidr, description: proof.rule.description };
      let there = false;
      try { there = await ruleThere(inst.id, rec); } catch { /* read below */ }
      let status = "Success";
      if (!there) { const r = await restoreOwnRule(inst.id, rec); status = r.status; log(`shield undo ${proof.server}: restore rule ${ruleText(rec)}: ${r.status}${r.error ? ` (${clean(r.error).slice(0, 200)})` : ""}`); }
      let back = false;
      try { back = await ruleThere(inst.id, rec); } catch { /* not read */ }
      ruleOk = back;
      notes.push(`rule ${ruleText(rec)}: ${back ? "back as it was" : status === "Success" ? "not found in the read-back" : "not restored"}`);
    }
    const ok = serviceOk && ruleOk;
    const state = ok ? "done" : "failed";
    const outcome = undoOutcome(state, `${notes.join("; ")}.`);
    ledger.patch(entry.id, { outcome });
    ledger.patch(orig.id, { shield: { ...proof, undo: { state, at: new Date().toISOString(), by: who, note: notes.join("; ") } } });
    log(`shield undo ${proof.server}: ${outcome}`);
    return { entryId: entry.id, outcome, ok };
  } finally { busy = false; }
}
