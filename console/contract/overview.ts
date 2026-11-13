// The Overview (docs/foundation/M2.md, the Overview slice): one answer for the console's home page.

/** A number of the last 7 days, and how it moved against the 7 days before. */
export interface WeekTile {
  value: number;
  before: number;
}

export interface Overview {
  /** The time of the newest log line: "as of". Empty for an empty log. */
  asOf: string;
  lines: number;
  people: number;
  tiles: {
    read: WeekTile;
    fixed: WeekTile;
    declined: WeekTile;
    clean: { value: number; of: number };
    person: { value: number };
  };
  /** The 30 days up to `asOf`: notices read and fixes done, per day (Singapore time). */
  trend: { day: string; read: number; fixed: number }[];
  /** The log lines of those 30 days, by kind, the most first. */
  byKind: { kind: string; label: string; n: number }[];
  /** Each fix type, on its way to a clean record. */
  types: { id: string; name: string; state: string; stateText: string; streak: number; needed: number }[];
  /** Estate (MOCK only): the accounts with the most resources that need a fix, the most first. */
  accounts: { account: string; n: number }[];
  /** Notices that a person must read. */
  waiting: { id: string; why: string }[];
  fleet: { batch: string; window: string };
}
