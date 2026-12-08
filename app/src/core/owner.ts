// The owner of one finding (Goal P, milestone 3, Issue #593): a person picks a name from the people list for one row.
// Pure: the bridge, the console and the tests use the same rules. A picked name is not a sign-in, it approves nothing and
// it changes no call and no verdict. "" means nobody.
import type { LedgerEntry } from "./ledger.ts";

/** What a person sends, and what the "owner-set" log line keeps. */
export interface OwnerNote { key: string; label: string; owner: string }
export interface OwnerFact extends OwnerNote { who: string; at: string }

export const NOT_ON_LIST = "Pick a name from the people list.";

/** The identity of a row, as a deferral writes it: a word, a colon, then letters, digits and . _ : @ / + - */
const KEY = /^[a-z]{3,12}:[A-Za-z0-9._:@/+-]{1,200}$/;
const CONTROL = /[\u0000-\u001f]/;
const word = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length <= max && !CONTROL.test(s) ? s : null;
};

/** The pick a person sent, checked. Whether the name is on the people list is the caller's check. */
export function parseOwner(raw: unknown): { ok: true; value: OwnerNote } | { ok: false; message: string } {
  const f = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const key = word(f.key, 210), label = word(f.label, 120);
  if (!key || !KEY.test(key)) return { ok: false, message: "Name the row." };
  if (!label) return { ok: false, message: "Name the row in words." };
  const owner = typeof f.owner === "string" ? word(f.owner, 80) : null;
  if (owner === null) return { ok: false, message: NOT_ON_LIST };
  return { ok: true, value: { key, label, owner } };
}

/** The owner each row has now: the newest "owner-set" line of the row. A row whose newest line names nobody keeps that fact. */
export function ownersIn(log: LedgerEntry[]): Map<string, OwnerFact> {
  const out = new Map<string, OwnerFact>();
  for (const e of [...log].sort((a, b) => a.at.localeCompare(b.at))) {
    if (e.kind === "owner-set" && e.owner) out.set(e.owner.key, { ...e.owner, who: e.who, at: e.at });
  }
  return out;
}
