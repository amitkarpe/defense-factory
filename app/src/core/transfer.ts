// Ask the memory, and move it. The memory is the log: a search over its lines, and one file to carry it
// to another Mac. Pure: no network, no file system. An imported file is untrusted input.

import { ANSWER_MARK } from "./personAnswer.ts";
import { NOTE_LABEL, readNote } from "./note.ts";
import type { EntryKind, LedgerEntry } from "./ledger.ts";

// ---------- search ----------

/** Words that carry no meaning in a question such as "what did we do about OpenSSL?". */
const FILLER = new Set(("a about all an and any are at been by can did do does done for from had has have how i in is it its me my of on or our " +
  "please show tell that the there this to us was we were what when where which who why with you").split(" "));

/** The words of a question that are worth searching for. */
export function searchWords(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/[^\p{L}\p{N}._-]+/u).map((w) => w.replace(/^[._-]+|[._-]+$/g, "")).filter((w) => w.length > 1 && !FILLER.has(w)))];
}

/** Everything in a log line that a person may ask about, as one lower-case text. */
function textOf(e: LedgerEntry): string {
  // The day, as a person types it: "11 Nov 2026" and "2026-11-11".
  const day = Number.isNaN(Date.parse(e.at)) ? "" : new Date(e.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  // The line's own id too: a link from a row ("Seen before") finds a line however old it is (Goal Q).
  const parts = [e.id, e.kind, e.what, e.outcome, e.who, day, e.at.slice(0, 10)];
  for (const a of e.answers ?? []) { parts.push(a.file, a.summary ?? "", a.sameAs?.file ?? ""); for (const r of a.rows) parts.push(r.name, r.outcome, ...r.cves); for (const i of a.items ?? []) parts.push(i.pkg, i.cve); }
  for (const r of e.proof?.results ?? []) parts.push(r.server, r.pkg, r.status, ...(r.cves ?? []));
  for (const l of e.proof?.leftOut ?? []) parts.push(l.kind, l.what, ...l.servers, ...l.cves);
  parts.push(...(e.proof?.plan.files ?? []));
  // Goal Q (#594): a saved note and a deferral are found by their CVE numbers and packages, like a fix or a decline.
  // A note's answer words are not searched: a signed-out reader does not get them, and a search must not guess them.
  if (e.note) parts.push(NOTE_LABEL, e.note.label, ...(e.note.pkgs ?? []), ...(e.note.cves ?? []));
  // Goal S (#606): a person's answer is found by its product and CVE numbers. Its sentence is not searched, as for a note.
  if (e.review) parts.push(ANSWER_MARK, e.review.product, e.review.label, ...e.review.cves);
  if (e.deferral) parts.push(e.deferral.label ?? "", e.deferral.key ?? "", ...(e.deferral.evidence?.intel ?? []).map((i) => i.cve));
  return parts.join(" ").toLowerCase();
}

/** The log lines that have every search word, newest first. With no search word: all lines. */
export function searchLog(entries: LedgerEntry[], query: string): LedgerEntry[] {
  const words = searchWords(query);
  if (!words.length) return entries;
  return entries.filter((e) => { const text = textOf(e); return words.every((w) => text.includes(w)); });
}

/**
 * The people a line names: who wrote it, and who approved it (validation #91/3). The "approved" line of a critical fix is written
 * by the second approver, and its text names the first one too: both find it.
 */
export function namesOn(e: LedgerEntry): string[] {
  const p = e.proof ?? e.patch ?? e.image ?? e.rules ?? e.tidy ?? e.containers ?? e.functions;
  return [...new Set([e.who, e.askedBy, p?.approver, e.proof?.secondApprover].filter((n): n is string => !!n))];
}
/** The Audit filter: lines of one kind and/or one person ("" means any). Newest first stays. */
export function filterLog(entries: LedgerEntry[], kind: string, who: string): LedgerEntry[] {
  return entries.filter((e) => (!kind || e.kind === kind) && (!who || namesOn(e).includes(who)));
}

// ---------- export and import ----------

export const EXPORT_FORMAT = "defense-factory-memory";
export const MAX_IMPORT_ENTRIES = 5000;
// "owner-set" (Goal P) is not imported either: the name is from this Mac's people list.
// "review-answer" (Goal S) is not imported: a person confirms only an answer that was given on this Mac.
// "deferred" and "deferral-ended" (Goal I) are not imported, like "fleet-setting": a deferral is one console's own decision, and a copy on another Mac would stand there with no way to end it (Codex P2 on #557).
const KINDS: EntryKind[] = ["drop", "approved", "declined", "rollback", "handled", "hosted", "not-ours", "patch-scan", "patched", "image-made", "image-replace", "image-rollback", "image-deleted", "rule-check", "rule-fix", "cost-check", "tidied", "container-check", "container-fix", "container-proposal", "function-check", "function-fix", "approved-1", "replied", "promoted", "demoted", "explained", "note"];
const OUTCOMES = ["fix", "hosted", "not-ours", "person", "safe", "handled"];

export interface MemoryFile { format: typeof EXPORT_FORMAT; version: 1; exportedAt: string; entries: LedgerEntry[] }

/** The memory as one file: the lab lines of the log. Sample-data lines stay in the browser. */
export function makeExport(entries: LedgerEntry[], now = new Date()): MemoryFile {
  return { format: EXPORT_FORMAT, version: 1, exportedAt: now.toISOString(), entries: entries.filter((e) => e.mode === "LAB") };
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isList = (v: unknown): v is unknown[] => Array.isArray(v);
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isCves = (v: unknown) => isList(v) && v.length <= 500 && v.every((c) => isText(c, 30));

/** True when a proof has the shape that the page and the memory read. A proof that fails is dropped; its line is kept. */
function proofOk(p: unknown): boolean {
  if (!isRecord(p) || !isRecord(p.plan) || !isText(p.plan.digest, 100) || !isText(p.plan.createdAt, 40) || !isList(p.plan.files) || !isList(p.plan.targets)) return false;
  if (!isText(p.finishedAt, 40) || !isList(p.openItems) || !p.openItems.every((o) => isText(o, 2000))) return false;
  if (p.undo !== undefined && !(isList(p.undo) && p.undo.every((u) => isRecord(u) && isText(u.server, 100) && isText(u.state, 20) && isList(u.packages)))) return false;
  if (p.leftOut !== undefined && !(isList(p.leftOut) && p.leftOut.length <= 2000 && p.leftOut.every((l) => isRecord(l) && ["skipped", "person", "unread"].includes(String(l.kind))
    && isText(l.what, 2000) && isText(l.note, 2000) && isList(l.servers) && l.servers.every((x) => isText(x, 100)) && isCves(l.cves) && (l.by === undefined || isText(l.by, 200))))) return false;
  if (p.calls !== undefined && !(isList(p.calls) && p.calls.length <= 2000 && p.calls.every((c) => isText(c, 600)))) return false;
  if (p.scanner !== undefined && !(isRecord(p.scanner) && isText(p.scanner.state, 20) && isText(p.scanner.note, 2000))) return false;
  return isList(p.results) && p.results.length <= 2000 && p.results.every((r) => isRecord(r) && isText(r.server, 100) && isText(r.pkg, 120) && isText(r.fixedVersion, 80)
    && isText(r.status, 20) && isText(r.note, 2000) && typeof r.checks === "number" && (r.cves === undefined || isCves(r.cves))
    && (r.change === undefined || (isRecord(r.change) && isList(r.change.packages))));
}

/** Goal W (#612): a check of the servers is true for this Mac only. A line from another Mac never brings its own. */
function withoutStill(p: NonNullable<LedgerEntry["proof"]>): NonNullable<LedgerEntry["proof"]> {
  const { still: _other, ...rest } = p;
  return rest;
}

function answersOk(a: unknown): boolean {
  return isList(a) && a.length <= 20 && a.every((x) => isRecord(x) && isText(x.file, 200) && isList(x.rows) && x.rows.length <= 600
    && x.rows.every((r) => isRecord(r) && OUTCOMES.includes(String(r.outcome)) && isText(r.name, 200) && isCves(r.cves) && isText(r.appliesTo, 2000)
      && (r.seen === undefined || (isRecord(r.seen) && isText(r.seen.dropId, 80) && isText(r.seen.file, 200) && isText(r.seen.at, 40))))
    && (x.items === undefined || (isList(x.items) && x.items.length <= 600 && x.items.every((i) => isRecord(i) && isText(i.cve, 30) && isText(i.pkg, 120) && isText(i.fixedVersion, 80) && isText(i.severity, 10))))
    && (x.summary === undefined || isText(x.summary, 600)) && (x.unread === undefined || isText(x.unread, 600))
    && (x.sameAs === undefined || (isRecord(x.sameAs) && isText(x.sameAs.dropId, 80) && isText(x.sameAs.file, 200) && isText(x.sameAs.at, 40) && isText(x.sameAs.reason, 600))));
}

/**
 * Reads a memory file for import. Every line is checked; a line that cannot be used is left out and counted.
 * A line that is already in the log (same id) is skipped, so the same file can be imported twice.
 * Imported lines are marked: they were not made on this Mac.
 */
export function readImport(data: unknown, have: Set<string>, now = new Date()): { add: LedgerEntry[]; skipped: number; refused: number; problem: string } {
  const none = { add: [], skipped: 0, refused: 0 };
  if (!isRecord(data) || data.format !== EXPORT_FORMAT || data.version !== 1 || !isList(data.entries)) return { ...none, problem: "This is not a Defense Factory memory file." };
  if (data.entries.length > MAX_IMPORT_ENTRIES) return { ...none, problem: `The file has more than ${MAX_IMPORT_ENTRIES} lines.` };
  const add: LedgerEntry[] = [];
  const seen = new Set<string>();
  let skipped = 0, refused = 0;
  for (const raw of data.entries) {
    const e = isRecord(raw) ? raw : {};
    const ok = isText(e.id, 80) && /^[\w:.-]+$/.test(e.id) && isText(e.at, 40) && !Number.isNaN(Date.parse(e.at)) && KINDS.includes(e.kind as EntryKind) && e.mode === "LAB"
      && isText(e.who, 200) && isText(e.what, 2000) && isText(e.outcome, 2000) && (e.approval === undefined || e.approval === "HUMAN" || e.approval === "TEST")
      && (e.agent === undefined || isText(e.agent, 200)) && (e.notice === undefined || isText(e.notice, 80));
    if (!ok) { refused += 1; continue; }
    // A note is only its checked fields; a "note" line without a usable one is refused, never kept as an empty note.
    const note = e.kind === "note" ? readNote(e.note) : null;
    if (e.kind === "note" && !note) { refused += 1; continue; }
    const id = e.id as string;
    if (have.has(id) || seen.has(id)) { skipped += 1; continue; }
    seen.add(id);
    add.push({ id, at: e.at as string, kind: e.kind as EntryKind, mode: "LAB", who: e.who as string, what: e.what as string, outcome: e.outcome as string,
      ...(e.approval ? { approval: e.approval as LedgerEntry["approval"] } : {}), ...(e.agent ? { agent: e.agent as string } : {}), ...(e.notice ? { notice: e.notice as string } : {}),
      ...(proofOk(e.proof) ? { proof: withoutStill(e.proof as NonNullable<LedgerEntry["proof"]>) } : {}), ...(answersOk(e.answers) ? { answers: e.answers as LedgerEntry["answers"] } : {}),
      ...(note ? { note } : {}), imported: now.toISOString() });
  }
  return { add, skipped, refused, problem: "" };
}
