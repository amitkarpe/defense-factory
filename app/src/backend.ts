// Where the page gets its answers. Two choices with the same shape:
// sample data inside the browser, or the local bridge to the personal lab.

import { isTableFile, looksBinary, mergeAdvisories, NOT_TEXT_SAMPLE, parseAdvisory, TEXT_IN_LAB } from "./core/advisory.ts";
import { isScan, matchScan, SCAN_ALONE } from "./core/oss.ts";
import type { CveIntel, IntelSources } from "./core/intel.ts";
import type { MissingPatch, PatchProof, PatchResult, PatchState } from "./core/patching.ts";
import type { ImageProof, LabImage, ReplaceResult, ServerImage } from "./core/images.ts";
import type { TidyProof, TidyResult, Waste } from "./core/costs.ts";
import type { ContainerProof, ImageScan, RebuildResult, RebuildTarget } from "./core/containers.ts";
import type { FixResult, FixTarget, FnScan, FunctionProof } from "./core/functions.ts";
import type { FixId, FixOffer, RuleCounts, RuleFixResult, RuleGroup, RuleProof, RuleSeverity } from "./core/rules.ts";
import type { LabServer } from "./core/lab.ts";
import { countServers, matchAdvisory, type FixGroup, type MatchResult, type Server } from "./core/match.ts";
import { useEffect } from "react";
import { makePlan, runPlan, type FixProvider, type Mode, type Plan, type TargetResult } from "./core/run.ts";
import type { Person } from "./core/people.ts";
import type { Trail } from "./core/trail.ts";
import { addEntry, leftOutOf, notFixed, leftOutSum, leftOutText, OPERATOR, readLedger, summarize, unreadRows, updateEntry, type Approval, type LedgerEntry, type Proof, type Store } from "./core/ledger.ts";
import { sampleHandled } from "./core/memory.ts";
import { answersFor, type NoticeAnswer } from "./core/notice.ts";
import { parseInventory, type Inventory } from "./core/inventory.ts";
import { fleetSettings, restartGate, windowText, type FleetSettings, type RestartWindow } from "./core/fleet.ts";
import { pilotMatch } from "./core/pilot.ts";
import type { AlasFeed } from "./core/alas.ts";
import { ecosystemsOf, type OsvFeed } from "./core/osv.ts";
import type { FeedFacts } from "./core/feeds.ts";
import { autoPick, DEFAULT_LIMIT, lastPromotion, type FixType, type TypeRecord } from "./core/earned.ts";
import type { Timing } from "./core/timing.ts";
import { sampleOps } from "./sampleOps.ts";
import { plural } from "./core/plural.ts";
import { isSampleProof, SAMPLE_DOER, SAMPLE_FIRST_APPROVED, SAMPLE_FIRST_DECLINED, SAMPLE_FIRST_ENDED, SAMPLE_FIRST_WAITS, SAMPLE_NO_AUTO, SAMPLE_TEAM_LEADER } from "./core/sample.ts";
import { criticalCves, criticalWhy } from "./core/critical.ts";
import { lostContact, pollJob, pollWait } from "./core/polling.ts";
export { lostContact, pollJob, pollWait };

export interface FileInput { name: string; text: string }
/** The mail folder: where it is, the mail files that the next click reads, how many wait in all, and files over 8 MB. */
export interface Inbox { dir: string; files: { name: string; bytes: number; at: string }[]; waiting: number; tooBig: string[]; mailbox?: boolean }
export interface AgentNote { file: string; summary: string; rows: number; /** What the AI agent found: CVE number and package. */ items?: { cve: string; pkg: string }[] }
export interface DropAnswer {
  files: string[]; itemCount: number; problems: string[]; match: MatchResult; matchId?: string;
  /** What the AI agent read from free-text files. Absent on sample data. */
  notes?: AgentNote[];
  /** What the AI agent used for this drop, with its cost in dollars. Example: "AI agent: 1 call, 900 tokens in, 120 out, about USD 0.0007". Lab only. */
  agent?: string;
  /** The log line of this drop, and the answer for each dropped file. Lab only. */
  dropId?: string;
  answers?: NoticeAnswer[];
  /** True when the bridge found a product register. */
  register?: boolean;
  /** Earned automation (Goal 11). With `runId`: the fixes of this notice started with no Approve, because their type is promoted. With `skipped`: why they did not. Lab only. */
  auto?: { runId?: string; type?: FixType; promotedBy?: string; promotedAt?: string; skipped?: string };
}

/** A critical fix after its first approval (Goal 8). */
export interface PendingFix { pendingId: string; plan: Plan; first: string; managers: string[]; why: string[]; servers: number }

export interface Backend {
  mode: Mode;
  /** `names` are all the files that were dropped, also those the page could not open: the log names them. */
  drop(inputs: FileInput[], extraProblems: string[], names?: string[]): Promise<DropAnswer>;
  /** Lab with a people list, and sample data: a critical fix comes back as a PendingFix. It waits for a manager (on sample data: the Team leader), and nothing has run. */
  approve(answer: DropAnswer, chosen: FixGroup[], onUpdate: (results: TargetResult[]) => void, windowReason?: string, signal?: AbortSignal, who?: string): Promise<Proof | PendingFix>;
  /** Follows a fix that the bridge started by itself (a promoted fix type). Lab only. */
  followRun?(runId: string, onUpdate: (results: TargetResult[]) => void, signal?: AbortSignal): Promise<Proof>;
  /** The second approval of a critical fix, by the named manager (on sample data: the Team leader). Only then the fix runs. */
  second?(pending: PendingFix, manager: string, onUpdate: (results: TargetResult[]) => void, windowReason?: string, signal?: AbortSignal, who?: string): Promise<Proof>;
  /** Declines a critical fix that waits for the second approval. */
  declineSecond?(pending: PendingFix, reason: string): Promise<void>;
  decline(answer: DropAnswer, chosen: FixGroup[], reason: string): Promise<void>;
  /** The newest copy of a proof: the scanner's second check arrives minutes after the fix. Lab only. */
  latest?(proof: Proof): Promise<Proof | null>;
  /** Takes back the confirmed changes of a fix that stopped half-way. Lab only. */
  rollBack?(proof: Proof): Promise<void>;
  /** The proof behind a log line, for "handled before". */
  proofById?(entryId: string): Promise<Proof | null>;
  /** The mail folder on this Mac (Goal 18): the mail files that wait; one file as bytes; mark files as read. Lab only. */
  inbox?(): Promise<Inbox>;
  inboxRead?(name: string): Promise<Uint8Array>;
  inboxDone?(names: string[]): Promise<void>;
  /** Goal 36: copy the new mail of the test mailbox into the mail folder. */
  inboxPull?(): Promise<{ fetched: number; seen: number; skipped: number }>;
  /** The text of a scanned PDF, read on this Mac by the bridge (Goal 18). Lab only. */
  readScan?(file: File): Promise<{ text: string; skipped: number }>;
  /** A person confirms that the hosted or the not-ours rows need no action. It only writes a log line. Lab only. */
  confirm?(answer: DropAnswer, outcome: "hosted" | "not-ours"): Promise<void>;
}

/** Sample runs pause briefly. */
const SAMPLE_PAUSE_MS = 700;

/** The pilot inventory that `npm run pilot` serves, or null when there is none (the plain dev server answers with the page itself). A file that cannot be read is an inventory with no server. */
export async function loadPilot(fetcher: typeof fetch = fetch): Promise<Inventory | null> {
  let res: Response;
  try { res = await fetcher("/pilot-inventory.json", { cache: "no-store" }); } catch { return null; }
  if (res.status === 404 || !(res.headers.get("content-type") ?? "").includes("application/json")) return null;
  const refuse = (why: string): Inventory => ({ servers: [], register: null, problems: [`The pilot inventory file cannot be read: ${why} Fix the file and reload.`] });
  if (!res.ok) return refuse(await res.json().then((b: { error?: unknown }) => (typeof b.error === "string" ? b.error : "")).catch(() => "") || `the server answered ${res.status}.`);
  const inv = parseInventory(await res.text());
  return inv.servers.length ? inv : refuse(inv.problems.join(" "));
}

/**
 * The Amazon Linux advisories (ALAS) for these CVE numbers, from the file that `npm run pilot` serves, or undefined: no cache file, no answer, or not JSON.
 * Only public CVE numbers leave the page, and only to this Mac. No ALAS means no second source: a row that the notice alone would close stays with a person.
 */
export async function loadPilotAlas(cves: string[], fetcher: typeof fetch = fetch): Promise<AlasFeed | undefined> {
  const ids = [...new Set(cves.filter((c) => /^CVE-\d{4}-\d{4,7}$/i.test(c)))];
  if (!ids.length) return undefined;
  try {
    const res = await fetcher(`/pilot-alas.json?cve=${ids.join(",")}`, { cache: "no-store" });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("application/json")) return undefined;
    const body = await res.json() as { fetchedAt?: unknown; newestUpdated?: unknown; index?: unknown; advisory?: unknown };
    const ok = typeof body?.fetchedAt === "string" && !Number.isNaN(Date.parse(body.fetchedAt)) && !!body.index && typeof body.index === "object" && !Array.isArray(body.index);
    const advisory = body.advisory && typeof body.advisory === "object" && !Array.isArray(body.advisory) ? body.advisory as Record<string, string> : undefined;
    const newest = typeof body.newestUpdated === "string" ? body.newestUpdated : undefined;
    return ok ? { fetchedAt: body.fetchedAt as string, ...(newest ? { newestUpdated: newest } : {}), index: body.index as AlasFeed["index"], ...(advisory ? { advisory } : {}) } : undefined;
  } catch { return undefined; }
}

/**
 * The OSV.dev data for these CVE numbers (npm, pip and maven parts only), from the file that `npm run pilot` serves, or undefined: no answer, no cache, or not JSON.
 * Only public CVE numbers leave the page, and only to this Mac. No data means no source: a row that the notice alone would close stays with a person.
 */
/** The CVE numbers of the rows whose package is installed through npm, pip or maven on the inventory's servers: the only ones OSV.dev is asked about. */
function partCves(items: { pkg: string; cve: string }[], inv: { servers: { packages: { name: string; via?: "npm" | "pip" | "maven" }[] }[] }): string[] {
  const parts = ecosystemsOf(inv.servers.map((s) => s.packages));
  return items.filter((i) => parts.has(i.pkg.toLowerCase())).map((i) => i.cve);
}

/** How fresh the sources of the pilot page are (the age of the ALAS cache, OSV.dev reachable and its cache age), or null when the pilot server does not answer. */
export async function pilotFeeds(fetcher: typeof fetch = fetch): Promise<FeedFacts | null> {
  try {
    const res = await fetcher("/pilot-feeds.json", { cache: "no-store" });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("application/json")) return null;
    const b = await res.json() as FeedFacts;
    return b && typeof b === "object" ? { ...(b.alas ? { alas: { fetchedAt: typeof b.alas.fetchedAt === "string" ? b.alas.fetchedAt : null, ...(typeof b.alas.newestUpdated === "string" ? { newestUpdated: b.alas.newestUpdated } : {}) } } : {}), ...(b.osv ? { osv: { reachable: b.osv.reachable === true, cachedAt: typeof b.osv.cachedAt === "string" ? b.osv.cachedAt : null } } : {}) } : null;
  } catch { return null; }
}

/** The same for the lab bridge: the ALAS cache age and the last ask of Amazon Inspector's closed findings. */
export const labFeeds = (): Promise<FeedFacts | null> => call<FeedFacts>("/api/feeds").then((f) => f, () => null);

export async function loadPilotOsv(cves: string[], fetcher: typeof fetch = fetch): Promise<OsvFeed | undefined> {
  const ids = [...new Set(cves.filter((c) => /^CVE-\d{4}-\d{4,7}$/i.test(c)))];
  if (!ids.length) return undefined;
  try {
    const res = await fetcher(`/pilot-osv.json?cve=${ids.join(",")}`, { cache: "no-store" });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("application/json")) return undefined;
    const body = await res.json() as { fetchedAt?: unknown; index?: unknown };
    const ok = typeof body?.fetchedAt === "string" && !Number.isNaN(Date.parse(body.fetchedAt)) && !!body.index && typeof body.index === "object" && !Array.isArray(body.index);
    return ok ? { fetchedAt: body.fetchedAt as string, index: body.index as OsvFeed["index"] } : undefined;
  } catch { return undefined; }
}

/**
 * `pilot` is a person's inventory (docs/discovery/pilot-plan.md, option A): the servers come from it, and so does the register, so that
 * hosted, not ours and "needs a person" are answered too. A `pilot` with no server is a file that cannot be read: a drop is refused with `pilot.problems`.
 */
export function sampleBackend(servers: Server[], provider: () => FixProvider, store: Store, pilot?: Pick<Inventory, "servers" | "register" | "problems">): Backend {
  /** The restart window of the sample log (Goal 33). A fix that restarts a server waits for it; a reason starts it anyway, and a line of the log says so. Sample data has no people list. */
  const sampleWindowGate = (chosen: FixGroup[], reason?: string): void => {
    const w = fleetSettings(readLedger(store), "MOCK").window;
    const refusal = restartGate(w, chosen.some((g) => g.restart), new Date());
    if (!refusal) return;
    const why = (reason ?? "").trim().slice(0, 200);
    if (!why) throw new Error(refusal);
    addEntry(store, { kind: "window-override", mode: "MOCK", who: OPERATOR, what: "Restart outside the window", outcome: `The window is ${windowText(w)}. Reason: ${why}` });
  };
  /** Critical sample fixes after their first approval. Kept in memory, like the lab's. */
  const waiting = new Map<string, { answer: DropAnswer; chosen: FixGroup[]; plan: Plan; why: string[]; receivedAt: string; at: number; entryId: string }>();
  // A first approval that still waits in the log belongs to a page that is gone (a reload): nothing can approve it now.
  // Its line says so, so that the Audit agrees with the page (validation #91/2).
  for (const e of readLedger(store)) if (e.kind === "approved-1" && e.mode === "MOCK" && e.outcome === SAMPLE_FIRST_WAITS) updateEntry(store, e.id, { outcome: SAMPLE_FIRST_ENDED });
  /** When each notice arrived: the 7-day clock of a critical fix starts there, as in the lab. */
  const arrived = new WeakMap<DropAnswer, string>();
  const whatOf = (chosen: FixGroup[]) => `${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")} on ${plural(countServers(chosen), "server")}`;
  /** Runs an approved sample fix and writes its log line. `names` are set on a critical fix with two approvals. `who` is the console person who decided it; it goes on the log line itself. */
  async function run(answer: DropAnswer, chosen: FixGroup[], plan: Plan, onUpdate: (results: TargetResult[]) => void, names?: Pick<Proof, "approver" | "secondApprover" | "critical" | "doer">, who?: string): Promise<Proof> {
    const by = who ?? names?.secondApprover;
    const entryId = addEntry(store, { kind: "approved", mode: "MOCK", ...(by ? { who: by } : {}), what: whatOf(chosen), outcome: "Started" })[0].id;
    const results = await runPlan(plan, provider(), { pauseMs: SAMPLE_PAUSE_MS, onUpdate });
    const sum = summarize(results);
    const leftOut = leftOutOf(answer.match, chosen, answer.problems, OPERATOR);
    const proof: Proof = { plan, results, finishedAt: new Date().toISOString(), openItems: [...sum.open, ...leftOut.map(leftOutText)], ...(leftOut.length ? { leftOut } : {}), ...names };
    const rest = leftOutSum(leftOut);
    updateEntry(store, entryId, { proof, outcome: (sum.fixed === sum.total ? `${sum.fixed} of ${sum.total} servers fixed and checked`
      : `${sum.fixed} of ${sum.total} servers fixed. ${plural(sum.total - sum.fixed, "server")} need${sum.total - sum.fixed === 1 ? "s" : ""} a person`) + (rest ? `. ${rest}` : "") });
    return proof;
  }
  return {
    mode: "MOCK",
    async drop(inputs, extraProblems, names = []) {
      // An inventory that cannot be read must not be replaced by an empty one: that would call every package "not ours".
      if (pilot && !pilot.servers.length) throw new Error(pilot.problems.join(" "));
      // Sample data reads tables only: the real reason comes first for a picture or a text notice (validation #64).
      // A scan answer (Goal C, milestone 3) is read alone: the scanner decides who is affected, so it has no version maths to merge with a notice's rows.
      const scan = inputs.length === 1 && !pilot && isScan(inputs[0].text) ? matchScan(inputs[0].text) : null;
      if (!scan && inputs.some((f) => isScan(f.text))) throw new Error(SCAN_ALONE);
      const perFile = inputs.map((f) => (looksBinary(f.text) ? { items: [], problems: [`${f.name}: ${NOT_TEXT_SAMPLE}`] }
        : isTableFile(f.name, f.text) ? parseAdvisory(f.text, f.name) : { items: [], problems: [`${f.name}: ${TEXT_IN_LAB}`] }));
      const result = scan ? { items: scan.items, problems: [] as string[] } : mergeAdvisories(perFile);
      result.problems.unshift(...extraProblems);
      // Memory: what an earlier sample fix already confirmed stays off the list.
      // A scan is the scanner's own word that a server is open now, so an earlier sample fix does not hide it (the read path applies no memory either).
      const handledFound = scan ? scan.match : sampleHandled(matchAdvisory(result.items, servers), readLedger(store));
      const found = pilot ? pilotMatch(result.items, handledFound, pilot, await loadPilotAlas(result.items.map((i) => i.cve)), new Date(), await loadPilotOsv(partCves(result.items, pilot))) : handledFound;
      // The critical path, as in the lab (Goal 8): a CVE number that the notice rates critical needs two approvals.
      // Sample data has no CISA list to check, so only the rating counts here.
      const critical = criticalCves(result.items, new Map());
      const match = critical.length ? { ...found, groups: found.groups.map((g) => { const why = criticalWhy(g.cves, critical); return why ? { ...g, urgency: "urgent" as const, critical: why } : g; }) } : found;
      const files = inputs.map((f) => f.name);
      // On a pilot inventory every row of every file gets one of the four answers, as in the lab. A file with no readable row is a person's.
      const pilotAnswers = pilot ? answersFor(inputs.map((f, i) => ({ file: f.name, items: perFile[i].items,
        ...(perFile[i].items.length ? {} : { unread: result.problems.find((p) => p.startsWith(`${f.name}:`)) ?? `${f.name}: no row could be read.` }) })), match) : undefined;
      const unread = unreadRows(result.problems).length;
      const handled = match.handled?.length ?? 0;
      const [dropped] = addEntry(store, { kind: "drop", mode: "MOCK", what: (names.length ? names : files).join(", ") || "No readable file",
        outcome: !result.items.length && unread ? `Could not be read. A person reads it. ${result.problems[0]}`
          : `${plural(result.items.length, "item")} read, ${plural(countServers(match.groups), "server")} affected${handled ? `, ${plural(handled, "fix")} already handled` : ""}${unread ? `. Could not read: ${plural(unread, "row")}. A person reads it` : ""}`,
        // The items of each file, so that a search by CVE number or package finds this drop.
        answers: pilotAnswers ?? inputs.map((f, i) => ({ file: f.name, rows: [], items: (scan ? scan.items : perFile[i].items).slice(0, 60).map((x) => ({ cve: x.cve, pkg: x.pkg, fixedVersion: x.fixedVersion, severity: x.severity })) })) });
      // A promoted fix type (validation #91/5): the lab may start it by itself; sample data never does. The page says why it waits.
      const promoted = lastPromotion(readLedger(store), "package", "MOCK");
      const auto = promoted?.kind === "promoted" && match.groups.length ? { skipped: autoPick(match.groups, promoted.earned?.limit ?? DEFAULT_LIMIT).why || SAMPLE_NO_AUTO } : null;
      const answer: DropAnswer = { files, itemCount: result.items.length, problems: result.problems, match, ...(auto ? { auto } : {}), ...(pilotAnswers ? { answers: pilotAnswers, register: true } : {}) };
      arrived.set(answer, dropped.at);
      return answer;
    },
    async approve(answer, chosen, onUpdate, windowReason, _signal, who) {
      sampleWindowGate(chosen, windowReason);
      const plan = await makePlan(answer.files, chosen);
      // A critical fix (Goal 8): this is the first approval, by the L1 ops engineer. Nothing runs; the Team leader gives the second one.
      const why = chosen.filter((g) => g.critical).map((g) => `${g.pkg}: ${g.critical}`);
      if (why.length) {
        const [first] = addEntry(store, { kind: "approved-1", mode: "MOCK", who: OPERATOR, what: whatOf(chosen), outcome: SAMPLE_FIRST_WAITS });
        // As in the lab: a first approval lasts 6 hours. Its line says that it ended.
        for (const [id, p] of waiting) if (Date.now() - p.at > 6 * 3600_000) { waiting.delete(id); updateEntry(store, p.entryId, { outcome: SAMPLE_FIRST_ENDED }); }
        const pendingId = `sample-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        waiting.set(pendingId, { answer, chosen, plan, why, receivedAt: arrived.get(answer) ?? plan.createdAt, at: Date.now(), entryId: first.id });
        return { pendingId, plan, first: OPERATOR, managers: [SAMPLE_TEAM_LEADER], why, servers: countServers(chosen) };
      }
      return run(answer, chosen, plan, onUpdate, undefined, who);
    },
    async second(pending, manager, onUpdate, windowReason, _signal, who) {
      const p = waiting.get(pending.pendingId);
      if (!p) throw new Error("This approval is not known any more. Drop the files again.");
      sampleWindowGate(p.chosen, windowReason);
      // The same rule as the lab: the person who gave the first approval cannot give the second one.
      if (manager !== SAMPLE_TEAM_LEADER) throw new Error(`On sample data only the ${SAMPLE_TEAM_LEADER} gives the second approval.`);
      waiting.delete(pending.pendingId);
      updateEntry(store, p.entryId, { outcome: SAMPLE_FIRST_APPROVED });
      // What runs is what the engineer approved: the kept plan, not the one the page sends back.
      return run(p.answer, p.chosen, p.plan, onUpdate, { approver: OPERATOR, secondApprover: manager, critical: { why: p.why, receivedAt: p.receivedAt }, doer: SAMPLE_DOER }, who);
    },
    async declineSecond(pending, reason) {
      const p = waiting.get(pending.pendingId);
      if (!p) throw new Error("This approval is not known any more.");
      waiting.delete(pending.pendingId);
      updateEntry(store, p.entryId, { outcome: SAMPLE_FIRST_DECLINED });
      addEntry(store, { kind: "declined", mode: "MOCK", who: SAMPLE_TEAM_LEADER, what: whatOf(p.chosen),
        outcome: `Nothing ran. The Team leader's approval was not given. Reason: ${reason}${notFixed(p.chosen)}` });
    },
    async decline(answer, chosen, reason) {
      addEntry(store, { kind: "declined", mode: "MOCK", what: `${plural(countServers(chosen), "server")} from ${answer.files.join(", ")} (${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")})`, outcome: `Nothing ran. Reason: ${reason}${notFixed(chosen)}` });
    },
    proofById: async (entryId) => readLedger(store).find((e) => e.id === entryId)?.proof ?? null,
  };
}

// ---------- the lab, through the local bridge ----------

let person = "";
let session = "";
/** The session of the person who signed in with a passkey (Goal 27). While it is set, the name is never sent: the bridge takes it from the session. */
export const setSession = (token: string): void => { session = token; };
export const signedIn = (): boolean => session !== "";
/** The name picked at the top of the page (Goal 8). The bridge checks it against the people list of this Mac. */
export const setPerson = (name: string): void => { person = name; };

async function call<T>(path: string, body?: unknown, as?: string): Promise<T> {
  const name = as ?? person;
  let res: Response;
  try {
    res = await fetch(path, body === undefined ? undefined
      : { method: "POST", headers: { "content-type": "application/json", "x-defense-factory": "page", ...(session ? { "x-df-session": session } : name ? { "x-df-person": encodeURIComponent(name) } : {}) }, body: JSON.stringify(body) });
  } catch { throw new Error("The lab bridge does not answer. Is it running?"); }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok || data === null) throw new Error((data as { error?: string } | null)?.error ?? "The lab bridge does not answer. Is it running?");
  return data as T;
}

export interface LabHealth { ok: boolean; approval: Approval; approver: string; region: string; commandsSent?: number; /** The AWS role the bridge works as, or null when it works as the lab user. */ role?: string | null }
export const labHealth = (): Promise<LabHealth | null> => call<LabHealth>("/api/health").then((h) => (h.ok ? h : null), () => null);
export const labServers = (): Promise<LabServer[]> => call<{ servers: LabServer[] }>("/api/servers").then((d) => d.servers);
export const labLedger = (): Promise<LedgerEntry[]> => call<{ entries: LedgerEntry[] }>("/api/ledger").then((d) => d.entries, () => []);
/** AWS's own record of one log line (Goal 15): CloudTrail event history. Read-only. */
export const labTrail = (entryId: string): Promise<Trail> => call<Trail>(`/api/trail?entry=${encodeURIComponent(entryId)}`);
/** The people list of this Mac (Goal 8). `file` is false when there is none: then the page works with one unnamed operator.
 * `signin`: a passkey is registered, so every change needs a signed-in person (Goal 27). `registered`: the names that have one. */
export interface PeopleList { file: boolean; people: Person[]; problems: string[]; signin?: boolean; registered?: string[]; password?: boolean }
export const labPeople = (): Promise<PeopleList> => call<PeopleList>("/api/people").catch(() => ({ file: false, people: [], problems: [] }));
/** A person says that the reply for a notice was sent. It writes one log line; nothing is sent. */
export const labReplied = (dropId: string, file: string): Promise<void> => call("/api/replied", { dropId, file }).then(() => undefined);
/** The memory as one file (the lab log), and the way back. The import only adds lines; a line that is already here is skipped. */
export const labExport = (): Promise<unknown> => call<unknown>("/api/memory/export");
export const labImport = (file: unknown): Promise<{ added: number; skipped: number; refused: number }> => call("/api/memory/import", { file });

/**
 * The Operations cards call the functions below. In the lab they go to the bridge. On sample data (Issue #77) the page answers from invented data:
 * `setOpsSample` is set by the page, from the same choice that picks the Security tab's backend.
 */
let opsSample = false;
export const setOpsSample = (on: boolean): void => { opsSample = on; };
/** The origin of what the Operations cards show: MOCK on sample data, LAB in the lab. */
export const opsMode = (): Mode => (opsSample ? "MOCK" : "LAB");
/** The origin of a saved proof: from the proof itself, so it never changes when the page changes between sample data and the lab. */
export const proofMode = (proof: { doer: string }): Mode => (isSampleProof(proof) ? "MOCK" : "LAB");
const ops = <A extends unknown[], T>(sample: (...a: A) => T | Promise<T>, real: (...a: A) => Promise<T>) =>
  (...a: A): Promise<T> => (opsSample ? Promise.resolve().then(() => sample(...a)) : real(...a));

/** Weekly patching (Operations tab). Reads, a scan on request, and the install after Approve. */
export interface Patching {
  servers: PatchState[]; missing: MissingPatch[]; patches: number; set: string; summary: string;
  schedule: { expression: string; lastRun?: string; status?: string } | null;
  lastScanAt?: string; lastInstallAt?: string; lastProof?: PatchProof; due: { at: string; overdue: boolean };
  job?: { id: string; kind: "scan" | "install" };
  /** Goal G (#545): the CISA list and EPSS for the CVE numbers of the shown patches. Absent from an older bridge: then nothing was read. */
  intel?: CveIntel[];
  /** When the two sources were read, and whether from the cache (the age of the evidence). */
  intelSources?: IntelSources;
  /** Where these servers are (a lab label and the region), so the restart groups never merge servers of two places. Absent: not known. */
  scope?: { account: string; region: string };
}
export interface PatchJob { kind: "scan" | "install"; state: "running" | "done"; results: PatchResult[]; proof?: PatchProof; entryId: string }
export const labPatching = ops(sampleOps.patching, () => call<Patching>("/api/patching"));
export const labPatchScan = ops(sampleOps.patchScan, () => call<{ jobId: string }>("/api/patching/scan", {}));
export const labPatchInstall = ops(sampleOps.patchInstall, (set: string, restart: boolean, windowReason?: string) => call<{ jobId: string }>("/api/patching/install", { set, restart, ...(windowReason ? { windowReason } : {}) }));
export const labPatchJob = ops(sampleOps.patchJob, (id: string) => call<PatchJob>(`/api/patching/jobs/${id}`));

/** The monthly image (Operations tab). Reads; one click makes an image; Approve replaces the servers; roll-back; delete old images. */
export interface Images {
  servers: ServerImage[]; images: LabImage[]; newest?: string; summary: string; baseName: string; due: { at: string; overdue: boolean };
  cannotMake: string; replace: string[]; old: string[]; rollback: { server: string; to: string }[]; lastProof?: ImageProof;
  job?: { id: string; kind: ImageJob["kind"] };
}
export interface ImageJob { kind: "make" | "replace" | "roll-back" | "delete"; state: "running" | "done"; note: string; results: ReplaceResult[]; proof?: ImageProof; outcome?: string; ok?: boolean; entryId: string }
export const labImages = ops(sampleOps.images, () => call<Images>("/api/images"));
export const labImageMake = ops(sampleOps.imageMake, () => call<{ jobId: string }>("/api/images/make", {}));
export const labImageReplace = ops(sampleOps.imageReplace, (image: string) => call<{ jobId: string }>("/api/images/replace", { image }));
export const labImageRollback = ops(sampleOps.imageRollback, () => call<{ jobId: string }>("/api/images/rollback", {}));
export const labImageDelete = ops(sampleOps.imageDelete, () => call<{ jobId: string }>("/api/images/delete", {}));
export const labImageJob = ops(sampleOps.imageJob, (id: string) => call<ImageJob>(`/api/images/jobs/${id}`));

/** Rule checks (Operations tab). Prowler reads the lab account; Approve runs fixed fixes on this project's own resources. */
export interface Rules {
  installed: boolean; checked: boolean; due: { at: string; overdue: boolean }; lastProof?: RuleProof; job?: { id: string; kind: RuleJob["kind"] };
  at?: string; seconds?: number; counts?: RuleCounts; summary?: string; offers?: FixOffer[]; set?: string; person?: RuleGroup[];
  rest?: { rule: string; title: string; severity: RuleSeverity; service: string; count: number }[]; restRules?: number; fresh?: boolean;
}
export interface RuleJob { kind: "check" | "fix"; state: "running" | "done"; note: string; results: RuleFixResult[]; proof?: RuleProof; outcome?: string; ok?: boolean; entryId: string }
export const labRules = ops(sampleOps.rules, () => call<Rules>("/api/rules"));
export const labRuleCheck = ops(sampleOps.ruleCheck, () => call<{ jobId: string }>("/api/rules/check", {}));
export const labRuleFix = ops(sampleOps.ruleFix, (set: string, fixes: FixId[]) => call<{ jobId: string }>("/api/rules/fix", { set, fixes }));
export const labRuleJob = ops(sampleOps.ruleJob, (id: string) => call<RuleJob>(`/api/rules/jobs/${id}`));

/** Container images (Operations tab). One click scans the images of this lab's own repo with Trivy; other repos are counted, not scanned. */
export interface Containers {
  repo: string; checked: boolean; due: { at: string; overdue: boolean }; job?: { id: string };
  at?: string; hasRepo?: boolean; summary?: string; images?: ImageScan[]; otherRepos?: number;
  /** Goal E (#533): what Amazon Inspector says about the same images, a second source (read-only). Absent when it was not read. */
  inspector?: ImageScan[];
  /** The newest Amazon Linux 2023 base, the images that can be rebuilt on it, the digest of that set, whether the check is fresh, and the last proof. */
  base?: string | null; offers?: RebuildTarget[]; set?: string; fresh?: boolean; proof?: ContainerProof;
  /** Goal E (#533): one proposed fix per image with a critical or high finding (text only, nothing is built), and the verdict on each candidate that was scanned. */
  proposals?: { tag: string; kind: string; text: string; candidate: string }[];
  /** The exact list of proposals that the page shows: an approval covers this list, and a changed list is refused. */
  proposalSet?: string;
  candidates?: { candidate: string; source: string; verdict: "better" | "not-better" | "unread"; text: string }[];
}
export interface ContainerJob { state: "running" | "done"; error?: string; kind?: "check" | "rebuild"; results?: RebuildResult[]; proof?: ContainerProof; outcome?: string; ok?: boolean; entryId?: string }
export const labContainers = ops(sampleOps.containers, () => call<Containers>("/api/containers"));
export const labContainerCheck = ops(sampleOps.containerCheck, () => call<{ jobId: string }>("/api/containers/check", {}));
export const labContainerRebuild = ops(sampleOps.containerRebuild, (set: string) => call<{ jobId: string }>("/api/containers/rebuild", { set }));
export const labContainerJob = ops(sampleOps.containerJob, (id: string) => call<ContainerJob>(`/api/containers/jobs/${id}`));

/** Lambda functions (Operations tab). One click reads this lab's own functions and scans their code (Trivy and OSV); other functions are counted, never touched. */
export interface Functions {
  prefix: string; checked: boolean; due: { at: string; overdue: boolean }; job?: { id: string };
  at?: string; summary?: string; functions?: FnScan[]; otherFunctions?: number;
  /** The runtime a fix moves to, the functions that can be fixed, the digest of that set, whether the check is fresh, and the last proof. */
  target?: string; offers?: FixTarget[]; set?: string; fresh?: boolean; proof?: FunctionProof;
}
export interface FunctionJob { state: "running" | "done"; error?: string; kind?: "check" | "fix"; results?: FixResult[]; proof?: FunctionProof; outcome?: string; ok?: boolean; entryId?: string }
export const labFunctions = ops(sampleOps.functions, () => call<Functions>("/api/functions"));
export const labFunctionCheck = ops(sampleOps.functionCheck, () => call<{ jobId: string }>("/api/functions/check", {}));
export const labFunctionFix = ops(sampleOps.functionFix, (set: string) => call<{ jobId: string }>("/api/functions/fix", { set }));
export const labFunctionJob = ops(sampleOps.functionJob, (id: string) => call<FunctionJob>(`/api/functions/jobs/${id}`));

/** Cost and tidy-up (Operations tab). One click reads the lab account; Approve deletes this project's own leftovers. */
export type ShownWaste = Omit<Waste, "ref">;
export interface Costs {
  checked: boolean; due: { at: string; overdue: boolean }; lastProof?: TidyProof; job?: { id: string };
  at?: string; summary?: string; total?: number; mine?: ShownWaste[]; mineTotal?: number; set?: string; others?: ShownWaste[]; othersTotal?: number;
  gaps?: { kind: string; missing: number; of: number }[]; fresh?: boolean; listFile?: string;
}
export interface CostJob { state: "running" | "done"; results: TidyResult[]; proof?: TidyProof; outcome?: string; ok?: boolean; entryId: string }
export const labCosts = ops(sampleOps.costs, () => call<Costs>("/api/costs"));
export const labCostCheck = ops(sampleOps.costCheck, () => call<Costs>("/api/costs/check", {}));
export const labTidy = ops(sampleOps.tidy, (set: string) => call<{ jobId: string }>("/api/costs/tidy", { set }));
export const labCostJob = ops(sampleOps.costJob, (id: string) => call<CostJob>(`/api/costs/jobs/${id}`));

/** Earned automation (Operations tab): the record of each fix type, and who may promote. */
export interface Earned { types: TypeRecord[]; /** Learned scanner timing per fix type (Goal 17). */ timings: Timing[]; rule: { fixes: number; runs: number }; defaultLimit: number; maxLimit: number; named: boolean; managers: string[] }
export const labEarned = ops(sampleOps.earned, () => call<Earned>("/api/earned"));
export const labPromote = ops(sampleOps.promote, (type: FixType, limit: number) => call("/api/earned/promote", { type, limit }).then(() => undefined));
export const labDemote = ops(sampleOps.demote, (type: FixType) => call("/api/earned/demote", { type }).then(() => undefined));

/** Fleet settings (Operations tab, Goal 33): the batch size, and who may change it. */
export interface FleetChange { batchSize?: number; window?: RestartWindow | null }
export interface Fleet { settings: FleetSettings; named: boolean; managers: string[] }
export const labFleet = ops(sampleOps.fleet, () => call<Fleet>("/api/fleet"));
/** A manager changes the batch size and/or the restart window (`window: null` clears it). */
export const labSetFleet = ops(sampleOps.setFleet, (change: FleetChange) => call("/api/fleet", change).then(() => undefined));

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The log line of the fix that a proof belongs to. */
const entryOf = (entries: LedgerEntry[], proof: Proof) => entries.find((e) => e.kind === "approved"
  && e.proof?.plan.digest === proof.plan.digest && e.proof.plan.createdAt === proof.plan.createdAt);

/** Stops a follower when the page that started it is gone (`signal` aborted): the run itself goes on in the bridge, only the reads stop. */
const left = (signal?: AbortSignal): void => { if (signal?.aborted) throw new DOMException("The page left this tab.", "AbortError"); };
/** True for the stop that `left` throws: a page that is gone has nothing to show. */
export const isLeft = (e: unknown): boolean => (e as Error)?.name === "AbortError";

/** Follows a run in the bridge until its proof is there. */
async function follow(runId: string, onUpdate: (results: TargetResult[]) => void, signal?: AbortSignal): Promise<Proof> {
  let misses = 0;
  for (;;) {
    await wait(pollWait(misses));
    left(signal);
    try {
      const run = await call<{ state: string; results: TargetResult[]; proof?: Proof }>(`/api/runs/${runId}`);
      left(signal);
      misses = 0;
      onUpdate(run.results);
      if (run.state === "done" && run.proof) return run.proof;
    } catch (e) {
      left(signal);   // a read that fails after the page left is a stop, not an error to show
      // The run goes on in the bridge even if the page loses it. Never start it again from here.
      if (lostContact(++misses)) throw new Error(`The page lost contact with the run. Look in Audit before doing anything else. (${(e as Error).message})`);
    }
  }
}

export function labBackend(): Backend {
  return {
    mode: "LAB",
    async drop(inputs, extraProblems, names = []) {
      // The bridge puts the page's reasons first in the answer and in the log line.
      const answer = await call<DropAnswer>("/api/match", { files: inputs, problems: extraProblems, names });
      // A bridge from older code does not send them back: the page's reasons are never lost.
      answer.problems.unshift(...extraProblems.filter((p) => !answer.problems.includes(p)));
      return answer;
    },
    async approve(answer, chosen, onUpdate, windowReason, signal) {
      // The bridge builds the plan again from its own copy of the list. The page only names the groups.
      const r = await call<{ runId?: string } & Partial<PendingFix>>("/api/runs", { matchId: answer.matchId, groupIds: chosen.map((g) => g.id), ...(windowReason ? { windowReason } : {}) });
      if (r.pendingId) return r as PendingFix; // a critical fix: it waits for the management approval
      return follow(r.runId!, onUpdate, signal);
    },
    async second(pending, manager, onUpdate, windowReason, signal) {
      const { runId } = await call<{ runId: string }>("/api/runs/second", { pendingId: pending.pendingId, ...(windowReason ? { windowReason } : {}) }, manager);
      return follow(runId, onUpdate, signal);
    },
    followRun: (runId, onUpdate, signal) => follow(runId, onUpdate, signal),
    async declineSecond(pending, reason) { await call("/api/runs/second/decline", { pendingId: pending.pendingId, reason }); },
    async decline(answer, chosen, reason) {
      await call("/api/decline", { matchId: answer.matchId, groupIds: chosen.map((g) => g.id), reason });
    },
    // Read from the log on disk, so it also works after a reload of the page or a restart of the bridge.
    latest: (proof) => labLedger().then((entries) => entryOf(entries, proof)?.proof ?? null),
    proofById: (entryId) => labLedger().then((entries) => entries.find((e) => e.id === entryId)?.proof ?? null),
    async confirm(answer, outcome) { await call("/api/answers", { matchId: answer.matchId, outcome }); },
    inbox: () => call<Inbox>("/api/inbox"),
    async inboxRead(name) {
      const { data } = await call<{ data: string }>("/api/inbox/read", { name });
      return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    },
    async inboxDone(names) { await call("/api/inbox/done", { names }); },
    inboxPull: () => call<{ fetched: number; seen: number; skipped: number }>("/api/inbox/pull", {}),
    async readScan(file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 32_768) binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      const r = await call<{ text: string; skipped?: number }>("/api/scan", { name: file.name, data: btoa(binary) });
      return { text: r.text, skipped: r.skipped ?? 0 };
    },
    async rollBack(proof) {
      const entry = entryOf(await labLedger(), proof);
      if (!entry) throw new Error("This fix is not in the log. Nothing was rolled back.");
      await call("/api/rollbacks", { entryId: entry.id });
    },
  };
}

/**
 * A proof can still change after the fix: the scanner's second check arrives minutes later, and a
 * roll-back takes a moment. While either is open, read the newest copy from the log. Reads only.
 */
export function useProofUpdates(backend: Backend, proof: Proof | null, onNewer: (proof: Proof) => void): void {
  const rolling = !!proof?.undo?.some((u) => u.state === "running");
  const open = rolling || proof?.scanner?.state === "waiting";
  useEffect(() => {
    if (!open || !proof || !backend.latest) return;
    const timer = setInterval(() => {
      void backend.latest!(proof).then((p) => { if (p && JSON.stringify(p) !== JSON.stringify(proof)) onNewer(p); }, () => undefined);
    }, rolling ? 4000 : 15_000);
    return () => clearInterval(timer);
  }, [backend, proof, open, rolling, onNewer]);
}
