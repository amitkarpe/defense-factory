// Team memory (Goal 31, Issue #168): this lab's memory lines go to one shared table in the lab account, and the other labs' lines come back.
// Off unless DF_TEAM_MEMORY=1. It never blocks a notice: when the table cannot be reached, the local log answers, as before.
// What a pulled line means is still decided by memory.ts; the lines are marked "imported", and a live finding wins over them.

import { toFile, toSend } from "../app/src/core/team.ts";
import { readImport } from "../app/src/core/transfer.ts";
import { teamMemoryPut, teamMemoryScan } from "./aws.ts";
import { LAB } from "./lab.ts";
import * as ledger from "./ledger.ts";

export const ENABLED = process.env.DF_TEAM_MEMORY === "1";
const sent = new Map<string, string>(); // line id -> the text last put in the table
let pushing: Promise<void> | undefined;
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
    if (done || tooBig) say(`team memory: ${done} line${done === 1 ? "" : "s"} sent${tooBig ? `, ${tooBig} too long to share (kept here)` : ""}`);
  } catch (e) { say(`team memory: not sent (${(e as Error).message.slice(0, 120)}). The local log is used`); }
}

/** One send at a time. Never throws. */
export function push(): Promise<void> {
  if (!ENABLED) return Promise.resolve();
  pushing ??= run().finally(() => { pushing = undefined; });
  return pushing;
}

/** Brings in the lines of the other labs that this log does not have. At most once in 5 seconds. Never throws. */
export async function pull(): Promise<void> {
  if (!ENABLED || Date.now() - lastPull < 5_000) return;
  lastPull = Date.now();
  try {
    const { file, unreadable } = toFile(await teamMemoryScan());
    const read = readImport(file, new Set(ledger.readAll().map((e) => e.id)));
    if (read.add.length) ledger.append(read.add);
    if (read.add.length || unreadable || read.refused) say(`team memory: ${read.add.length} line${read.add.length === 1 ? "" : "s"} taken in, ${unreadable + read.refused} not usable`);
  } catch (e) { say(`team memory: not read (${(e as Error).message.slice(0, 120)}). The local log is used`); }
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
