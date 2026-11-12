// Team memory (Goal 31, Issue #168): this lab's memory lines go to one shared table in the lab account, and the other labs' lines come back.
// Off unless DF_TEAM_MEMORY=1. It never blocks a notice: when the table cannot be reached, the local log answers, as before.
// What a pulled line means is still decided by memory.ts; the lines are marked "imported", and a live finding wins over them.

import { pullPlan, toSend } from "../app/src/core/team.ts";
import { teamMemoryPut, teamMemoryScan } from "./aws.ts";
import { LAB } from "./lab.ts";
import * as ledger from "./ledger.ts";

export const ENABLED = process.env.DF_TEAM_MEMORY === "1";
const sent = new Map<string, string>(); // line id -> the text last put in the table
let pushing: Promise<void> | undefined;
let pulling: Promise<void> | undefined;
let timer: NodeJS.Timeout | undefined;
let lastPull = 0;
let say: (text: string) => void = () => {};

/** Puts this lab's new or changed lines in the table, until none is left. Never throws. */
async function run(): Promise<void> {
  try {
    let done = 0, tooBig = 0;
    for (;;) { // a line written while this runs is picked up by the next round
      const r = toSend(ledger.readAll(), LAB.name, sent);
      tooBig = r.tooBig;
      if (!r.items.length) break;
      for (const it of r.items) { await teamMemoryPut(it); sent.set(it.id, it.line); done += 1; }
    }
    if (done || tooBig) say(`team memory: ${done} line${done === 1 ? "" : "s"} sent${tooBig ? `, ${tooBig} too long or not safe to share (kept here)` : ""}`);
  } catch (e) { say(`team memory: not sent (${(e as Error).message.slice(0, 120)}). The local log is used`); }
}

/** One send at a time. Never throws. */
export function push(): Promise<void> {
  if (!ENABLED) return Promise.resolve();
  pushing ??= run().finally(() => { pushing = undefined; });
  return pushing;
}

/** One read of the table at a time (a slow scan never piles up with the next one). Never throws. */
async function readTable(): Promise<void> {
  try {
    const plan = pullPlan(await teamMemoryScan(), ledger.readAll());
    if (plan.add.length) ledger.append(plan.add);
    for (const p of plan.problems) say(`team memory: part of the table was not read (${p})`);
    const bad = plan.unreadable + plan.refused;
    if (plan.add.length || bad) say(`team memory: ${plan.add.length} line${plan.add.length === 1 ? "" : "s"} taken in or updated, ${bad} not usable`);
  } catch (e) { say(`team memory: not read (${(e as Error).message.slice(0, 120)}). The local log is used`); }
}

/** Brings in the lines of the other labs that this log does not have, and updates the ones they changed. At most once in 5 seconds. Never throws. */
export function pull(): Promise<void> {
  if (!ENABLED) return Promise.resolve();
  if (pulling) return pulling;
  if (Date.now() - lastPull < 5_000) return Promise.resolve();
  pulling = readTable().finally(() => { lastPull = Date.now(); pulling = undefined; });
  return pulling;
}

/** A notice never waits for a slow table: wait at most `ms`; the read goes on in the background and the next notice uses what it brought. */
export async function pullBriefly(ms = 3_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([pull(), new Promise<void>((done) => { timer = setTimeout(done, ms); })]);
  clearTimeout(timer);
}

/** The log was written: send the new lines in a moment (many lines come at once). */
function soon(): void {
  clearTimeout(timer);
  timer = setTimeout(() => { void push(); }, 1_500);
}

/** Starts it: a line written later is sent, and what is in the table now is read. */
export function start(log: (text: string) => void): void {
  if (!ENABLED) return;
  say = log;
  ledger.onWrite(soon);
  void pull().then(push);
  log(`team memory: on (lab ${LAB.name})`);
}
