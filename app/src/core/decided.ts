// What was decided before (Goal Q, #594): one read of records the log already holds, joined by CVE number. No new store.
// Pure and browser-safe. It reports what a line says; it decides nothing and never says that a row is safe or closed.
// A row with no CVE number has no history here: a package name alone does not make it the same question.

import { dayText } from "./intel.ts";
import type { LedgerEntry } from "./ledger.ts";
import { NOTE_LABEL } from "./note.ts";
import { ANSWER_MARK, answerEnded, reasonWords } from "./personAnswer.ts";
import { wentBack } from "./still.ts";

export type DecidedKind = "gone" | "fixed" | "rolled-back" | "not-fixed" | "skipped" | "declined" | "hosted" | "not-ours" | "deferred" | "note" | "answer";

export const DECIDED_WORDS: Record<DecidedKind, string> = {
  gone: "Fixed, then found gone back", fixed: "Fixed", "rolled-back": "Fixed, then rolled back", "not-fixed": "A fix did not complete", skipped: "Left out of a fix",
  declined: "Declined", hosted: "Hosted, no action", "not-ours": "Not ours", deferred: "Deferred",
  note: `Note (${NOTE_LABEL})`,
  answer: ANSWER_MARK,
};

/** One earlier decision, and the line of the log that holds it. */
export interface Decided {
  entryId: string; at: string; who: string; kind: DecidedKind;
  pkgs: string[]; cves: string[];
  /** The approval was a test, not a person's. */
  test?: true;
  /** The line came from a memory file: it was not made on this Mac. */
  imported?: true;
  /** One more plain fact: the servers, or when a deferral ended. */
  note: string;
}

const CVE = /CVE-\d{4}-\d{4,7}/g;
const upper = (list: unknown): string[] => (Array.isArray(list) ? [...new Set(list.filter((c): c is string => typeof c === "string").map((c) => c.toUpperCase()))] : []);
const inWords = (text: string): string[] => upper(text.toUpperCase().match(CVE) ?? []);
const uniq = (list: string[]): string[] => [...new Set(list.filter(Boolean))];
/** The Singapore day of a time; a time that cannot be read is shown as it is. */
const day = (iso: string): string => { const at = Date.parse(iso); return Number.isNaN(at) ? iso : dayText(new Date(at + 8 * 3600_000).toISOString()); };

/** By the time itself, not by its text: an imported line may write its time another way. */
const newest = (a: Decided, b: Decided): number => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);

const STATUS: Partial<Record<string, DecidedKind>> = { fixed: "fixed", "rolled-back": "rolled-back", "not-fixed": "not-fixed", "needs-person": "not-fixed" };

/** The decisions a log holds, newest first. `mode`: only the lines of that mode count (sample lines say nothing about a lab). */
export function decidedIn(entries: readonly LedgerEntry[], mode: "LAB" | "MOCK" = "LAB", now = new Date()): Decided[] {
  const lines = entries.filter((e) => e.mode === mode);
  const drops = new Map(lines.filter((e) => e.answers?.length).map((e) => [e.id, e]));
  const ended = new Map(lines.filter((e) => e.kind === "deferral-ended" && e.deferral).map((e) => [e.deferral!.id, e.at]));
  const out: Decided[] = [];
  for (const e of lines) {
    const base = { entryId: e.id, at: e.at, who: e.who, ...(e.approval === "TEST" ? { test: true as const } : {}), ...(e.imported ? { imported: true as const } : {}) };
    const add = (kind: DecidedKind, pkgs: string[], cves: string[], note = "") => { if (cves.length) out.push({ ...base, kind, pkgs: uniq(pkgs), cves, note }); };
    if (e.kind === "approved" && e.proof) {
      // One record for each package and result: a fix can hold on one server and not on another.
      const by = new Map<string, { kind: DecidedKind; pkg: string; cves: string[]; servers: string[] }>();
      // Goal W (#612): the newest check of this proof, if a person asked for one on this Mac.
      const still = e.imported ? undefined : e.proof.still;
      for (const r of e.proof.results ?? []) {
        const kind = STATUS[r.status] === "fixed" && wentBack(still, r.server, r.pkg) ? ("gone" as const) : STATUS[r.status];
        if (!kind) continue;
        const g = by.get(`${kind}|${r.pkg}`) ?? { kind, pkg: r.pkg, cves: [], servers: [] };
        g.cves = upper([...g.cves, ...(r.cves ?? [])]);
        g.servers = uniq([...g.servers, r.server]);
        by.set(`${kind}|${r.pkg}`, g);
      }
      for (const g of by.values()) {
        // "Holds" is said only when the newest check read every one of these servers and found the fix.
        const held = g.kind === "fixed" && still && g.servers.every((s) => still.rows.some((r) => r.server === s && r.pkg === g.pkg && r.state === "holds"));
        add(g.kind, [g.pkg], g.cves, held ? `${g.servers.join(", ")}. Held when checked on ${day(still.at)}.` : g.servers.join(", "));
      }
      for (const l of e.proof.leftOut ?? []) if (l.kind === "skipped") add("skipped", [l.what.split(" → ")[0]], upper(l.cves), (l.servers ?? []).join(", "));
    } else if (e.kind === "declined") {
      // Only the bridge's own "Not fixed:" list counts: a CVE number in a person's typed reason is not what was declined.
      const at = e.outcome.lastIndexOf("Not fixed:");
      add("declined", [...`${e.what}`.matchAll(/([A-Za-z0-9._+-]+) → /g)].map((m) => m[1]), at < 0 ? [] : inWords(e.outcome.slice(at)));
    } else if (e.kind === "hosted" || e.kind === "not-ours") {
      const rows = (e.notice ? drops.get(e.notice)?.answers ?? [] : []).flatMap((a) => a.rows ?? []).filter((r) => r.outcome === e.kind && !r.seen?.confirmed); // a row confirmed earlier keeps its own line
      for (const r of rows) add(e.kind, [r.name], upper(r.cves));
    } else if (e.kind === "note" && e.note) {
      add("note", e.note.pkgs ?? [], upper(e.note.cves));
    } else if (e.kind === "review-answer" && e.review) {
      const a = e.review;
      add("answer", [a.product], upper(a.cves), `${reasonWords(a.reason)}, for ${a.label}. ${answerEnded(a, now) ? `It ended on ${day(a.until)}.` : `Until ${day(a.until)}.`}`);
    } else if (e.kind === "deferred" && e.deferral) {
      const d = e.deferral;
      const gone = ended.get(d.id);
      const note = gone ? `Ended by a person on ${day(gone)}.` : Date.parse(d.until) <= now.getTime() ? `The wait ended on ${day(d.until)}.` : `Until ${day(d.until)}. The finding stays open.`;
      add("deferred", [d.key.replace(/^[a-z]+:/, "").replace(/@[^@]*$/, "")], upper((d.evidence?.intel ?? []).map((i) => i.cve)), note);
    }
  }
  return out.sort(newest);
}

/** The earlier decisions that name one of these CVE numbers; the ones that name the same package come first. Newest first inside each. */
export function decidedFor(all: readonly Decided[], row: { pkg?: string; cves: readonly string[] }): Decided[] {
  const asked = new Set(row.cves.map((c) => c.toUpperCase()));
  const same = (d: Decided) => !!row.pkg && d.pkgs.some((p) => p.toLowerCase() === row.pkg!.toLowerCase());
  return all.filter((d) => d.cves.some((c) => asked.has(c))).sort((a, b) => Number(same(b)) - Number(same(a)) || newest(a, b));
}
