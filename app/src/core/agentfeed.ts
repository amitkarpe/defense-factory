// The live feed of the agent sidebar (Goal 14): the recent events with a number, and the listeners that watch them. Watch only.
import type { AgentEvent } from "./agentsteps.ts";

export type Listener = (seq: number, e: AgentEvent) => void;
export interface Numbered { seq: number; e: AgentEvent }

/**
 * @param first the number before the first event. The bridge passes the clock, so a restarted bridge never numbers below the
 *              Last-Event-ID that a reconnecting page still holds.
 * @param keep  how many recent events are kept for a sidebar that opens late.
 */
export function createFeed(first = 0, keep = 120) {
  const listeners = new Set<Listener>();
  const recent: Numbered[] = [];
  let seq = first;
  return {
    /** Adds a listener; returns the recent events after `after` (each once) and a function that removes the listener. */
    watch(fn: Listener, after = 0): { recent: Numbered[]; stop: () => void } {
      listeners.add(fn);
      return { recent: recent.filter((r) => r.seq > after), stop: () => void listeners.delete(fn) };
    },
    emit(e: AgentEvent): void {
      const n = ++seq;
      recent.push({ seq: n, e });
      if (recent.length > keep) recent.splice(0, recent.length - keep);
      for (const fn of listeners) { try { fn(n, e); } catch { /* one closed sidebar never stops the agent */ } }
    },
  };
}
