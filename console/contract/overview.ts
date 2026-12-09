// The Overview (docs/foundation/M2.md, the Overview slice): one answer for the console's home page.

/** A number of the last 7 days, and how it moved against the 7 days before. */
export interface WeekTile {
  value: number;
  before: number;
}

export interface Overview {
  /** LIVE: now. MOCK: the time of the newest log line. Empty for an empty MOCK log. */
  asOf: string;
  lines: number;
  people: number;
  tiles: {
    read: WeekTile;
    /** Fix runs: approved runs and patch installs, finished or not. */
    runs: WeekTile;
    declined: WeekTile;
    clean: { value: number; of: number };
    person: { value: number };
  };
  /** The 30 days up to `asOf`: notices read and fix runs, per day (Singapore time). */
  trend: { day: string; read: number; runs: number }[];
  /** The log lines of those 30 days, by kind, the most first. */
  byKind: { kind: string; label: string; n: number }[];
  /** Each fix type, on its way to a clean record. */
  types: { id: string; name: string; state: string; stateText: string; streak: number; needed: number }[];
  /** Estate (MOCK only): the accounts with the most resources that need a fix, the most first. */
  accounts: { account: string; n: number }[];
  /** Notices that a person must read. */
  waiting: { id: string; why: string }[];
  fleet: { batch: string; window: string };
  /** Goal AA (#617): the critical notices that are still open, the least time left first. LIVE only; MOCK has none. */
  due: {
    dropId: string;
    file: string;
    /** The reply and the fix: what is left, in words. */
    reply: string;
    fix: string;
    /** overdue: a part that is not done is past its time. soon: one is due in under 24 hours. open: otherwise. */
    state: 'overdue' | 'soon' | 'open';
    /** The moment the clocks count from, in words. Empty for a notice counted from the day it was recorded. */
    from: string;
  }[];
  /** Goal AB (#618): the newest "does it still hold?" answer of every proof of the last 90 days. */
  still: {
    total: number;
    holds: number;
    gone: number;
    notChecked: number;
    unchecked: number;
    newest: string;
  };
}

/** The lab and its AI agent (M5 slice 6), for the Overview. MOCK: none, with the words why. */
export interface LabNow {
  health: { region: string; role: string; approval: string; approver: string; commandsSent: number } | null;
  /** The AI agent's recent steps, newest last, in the old sidebar's words. */
  steps: {
    what: string;
    step: string;
    state: 'running' | 'done' | 'failed';
    seconds: number | null;
    note: string;
  }[];
  words: string;
}
