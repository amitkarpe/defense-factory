// Every notice gets an answer. This turns the result of a drop into one answer per file (notice),
// and later into the reply page for the team that sent the notice. Pure: no network, no file system.

import type { AdvisoryItem, Severity } from "./advisory.ts";
import type { LedgerEntry, Proof } from "./ledger.ts";
import type { CriticalCve } from "./critical.ts";
import { groupCovers, personCovers, type MatchResult, type PersonItem } from "./match.ts";
import { versionsOf, type Installed } from "./lab.ts";
import { compareVersionRelease, parseEvr, showEvr } from "./rpm.ts";
import { askRegister, registerRows, splitEntry, type Register, type RegisterRow } from "./register.ts";

/** The four outcomes of Goal 4, plus two that need nothing: already safe, and handled before. */
export type Outcome = "fix" | "hosted" | "not-ours" | "person" | "safe" | "handled";

export const OUTCOME_LABEL: Record<Outcome, string> = {
  fix: "Fix", hosted: "Hosted, no action", "not-ours": "Not ours", person: "Needs a person", safe: "Already safe", handled: "Handled before",
};

export interface NoticeRow {
  outcome: Outcome;
  /** The package or product, as the notice named it (for a fix: the fix group). */
  name: string;
  cves: string[];
  /** What it applies to, in plain words. */
  appliesTo: string;
  /** For "handled": the log line that holds the earlier proof. */
  entryId?: string;
  /** Set by the memory: an earlier notice had this with the same outcome. `confirmed` is true when a person confirmed it then. */
  seen?: { dropId: string; file: string; at: string; confirmed: boolean };
}

/** The answer for one dropped file. */
export interface NoticeAnswer {
  file: string; rows: NoticeRow[];
  /** What the notice is about, in a sentence or two. Kept so that a later notice can be compared with this one. */
  summary?: string;
  /** The rows read from the notice. Kept for the same reason. Left out for a very long notice. */
  items?: { cve: string; pkg: string; fixedVersion: string; severity: Severity }[];
  /** The notice had no CVE number, and the AI agent read it as the same advice as this earlier notice. Its items were checked again. */
  sameAs?: { dropId: string; file: string; at: string; reason: string };
  /** The notice could not be read into rows: why. A person reads it. */
  unread?: string;
  /** The critical CVE numbers of this notice (Goal 8). With one or more, the 72-hour and 7-day clock runs. */
  critical?: CriticalCve[];
}

/** A notice may be kept for later comparison when it has at most this many rows. */
export const MAX_KEPT_ITEMS = 60;

/**
 * Sorts the rows that the scanner is silent about ("name (CVE-…)").
 * - In the product register: what the register says (hosted, or ours to patch by hand).
 * - Installed on a server, under this name or another one: "already safe" only when a second source agrees (`agrees`).
 *   The scanner is silent here, and the fixed version usually comes from the notice alone. A notice that is wrong, or made to fool the page
 *   ("fixed in 0.0.1"), would otherwise close the row. So with one source only, a person checks (threat model R5, Issue #99).
 * - Not in the register and not installed on any server: not ours. This needs an answer from every online
 *   server. With no server online, or a server that did not answer, nothing is called "not ours": a person checks.
 * `canBePackage` says if a name could be a package on a server at all ("microsoft-windows-tcp/ip" cannot).
 * `agrees` says that a source other than the notice confirms the row is safe: a fixed version that the notice did not write, and the version read back
 * from the server itself at or above it (`readBackAgrees`). Without `agrees` nothing installed is called safe.
 */
export function answerSilent(notHere: string[], register: Register, servers: string[], now: Map<string, Installed>, canBePackage: (name: string) => boolean,
  fixedOf?: (name: string, cve: string) => string[], agrees?: (name: string, cve: string) => boolean):
  { safe: string[]; unchecked: string[]; register: RegisterRow[]; current: RegisterRow[] } {
  const allAnswered = servers.length > 0 && servers.every((s) => now.has(s));
  const safe: string[] = [], unchecked: string[] = [], rest: string[] = [], oneSource: string[] = [];
  for (const entry of notHere) {
    const { name, cve } = splitEntry(entry);
    if (askRegister(name, register).outcome !== "not-ours") rest.push(entry);
    else if ([...now.values()].some((s) => versionsOf(s, name).length > 0)) (agrees?.(name, cve) ? safe : oneSource).push(entry);
    else if (canBePackage(name) && !allAnswered) unchecked.push(entry);
    else rest.push(entry);
  }
  const rows = registerRows(rest, register, fixedOf);
  return { safe, unchecked, register: [...oneSourceRows(oneSource, now, fixedOf), ...rows.filter((r) => r.outcome !== "safe")], current: rows.filter((r) => r.outcome === "safe") };
}

/**
 * The second source for a row that the scanner is silent about. Safe needs two things that the notice did not write:
 * (1) a fixed version from a source other than the notice (`otherFixedOf`: the scanner's own finding for that CVE, the product register, release-line data), and
 * (2) the installed version, read back from the server (or from a person's inventory), at or above it.
 * The notice's own fixed version never counts, even when the read-back is above it: a notice that says "fixed in 0.0.1" would then close every row (Issue #99).
 * No other source, nothing installed, or one installed copy below it: no. `atLeast(have, fixed)` compares two versions; the default reads them as Linux package versions.
 */
export function readBackAgrees(now: Map<string, Installed>, otherFixedOf: (name: string, cve: string) => string[],
  atLeast: (have: string, fixed: string) => boolean = (have, fixed) => compareVersionRelease(parseEvr(have), parseEvr(fixed)) >= 0): (name: string, cve: string) => boolean {
  return (name, cve) => {
    const fixed = otherFixedOf(name, cve);
    const have = [...now.values()].flatMap((s) => versionsOf(s, name));
    return fixed.length > 0 && have.length > 0 && have.every((v) => fixed.some((f) => atLeast(v, f)));
  };
}

/**
 * With no product register: an installed row that the scanner is silent about is safe only when the read-back agrees, and else a person's, with the reason.
 * A name that could be a package and was not read back from every server is `unchecked` (a person checks). A row that every server answered for and none has
 * stays in `left`: it keeps the answer it had ("no server has an open finding").
 */
export function answerInstalled(notHere: string[], servers: string[], now: Map<string, Installed>, canBePackage: (name: string) => boolean,
  fixedOf: (name: string, cve: string) => string[], agrees: (name: string, cve: string) => boolean):
  { safe: string[]; unchecked: string[]; register: RegisterRow[]; left: string[] } {
  const allAnswered = servers.length > 0 && servers.every((s) => now.has(s));
  const safe: string[] = [], one: string[] = [], unchecked: string[] = [], left: string[] = [];
  for (const entry of notHere) {
    const { name, cve } = splitEntry(entry);
    if ([...now.values()].some((s) => versionsOf(s, name).length > 0)) (agrees(name, cve) ? safe : one).push(entry);
    else if (canBePackage(name) && !allAnswered) unchecked.push(entry);
    else left.push(entry);
  }
  return { safe, unchecked, register: oneSourceRows(one, now, fixedOf), left };
}

/** Rows that are installed and not behind the notice, with no second source: "needs a person", and the reason says why. Rows with the same reason are one line. */
function oneSourceRows(entries: string[], now: Map<string, Installed>, fixedOf?: (name: string, cve: string) => string[]): RegisterRow[] {
  const rows = new Map<string, RegisterRow>();
  for (const entry of entries) {
    const { name, cve } = splitEntry(entry);
    const have = [...now.values()].flatMap((s) => versionsOf(s, name));
    const fixed = fixedOf?.(name, cve) ?? [];
    const reason = `One source only. ${fixed.length ? `The notice says it is fixed in ${fixed.join(" or ")}` : "The notice names no fixed version"}, `
      + `${have.length ? `${showEvr(parseEvr(have[have.length - 1]))} is installed` : "it is installed"}, and the scanner shows no finding. `
      + "The scanner may not have looked yet, and the notice may be wrong. A person checks.";
    const id = `${name.toLowerCase()}|${reason}`;
    const row = rows.get(id) ?? rows.set(id, { outcome: "person", name, names: [name], cves: [], reason }).get(id)!;
    if (cve && !row.cves.includes(cve)) row.cves.push(cve);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const ORDER: Outcome[] = ["fix", "person", "hosted", "not-ours", "handled", "safe"];
const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);

/** Where one advisory row ended, read from the match result. The CVE number is the join. */
function rowFor(item: AdvisoryItem, match: MatchResult): Omit<NoticeRow, "cves"> {
  const name = item.pkg;
  const group = match.groups.find((g) => groupCovers(g, item));
  if (group) {
    const servers = group.servers.map((s) => s.name);
    return { outcome: "fix", name: group.pkg, appliesTo: `${servers.length} server${servers.length === 1 ? "" : "s"}: ${list(servers)}. Fix: ${group.pkg} ${group.fixedVersion}${group.restart ? ", with a restart" : ""}.` };
  }
  const person = match.needsPerson.filter((p) => personCovers(p, item));
  if (person.length) return { outcome: "person", name: person[0].pkg, appliesTo: `${list([...new Set(person.map((p) => p.server))])}: ${person[0].reason}` };
  const before = match.handled?.find((h) => h.cves.includes(item.cve));
  if (before) return { outcome: "handled", name: before.pkg, appliesTo: `${before.servers.length} server${before.servers.length === 1 ? "" : "s"}: ${list(before.servers)}.`, entryId: before.entryId };
  const reg = match.register?.find((r) => r.cves.includes(item.cve) && r.names.includes(name)) ?? match.register?.find((r) => r.cves.includes(item.cve));
  if (reg) return { outcome: reg.outcome, name: reg.product ?? reg.name, appliesTo: reg.reason,
    ...(reg.before ? { seen: { dropId: reg.before.dropId, file: reg.before.file, at: reg.before.at, confirmed: !!reg.before.confirmedAt } } : {}) };
  const current = match.current?.find((r) => r.cves.includes(item.cve) && r.names.includes(name)) ?? match.current?.find((r) => r.cves.includes(item.cve));
  if (current) return { outcome: "safe", name: current.product ?? current.name, appliesTo: current.reason };
  if (match.unchecked?.some((s) => splitEntry(s).cve === item.cve)) return { outcome: "person", name, appliesTo: "It could not be checked: no lab server answered. A person checks." };
  const safe = match.safe?.some((s) => splitEntry(s).cve === item.cve);
  if (safe) return { outcome: "safe", name, appliesTo: `It is installed, and the version is already safe. ${match.safeBecause?.[item.cve] ?? ""}`.trim() };
  if (match.notHere.some((n) => splitEntry(n).cve === item.cve)) return { outcome: "safe", name, appliesTo: "No server has an open finding for it." };
  return { outcome: "safe", name, appliesTo: match.alreadyFixed?.length ? "The fixed version is already installed." : "No server has an open finding for it." };
}

/** One answer per dropped file. Rows of the same package or product with the same outcome become one line. */
export function answersFor(files: { file: string; items: AdvisoryItem[]; summary?: string; sameAs?: NoticeAnswer["sameAs"]; unread?: string }[], match: MatchResult): NoticeAnswer[] {
  return files.map(({ file, items, summary, sameAs, unread }) => {
    const rows = new Map<string, NoticeRow>();
    // A notice that could not be read still gets an answer: a person reads it.
    if (unread && !items.length) rows.set("unread", { outcome: "person", name: "The whole notice", cves: [], appliesTo: unread });
    for (const item of items) {
      const r = rowFor(item, match);
      const key = `${r.outcome}|${r.name.toLowerCase()}|${r.seen?.dropId ?? ""}`;
      const open = rows.get(key);
      if (open) { if (!open.cves.includes(item.cve)) open.cves.push(item.cve); }
      else rows.set(key, { ...r, cves: [item.cve] });
    }
    return { file, rows: [...rows.values()].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome) || a.name.localeCompare(b.name)),
      ...(summary ? { summary } : {}), ...(sameAs ? { sameAs } : {}), ...(unread && !items.length ? { unread } : {}),
      ...(items.length && items.length <= MAX_KEPT_ITEMS ? { items: items.map((i) => ({ cve: i.cve, pkg: i.pkg, fixedVersion: i.fixedVersion, severity: i.severity })) } : {}) };
  });
}

/** The items that need a person, from one dropped file (or from no file the page can name: `file` is ""). */
export interface PersonSource { file: string; people: PersonItem[]; owned: RegisterRow[] }

/**
 * The "Needs a person" lines, by the file they came from (validation #80/1). With several mails or notices in one drop,
 * each file's lines sit under its own name, so a reader never takes a line of one mail as part of another.
 * A line goes under the file that has its CVE and names its package or product; else under the first file that has its CVE,
 * then under the first that names it. A line that no file names goes under "".
 */
export function personBySource(answers: NoticeAnswer[], people: PersonItem[], owned: RegisterRow[]): PersonSource[] {
  const named = answers.map((a) => ({ file: a.file, names: new Set([...(a.items ?? []).map((i) => i.pkg.toLowerCase()), ...a.rows.map((r) => r.name.toLowerCase())]),
    cves: new Set([...(a.items ?? []).map((i) => i.cve), ...a.rows.flatMap((r) => r.cves)]) }));
  const out = new Map<string, PersonSource>(answers.map((a) => [a.file, { file: a.file, people: [], owned: [] }]));
  const source = (names: string[], cves: string[]) => {
    const hasName = (n: (typeof named)[number]) => names.some((x) => n.names.has(x.toLowerCase()));
    const hasCve = (n: (typeof named)[number]) => cves.some((c) => n.cves.has(c));
    return (named.find((n) => hasCve(n) && hasName(n)) ?? named.find(hasCve) ?? named.find(hasName))?.file ?? "";
  };
  const at = (file: string) => out.get(file) ?? out.set(file, { file, people: [], owned: [] }).get(file)!;
  for (const p of people) at(source([p.pkg], p.cves)).people.push(p);
  for (const r of owned) at(source([r.name, ...r.names, ...(r.product ? [r.product] : [])], r.cves)).owned.push(r);
  const groups = [...out.values()].filter((g) => g.people.length || g.owned.length);
  return [...groups.filter((g) => g.file), ...groups.filter((g) => !g.file)];
}

/** How many lines of each outcome a drop has, over all its files. The same line in two files counts once. */
export function countOutcomes(answers: NoticeAnswer[]): Record<Outcome, number> {
  const seen = new Set<string>();
  const n: Record<Outcome, number> = { fix: 0, hosted: 0, "not-ours": 0, person: 0, safe: 0, handled: 0 };
  for (const a of answers) for (const r of a.rows) {
    // A notice that could not be read is one item of its own: two such notices are two items, not one "whole notice" (validation #80/2).
    const key = a.unread ? `unread|${a.file}` : `${r.outcome}|${r.name.toLowerCase()}`;
    if (!seen.has(key)) { seen.add(key); n[r.outcome] += 1; }
  }
  return n;
}

/** "Fix: 3 · Hosted, no action: 1". Outcomes with nothing are left out. */
export function showOutcomes(answers: NoticeAnswer[]): string {
  const n = countOutcomes(answers);
  return ORDER.filter((o) => n[o] > 0).map((o) => `${OUTCOME_LABEL[o]}: ${n[o]}`).join(" · ");
}

// ---------- the reply page ----------

export interface ReplyLine extends NoticeRow {
  /** What was done, in one or two plain sentences. */
  done: string;
  /** True when nothing more is expected for this line. */
  closed: boolean;
  /** When it was done or confirmed, and by whom. */
  at?: string;
  by?: string;
  /** The proof of the fix, when there is one. */
  proof?: Proof;
}

export interface Reply {
  file: string;
  receivedAt: string;
  /** Set when the AI agent read the notice as the same advice as an earlier one. */
  sameAs?: NoticeAnswer["sameAs"];
  mode: LedgerEntry["mode"];
  approval?: LedgerEntry["approval"];
  lines: ReplyLine[];
  /** True when every line is closed. */
  closed: boolean;
}

/**
 * The reply for one notice: what we received, what it applies to, and what was done.
 * It reads only the log: the line of the drop, and the decisions that name that drop.
 */
export function replyFor(entries: LedgerEntry[], dropId: string, file: string): Reply | null {
  const drop = entries.find((e) => e.id === dropId);
  const answer = drop?.answers?.find((a) => a.file === file);
  if (!drop || !answer) return null;
  // Oldest first, so the newest decision is the one that stays.
  const mine = entries.filter((e) => e.notice === dropId).sort((a, b) => a.at.localeCompare(b.at));
  const lines = answer.rows.map((row): ReplyLine => {
    if (row.outcome === "fix") {
      let line: ReplyLine = { ...row, done: "Waiting for approval. Nothing has run yet.", closed: false };
      for (const e of mine) {
        if (e.kind === "declined") line = { ...row, done: `Declined. ${e.outcome}`, closed: false, at: e.at, by: e.who };
        if (e.kind === "approved-1") line = { ...row, done: `First approval by ${e.who}. It waits for the management approval. Nothing has run yet.`, closed: false, at: e.at, by: e.who };
        if (e.kind !== "approved") continue;
        const results = (e.proof?.results ?? []).filter((r) => r.cves?.some((c) => row.cves.includes(c)) || r.pkg === row.name);
        if (!e.proof || !results.length) { if (!e.proof) line = { ...row, done: "Approved. The fix is running.", closed: false, at: e.at, by: e.who }; continue; }
        const fixed = results.filter((r) => r.status === "fixed");
        const servers = [...new Set(fixed.map((r) => r.server))];
        const second = e.proof.scanner?.state === "agrees" ? " The scanner agrees." : "";
        line = fixed.length === results.length
          ? { ...row, done: `Fixed on ${servers.length} server${servers.length === 1 ? "" : "s"} (${list(servers)}), and the version was read back.${second}`, closed: true, at: e.proof.finishedAt, by: e.who, proof: e.proof }
          : { ...row, done: `Not fully fixed: ${fixed.length} of ${results.length} confirmed. A person decides the rest.`, closed: false, at: e.proof.finishedAt, by: e.who, proof: e.proof };
      }
      return line;
    }
    if ((row.outcome === "hosted" || row.outcome === "not-ours") && row.seen?.confirmed) {
      // A person confirmed the same thing for an earlier notice. No second confirm is asked.
      const earlier = entries.filter((e) => e.kind === row.outcome && e.notice === row.seen!.dropId).sort((a, b) => a.at.localeCompare(b.at)).pop();
      return { ...row, done: `A person confirmed this before, for an earlier notice (${row.seen.file}): no action is needed. Nothing was changed.`, closed: true, at: earlier?.at ?? row.seen.at, ...(earlier ? { by: earlier.who } : {}) };
    }
    if (row.outcome === "hosted" || row.outcome === "not-ours") {
      const ok = mine.filter((e) => e.kind === row.outcome).pop();
      return ok ? { ...row, done: "A person confirmed that no action is needed. Nothing was changed.", closed: true, at: ok.at, by: ok.who }
        : { ...row, done: "Waiting for a person to confirm that no action is needed.", closed: false };
    }
    if (row.outcome === "person" && row.seen) return { ...row, done: `Handed to a person before, with an earlier notice (${row.seen.file}). It is still open. This tool has not changed anything for it.`, closed: false, at: row.seen.at };
    if (row.outcome === "person") return { ...row, done: "Handed to a person. This tool has not changed anything for it.", closed: false };
    if (row.outcome === "handled") {
      const earlier = entries.find((e) => e.id === row.entryId)?.proof ?? drop.proof;
      return { ...row, done: "Fixed before, by an earlier approved fix. No new task was started.", closed: true, ...(earlier ? { at: earlier.finishedAt, proof: earlier } : {}) };
    }
    return { ...row, done: "Nothing to do.", closed: true };
  });
  return { file, receivedAt: drop.at, mode: drop.mode, approval: drop.approval, lines, closed: lines.every((l) => l.closed), ...(answer.sameAs ? { sameAs: answer.sameAs } : {}) };
}
