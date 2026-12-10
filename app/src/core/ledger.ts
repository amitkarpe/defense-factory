// The log behind the Audit tab: every drop and every decision leaves a line.
// Sample runs stay in this browser. Lab runs are kept on disk by the bridge (bridge/ledger.ts).

import type { Change, Mode, Plan, TargetResult } from "./run.ts";
import type { NoticeAnswer } from "./notice.ts";
import type { FixGroup, MatchResult } from "./match.ts";
import type { PatchProof } from "./patching.ts";
import type { ImageMade, ImageProof } from "./images.ts";
import type { RuleProof } from "./rules.ts";
import type { TidyProof } from "./costs.ts";
import type { Trail } from "./trail.ts";
import type { AutoRun, EarnedNote } from "./earned.ts";
import type { Batch } from "./batches.ts";
import type { DeferralNote } from "./deferral.ts";
import type { NoteRecord } from "./note.ts";
import type { OwnerNote } from "./owner.ts";
import type { AnswerNote } from "./personAnswer.ts";
import type { StillCheck } from "./still.ts";
import type { FleetNote } from "./fleet.ts";
import type { ContainerProof } from "./containers.ts";
import type { FunctionProof } from "./functions.ts";
import type { ShieldProof } from "./shield.ts";
import { plural } from "./plural.ts";
import { SAMPLE_ENGINEER } from "./sample.ts";

/**
 * "handled": the dropped advisory was handled before; no new task was started.
 * "hosted" and "not-ours": a person confirmed that a notice needs no action. Only this line is written; nothing is sent anywhere.
 * "patch-scan": someone asked Patch Manager to scan the servers. "patched": an approved install of the missing patches (Operations tab).
 * "image-made": a patched server was copied to an image. "image-replace": an approved replace of the servers from it.
 * "image-rollback": the servers went back to the image before. "image-deleted": old images of this project were deleted.
 * "rule-check": Prowler checked the lab account (read-only). "rule-fix": approved fixes for failed rules on this project's resources.
 * "approved-1": the first approval of a critical fix; it waits for a manager, and nothing has run. The second approval is the "approved" line.
 * "replied": a person said that the reply for a notice was sent. It stops the 72-hour clock of a critical notice.
 * "cost-check": the lab account was read for things that cost money for nothing. "tidied": an approved delete of this project's own leftovers.
 * "container-check": the images of this lab's own repo were scanned for known vulnerabilities (read-only).
 * "container-fix": approved rebuilds of old images of this lab's own repo on the newest base, as new tags, with the proof of two sources.
 * "container-proposal": an approved fix of an image was written as a proposed Dockerfile change in a DF-owned folder (Goal E, #533). Nothing was pushed, no pull request was opened, no other repository was written.
 * "function-check": the Lambda functions of this lab were read and their code scanned (read-only). "function-fix": approved fixes of this lab's own functions (runtime, library), with the proof of two sources.
 * "fleet-setting": a manager changed how a fleet is fixed (the batch size, the restart window). The newest line of each is the setting (Goal 33).
 * "explained": the AI reader explained one notice row from its own fields (Goal F, #467). Read only: nothing was sent to a server. The line carries the reader's trace id.
 * "window-override": a manager started a fix that restarts a server while the restart window was closed, with a reason (Goal 33).
 * "deferred": a person recorded that they wait on one "Defer for now" row until a day, with a reason (Goal I, #556). "deferral-ended": a person ended it. Nothing runs and nothing is sent; the finding stays open.
 * "note": a person saved one Explain answer as a note (Goal Q, #594). It is an AI answer, not checked. Nothing runs.
 * "review-answer": a person answered a "Needs review" line (Goal S, #606). Their word, not a proof: nothing runs and nothing closes.
 * "owner-set": a person picked the owner of one row from the people list (Goal P, #593). Nothing runs and nothing is approved.
 * "shielded": an approved shield (Goal Y, #619): one service of a short list was stopped and disabled, and/or one inbound rule of this project's own security group was removed. It is NOT a fix: the flaw is still in the package. The proof can be undone. "unshielded": a person undid it.
 * "promoted": a fix type with a clean record may run with no Approve from now on. "demoted": it waits for Approve again (a fix did not hold, or a person stopped it).
 */
export type EntryKind = "drop" | "approved" | "declined" | "rollback" | "handled" | "hosted" | "not-ours" | "patch-scan" | "patched"
  | "image-made" | "image-replace" | "image-rollback" | "image-deleted" | "rule-check" | "rule-fix" | "cost-check" | "tidied" | "container-check" | "container-fix" | "container-proposal" | "function-check" | "function-fix" | "approved-1" | "shielded" | "unshielded" | "replied" | "deferred" | "deferral-ended" | "owner-set" | "note" | "review-answer" | "promoted" | "demoted" | "fleet-setting" | "window-override" | "explained";

/** HUMAN: a person pressed Approve. TEST: an agent pressed it in a lab test; never counted as a human approval. */
export type Approval = "HUMAN" | "TEST";

/** The second, slower check: does the scanner agree that the finding is gone? */
export interface ScannerCheck {
  state: "waiting" | "agrees" | "disagrees" | "not-checked"; at: string; note: string;
  /** How many servers were asked, once each, to let the scanner look again now. */
  asked?: number;
  /** Seconds from the end of the fix to the scanner's agreement. */
  seconds?: number;
  /** What was usual for this type of fix when it ended, in seconds: learned from earlier fixes in the log (Goal 17). */
  usual?: number;
}

/** "40 seconds", "about 6 minutes". */
export function showSeconds(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  return `about ${Math.round(seconds / 60)} minutes`;
}

/**
 * How long to wait before asking the scanner again: short at first, longer later, never above the cap.
 * It depends only on the time since the fix, so the wait picks up correctly after a restart of the bridge.
 */
export function scannerPause(elapsedMs: number, capMs = 180_000): number {
  return Math.round(Math.min(capMs, Math.max(Math.min(30_000, capMs), elapsedMs / 4)));
}

/**
 * A roll-back that the page offers after a fix stopped half-way: it takes back a confirmed
 * change on a server where a later fix did not complete. A person decides; nothing rolls back alone.
 * `how` (Goal 17): "snapshot" puts the whole server back to the disk snapshot taken before the fix; the server restarts once.
 * It is used for a fix that restarted the server, and when the earlier version of a package is gone. Absent: the package change is undone on the server.
 */
export interface Undo extends Change {
  server: string;
  pkg: string;
  /** The server's number for the change. 0 on a snapshot roll-back. */
  transaction: number;
  state: "offered" | "running" | "done" | "failed" | "unknown";
  note: string;
  how?: "snapshot";
}

/**
 * The roll-backs to offer: confirmed changes on servers where another fix of the same run did not complete,
 * or that were not healthy after their batch (`sick`).
 * A server with a restart fix goes back as a whole, to the snapshot taken before the fix (`snapshots`: the servers that have one).
 * With no snapshot, a restart fix is left to a person, as before.
 */
export function undosFor(results: TargetResult[], sick: string[] = [], snapshots: string[] = []): Undo[] {
  const broken = new Set([...results.filter((r) => r.status === "not-fixed" || r.status === "needs-person").map((r) => r.server), ...sick]);
  const out: Undo[] = [];
  for (const server of new Set(results.map((r) => r.server))) {
    if (!broken.has(server)) continue;
    const changed = results.filter((r) => r.server === server && r.status === "fixed" && r.change?.packages.length);
    if (changed.some((r) => r.restart) && snapshots.includes(server)) { out.push(snapshotUndo(server, changed)); continue; }
    out.push(...changed.filter((r) => !r.restart && r.change?.transaction)
      .map((r) => ({ server: r.server, pkg: r.pkg, transaction: r.change!.transaction!, packages: r.change!.packages, state: "offered" as const, note: "" })));
  }
  return out.reverse(); // the newest change goes back first
}

/** One roll-back of a whole server to the snapshot taken before the fix. It covers every change of the run on that server. */
export function snapshotUndo(server: string, changed: TargetResult[]): Undo {
  return { server, pkg: changed.map((r) => r.pkg).join(", "), transaction: 0, packages: changed.flatMap((r) => r.change?.packages ?? []), how: "snapshot", state: "offered", note: "" };
}

/**
 * After a roll-back: a package change that could not be undone on the server (the earlier version is gone, or the result is not known)
 * can still go back with the snapshot taken before the fix. Returns the new offers, one for each such server that has a snapshot.
 */
export const NOT_STARTED_NOTE = "Not started, because an earlier roll-back did not complete. A person decides.";

export function snapshotFallback(results: TargetResult[], undo: Undo[], snapshots: string[]): Undo[] {
  // An undo that was never tried (NOT_STARTED_NOTE) does not count: the package roll-back is not out of ways yet.
  const stuck = new Set(undo.filter((u) => !u.how && (u.state === "unknown" || (u.state === "failed" && u.note !== NOT_STARTED_NOTE))).map((u) => u.server));
  return [...stuck].filter((server) => snapshots.includes(server) && !undo.some((u) => u.server === server && u.how === "snapshot"))
    .map((server) => snapshotUndo(server, results.filter((r) => r.server === server && r.status === "fixed" && r.change?.packages.length)))
    .filter((u) => u.packages.length > 0);
}

/**
 * An affected item that this fix did not close. Every one is on the proof, so an auditor sees the whole advisory:
 * "skipped": a person left it out on purpose (by whom). "person": this tool cannot fix it. "unread": a row or a file could not be read.
 */
export interface LeftOut { kind: "skipped" | "person" | "unread"; what: string; servers: string[]; cves: string[]; note: string; by?: string }

/** The problems that are rows or files we could not read. A problem of the product register is not an advisory row. */
export const unreadRows = (problems: string[]): string[] => problems.filter((p) => !p.startsWith("Product register:"));

/** Everything in the dropped files that the chosen fix leaves open. Same on sample data and in the lab. */
export function leftOutOf(match: MatchResult, chosen: FixGroup[], problems: string[], by: string, answers: NoticeAnswer[] = []): LeftOut[] {
  const picked = new Set(chosen.map((g) => g.id));
  return [
    ...match.groups.filter((g) => !picked.has(g.id)).map((g): LeftOut => ({ kind: "skipped", what: `${g.pkg} → ${g.fixedVersion}`, servers: g.servers.map((s) => s.name), cves: g.cves, by,
      note: g.restart ? "Not chosen: it needs a restart." : "Not chosen." })),
    ...match.needsPerson.map((p): LeftOut => ({ kind: "person", what: p.pkg, servers: [p.server], cves: p.cves, note: p.reason })),
    ...(match.register ?? []).filter((r) => r.outcome === "person").map((r): LeftOut => ({ kind: "person", what: r.product ?? r.name, servers: [], cves: r.cves, note: r.reason })),
    ...(match.unchecked ?? []).map((u): LeftOut => ({ kind: "person", what: u, servers: [], cves: [], note: "Could not be checked, because no lab server answered." })),
    ...answers.filter((a) => a.unread).map((a): LeftOut => ({ kind: "unread", what: a.file, servers: [], cves: [], note: a.unread! })),
    ...unreadRows(problems).map((p): LeftOut => ({ kind: "unread", what: p, servers: [], cves: [], note: "Could not be read. A person reads it." })),
  ];
}

/** The CVE numbers of declined groups, for the Audit line, so a search by CVE number finds the decline too. Empty when there are none. */
export function notFixed(groups: FixGroup[]): string {
  const cves = [...new Set(groups.flatMap((g) => g.cves))].sort();
  return cves.length ? `. Not fixed: ${cves.join(", ")}` : "";
}


/** One line for the "Still open" list. */
export function leftOutText(l: LeftOut): string {
  const where = l.servers.length ? `${l.servers.join(", ")}: ` : "";
  if (l.kind === "skipped") return `${where}${l.what} skipped on purpose${l.by ? ` by ${l.by}` : ""}. ${l.note}`;
  if (l.kind === "unread") return `Could not read: ${l.what}${l.note.startsWith("Could not be read") ? "" : `. ${l.note}`}`;
  return `${where}${l.what}. ${l.note}`;
}

/** A short sum for the Audit line: "Skipped on purpose: lodash (2 servers). Could not read: 1 row". Empty when nothing is left out. */
export function leftOutSum(items: LeftOut[]): string {
  const skipped = items.filter((l) => l.kind === "skipped");
  const person = items.filter((l) => l.kind === "person").length;
  const unread = items.filter((l) => l.kind === "unread").length;
  return [skipped.length ? `Skipped on purpose: ${skipped.map((l) => `${l.what.split(" → ")[0]} (${plural(l.servers.length, "server")})`).join(", ")}` : "",
    person ? `Needs a person: ${plural(person, "item")}` : "", unread ? `Could not read: ${plural(unread, "row")}` : ""].filter(Boolean).join(". ");
}

export interface Proof {
  plan: Plan;
  results: TargetResult[];
  finishedAt: string;
  openItems: string[];
  /** Goal O, milestone 3: the patch call of each approved group, as it was read when the notice was recorded. */
  calls?: string[];
  /** Every affected item that this fix did not close: skipped on purpose, needs a person, or could not be read. */
  leftOut?: LeftOut[];
  /** The fields below are absent on sample runs. */
  mode?: Mode;
  approver?: string;
  approval?: Approval;
  /** What made the change. */
  doer?: string;
  /** What checked the result. */
  reviewer?: string;
  scanner?: ScannerCheck;
  /** The newest "does it still hold?" check a person asked for (Goal W, #612). The servers were read; nothing was changed. */
  still?: StillCheck;
  /** One or two plain sentences written by the AI agent. It reads; it never runs anything. */
  summary?: string;
  /** Roll-backs offered after a fix that stopped half-way, and what became of them. */
  undo?: Undo[];
  /** On a critical fix (Goal 8): the manager who gave the second approval. `approver` is then the first approval. */
  secondApprover?: string;
  /** On a critical fix: why it was critical, and when the notice arrived (the 7-day clock starts there). */
  critical?: { why: string[]; receivedAt: string };
  /** The batches of the fix (Goal 17): the first server alone, then two at a time, each with its health check. Lab only. */
  batches?: Batch[];
  /** The servers whose disk has a snapshot from just before the fix (Goal 17). A roll-back can use it. Names only. */
  snapshots?: string[];
  /** How many servers got a disk snapshot right before the fix (validation #75/5). Absent on older proofs. */
  snapshotsTaken?: number;
  /** How many of those snapshots were deleted again. Absent while they are kept for a roll-back. */
  snapshotsDeleted?: number;
  /** Set when the fix started with no Approve (Goal 11): the promotion that allowed it. `approver` is then the person who dropped the notice. */
  auto?: AutoRun;
}

export interface LedgerEntry {
  id: string;
  at: string;
  kind: EntryKind;
  mode: Mode;
  who: string;
  what: string;
  outcome: string;
  proof?: Proof;
  approval?: Approval;
  /** MOCK request lines: the person who asked, when another person approved (the Audit person filter finds both). */
  askedBy?: string;
  /** What the AI agent used for this line, when it was used. Example: "AI agent: 1 call, 900 tokens in, 120 out". */
  agent?: string;
  /** On the line of a drop: the answer for each dropped file. */
  answers?: NoticeAnswer[];
  /** On a "patched" line: the patch state before and after. */
  patch?: PatchProof;
  /** On an "image-replace" or "image-rollback" line: each server's image and patch state before and after. */
  image?: ImageProof;
  /** On an "image-made" line, once it ended (Goal 32): whether the image was made, and the builder is online again. */
  made?: ImageMade;
  /** On a "rule-fix" line: each fix, and what Prowler said before and after. */
  rules?: RuleProof;
  /** On a "shielded" line: what was stopped or removed, the read-back, and the undo (Goal Y, #619). */
  shield?: ShieldProof;
  /** On a "container-fix" line: each image rebuilt, and what Trivy and the Amazon Linux advisories say library by library. */
  containers?: ContainerProof;
  /** On a "function-fix" line: each function fixed, and what Trivy and OSV say library by library. */
  functions?: FunctionProof;
  /** On a "tidied" line: what was deleted, the read-back, and the money saved each month. */
  tidy?: TidyProof;
  /** The AWS session this line's work ran as, when the bridge worked as its own role (Goal 15). With people: the picked name. */
  awsSession?: string;
  /** With `awsSession`: when the request behind this line began, and when its work ended (the first change of the line). */
  began?: string;
  ended?: string;
  /** AWS's own record of this line (CloudTrail event history), kept once the time of the action is over. */
  trail?: Trail;
  /** On an "approved", "patched", "image-made" or "rule-fix" line that started with no Approve (Goals 11 and 32): the promotion that allowed it. */
  auto?: AutoRun;
  /** On a "promoted" or "demoted" line: the fix type, and the limit or the reason. */
  earned?: EarnedNote;
  /** On a "fleet-setting" line: the new value (Goal 33). */
  fleet?: FleetNote;
  /** On a "deferred" or "deferral-ended" line: the deferral (Goal I, #556). */
  deferral?: DeferralNote;
  /** On an "owner-set" line: the row and the name picked (Goal P, #593). */
  owner?: OwnerNote;
  /** On a "review-answer" line: a person's answer to a "Needs review" line (Goal S, #606). */
  review?: AnswerNote;
  /** On a "note" line: the saved answer (Goal Q, #594). */
  note?: NoteRecord;
  /** On a decision: the id of the drop line it belongs to. */
  notice?: string;
  /** Set on a line that came from a memory file: when it was imported. It was not made on this Mac. */
  imported?: string;
}

/** One line of the log file: a new entry, or a change of an earlier one. */
export type LogLine = { type: "entry"; entry: LedgerEntry } | { type: "patch"; id: string; patch: Partial<LedgerEntry> };

/**
 * The text of the log file as its entries, newest first. A damaged line is skipped, not fatal. A change for an id that is
 * not there is dropped, and the first `ended` of a line stays. Lines with the same time keep the order of the file.
 * The bridge and the console server read the log through this one function (Foundation M1), so they cannot disagree.
 */
export function foldLog(text: string): LedgerEntry[] {
  const byId = new Map<string, LedgerEntry>();
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    try {
      const line = JSON.parse(raw) as LogLine;
      if (line.type === "entry") byId.set(line.entry.id, line.entry);
      else if (line.type === "patch" && byId.has(line.id)) {
        const now = byId.get(line.id)!;
        byId.set(line.id, { ...now, ...line.patch, ...(now.ended ? { ended: now.ended } : {}) }); // the first `ended` stays
      }
    } catch { /* skip */ }
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
}

export interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

const KEY = "defense-factory.ledger.v1";
/** The person of the page's own log, which only sample data writes (the lab bridge names its own people). Also the proof page's fallback for a sample proof with no approver. */
export const OPERATOR = SAMPLE_ENGINEER;

/** Lines that record no approval: reading files, and checks that change nothing. */
export const NO_APPROVAL: ReadonlySet<EntryKind> = new Set<EntryKind>(["drop", "handled", "explained", "deferred", "deferral-ended", "owner-set", "note", "review-answer", "patch-scan", "rule-check", "cost-check", "container-check", "function-check"]);
/** The name the bridge gives the actor of a lab test. With a people list: "TEST approval by agent, as <person>". */
export const TEST_ACTOR = "TEST approval by agent";
/**
 * The name on an Audit line. In a lab test the bridge names the actor TEST_ACTOR (or "…, as <person>").
 * A line with no approval must not say "approval" (validation #61/10): it shows the person, or "Test agent".
 */
export function whoShown(e: Pick<LedgerEntry, "kind" | "who">): string {
  if (!NO_APPROVAL.has(e.kind)) return e.who;
  if (e.who === TEST_ACTOR) return "Test agent";
  return e.who.startsWith(`${TEST_ACTOR}, as `) ? e.who.slice(TEST_ACTOR.length + 5) : e.who;
}

export function readLedger(store: Store): LedgerEntry[] {
  try {
    const raw = store.getItem(KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? (data as LedgerEntry[]) : [];
  } catch { return []; }
}

/** Changes one line of a store in place (the sample's "does it still hold?" check keeps its answer on the proof). */
export function patchEntry(store: Store, id: string, change: Partial<LedgerEntry>): void {
  const next = readLedger(store).map((e) => (e.id === id ? { ...e, ...change } : e));
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the page still works */ }
}

/** `who` is the operator unless another person is named (on sample data: the sample manager promotes). */
export function addEntry(store: Store, entry: Omit<LedgerEntry, "id" | "at" | "who"> & { at?: string; who?: string }): LedgerEntry[] {
  const at = entry.at ?? new Date().toISOString();
  const full: LedgerEntry = { ...entry, at, who: entry.who ?? OPERATOR, id: `${at}-${Math.random().toString(36).slice(2, 8)}` };
  const next = [full, ...readLedger(store)].slice(0, 200);
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the page still works */ }
  return next;
}

export function updateEntry(store: Store, id: string, patch: Partial<Pick<LedgerEntry, "outcome" | "proof">>): LedgerEntry[] {
  const next = readLedger(store).map((e) => (e.id === id ? { ...e, ...patch } : e));
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the page still works */ }
  return next;
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const COUNTED = /\b(\d+|no|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:[a-z-]+\s+){0,2}?(items?|issues?|findings?|packages?|problems?|things?|servers?)\b/gi;
const OPEN_WORDS = /\b(open|remain|remains|remaining|left|unresolved|outstanding|pending)\b/i;
/** "fixed" or "patched", not "not fixed". */
const FIXED_WORDS = /\b(?<!not\s)(?<!n't\s)(?:fixed|patched)\b/i;

const countOf = (word: string) => (/^\d+$/.test(word) ? Number(word) : word === "zero" ? 0 : NUMBER_WORDS.indexOf(word));

/**
 * True when the AI summary of a proof gives no wrong number of open items (validation #64/5). In a sentence that speaks
 * of open items, the count nearest before the open word ("four items remain open") must be all `open` items of the proof.
 * A breakdown after it ("two skipped, two need a person") and a summary that gives no number are fine.
 * With `servers` (validation #75/1) a count of servers is checked too: "one server remains open" against the open servers,
 * and "three servers were fixed" against the fixed servers.
 */
export function summaryCountOk(summary: string, open: number, servers?: { open: number; fixed: number }): boolean {
  for (const sentence of summary.split(/(?<=[.!?])\s+/)) {
    const counts = [...sentence.matchAll(COUNTED)];
    const nearest = (at: number) => counts.filter((c) => c.index! < at).pop();
    const isServer = (m: RegExpMatchArray) => m[2].toLowerCase().startsWith("server");
    const at = sentence.search(OPEN_WORDS);
    if (at >= 0) {
      const m = nearest(at) ?? counts[0];
      if (!m) continue;
      if (isServer(m)) { if (servers && countOf(m[1].toLowerCase()) !== servers.open) return false; continue; }
      if (countOf(m[1].toLowerCase()) !== open) return false;
      continue;
    }
    const fixedAt = sentence.search(FIXED_WORDS);
    if (fixedAt < 0 || !servers) continue;
    // Only a count that is the subject of "fixed" ("three servers were fixed"), not one of another clause ("on four servers; two were fixed").
    const m = nearest(fixedAt);
    const between = m ? sentence.slice(m.index! + m[0].length, fixedAt) : "";
    if (m && isServer(m) && !/[;,:]/.test(between) && between.length <= 24 && countOf(m[1].toLowerCase()) !== servers.fixed) return false;
    // A count right after the verb is its object: "The fix patched three servers", "wget was fixed on two servers" (Codex on PR 78).
    const verbEnd = fixedAt + FIXED_WORDS.exec(sentence)![0].length;
    const object = counts.find((c) => c.index! >= verbEnd);
    if (object && isServer(object) && /^\s+(?:on\s+)?(?:all\s+)?$/i.test(sentence.slice(verbEnd, object.index!)) && countOf(object[1].toLowerCase()) !== servers.fixed) return false;
  }
  return true;
}

/** The servers that a proof leaves open (a result that is not fixed, or an item left out) and the servers it fixed. */
export function serverCounts(proof: Proof): { open: number; fixed: number } {
  const sum = summarize(proof.results);
  const open = new Set([...proof.results.filter((r) => r.status !== "fixed").map((r) => r.server), ...(proof.leftOut ?? []).flatMap((l) => l.servers)]);
  return { open: open.size, fixed: sum.fixed };
}

/** The open items of a proof by kind, for the AI summary: it copies these numbers and does not count by itself. */
export function openCounts(notFixed: string[], leftOut: LeftOut[] = []): { still_open_total: number; not_fixed: number; skipped_on_purpose: number; needs_a_person: number; could_not_read: number } {
  const kind = (k: LeftOut["kind"]) => leftOut.filter((l) => l.kind === k).length;
  return { still_open_total: notFixed.length + leftOut.length, not_fixed: notFixed.length, skipped_on_purpose: kind("skipped"), needs_a_person: kind("person"), could_not_read: kind("unread") };
}

export function summarize(results: TargetResult[]): { fixed: number; total: number; open: string[] } {
  const servers = new Map<string, boolean>();
  const open: string[] = [];
  for (const r of results) {
    const ok = r.status === "fixed";
    servers.set(r.server, (servers.get(r.server) ?? true) && ok);
    // A change that was taken back leaves its CVEs open again: they are named (validation #75/1).
    if (!ok) open.push(`${r.server}: ${r.pkg}.${r.status === "rolled-back" && r.cves?.length ? ` Rolled back: ${r.cves.join(", ")} ${r.cves.length === 1 ? "is" : "are"} open again.` : ""} ${r.note}`);
  }
  return { fixed: [...servers.values()].filter(Boolean).length, total: servers.size, open };
}

/**
 * The results after the roll-backs that completed (Goal 17): a server that went back to its snapshot, or a package change
 * that was taken back, is "rolled-back". Each result changes once; the rest stay as they are.
 */
export function rolledBackResults(results: TargetResult[], undo: Undo[] = []): TargetResult[] {
  return results.map((r) => {
    if (r.status !== "fixed") return r;
    const u = undo.find((x) => x.state === "done" && x.server === r.server && (x.how === "snapshot" || x.pkg === r.pkg));
    if (!u) return r;
    return { ...r, status: "rolled-back" as const, note: u.how === "snapshot" ? `${r.note} Then the server went back to the snapshot taken before the fix.`
      : `${r.note} Then rolled back to ${[...new Set(u.packages.map((k) => k.from))].join(", ")}.` };
  });
}

/**
 * A proof after a roll-back (validation #75/1): everything it says is worked out again from the results, so a server that went
 * back is "Still open" with its CVEs, is not counted as fixed, and is not in the scanner's second check. An AI summary that
 * was written before the roll-back is removed: it counted the servers as they were then (the bridge writes a new one).
 * The same proof comes back unchanged when no roll-back completed since it was written.
 */
export function afterRollback(proof: Proof): Proof {
  const results = rolledBackResults(proof.results, proof.undo);
  const back = results.filter((r, i) => r !== proof.results[i]);
  // A proof with no roll-back keeps its own list as it was written (an old proof may hold lines this code does not make).
  if (!results.some((r) => r.status === "rolled-back")) return proof;
  const openItems = [...summarize(results).open, ...(proof.leftOut ?? []).map(leftOutText)];
  if (!back.length && openItems.length === proof.openItems.length && openItems.every((o, i) => o === proof.openItems[i])) return proof;
  const next: Proof = { ...proof, results, openItems };
  if (back.length) {
    delete next.summary;
    const s = proof.scanner;
    // The scanner looked at these servers while they were fixed. That no longer holds for them. One sentence names them all.
    if (s && (s.state === "agrees" || s.state === "disagrees")) {
      const said = /^(.*?) Rolled back after this check, so not part of it: (.*)\.$/.exec(s.note);
      const servers = [...new Set([...(said ? said[2].split(", ") : []), ...back.map((r) => r.server)])];
      next.scanner = { ...s, note: `${said ? said[1] : s.note} Rolled back after this check, so not part of it: ${servers.join(", ")}.` };
    }
    if (!results.some((r) => r.status === "fixed") && s?.state === "waiting")
      next.scanner = { ...s, state: "not-checked", note: "The changes were rolled back, so there was nothing for the scanner to confirm." };
  }
  return next;
}

/** The CVEs on each server that are fixed now: the scanner's second check looks only for these. A rolled-back server is not in it. */
export function scannerPairs(results: TargetResult[]): Set<string> {
  return new Set(results.filter((r) => r.status === "fixed").flatMap((r) => (r.cves ?? []).map((c) => `${r.server}|${c}`)));
}
