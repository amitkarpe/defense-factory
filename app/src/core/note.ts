// A saved Explain answer (Goal Q, #594): a person keeps one answer as a note in the log (the existing memory), with its
// sources, the day and the person's name. It is labelled "AI answer, not checked" everywhere. The AI writes nothing:
// the bridge saves its own copy of an answer it gave, only when a person asks. Pure and browser-safe.

import { checkParts, type SourcedPart } from "./sources.ts";

export const NOTE_LABEL = "AI answer, not checked";
export const NOTE_GONE = "This answer is not kept any more. Ask the AI again, then save.";

export interface NoteRecord {
  /** The row the answer was about, in words. */
  label: string;
  pkgs: string[];
  cves: string[];
  /** Each line with its source, as the panel showed it. */
  parts: SourcedPart[];
  /** The reader's trace id, or "". */
  trace: string;
}

const NAME_MAX = 200;
const LIST_MAX = 100;
const CVE_ONE = /^CVE-\d{4}-\d{4,7}$/;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** A package as the log writes it: letters, digits and the usual marks; no markup and no control character. */
const PACKAGE = /^[\p{L}\p{N}@][\p{L}\p{N} ._+@:()\/-]{0,199}$/u;
const CONTROL = /[\u0000-\u001f\u007f]/;
const plain = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

/** The note of one answer, from the checked facts of its row. The CVE numbers and packages are the row's own, never the answer's words. */
export function noteOf(facts: Record<string, unknown>, parts: SourcedPart[], trace: string): NoteRecord {
  const packages = (Array.isArray(facts.packages) ? facts.packages : []).map(record);
  return {
    // Never empty: the import refuses an empty label, so a saved note must always have one.
    label: plain(facts.name, NAME_MAX) || "a row",
    pkgs: [...new Set(packages.map((p) => plain(p.package, NAME_MAX)).filter((p) => PACKAGE.test(p)))].slice(0, LIST_MAX),
    cves: [...new Set(packages.flatMap((p) => plain(p.cves, 4000).toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? []))].slice(0, LIST_MAX),
    parts: checkParts(parts),
    trace,
  };
}

/** A note from a log or a memory file, checked field by field; null when it is not one. */
export function readNote(v: unknown): NoteRecord | null {
  const n = record(v);
  const names = (x: unknown, ok: (s: string) => boolean): string[] | null =>
    Array.isArray(x) && x.length <= LIST_MAX && x.every((s) => typeof s === "string" && s.length <= NAME_MAX && ok(s)) ? (x as string[]) : null;
  const pkgs = names(n.pkgs, (s) => PACKAGE.test(s)), cves = names(n.cves, (s) => CVE_ONE.test(s)), parts = checkParts(n.parts);
  if (typeof n.label !== "string" || !n.label || n.label.length > NAME_MAX || CONTROL.test(n.label) || !pkgs || !cves || !parts.length) return null;
  const trace = typeof n.trace === "string" && /^[0-9a-f]{32}$/.test(n.trace) ? n.trace : "";
  return { label: n.label, pkgs, cves, parts, trace };
}
