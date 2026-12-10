// The local bridge between the page and the personal lab.
// It listens on this Mac only. It reads the lab, prepares the plan, and after
// Approve runs the two fixed commands from lab/servers.yaml. Start: npm run lab (in app/).

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { closedFixed, closedFixedOf } from "../app/src/core/inspector.ts";
import { NO_ALAS_REASON, NO_INSPECTOR_REASON, alasAdvisoryOf, alasFixedOf, noteRows, noteStaleFeed, otherFixedOf, safeBecause, feedStaleDays, feedReason } from "../app/src/core/alas.ts";
import { loadAlas } from "./alas.ts";
import { applyNoAction, noActionNotice, type NoActionSaid } from "../app/src/core/noaction.ts";
import { isScan, itemsFromFindings, parseOss, SCAN_ALONE, scanCoverage } from "../app/src/core/oss.ts";
import { MAX_BYTES, NOT_TEXT, isTableFile, looksBinary, mergeAdvisories, parseAdvisory } from "../app/src/core/advisory.ts";
import { dropAlreadyFixed, foldBehind, isFixed, matchFindings, olderThanAdvisory, type Installed } from "../app/src/core/lab.ts";
import { earlierNotices, handledBefore, seenBefore, type Compared } from "../app/src/core/memory.ts";
import { NOTE_GONE, NOTE_LABEL, noteOf, type NoteRecord } from "../app/src/core/note.ts";
import { provenRows, packagesOf, stillCheckOf, stillProofs, stillText, type StillCheck } from "../app/src/core/still.ts";
import { answerInstalled, answerSilent, answersFor, readBackAgrees, showOutcomes, OUTCOME_LABEL, type NoticeAnswer } from "../app/src/core/notice.ts";
import { fixedIn } from "../app/src/core/release.ts";
import { makeExport, readImport } from "../app/src/core/transfer.ts";
import { askRegister, parseRegister, MAX_REGISTER_BYTES, type Register } from "../app/src/core/register.ts";
import type { FixGroup, MatchResult } from "../app/src/core/match.ts";
import { compareVersionRelease, parseEvr, showEvr } from "../app/src/core/rpm.ts";
import { makePlan, runPlan, type Change, type FixProvider, type Plan, type Target, type TargetResult } from "../app/src/core/run.ts";
import { ENDED_ALREADY, endedIn, NOT_DEFER, NO_DEFERRAL, deferrable, parseRecord, standingIn, untilOf, type DeferralNote } from "../app/src/core/deferral.ts";
import { NOT_ON_LIST, ownersIn, parseOwner } from "../app/src/core/owner.ts";
import { answersIn, confirmProblem, noteOfAnswer, parseAnswer } from "../app/src/core/personAnswer.ts";
import { TEST_ACTOR, afterRollback, leftOutOf, leftOutSum, notFixed, leftOutText, NOT_STARTED_NOTE, openCounts, scannerPairs, serverCounts, showSeconds, snapshotFallback, summarize, summaryCountOk, undosFor, unreadRows, type Approval, type Proof, type ScannerCheck, type Undo } from "../app/src/core/ledger.ts";
import { EXPOSURE_LIMITS } from "../app/src/core/exposure.ts";
import { REACH_LIMITS, netRead } from "../app/src/core/reach.ts";
import { LIBRARY_FOLDERS, LIBRARY_LIMITS } from "../app/src/core/libraries.ts";
import { SHIELD_LIMITS } from "../app/src/core/shield.ts";
import { CHECK_DOCUMENT, UPDATE_DOCUMENT, checkAccount, clean, commandsSent, closedFindingsFor, findingsFor, instances, labServers, librariesNow, listenersNow, networkNow, parseCheck, parseUpdate, runDocument, scanNow, scannerName, undoUpdate, healthOf, snapshotBefore, deleteSnapshotsBefore, restoreBefore, PACKAGE_NAME, REGION } from "./aws.ts";
import * as ledger from "./ledger.ts";
import * as teamMemory from "./team-memory.ts";
import { OcrRefusal, readScan } from "./ocr.ts";
import { InboxRefusal, inboxDone, inboxNow, inboxRead } from "./inbox.ts";
import { mailboxOn, pullMailbox } from "./mailbox.ts";
import { PatchRefusal, patchJob, patchingBusy, patchingNow, startInstall, startScan } from "./patching.ts";
import { ContainerRefusal, containerJob, containersNow, startContainerCheck, startContainerPropose, startContainerRebuild } from "./containers.ts";
import { FunctionRefusal, functionJob, functionsNow, startFunctionCheck, startFunctionFix } from "./functions.ts";
import { CostRefusal, costJob, costsBusy, costsNow, startCostCheck, startTidy } from "./costs.ts";
import { ShieldRefusal, shieldApply, shieldBusy, shieldPlan, shieldUndo } from "./shield.ts";
import { watchedNow } from "./watch.ts";
import { watchedRefusal } from "../app/src/core/watch.ts";
import { RuleRefusal, ruleJob, rulesBusy, rulesNow, startCheck, startFix } from "./rules.ts";
import { ImageRefusal, imageJob, imagesBusy, imagesNow, startDelete, startMake, startReplace, startRollback as startImageRollback } from "./images.ts";
import { checkExplainFacts, explainText } from "../app/src/core/explainfacts.ts";
import { docQuestion, explainParts } from "../app/src/core/sources.ts";
import { AGENT_TEXT_LIMIT, agentProblem, compare, docs, extract, showUse, summarize as agentSummary, usageOf, watchAgent, type AgentUse } from "./agent.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import { learnedPause, learnedTiming, timingText, timingType } from "../app/src/core/timing.ts";
import { batchSizeProblem, batchSizeText, fleetSettings, windowDecision, windowProblem, windowText, type RestartWindow } from "../app/src/core/fleet.ts";
import { batchesOf, healthProblem, stillStarting, type Batch, type HealthFacts } from "../app/src/core/batches.ts";
import { hooks } from "./autohooks.ts";
import { autoPick, autoWhy, startsByItself, DEFAULT_LIMIT, earnedRecord, MAX_LIMIT, openAutoRuns, promoteProblem, recordText, typeName, typeOf, CLEAN_FIXES, CLEAN_RUNS, type AutoRun, type FixType } from "../app/src/core/earned.ts";
import { knownExploited, scannerKind } from "./aws.ts";
import { kevLookup, readIntel } from "./intel.ts";
import { proofCalls } from "../app/src/core/call.ts";
import type { CveIntel } from "../app/src/core/intel.ts";
import { loadPeople } from "./people.ts";
import { SigninRefusal, passwordOn, registered, sessionFacts, sessionPerson, signinOn, signinRoute, whoPasses } from "./signin.ts";
import { awsEnv, identityNow, session, sessionName } from "./identity.ts";
import { CONSOLE_PAGE, LAB } from "./lab.ts";
import { TrailRefusal, trailFor } from "./trail.ts";
import { findPerson, managersFor, secondProblem, showPerson, type Person } from "../app/src/core/people.ts";
import { clockFor, criticalCves, criticalWhy, mailDateOf, startOf } from "../app/src/core/critical.ts";
import { plural } from "../app/src/core/plural.ts";

// Goal 19: the ports of this lab (lab/labs.json; worker1: 4401 and 4400). DF_BRIDGE_PORT and DF_PAGE_PORT still win.
const PORT = LAB.bridge;
const PAGE_PORT = LAB.page;
/** Set only by an agent running a lab test. Such approvals are never counted as a human approval. */
const APPROVAL: Approval = process.env.DF_APPROVER === "test-agent" ? "TEST" : "HUMAN";
const APPROVER = APPROVAL === "TEST" ? TEST_ACTOR : "Ops engineer (you)";
/** Who acts in this request (Goal 8). With a people list: the name picked on the page. Without one: the unnamed operator, as before. */
interface Actor { who: string; person?: Person }
const actor = new AsyncLocalStorage<Actor>();
const who = (): string => actor.getStore()?.who ?? APPROVER;
/** The names on a fix. `second`, `why` and `receivedAt` are set on a critical fix with two approvals. */
interface RunNames { approver: string; second?: string; why?: string[]; receivedAt?: string; /** Set on a fix that starts with no Approve (Goal 11). */ auto?: AutoRun }
const DOER = `AWS Systems Manager, fixed command ${UPDATE_DOCUMENT}`;
const REVIEWER = "Version read back from each server, then Amazon Inspector";
const CHECK_PAUSE_MS = Number(process.env.DF_CHECK_PAUSE_MS ?? 5000);
const RESTART_WAIT_MS = Number(process.env.DF_RESTART_WAIT_MS ?? 45_000);
const HEALTH_PAUSE_MS = Number(process.env.DF_HEALTH_PAUSE_MS ?? 10_000);
const HEALTH_WAIT_MS = Number(process.env.DF_HEALTH_WAIT_MS ?? 120_000);
/** The longest pause between two looks at the scanner, and how long to go on looking after a fix. */
const SCANNER_PAUSE_MS = Number(process.env.DF_SCANNER_PAUSE_MS ?? 180_000);
const SCANNER_MAX_MS = Number(process.env.DF_SCANNER_MAX_MS ?? 45 * 60_000);
/** The product register: what we use, and who patches it. The real list stays outside Git. */
const REGISTER_FILE = process.env.DF_REGISTER_FILE ?? `${homedir()}/.config/defense-factory/product-register.json`;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);

interface AgentNote { file: string; summary: string; rows: number; items: { cve: string; pkg: string }[] }
interface Match { files: string[]; match: MatchResult; used: boolean; at: number; notes: AgentNote[];
  /** Rows and files that could not be read, and the answer for each file. They stay open on the proof. */
  problems?: string[]; answers?: NoticeAnswer[];
  /** The CISA list and EPSS evidence this match was read with. The proof keeps the call made on it. */
  intel?: CveIntel[];
  /** The log line of this drop. Decisions name it, so the reply page can find them. */
  dropId: string;
  /** The no-action outcomes a person already confirmed for this drop. */
  confirmed: Set<string> }
interface Run { state: "running" | "done"; results: TargetResult[]; proof?: Proof; servers: string[]; /** The batches of this run, while it runs (Goal 17). */ batches?: Batch[]; /** The servers with a snapshot from before the fix. */ snapshots?: string[] }
const matches = new Map<string, Match>();
const runs = new Map<string, Run>();
const newId = () => crypto.randomUUID();

class Refusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

// ---------- match ----------

/** Reads the product register. Null when there is none: then no row is called "hosted" or "not ours". */
async function loadRegister(): Promise<Register | null> {
  try {
    if ((await stat(REGISTER_FILE)).size > MAX_REGISTER_BYTES) return { products: [], problems: ["The product register is larger than 256 KB. It was not read."] };
    return parseRegister(await readFile(REGISTER_FILE, "utf8"));
  } catch { return null; }
}

/** Short strings from the page: the reasons for files it could not open, and the names of every file dropped. */
const fromPage = (list: unknown, max: number): string[] => {
  if (!Array.isArray(list)) return [];
  // More than 20 is refused, not cut: a cut list would leave dropped files out of the log (Codex P2 on PR 65).
  if (list.length > 20) throw new Refusal(400, "Send between 1 and 20 files.");
  return list.map((x) => clean(String(x)).slice(0, max)).filter(Boolean);
};

/** `readOnly` (the console, M3): the same reading and matching, but no log line, no stored match and no auto-start. */
async function doMatch(inputs: { name: string; text: string }[], pageProblems: string[] = [], dropped: string[] = [], readOnly = false, recordOnly = false) {
  if (!Array.isArray(inputs) || inputs.length > 20) throw new Refusal(400, "Send between 1 and 20 files.");
  // A file the page could not open (a broken Excel file, a macro file) is an open item in the log too (validation #61/14).
  const problems: string[] = [...pageProblems];
  const parsed: ReturnType<typeof parseAdvisory>[] = [];
  const perFile: Parameters<typeof answersFor>[0] = [];
  const notes: AgentNote[] = [];
  let coverage: string | undefined; // a scan answer: what the scanner found in all (Goal H)
  const read = (name: string, result: ReturnType<typeof parseAdvisory>, more: Partial<Parameters<typeof answersFor>[0][number]> = {}) => {
    parsed.push(result); perFile.push({ file: name, items: result.items, ...more });
  };
  await teamMemory.pullBriefly(); // the lines of the other labs (when team memory is on): waits 3 seconds at most; a failure or a slow table leaves the local log as it is
  const log0 = ledger.readAll();
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  // The fixed versions of each release line that a free-text notice names for a product (Goal 18): "package|CVE" -> versions.
  const fixedBy = new Map<string, string[]>();
  // A notice that says itself "no action is needed" for EC2 (Goal 20): file -> the quoted sentence.
  const noActionBy = new Map<string, NoActionSaid>();
  for (const f of inputs) {
    const name = String(f?.name ?? "file").slice(0, 120);
    const text = String(f?.text ?? "");
    if (text.length > MAX_BYTES) { problems.push(`${name}: the file is larger than 256 KB`); continue; }
    // A picture or another binary file is refused here, as in sample mode: it never goes to the AI agent, and no tokens are spent.
    if (looksBinary(text)) { problems.push(`${name}: ${NOT_TEXT}, or a notice as text, as a PDF or as a mail file (.eml)`); continue; }
    // A scan answer (Goal C, milestone 4) is read alone and by the scan reader, never by the AI reader: its rows are the scanner's own findings.
    if (isScan(text)) {
      try {
        if (inputs.length > 1) throw new Error(SCAN_ALONE);
        const scan = parseOss(text);
        coverage = scanCoverage(scan);
        read(name, { items: itemsFromFindings(scan.rows), problems: [] }, { summary: `A scan answer with ${plural(scan.rows.length, "finding")}.${scan.capped ? ` ${scan.capped.toLocaleString("en-GB")} more findings are not in this answer (it holds 200 at most): read the next page of the scan, or fix these and scan again.` : ""} ${scanCoverage(scan)}`, scan: true });
      } catch (e) { problems.push(`${name}: ${clean((e as Error).message)}`); }
      continue;
    }
    if (isTableFile(name, text)) { const table = parseAdvisory(text, name); read(name, table, { summary: `A table with ${plural(table.items.length, "row")}.` }); continue; }
    // Free text: the AI agent reads it. Its rows go through the same checks as any file.
    if (text.length > AGENT_TEXT_LIMIT) { problems.push(`${name}: the text is longer than ${AGENT_TEXT_LIMIT.toLocaleString("en-GB")} characters, more than the AI agent reads. A person reads it, or splits it`); continue; }
    const why = await agentProblem();
    if (why) { problems.push(`${name}: this is free text. ${why}`); continue; }
    try {
      const found = await extract(text, use, name);
      if (found.dropped) problems.push(`${name}: ${plural(found.dropped, "row")} from the AI reader did not match the text and were dropped`);
      notes.push({ file: name, summary: found.summary, rows: found.rows.length, items: found.rows.map((r) => ({ cve: r.cve, pkg: r.package })) });
      // No rows from the AI reader is not a broken file: the notice itself is the open item (below), not a "could not read" row.
      const rows = found.rows.length ? parseAdvisory(JSON.stringify(found.rows), name) : { items: [], problems: [] };
      for (const r of found.rows) fixedBy.set(`${r.package}|${r.cve}`, fixedIn(text, r.fixed_version));
      const noAction = noActionNotice(text);
      if (noAction && rows.items.length) noActionBy.set(name, noAction);
      if (rows.items.length) { read(name, rows, { summary: found.summary }); continue; }
      // No CVE number could be read. Is it the same advice as an earlier notice, in other words? The agent gives its reading;
      // the items of that earlier notice are then checked again like any dropped file, so a live finding is never hidden.
      const earlier = earlierNotices(log0);
      const said = earlier.length ? await compare(text, earlier, use, name).catch((): Compared => ({ match: "not-sure", index: -1, reason: "" })) : null;
      if (said?.match === "same") {
        const old = earlier[said.index];
        log(`match ${name}: the AI agent reads it as the same advice as ${old.file}`);
        read(name, { items: old.items.map((i) => ({ ...i, title: "", source: name })), problems: [] },
          { summary: found.summary, sameAs: { dropId: old.dropId, file: old.file, at: old.at, reason: said.reason } });
      } else {
        read(name, rows, { summary: found.summary, unread: said?.match === "not-sure"
          ? "No CVE number was found, and the AI agent is not sure if this is the same advice as an earlier notice. A person reads it."
          : "No CVE number was found in this notice. A person reads it." });
      }
    } catch (e) { problems.push(`${name}: ${clean((e as Error).message)}`); }
  }
  const merged = mergeAdvisories(parsed);
  merged.problems.unshift(...problems);
  const servers = await instances();
  const cves = [...new Set(merged.items.map((i) => i.cve))];
  const findings = await findingsFor(cves, servers);
  const listed = matchFindings(merged.items, findings);
  // Ask each server what is installed: for the packages in the fix groups, and for every advisory
  // package the scanner is silent about on that server.
  const want = new Map<string, Set<string>>(servers.map((s) => [s.name, new Set<string>()]));
  for (const g of listed.groups) for (const s of g.servers) for (const p of g.packages ?? []) want.get(s.name)?.add(p.name);
  const silent = new Set(servers.flatMap((s) => merged.items.filter((i) => !findings.some((f) => f.server === s.name && f.cve === i.cve)).map((i) => `${s.name}|${i.pkg}`)));
  // A product in the register is not a package on a server: nothing is asked of any server for it.
  // A register with no usable product (too large, not JSON, no list) calls nothing "hosted" or "not ours" (Codex P1 on PR 38).
  const loaded = await loadRegister();
  if (loaded && !loaded.products.length) merged.problems.push(...loaded.problems.map((p) => `Product register: ${p} No row is called "hosted" or "not ours".`));
  const register = loaded?.products.length ? loaded : null;
  const inRegister = (pkg: string) => !!register && askRegister(pkg, register).outcome !== "not-ours";
  for (const pair of silent) { const [server, pkg] = pair.split("|"); if (PACKAGE_NAME.test(pkg) && !inRegister(pkg)) { want.get(server)?.add(pkg); want.get(server)?.add(pkg.toLowerCase()); } }
  const now = await installedNow(want, servers);
  // A server and package that is in a fix group already takes the silent CVE into that group: one row, never fixed and open at once.
  // This comes before "already fixed", so that check uses the raised target: a server below the advisory's version stays in the fix.
  const folded = foldBehind(listed, olderThanAdvisory(merged.items, findings, now), merged.items);
  let match = dropAlreadyFixed(folded.match, now);
  const behind = folded.behind;
  if (behind.length) {
    const named = new Set(behind.flatMap((p) => p.cves.map((c) => `${p.pkg} (${c})`)));
    match = { ...match, needsPerson: [...match.needsPerson, ...behind], notHere: match.notHere.filter((n) => !named.has(n)), scannerBehind: true };
  }
  // Memory: what an earlier approved fix already closed on these same servers. A live finding always wins.
  const handled = handledBefore(merged.items, log0, servers, match);
  if (handled.length) {
    const cvesDone = new Set(handled.flatMap((h) => h.cves));
    match = { ...match, handled,
      notHere: match.notHere.filter((n) => ![...cvesDone].some((c) => n.endsWith(`(${c})`))),
      alreadyFixed: match.alreadyFixed?.filter((a) => !handled.some((h) => a.startsWith(`${h.pkg} on `))) };
  }
  // Every row that is left gets an answer: installed and safe, or what the product register says.
  // A row that the scanner is silent about is safe only with a second source: a fixed version that the notice did not write (the scanner's own finding for this CVE,
  // which a silent scanner does not have) and a version read back from the server at or above it. The notice alone never closes a row (Issue #99, R5).
  const scannerFixed = (name: string, cve: string) => findings.filter((f) => f.cve === cve).flatMap((f) => f.packages.filter((p) => p.name === name).map((p) => p.fixed)).filter(Boolean);
  const fixedOf = (name: string, cve: string) => fixedBy.get(`${name}|${cve}`) ?? merged.items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  // The lab servers run Amazon Linux 2023, so ALAS (Amazon's own advisories, cached by lab/tools/alas-refresh.sh) is the second source after the scanner.
  // No cache file: no second source, and the row stays with a person. The notice is never one of them.
  const feed = loadAlas();
  // A feed older than 7 days is no source (a stale cache can miss the advisory that finishes a fix): the rows stay with a person and say so.
  const stale = feed ? feedStaleDays(feed) : undefined;
  const alas = feed && stale === undefined ? alasFixedOf(feed.index) : undefined;
  // The findings that Amazon Inspector closed keep the fixed version of the package: a source after every server is patched, and one that needs no cache file.
  // Older than 7 days, or any failure of the call: no source.
  let inspectorFailed = false;
  const closed = closedFixedOf(closedFixed(cves.length ? await closedFindingsFor(cves, servers).catch(() => { inspectorFailed = true; return []; }) : []));
  if (cves.length) inspectorLast = { ok: !inspectorFailed, at: new Date().toISOString() };
  const agrees = readBackAgrees(now, otherFixedOf(scannerFixed, alas, closed));
  if (register) {
    merged.problems.push(...register.problems.map((p) => `Product register: ${p}`));
    // "Not ours" needs an answer from every online server. With none online, a person checks.
    match = { ...match, notHere: [], ...answerSilent(match.notHere, register, servers.map((s) => s.name), now, (name) => PACKAGE_NAME.test(name), fixedOf, agrees) };
    // Memory for the rows that are left: an earlier notice with the same CVE number and the same outcome.
    match = { ...match, register: seenBefore(match.register ?? [], log0, APPROVAL === "TEST") };
  } else {
    // No register: nothing is called hosted or not ours, but an installed, scanner-silent row still needs a fixed version from a source other than the notice.
    const inst = answerInstalled(match.notHere, servers.map((s) => s.name), now, (name) => PACKAGE_NAME.test(name), fixedOf, agrees);
    match = { ...match, notHere: inst.left, safe: [...(match.safe ?? []), ...inst.safe], unchecked: [...(match.unchecked ?? []), ...inst.unchecked], register: [...(match.register ?? []), ...inst.register] };
  }
  match = noteStaleFeed(match, stale, feed ? feedReason(feed) : undefined);
  // A source that could not be read at all says so on the rows it could have decided.
  match = noteRows(noteRows(match, feed ? undefined : NO_ALAS_REASON), inspectorFailed ? NO_INSPECTOR_REASON : undefined);
  // A safe row says which source closed it, what is installed and how old the feed is, for Ops.
  if (match.safe?.length) match = { ...match, safeBecause: safeBecause(match.safe, now, scannerFixed, alas, feed?.fetchedAt, alasAdvisoryOf(feed?.advisory), closed) };
  // A notice that says "no action is needed for EC2" is one source (Goal 20): it never clears a package that a server has.
  // Installed and the scanner silent: a person, with the quote. Not installed anywhere: "no action". A live finding wins. It covers the CVE numbers the sentence names, or all of the notice's.
  if (noActionBy.size) {
    const quoteOf = new Map<string, string>();
    for (const i of merged.items) { const w = noActionBy.get(i.source); if (w && (!w.cves.length || w.cves.includes(i.cve))) quoteOf.set(i.cve, w.quote); }
    match = applyNoAction(match, (cve) => quoteOf.get(cve) ?? null);
  }
  // The critical path (Goal 8): a CVE number that the notice or the scanner rates critical, or that is on the CISA list of flaws that attackers use.
  // A CVE that could not be checked against the CISA list is treated as critical: two approvals, and never an automatic start (Codex P1 on PR 55 and PR 62).
  // Goal G M1: one read of the CISA list and EPSS serves both the critical path and the intel shown (Codex P2 on PR 546): with the open-source
  // scanner the two can no longer disagree, and the public feed is read once. With Inspector the critical path keeps its own per-CVE source.
  const intelRead = await readIntel([...cves, ...match.groups.flatMap((g) => g.cves)]);
  const lookup = await (await scannerKind() === "oss" ? Promise.resolve(kevLookup(cves, intelRead.intel)) : knownExploited(cves))
    .catch(() => ({ exploited: new Map<string, string>(), unknown: cves }));
  const critical = criticalCves([...merged.items, ...findings], lookup.exploited, lookup.unknown);
  if (critical.length) {
    match = { ...match, groups: match.groups.map((g) => { const why = criticalWhy(g.cves, critical); return why ? { ...g, urgency: "urgent" as const, critical: why } : g; }) };
  }
  // Goal G M1: the CISA list and EPSS for the CVE numbers the fix groups name. Read-only, cached, never throws; a source not read says so.
  const { intel, sources: intelSources } = intelRead;
  const answers = answersFor(perFile, match);
  for (const a of answers) {
    const mine = critical.filter((c) => perFile.find((f) => f.file === a.file)?.items.some((i) => i.cve === c.cve));
    if (mine.length) a.critical = mine;
  }
  const files = inputs.map((f) => String(f?.name ?? "file").slice(0, 120));
  const matchId = newId();
  for (const [id, m] of matches) if (Date.now() - m.at > 6 * 3600_000) matches.delete(id);
  const affected = new Set(match.groups.flatMap((g) => g.servers.map((s) => s.name))).size;
  // "Already handled" only when nothing is left for a person: no open fix, and no product that we patch by hand.
  // Also not when a "hosted" or "not ours" row still waits for its first confirm.
  const confirmedBefore = (match.register ?? []).filter((r) => r.outcome !== "person" && r.before);
  const nothingNew = (handled.length > 0 || confirmedBefore.length > 0) && !match.groups.length && !match.needsPerson.length && !match.unchecked?.length
    && !match.register?.some((r) => r.outcome === "person" || !r.before) && !perFile.some((f) => f.unread)
    && !unreadRows(merged.problems).length; // a file or row that could not be read is never "already handled"
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const earlier = nothingNew && handled.length ? log0.find((e) => e.id === handled[0].entryId)?.proof : undefined;
  const beforeText = [handled.length ? `Already handled on ${[...new Set(handled.map((h) => day(h.at)))].join(" and ")}: ${plural(handled.length, "fix")}` : "",
    confirmedBefore.length ? `${handled.length ? "confirmed" : "Confirmed"} before by a person, no action needed: ${plural(confirmedBefore.length, "product")}` : ""].filter(Boolean).join("; ");
  if (readOnly) return { readOnly: true, files, itemCount: merged.items.length, problems: merged.problems, match, intel, intelSources, notes, answers, ...(coverage ? { coverage } : {}), register: !!register, ...(use.calls ? { agent: showUse(use) } : {}) };
  const outcomes = showOutcomes(answers);
  const unread = unreadRows(merged.problems).length;
  // The AI agent's reading is named as such in the log.
  const sameText = answers.filter((a) => a.sameAs).map((a) => ` The AI agent read ${a.file} as the same advice as ${a.sameAs!.file}; its items were checked again.`).join("");
  // Goal AA (#617): a critical notice's clocks count from the mail's own date when it is believable; the answer keeps which date and why.
  // A notice with no usable date counts from the recording, as before (no start is kept).
  const recordedAt = new Date().toISOString();
  const nameOf = (f: { name: string }) => String(f?.name ?? "file").slice(0, 120);
  for (const [i, a] of answers.entries()) {
    if (!a.critical?.length || a.scan) continue;
    // The same position when the names agree (two files may share a name); else by name.
    const text = (inputs[i] && nameOf(inputs[i]) === a.file ? inputs[i] : inputs.find((f) => nameOf(f) === a.file))?.text;
    const s = startOf(mailDateOf(typeof text === "string" ? text : ""), recordedAt);
    if (s.from !== "recorded") a.start = s;
  }
  const line = ledger.record({ kind: nothingNew ? "handled" : "drop", mode: "LAB", who: who(), approval: APPROVAL, what: (dropped.length ? dropped : files).join(", ") || "No readable file",
    outcome: nothingNew ? `${beforeText}. No new task was started.${sameText}`
      : !merged.items.length && unread && !answers.some((a) => a.unread) ? `Could not be read. A person reads it. ${unreadRows(merged.problems)[0]}`
      : `${plural(merged.items.length, "item")} read, ${plural(affected, "server")} affected${handled.length ? `, ${plural(handled.length, "fix")} already handled` : ""}${outcomes ? `. ${outcomes}` : ""}${unread ? `. Could not read: ${plural(unread, "row")}. A person reads it` : ""}${sameText ? `.${sameText}` : ""}`,
    answers, ...(earlier ? { proof: earlier } : {}), ...(use.calls ? { agent: showUse(use) } : {}) });
  const m: Match = { files, match, used: false, at: Date.now(), notes, dropId: line.id, confirmed: new Set(), problems: merged.problems, answers, intel };
  matches.set(matchId, m);
  // Earned automation (Goal 11): a fix of a promoted type starts now, with no Approve. Everything else waits, as before.
  // A notice recorded from the console (recordOnly) never starts one: the console asks a manager (M5, PR #270).
  const auto = startsByItself({ recordOnly }) ? await autoStart(m) : null;
  return { matchId, dropId: line.id, files, itemCount: merged.items.length, problems: merged.problems, match, intel, intelSources, notes, answers, ...(coverage ? { coverage } : {}), register: !!register, ...(use.calls ? { agent: showUse(use) } : {}), ...(auto ? { auto } : {}) };
}

/**
 * Asks each affected server what is installed right now (the read-only check command).
 * The scanner can be half an hour behind; this keeps an already fixed server off the list.
 */
async function installedNow(want: Map<string, Set<string>>, servers: { name: string; id: string }[]): Promise<Map<string, Installed>> {
  const now = new Map<string, Installed>();
  await Promise.all([...want].map(async ([name, set]) => {
    const id = servers.find((s) => s.name === name)?.id;
    const names = [...set];
    if (!id || !names.length || names.length > 40) return; // nothing to ask, or too many for one go: keep what the scanner says
    const r = await runDocument(CHECK_DOCUMENT, id, names, false, 45_000, "defense-factory match check");
    if (r.status === "Success") now.set(name, parseCheck(r.output));
  }));
  return now;
}

function chosenGroups(body: { matchId?: string; groupIds?: string[] }): { m: Match; chosen: FixGroup[] } {
  const m = matches.get(String(body.matchId ?? ""));
  if (!m) throw new Refusal(404, "This list is no longer known. Drop the files again.");
  const ids = new Set(Array.isArray(body.groupIds) ? body.groupIds.map(String) : []);
  return { m, chosen: m.match.groups.filter((g) => ids.has(g.id)) };
}

// ---------- run ----------

function labProvider(ids: Map<string, string>, runId: string): FixProvider {
  const facts = new Map<string, string>();
  const changes = new Map<string, Change>();
  const key = (t: Target) => `${t.server}|${t.pkg}`;
  const names = (t: Target) => (t.packages ?? [{ name: t.pkg, fixed: t.fixedVersion }]).map((p) => p.name);
  return {
    mode: "LAB",
    async apply(t) {
      const id = ids.get(t.server);
      if (!id) return "failed";
      const r = await runDocument(UPDATE_DOCUMENT, id, names(t), !!t.restart, 16 * 60_000, `defense-factory run ${runId}`);
      log(`run ${runId} update ${t.server} ${t.pkg}: ${r.status} command ${r.commandId || "none"} ${r.status === "Success" ? "" : r.error ?? ""}`);
      const told = parseUpdate(r.output);
      let after = told.now;
      if (r.status === "Failed" || r.status === "Unknown") {
        // The fix did not complete. Read what the server has now, so the page shows what really changed.
        const c = await runDocument(CHECK_DOCUMENT, id, names(t), false, 60_000, `defense-factory run ${runId} state`);
        if (c.status === "Success") after = parseCheck(c.output).packages;
      }
      const packages = [...told.was].map(([name, list]) => ({ name, from: newest(list), to: newest(after.get(name)) })).filter((p) => p.from && p.to && p.from !== p.to);
      if (packages.length) changes.set(key(t), { packages, ...(told.transaction ? { transaction: told.transaction } : {}) });
      return r.status === "Success" ? "applied" : r.status === "Unknown" ? "unknown" : "failed";
    },
    async check(t) {
      const id = ids.get(t.server);
      if (!id) return "scanning";
      if (t.restart) await sleep(RESTART_WAIT_MS);
      const r = await runDocument(CHECK_DOCUMENT, id, names(t), false, 90_000, `defense-factory run ${runId} check`);
      if (r.status !== "Success") return "scanning";
      const now = parseCheck(r.output);
      const ok = isFixed(t.packages ?? [{ name: t.pkg, fixed: t.fixedVersion }], !!t.restart, now);
      const lead = (now.packages.get(t.pkg) ?? []).map((v) => parseEvr(v)).sort(compareVersionRelease).pop();
      let fact = lead ? `Now ${showEvr(lead)}.` : "";
      if (t.restart && now.kernel) fact = `${fact} Running kernel ${now.kernel}.`.trim();
      facts.set(key(t), fact);
      log(`run ${runId} check ${t.server} ${t.pkg}: ${ok ? "fixed" : "still affected"}. ${fact}`);
      return ok ? "fixed" : "still-affected";
    },
    evidence: (t) => facts.get(key(t)) ?? "",
    change: (t) => changes.get(key(t)),
  };
}

/** The highest installed version in a list, in the short form the page shows. Empty when there is none. */
function newest(list: string[] | undefined): string {
  const top = (list ?? []).map((v) => parseEvr(v)).sort(compareVersionRelease).pop();
  return top ? showEvr(top) : "";
}

/** The checks before anything is sent: the lab account, the servers still run, and no other work runs on them. */
async function readyFor(plan: Plan): Promise<{ ids: Map<string, string>; servers: string[] }> {
  await checkAccount(true);
  const live = await instances();
  const ids = new Map(live.map((i) => [i.name, i.id]));
  const servers = [...new Set(plan.targets.map((t) => t.server))];
  const gone = servers.filter((s) => !ids.has(s));
  if (gone.length) throw new Refusal(409, `${gone.join(", ")} is not running any more. Drop the files again.`);
  for (const r of runs.values()) if (r.state === "running" && r.servers.some((s) => servers.includes(s))) throw new Refusal(409, "A fix is already running on these servers.");
  if (rollingBack.size) throw new Refusal(409, "A roll-back is running. Wait until it is done.");
  if (checkingStill.size) throw new Refusal(409, "A check of whether a fix still holds is running. Wait until it is done.");
  if (shieldBusy()) throw new Refusal(409, "A shield or an undo is running. Wait until it is done.");
  if (patchingBusy()) throw new Refusal(409, "Weekly patching is running on these servers. Wait until it is done.");
  if (imagesBusy()) throw new Refusal(409, "Image work is running on these servers. Wait until it is done.");
  if (rulesBusy()) throw new Refusal(409, "A rule check or a rule fix is running. Wait until it is done.");
  if (costsBusy()) throw new Refusal(409, "A tidy-up is running. Wait until it is done.");
  return { ids, servers };
}

/** A critical fix that has its first approval and waits for the second one, by a manager. Kept in memory, like the lists. */
interface Pending { m: Match; chosen: FixGroup[]; plan: Plan; first: string; firstWho: string; why: string[]; what: string; at: number }
const pending = new Map<string, Pending>();
const whatOf = (chosen: FixGroup[], servers: string[]) => `${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")} on ${plural(servers.length, "server")}`;

/** Writes the approval to the log, then starts the fix. */
function begin(m: Match, chosen: FixGroup[], plan: Plan, ids: Map<string, string>, servers: string[], names: RunNames) {
  // The decision is on disk before anything is sent to a server.
  const entry = ledger.record({ kind: "approved", mode: "LAB", who: who(), approval: APPROVAL, notice: m.dropId, what: whatOf(chosen, servers), outcome: "Started", ...(names.auto ? { auto: names.auto } : {}) });
  const runId = newId();
  const run: Run = { state: "running", results: plan.targets.map((t) => ({ ...t, status: "waiting", checks: 0, note: "" })), servers };
  runs.set(runId, run);
  log(`run ${runId} started: ${entry.what} (${names.auto ? `no Approve: promoted fix type ${names.auto.type}` : APPROVAL})`);
  void finishRun(runId, run, plan, m, chosen, ids, entry.id, names);
  return { runId, plan };
}

async function startRun(body: { matchId?: string; groupIds?: string[]; windowReason?: unknown }) {
  const { m, chosen } = chosenGroups(body);
  if (!chosen.length) throw new Refusal(400, "Tick at least one group.");
  if (m.used) throw new Refusal(409, "This list was already decided. Drop the files again.");
  const windowLate = await windowGate(chosen.some((g) => g.restart), body);
  const plan = await makePlan(m.files, chosen);
  const { ids, servers } = await readyFor(plan);
  const closed = windowLate(); // the window may have closed during the checks above
  if (closed) throw new Refusal(409, closed);
  // The critical path (Goal 8). With a people list, a critical fix needs two approvals by name: this one, then a manager's.
  // Nothing is sent to a server before the second one. Without a people list the page works as before, with one approval.
  const why = chosen.filter((g) => g.critical).map((g) => `${g.pkg}: ${g.critical}`);
  const me = actor.getStore()?.person;
  if (why.length && me) {
    const managers = managersFor((await loadPeople()).people, me.name);
    if (!managers.length) throw new Refusal(409, "This fix is critical: it needs a second approval by a manager. The people list has no manager other than you.");
    m.used = true;
    const entry = ledger.record({ kind: "approved-1", mode: "LAB", who: who(), approval: APPROVAL, notice: m.dropId, what: whatOf(chosen, servers),
      outcome: "First approval of a critical fix. It waits for the management approval. Nothing has run yet." });
    for (const [id, p] of pending) if (Date.now() - p.at > 6 * 3600_000) pending.delete(id);
    const pendingId = newId();
    pending.set(pendingId, { m, chosen, plan, first: me.name, firstWho: who(), why, what: entry.what, at: Date.now() });
    log(`critical fix ${pendingId}: first approval for ${entry.what}; it waits for a manager; no command sent`);
    return { pendingId, plan, first: showPerson(me), managers: managers.map((p) => p.name), why, servers: servers.length };
  }
  m.used = true;
  return begin(m, chosen, plan, ids, servers, { approver: who() });
}

/** The second approval of a critical fix: by a manager, and not by the person who gave the first one. Only now the fix starts. */
async function secondApproval(body: { pendingId?: string; windowReason?: unknown }) {
  const id = String(body.pendingId ?? "");
  const p = pending.get(id);
  if (!p) throw new Refusal(404, "This approval is not known any more. Drop the files again.");
  const problem = secondProblem((await loadPeople()).people, p.first, actor.getStore()?.person?.name ?? "");
  if (problem) throw new Refusal(403, problem);
  const windowLate = await windowGate(p.chosen.some((g) => g.restart), body); // the window may have closed since the first approval
  const { ids, servers } = await readyFor(p.plan);
  const closed = windowLate();
  if (closed) throw new Refusal(409, closed);
  if (!pending.delete(id)) throw new Refusal(409, "This fix was already decided.");
  const all = ledger.readAll();
  const drop = all.find((e) => e.id === p.m.dropId);
  // The start of the clock the reply page shows: the earliest one among this notice's critical files (own date or a joined earlier clock).
  const starts = (drop?.answers ?? []).map((a) => clockFor(all, p.m.dropId, a.file)?.receivedAt).filter((t): t is string => !!t).sort();
  return begin(p.m, p.chosen, p.plan, ids, servers, { approver: p.firstWho, second: who(), why: p.why, receivedAt: starts[0] ?? drop?.at ?? p.plan.createdAt });
}

/** A critical fix that waits for the second approval is declined. Nothing ran. */
function declineSecond(body: { pendingId?: string; reason?: string }) {
  const id = String(body.pendingId ?? "");
  const p = pending.get(id);
  if (!p) throw new Refusal(404, "This approval is not known any more.");
  pending.delete(id);
  const reason = String(body.reason ?? "No reason").slice(0, 80);
  ledger.record({ kind: "declined", mode: "LAB", who: who(), approval: APPROVAL, notice: p.m.dropId, what: p.what, outcome: `Nothing ran. The management approval was not given. Reason: ${reason}${notFixed(p.chosen)}` });
  return { ok: true };
}

/** A person says that the reply for a notice was sent. That stops the 72-hour clock. It writes one line; this tool sends nothing. */
// ---------- does a proven fix still hold? (Goal W, #612) ----------
// Reads only: the same fixed "check packages" command that verified the fix. The newest answer is kept on that proof.
const checkingStill = new Set<string>();
async function stillCheck(body: { entryId?: unknown }) {
  const entryId = String(body.entryId ?? "");
  const entry = ledger.readAll().find((e) => e.id === entryId);
  if (!entry?.proof || entry.mode !== "LAB" || entry.kind !== "approved") throw new Refusal(409, "There is no proof of a fix to check on this line.");
  if (entry.imported) throw new Refusal(409, "This line came from another Mac. It says nothing about the servers here.");
  const proven = provenRows(entry.proof.results);
  if (!proven.length) throw new Refusal(409, "This proof reports no fixed server, so there is nothing to check.");
  if (checkingStill.has(entryId)) throw new Refusal(409, "A check of this proof is already running.");
  const busy = securityWork() ?? (patchingBusy() ? PATCHING : imagesBusy() ? IMAGES : null);
  if (busy) throw new Refusal(409, busy);
  checkingStill.add(entryId);
  try {
    await checkAccount();
    // Only the servers that stood when the fix was planned: a new server with the same name says nothing about that fix.
    const born = Date.parse(entry.proof.plan.createdAt);
    const list = (await instances()).filter((s) => Date.parse(s.launched) < born);
    const want = new Map<string, Set<string>>();
    for (const r of proven) want.set(r.server, new Set([...(want.get(r.server) ?? []), ...packagesOf(r).map((p) => p.name)]));
    // One server at a time in its own try: a server that cannot be asked is "Not checked", and the others are still read.
    const now = new Map<string, Installed>();
    await Promise.all([...want].map(async ([server, names]) => {
      try { for (const [name, have] of await installedNow(new Map([[server, names]]), list)) now.set(name, have); }
      catch (e) { log(`still check ${server}: not read (${(e as Error).message})`); }
    }));
    let still: StillCheck | undefined;
    // On the proof as it is now: a scanner answer written meanwhile stays.
    patchProof(entryId, (p) => ({ ...p, still: (still = stillCheckOf(p.results, now, new Date().toISOString(), who(), p.still)) }));
    if (!still) throw new Refusal(409, "The proof is no longer in the log.");
    log(`still check of ${entryId.slice(-6)} by ${APPROVAL === "TEST" ? "a test" : "a person"}: ${stillText(still)}`);
    return { still, text: stillText(still) };
  } finally { checkingStill.delete(entryId); }
}

/**
 * Goal AB (#618): every proof of the last 90 days, read once for each server. The same read-only command as one check; the answer is kept on each
 * proof. A server that was replaced since a fix (launched after its plan) is not read for that proof.
 */
async function stillCheckAll() {
  if (checkingStill.size) throw new Refusal(409, "A check of whether a fix still holds is running. Wait until it is done.");
  const busy = securityWork() ?? (patchingBusy() ? PATCHING : imagesBusy() ? IMAGES : null);
  if (busy) throw new Refusal(409, busy);
  // The newest 200 (the log is oldest first); the reply says how many older ones were left.
  const every = stillProofs(ledger.readAll(), new Date());
  const eligible = every.slice(-200);
  if (!eligible.length) return { checked: 0, holds: 0, gone: 0, notChecked: 0, text: "There is no proof of a fix from the last 90 days to check." };
  checkingStill.add("all");
  try {
    await checkAccount();
    const all = await instances();
    const want = new Map<string, Set<string>>();
    for (const e of eligible) for (const r of provenRows(e.proof!.results)) want.set(r.server, new Set([...(want.get(r.server) ?? []), ...packagesOf(r).map((p) => p.name)]));
    // One command for each server, in its own try: a server that cannot be asked is "Not checked" and the others are still read.
    const read = new Map<string, Installed>();
    await Promise.all([...want].map(async ([server, names]) => {
      try { for (const [name, have] of await installedNow(new Map([[server, names]]), all)) read.set(name, have); }
      catch (e) { log(`still check all ${server}: not read (${(e as Error).message})`); }
    }));
    const at = new Date().toISOString(), by = who();
    const count = { holds: 0, gone: 0, notChecked: 0 };
    for (const e of eligible) {
      const born = Date.parse(e.proof?.plan?.createdAt ?? ""); // no plan date: no server counts as the same one, so it is "Not checked"
      const same = new Set(all.filter((s) => Date.parse(s.launched) < born).map((s) => s.name));
      const now = new Map([...read].filter(([name]) => same.has(name)));
      let still: StillCheck | undefined;
      patchProof(e.id, (p) => ({ ...p, still: (still = stillCheckOf(p.results, now, at, by, p.still)) }));
      if (still) count[still.state === "holds" ? "holds" : still.state === "gone" ? "gone" : "notChecked"] += 1;
    }
    const text = `Checked ${eligible.length} proof${eligible.length === 1 ? "" : "s"}: ${count.holds} hold, ${count.gone} no longer hold, ${count.notChecked} not checked. Read only: nothing was changed.${every.length > eligible.length ? ` ${every.length - eligible.length} older proofs were not read.` : ""}`;
    log(`still check of all proofs by ${APPROVAL === "TEST" ? "a test" : "a person"}: ${text}`);
    return { checked: eligible.length, ...count, text };
  } finally { checkingStill.delete("all"); }
}

function replied(body: { dropId?: string; file?: string }) {
  const dropId = String(body.dropId ?? ""), file = String(body.file ?? "");
  const log0 = ledger.readAll();
  const drop = log0.find((e) => e.id === dropId && e.mode === "LAB");
  if (!drop?.answers?.some((a) => a.file === file)) throw new Refusal(404, "This notice is not in the log.");
  if (log0.some((e) => e.kind === "replied" && e.notice === dropId && e.what === file)) throw new Refusal(409, "The reply was already marked as sent.");
  ledger.record({ kind: "replied", mode: "LAB", who: who(), approval: APPROVAL, notice: dropId, what: file, outcome: "A person sent the reply to the team that sent the notice. This tool sent nothing." });
  return { ok: true };
}

/**
 * A person records that they wait on one "Defer for now" row until a day (Goal I, #556). One line in the log; nothing runs
 * and nothing is sent. The finding stays open. The call is made again from the evidence the person saw; a row that is not
 * "Defer for now" is refused. One standing deferral per row.
 */
function deferralRecord(body: unknown) {
  const parsed = parseRecord(body);
  if (!parsed.ok) throw new Refusal(400, parsed.message);
  const r = parsed.value;
  if (!deferrable(r.evidence)) throw new Refusal(409, NOT_DEFER);
  // A record whose key already stands here is an answer, not an error: the console may have lost the first answer (a restart
  // between this line and its own copy). It gets the fact that is in the ledger, and keeps that copy.
  const standingNow = standingIn(ledger.readAll().filter((e) => e.mode === "LAB")).find((d) => d.key === r.key);
  if (standingNow) return { ok: true, deferral: standingNow };
  const deferral: DeferralNote = { id: newId().replaceAll("-", ""), key: r.key, label: r.label, reason: r.reason, until: untilOf(new Date(), r.days), evidence: r.evidence };
  const line = ledger.record({ kind: "deferred", mode: "LAB", who: who(), approval: APPROVAL, what: r.label, deferral,
    outcome: `A person decided to wait on this row until ${deferral.until.slice(0, 10)}. The finding stays open. Nothing was sent or changed on a server.` });
  return { ok: true, deferral: { ...deferral, who: line.who, at: line.at } };
}

/**
 * A person picks the owner of one row from the people list (Goal P, #593). One line in the log; nothing runs, nothing is
 * approved and no call or verdict changes. The same name again is an answer, not a second line.
 */
async function ownerSet(body: unknown) {
  const parsed = parseOwner(body);
  if (!parsed.ok) throw new Refusal(400, parsed.message);
  const note = parsed.value;
  if (note.owner && !findPerson((await loadPeople()).people, note.owner)) throw new Refusal(400, NOT_ON_LIST);
  const kept = ownersIn(ledger.readAll().filter((e) => e.mode === "LAB")).get(note.key);
  if (kept && kept.owner === note.owner) return { ok: true, owner: kept };
  // Nobody on a row that never had a name changes nothing: no line, so the log does not say that a name was taken off.
  if (!kept && !note.owner) return { ok: true, owner: { ...note, who: who(), at: new Date().toISOString() } };
  const line = ledger.record({ kind: "owner-set", mode: "LAB", who: who(), approval: APPROVAL, what: note.label, owner: note,
    outcome: `${note.owner ? `A person picked ${note.owner} as the owner of this row.` : "A person took the owner off this row."} Nothing was sent or changed on a server.` });
  return { ok: true, owner: { ...note, who: line.who, at: line.at } };
}

/**
 * A person answers a "Needs review" line (Goal S, #606): one line in the log. Nothing runs, nothing is approved, no verdict
 * changes and nothing closes. A confirm repeats a standing answer of this log, never more than it says.
 */
function reviewAnswer(body: unknown) {
  const parsed = parseAnswer(body);
  if (!parsed.ok) throw new Refusal(400, parsed.message);
  const r = parsed.value, now = new Date();
  const kept = answersIn(ledger.readAll());
  const problem = confirmProblem(r, kept, now, APPROVAL === "TEST");
  if (problem) throw new Refusal(409, problem);
  const note = noteOfAnswer(r, newId().replaceAll("-", ""), now);
  // The same answer by the same person for the same day is an answer, not a second line: the console may have lost the first.
  const same = kept.find((a) => a.who === who() && a.product === r.product && a.cves.join() === r.cves.join() && a.label === r.label
    && a.reason === r.reason && a.sentence === r.sentence && a.confirms === r.confirms && (a.on ?? []).join() === r.on.join() && a.until.slice(0, 10) === note.until.slice(0, 10));
  if (same) return { ok: true, answer: same };
  const line = ledger.record({ kind: "review-answer", mode: "LAB", who: who(), approval: APPROVAL, what: r.label, review: note,
    outcome: `A person ${r.confirms ? "confirmed an earlier answer" : "answered this row"}. It is their word, not a proof: the finding stays open and nothing was sent to a server.` });
  return { ok: true, answer: { ...note, who: line.who, at: line.at, ...(APPROVAL === "TEST" ? { test: true } : {}) } };
}

/** A person ends a deferral before its day. One line; the row is read again by the call rule. */
function deferralEnd(body: { id?: string; note?: string }) {
  const id = String(body.id ?? ""), note = String(body.note ?? "Ended by a person.").slice(0, 200).trim() || "Ended by a person.";
  const log0 = ledger.readAll().filter((e) => e.mode === "LAB");
  const found = log0.find((e) => e.kind === "deferred" && e.deferral?.id === id);
  if (!found?.deferral) throw new Refusal(404, NO_DEFERRAL);
  if (!standingIn(log0).some((d) => d.id === id)) {
    // Ended already: if the console lost that answer, it gets the ended fact again and closes its own copy.
    const ended = endedIn(log0, id);
    if (ended) return { ok: true, deferral: ended };
    throw new Refusal(409, ENDED_ALREADY);
  }
  const line = ledger.record({ kind: "deferral-ended", mode: "LAB", who: who(), approval: APPROVAL, what: found.deferral.label,
    deferral: { ...found.deferral, endNote: note }, outcome: `A person ended the deferral. Reason: ${note}` });
  return { ok: true, deferral: { ...found.deferral, endNote: note, who: line.who, at: line.at } };
}

async function finishRun(runId: string, run: Run, plan: Plan, m: Match, chosen: FixGroup[], ids: Map<string, string>, entryId: string, names: RunNames) {
  const provider = labProvider(ids, runId);
  const slot = new Map(plan.targets.map((t, i) => [`${t.server}|${t.pkg}`, i]));
  let unhealthy = false;
  try {
    // In batches (Goal 17): the first server alone, then two at a time. On one server one fix runs after another, and each
    // fix is confirmed before the next one starts. After a batch every server of it gets a health check. A fix that is not
    // confirmed, or a server that is not healthy, stops the run: the batches after it are not touched.
    let stopped = "";
    const batches = batchesOf(run.servers, fleetSettings(ledger.readAll(), "LAB").batchSize);
    run.batches = batches.map((servers): Batch => ({ servers, state: "waiting", note: "" }));
    for (const [n, batch] of batches.entries()) {
      const mark = run.batches[n];
      const mine = (server: string) => plan.targets.filter((t) => t.server === server);
      if (stopped) {
        mark.state = "not-started"; mark.note = stopped;
        for (const t of batch.flatMap(mine)) run.results[slot.get(`${t.server}|${t.pkg}`)!] = { ...t, status: "not-started", checks: 0, note: `Not touched, because ${stopped}` };
        continue;
      }
      mark.state = "running";
      // A snapshot of each server's disk, right before its fix (Goal 17). A roll-back can put the server back to it.
      // With no snapshot the fix still runs; then only a package change can be undone.
      await Promise.all(batch.map(async (server) => {
        const snap = await snapshotBefore(ids.get(server) ?? "", server, entryId);
        log(`run ${runId} snapshot before the fix, ${server}: ${snap.ok ? "taken" : `none. ${snap.error ?? ""}`}`);
        if (snap.ok) (run.snapshots ??= []).push(server);
      }));
      // The health of each server before its fix: a service that had failed before is not held against the fix.
      const tag = `defense-factory run ${runId} health`;
      const before = new Map(await Promise.all(batch.map(async (server) => [server, await healthOf(ids.get(server) ?? "", tag)] as const)));
      const parts = await Promise.all(batch.map((server) => runPlan({ ...plan, targets: mine(server) }, provider, {
        pauseMs: CHECK_PAUSE_MS, stopOnProblem: true,
        onUpdate: (now) => { for (const r of now) run.results[slot.get(`${r.server}|${r.pkg}`)!] = r; },
      })));
      const broken = batch.filter((_, i) => parts[i].some((r) => r.status !== "fixed"));
      // Every server of the batch whose fixes completed gets its health check, also when another server of the batch did not complete:
      // a restart fix that left it not healthy must still be found, so that the page can offer the way back.
      const problems = (await Promise.all(batch.filter((s) => !broken.includes(s)).map(async (server) => {
        const why = healthProblem(before.get(server), await healthAfter(ids.get(server) ?? "", tag));
        log(`run ${runId} health ${server}: ${why || "healthy"}`);
        return why ? { server, why } : undefined;
      }))).filter((p): p is { server: string; why: string } => !!p);
      const sickText = problems.map((p) => `${p.server}: ${p.why}`).join(" ");
      if (problems.length) { mark.sick = problems.map((p) => p.server); unhealthy = true; }
      if (broken.length) {
        stopped = `the fix did not complete on ${broken.join(", ")}.`;
        mark.state = "stopped"; mark.note = `The fix did not complete on ${broken.join(", ")}.${sickText ? ` ${sickText}` : ""}`;
        continue;
      }
      if (problems.length) {
        stopped = `the health check after the fix did not pass (${sickText})`;
        mark.state = "unhealthy"; mark.note = sickText;
      } else { mark.state = "healthy"; mark.note = "Each server answered, and no service failed after the fix."; }
    }
  } catch (e) {
    log(`run ${runId} stopped: ${(e as Error).message}`);
    for (const r of run.results) if (!["fixed", "not-fixed", "needs-person", "not-started"].includes(r.status)) { r.status = "needs-person"; r.note = "The run stopped early. This server was not confirmed."; }
  }
  const sum = summarize(run.results);
  // Every affected item is on the proof: skipped on purpose (by whom), needs a person, or could not be read.
  const leftOut = leftOutOf(m.match, chosen, m.problems ?? [], names.approver, m.answers ?? []);
  const calls = proofCalls(chosen, m.intel ?? []);
  const proof: Proof = {
    plan, results: run.results, finishedAt: new Date().toISOString(), ...(calls.length ? { calls } : {}),
    openItems: [...sum.open, ...leftOut.map(leftOutText)], ...(leftOut.length ? { leftOut } : {}),
    mode: "LAB", approver: names.approver, approval: APPROVAL, doer: DOER, reviewer: REVIEWER,
    ...(names.second ? { secondApprover: names.second, critical: { why: names.why ?? [], receivedAt: names.receivedAt ?? plan.createdAt } } : {}),
    ...(names.auto ? { auto: names.auto } : {}),
    ...(run.batches ? { batches: run.batches.map((b) => (b.state === "waiting" || b.state === "running" ? { ...b, state: "stopped" as const, note: "The run stopped early." } : b)) } : {}),
  };
  const sickServers = (run.batches ?? []).flatMap((b) => b.sick ?? []);
  const undo = undosFor(run.results, sickServers, run.snapshots ?? []);
  if (undo.length) proof.undo = undo;
  // The snapshots are kept only while a roll-back can use them. A fix that completed needs none: they are deleted now.
  // The proof says how many were taken and what became of them (validation #75/5).
  let deleting: Promise<number> | undefined;
  if (run.snapshots?.length) {
    proof.snapshotsTaken = run.snapshots.length;
    if (undo.length) proof.snapshots = [...run.snapshots].sort();
    else deleting = deleteSnapshotsBefore(entryId).then((n) => { log(`run ${runId}: ${n} snapshot${n === 1 ? "" : "s"} from before the fix deleted; no roll-back is open`); return n; });
  }
  // Ask the scanner on each fully fixed server once to look again now; by itself it looks only every three hours.
  // After a restart it looks again by itself, so a server whose last fix was a restart fix is not asked.
  const lastFix = (server: string) => run.results.filter((r) => r.server === server).pop();
  const fixedServers = run.servers.filter((s) => run.results.filter((r) => r.server === s).every((r) => r.status === "fixed" && r.cves?.length));
  let asked = 0;
  await Promise.all(fixedServers.filter((s) => !lastFix(s)?.restart).map(async (server) => {
    const r = await scanNow(ids.get(server) ?? "", `defense-factory run ${runId} scan again`);
    if (r.asked) asked++;
    log(`run ${runId} scan again ${server}: ${r.asked ? `asked, command ${r.commandId}` : `not asked. ${r.why}`}`);
  }));
  const restarted = fixedServers.some((s) => lastFix(s)?.restart);
  // Learned timing (Goal 17): what earlier fixes of this type showed. The page says what is usual while it waits.
  const usual = timingText(learnedTiming(ledger.readAll()).find((t) => t.type === timingType(proof)));
  const scanner = scannerName();
  proof.scanner = { state: "waiting", at: new Date().toISOString(), ...(asked ? { asked } : {}),
    note: scanner !== "Amazon Inspector" ? `${scanner} has not looked again yet. It looks again each time it is asked, in a minute or so.`
      : asked ? `Amazon Inspector has not looked again yet. It was asked to look now on ${plural(asked, "server")}; ${usual ? `this takes a moment. ${usual}` : "this takes a few minutes."}`
      : restarted ? `Amazon Inspector has not looked again yet. After a restart it looks again by itself; ${usual ? `this takes a moment. ${usual}` : "this takes a few minutes."}`
      : "Amazon Inspector has not looked again yet. By itself it looks every three hours." };
  // The AI agent writes two sentences from the facts. If it cannot, the proof is complete without them.
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  const text = await summaryOf(proof, use, `run ${runId}`);
  if (text) proof.summary = text;
  // The deletes ran next to the scanner request and the summary. Their count goes on the proof before it is written.
  if (deleting) proof.snapshotsDeleted = await deleting;
  run.proof = proof;
  run.state = "done";
  const rest = leftOutSum(leftOut);
  const sick = proof.batches?.find((b) => b.sick?.length);
  const outcome = (sum.fixed === sum.total && !sick ? `${sum.fixed} of ${plural(sum.total, "server")} fixed and checked`
    : sum.fixed === sum.total ? `Stopped. ${sum.fixed} of ${plural(sum.total, "server")} fixed`
    : `Stopped. ${sum.fixed} of ${plural(sum.total, "server")} fixed. ${plural(sum.total - sum.fixed, "server")} need${sum.total - sum.fixed === 1 ? "s" : ""} a person`)
    + (sick ? `. The health check after a batch did not pass: ${sick.note}` : "") + (rest ? `. ${rest}` : "");
  ledger.patch(entryId, { outcome, proof, ...(use.calls ? { agent: showUse(use) } : {}) });
  log(`run ${runId} finished: ${outcome}`);
  const broken = [...new Set(run.results.filter((r) => r.status === "not-fixed" || r.status === "needs-person").map(typeOf))];
  demoteAfter(broken, `A fix of this type did not complete (${whatOf(chosen, run.servers)}).`);
  if (unhealthy) demoteAfter([...new Set(run.results.map(typeOf))], `A server was not healthy after a fix of this type (${whatOf(chosen, run.servers)}).`);
  void confirmWithScanner(entryId, proof, run);
}

/**
 * The slow second opinion. Changes nothing; only reads the scanner until it has looked again.
 * It looks often at first and less often later, and stops after SCANNER_MAX_MS.
 * It works from the proof alone, so it can pick up again after the bridge restarts.
 */
async function confirmWithScanner(entryId: string, proof: Proof, run?: Run) {
  const pairs = scannerPairs(proof.results);
  const cves = [...new Set([...pairs].map((p) => p.split("|")[1]))];
  const servers = new Set([...pairs].map((p) => p.split("|")[0]));
  const born = Date.parse(proof.plan.createdAt);
  const fixedAt = Date.parse(proof.finishedAt);
  const asked = proof.scanner?.asked;
  // Learned timing (Goal 17): the looks follow what earlier fixes of this type showed. This fix is not in that timing yet.
  const timing = learnedTiming(ledger.readAll().filter((e) => e.id !== entryId)).find((t) => t.type === timingType(proof));
  const learned = !!timingText(timing);
  const save = (scanner: ScannerCheck) => {
    const next = patchProof(entryId, (p) => (p.scanner?.state === "waiting" ? { ...p, scanner: { ...scanner, ...(asked ? { asked } : {}) } } : p)) ?? proof;
    if (run) run.proof = next;
    log(`scanner for ${proof.plan.digest.slice(0, 8)}: ${scanner.state}${scanner.seconds ? ` after ${scanner.seconds} s` : ""}`);
  };
  const at = () => new Date().toISOString();
  if (!pairs.size) return save({ state: "not-checked", at: at(), note: "Nothing was fixed, so there was nothing for the scanner to confirm." });
  let left = pairs.size;
  while (Date.now() - fixedAt < SCANNER_MAX_MS) {
    await sleep(learnedPause(Date.now() - fixedAt, timing, SCANNER_PAUSE_MS));
    if (proofOf(entryId)?.scanner?.state !== "waiting") return; // settled elsewhere, for example by a roll-back
    try {
      // Only the same servers count: a new server with the same name was never fixed by this run.
      const same = (await instances()).filter((s) => servers.has(s.name) && Date.parse(s.launched) < born);
      if (!same.length) return save({ state: "not-checked", at: at(), note: `The servers were deleted before ${scannerName()} looked again.` });
      // A server that was rolled back since the fix is not part of the check any more (validation #75/1).
      const now = scannerPairs(proofOf(entryId)?.results ?? proof.results);
      if (!now.size) return save({ state: "not-checked", at: at(), note: "The changes were rolled back, so there was nothing for the scanner to confirm." });
      left = (await findingsFor(cves, same)).filter((f) => now.has(`${f.server}|${f.cve}`)).length;
      if (left === 0) {
        const seconds = Math.round((Date.now() - fixedAt) / 1000);
        return save({ state: "agrees", at: at(), seconds, ...(learned ? { usual: timing!.usual } : {}),
          note: `The scanner agrees, ${showSeconds(seconds)} after the fix. ${scannerName()} no longer reports ${cves.length === 1 ? "this CVE" : `these ${cves.length} CVEs`} on the fixed servers.${learned ? ` Usual for this type of fix: ${showSeconds(timing!.usual)}.` : ""}` });
      }
    } catch (e) { log(`scanner read failed: ${(e as Error).message}`); }
  }
  // The fixes as they are now: a fix that was rolled back is not held against its type (#75 code review).
  demoteAfter([...new Set((proofOf(entryId)?.results ?? proof.results).filter((r) => r.status === "fixed").map(typeOf))], "The scanner still reports the finding after a fix of this type.");
  save({ state: "disagrees", at: at(), note: `${scannerName()} still reports ${plural(left, "finding")} ${showSeconds((Date.now() - fixedAt) / 1000)} after the fix.` });
}

/**
 * Two sentences by the AI agent from the facts of a proof, or undefined when it cannot write them. A summary that counts
 * the open items wrongly is left out: the proof lists them itself (validation #64/5). Also used again after a roll-back (#75/1).
 */
async function summaryOf(proof: Proof, use: AgentUse, tag: string): Promise<string | undefined> {
  if (await agentProblem()) return undefined;
  const sum = summarize(proof.results);
  try {
    const text = await agentSummary({ advisory: proof.plan.files, servers_fixed: sum.fixed, servers_total: sum.total, ...openCounts(sum.open, proof.leftOut ?? []),
      results: proof.results.map((r) => ({ server: r.server, package: r.pkg, result: r.status, note: r.note })), still_open: proof.openItems }, use);
    if (summaryCountOk(text, proof.openItems.length, serverCounts(proof))) return text;
    log(`${tag} summary left out: it gives a wrong number of open items or servers (${proof.openItems.length} open)`);
  } catch (e) { log(`${tag} summary skipped: ${(e as Error).message}`); }
  return undefined;
}

/**
 * Goal F (#467), milestone 2: the AI explains ONE row. The console sends only the row's own fields; they are checked again here
 * (core/explainfacts.ts: fixed keys, short, masked). The reader gets no tool and no question. The reply carries the trace id.
 */
async function explainRow(body: Record<string, unknown>) {
  const facts = checkExplainFacts(body.facts);
  if (!facts) throw new Refusal(400, "Send the fixed facts of one row, and nothing else.");
  const why = await agentProblem();
  if (why) throw new Refusal(503, why);
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  // The first reading: the reader must answer (else no AI panel) and it gives the trace id. Its words are NOT shown: What is built from the row's fields (core/sources.ts).
  try { if (!explainText(await agentSummary(facts, use, `one ${String(facts.kind)}`))) throw new Error("The reader gave an empty reading."); } catch (e) { log(`explain skipped: ${(e as Error).message}`); throw new Refusal(503, "The AI reader gave no usable answer."); }
  // The Why line: one question to the document search, built by this code from a plain package name. Without it the panel just has no Why.
  let doc: unknown;
  const question = docQuestion(facts);
  // docs() is the second reading: it carries the first reading's trace id (runtimePayload), so both readings sit under the ONE trace shown on the panel and the Audit line.
  if (question) { try { doc = await docs(question, use); } catch (e) { log(`explain: no document line (${(e as Error).message})`); } }
  // Every line names its source; a line with no source cannot be built (core/sources.ts).
  const parts = explainParts({ doc, facts });
  if (!parts.length) throw new Refusal(503, "The AI reader gave no usable answer.");
  // One read-only line in the log, with the reader's trace id on it (the same "AI agent" field as a notice that the reader read).
  ledger.record({ kind: "explained", mode: "LAB", who: who(), approval: APPROVAL, what: String(facts.name), outcome: "The AI reader explained this row from its own fields. Nothing was written to a server.", agent: showUse(use) });
  log(`explain: one row read by the AI reader (${showUse(use)})${use.traceFrom === "invoke" ? " [trace id from the Runtime call's response, not from the reader]" : ""}`);
  // Goal Q (#594): the bridge keeps its own copy for a while, so a person can save THIS answer and no other words.
  const answerId = newId();
  answered.set(answerId, { note: noteOf(facts, parts, use.trace ?? "") });
  for (const old of [...answered.keys()].slice(0, -ANSWERS_KEPT)) answered.delete(old);
  return { by: "reader", parts, trace: use.trace ?? "", agent: showUse(use), usage: usageOf(use), answerId };
}

/** The last Explain answers, in memory only: after a restart a person asks again. `saved`: the log line, once. */
const ANSWERS_KEPT = 50;
const answered = new Map<string, { note: NoteRecord; saved?: string }>();

/** A person saves one Explain answer as a note in the log. The AI writes nothing: this runs only on a person's request. */
function saveNote(body: Record<string, unknown>) {
  const kept = answered.get(String(body.answerId ?? ""));
  if (!kept) throw new Refusal(404, NOTE_GONE);
  if (!kept.saved) {
    kept.saved = ledger.record({ kind: "note", mode: "LAB", who: who(), approval: APPROVAL, what: kept.note.label, note: kept.note, outcome: `${NOTE_LABEL}. A person saved it. Nothing was sent to a server.` }).id;
    log("note: one Explain answer saved by a person");
  }
  return { ok: true, entryId: kept.saved };
}

const proofOf = (entryId: string) => ledger.readAll().find((e) => e.id === entryId)?.proof;
/** Changes the newest copy of a proof on disk, so two slow jobs (the scanner check, a roll-back) do not overwrite each other. */
function patchProof(entryId: string, change: (p: Proof) => Proof): Proof | undefined {
  const now = proofOf(entryId);
  if (!now) return undefined;
  const next = change(now);
  if (next !== now) ledger.patch(entryId, { proof: next });
  return next;
}

/**
 * The health of a server after its fix. A server that restarted needs a moment: while it does not answer or is still
 * starting, the check is asked again every 10 seconds, until about two minutes have passed. It reads only.
 */
async function healthAfter(instanceId: string, comment: string): Promise<HealthFacts> {
  const until = Date.now() + HEALTH_WAIT_MS;
  let h = await healthOf(instanceId, comment);
  while (stillStarting(h) && Date.now() < until) { await sleep(HEALTH_PAUSE_MS); h = await healthOf(instanceId, comment); }
  return h;
}

// ---------- earned automation (Goal 11) ----------

/** The fleet settings now, and who may change them. Reads the log only. */
async function fleetNow() {
  const list = await loadPeople();
  return { settings: fleetSettings(ledger.readAll(), "LAB"), named: list.file, managers: list.people.filter((p) => p.role === "manager").map((p) => p.name) };
}

/**
 * A manager sets the batch size and/or the restart window (Goal 33). With a people list only a manager can. It writes one log line per change; nothing is sent to a server.
 * `window: null` clears the window.
 */
async function setFleet(body: { batchSize?: unknown; window?: unknown }) {
  const hasSize = body.batchSize !== undefined, hasWindow = body.window !== undefined;
  if (!hasSize && !hasWindow) throw new Refusal(400, "Nothing to change: give a batch size or a window.");
  const problem = (hasSize ? batchSizeProblem(body.batchSize) : "") || (hasWindow ? windowProblem(body.window) : "");
  if (problem) throw new Refusal(400, problem);
  if ((await loadPeople()).file && actor.getStore()?.person?.role !== "manager") throw new Refusal(403, "Only a manager can change the fleet settings.");
  const was = fleetSettings(ledger.readAll(), "LAB");
  if (hasSize) {
    const size = body.batchSize as number;
    ledger.record({ kind: "fleet-setting", mode: "LAB", who: who(), approval: APPROVAL, what: "Batch size", outcome: batchSizeText(size, was.batchSize), fleet: { batchSize: size } });
    log(`fleet: batch size ${was.batchSize} -> ${size} by ${who()}; no command sent`);
  }
  if (hasWindow) {
    const w = body.window as RestartWindow | null;
    ledger.record({ kind: "fleet-setting", mode: "LAB", who: who(), approval: APPROVAL, what: "Restart window", outcome: `Restart window: ${windowText(w)} (was: ${windowText(was.window)}).`, fleet: { window: w ? { start: w.start, end: w.end } : null } });
    log(`fleet: restart window ${windowText(was.window)} -> ${windowText(w)} by ${who()}; no command sent`);
  }
  return { ok: true };
}

/**
 * A fix that restarts a server starts only inside the restart window (Goal 33). Outside it the start is refused, unless a manager gives a reason: then it goes,
 * and a "window-override" line of the log says who, when and why. With a people list a person who is not a manager is refused. A fix with no restart never waits.
 * A log that cannot be read is not "no window": the restart is refused (fail closed).
 * It is asked twice. The first time (`windowGate`) is the fast refusal, before the awaited readiness checks, and it writes nothing. It returns the second
 * question (`late`), to be asked right before the work starts, because the window may have closed during the waits. Only `late` writes the override line,
 * so a run that readiness refuses leaves no override line. `late` throws a Refusal, or returns a text for a caller that wants a message.
 */
async function windowGate(needsRestart: boolean, body: { windowReason?: unknown }): Promise<() => string | null> {
  if (!needsRestart) return () => null;
  const reason = typeof body.windowReason === "string" ? body.windowReason.trim().slice(0, 200) : "";
  // With a people list only a manager may override. Without one, as before Goal 8, the one person is enough.
  const mayOverride = !(await loadPeople()).file || actor.getStore()?.person?.role === "manager";
  const ask = (write: boolean): { text: string; status: number } | null => {
    const d = windowDecision(() => ledger.readStrict(), true, new Date(), reason, mayOverride);
    if (d.kind === "refuse") return d;
    if (d.kind === "override" && write) {
      ledger.record({ kind: "window-override", mode: "LAB", who: who(), approval: APPROVAL, what: "Restart outside the window", outcome: `The window is ${windowText(d.window)}. Reason: ${reason}` });
      log(`restart window closed; started anyway by ${who()}: ${reason}`);
    }
    return null;
  };
  const first = ask(false);
  if (first) throw new Refusal(first.status, first.text);
  return () => ask(true)?.text ?? null;
}

/** The record of each fix type, and what the page needs to show the card. Reads the log only. */
async function earnedNow() {
  const list = await loadPeople();
  const entries = ledger.readAll();
  return { types: earnedRecord(entries), timings: learnedTiming(entries), rule: { fixes: CLEAN_FIXES, runs: CLEAN_RUNS }, defaultLimit: DEFAULT_LIMIT, maxLimit: MAX_LIMIT,
    named: list.file, managers: list.people.filter((p) => p.role === "manager").map((p) => p.name) };
}

/**
 * Promotes a fix type: from now on a fix of this type starts with no Approve. Only with a clean record.
 * With a people list only a manager can do it. It writes one log line; nothing is sent to a server.
 */
async function promote(body: { type?: string; limit?: unknown }) {
  const rec = earnedRecord(ledger.readAll()).find((t) => t.id === body.type);
  if (!rec) throw new Refusal(400, "This fix type is not known.");
  const problem = promoteProblem(rec);
  if (problem) throw new Refusal(409, problem);
  if ((await loadPeople()).file && actor.getStore()?.person?.role !== "manager") throw new Refusal(403, "Only a manager can promote a fix type.");
  const asked = Math.round(Number(body.limit ?? DEFAULT_LIMIT));
  if (!(asked >= 1 && asked <= MAX_LIMIT)) throw new Refusal(400, `The limit must be 1 to ${MAX_LIMIT} ${rec.unit}s.`);
  const line = ledger.record({ kind: "promoted", mode: "LAB", who: who(), approval: APPROVAL, what: rec.name,
    outcome: `From now on a fix of this type starts with no Approve. Limit: at most ${plural(asked, rec.unit)} in one run. ${rec.terms} Record at this time: ${recordText(rec)}`,
    earned: { type: rec.id, limit: asked, streak: rec.streak } });
  log(`earned: "${rec.name}" promoted by ${who()} (${APPROVAL}); limit ${asked}; no command sent`);
  return { ok: true, entryId: line.id };
}

/** The switch: a person stops the automation of a fix type. Fixes of this type wait for Approve again. */
function demote(body: { type?: string; reason?: string }) {
  const rec = earnedRecord(ledger.readAll()).find((t) => t.id === body.type);
  if (!rec?.promoted) throw new Refusal(409, "This fix type is not promoted.");
  const reason = String(body.reason ?? "").slice(0, 80);
  ledger.record({ kind: "demoted", mode: "LAB", who: who(), approval: APPROVAL, what: rec.name,
    outcome: `Stopped by a person. A fix of this type waits for Approve again.${reason ? ` Reason: ${reason}` : ""}`, earned: { type: rec.id, why: "stopped" } });
  log(`earned: "${rec.name}" stopped by ${who()}`);
  return { ok: true };
}

/** The type whose newest "promoted" line has no "demoted" line after it. Read from the lines themselves, not from the record. */
function promotedLine(type: FixType) {
  const last = ledger.readAll().find((e) => e.mode === "LAB" && !e.imported && (e.kind === "promoted" || e.kind === "demoted") && e.earned?.type === type);
  return last?.kind === "promoted" ? last : undefined;
}

/** A fix did not hold: each of these types loses its promotion at once. The bridge writes the line by itself. */
function demoteAfter(types: FixType[], why: string) {
  for (const type of types) {
    if (!promotedLine(type)) continue;
    ledger.record({ kind: "demoted", mode: "LAB", who: "Defense Factory, by itself", approval: APPROVAL, what: typeName(type),
      outcome: `${why} A fix of this type waits for Approve again. The count starts again at 0.`, earned: { type, why: "failure" } });
    log(`earned: "${typeName(type)}" demoted by itself: ${why}`);
  }
}

/**
 * Starts the fixes of a dropped notice with no Approve, when their type is promoted and the notice is inside the limits.
 * The same checks, the same fixed command, the same read-back and proof as an approved fix. Null when nothing is promoted.
 */
async function autoStart(m: Match): Promise<{ runId: string; plan: Plan; type: FixType; promotedBy: string; promotedAt: string } | { skipped: string } | null> {
  const type: FixType = "package";
  const line = promotedLine(type);
  const promoted = line && earnedRecord(ledger.readAll()).find((t) => t.id === type)?.promoted;
  if (!line || !promoted || promoted.entryId !== line.id) return null;
  // One automatic run at a time: an open one (no proof yet) must end first.
  if (openAutoRuns(ledger.readAll()).length) return { skipped: "Not started by itself: an earlier automatic fix has no proof yet. This notice waits for Approve." };
  const pick = autoPick(m.match.groups, promoted.limit);
  if (!pick.groups.length) return pick.why ? { skipped: pick.why } : null;
  let plan: Plan, ready: { ids: Map<string, string>; servers: string[] };
  try {
    plan = await makePlan(m.files, pick.groups);
    ready = await readyFor(plan);
  } catch (e) {
    if (e instanceof Refusal) return { skipped: `Not started by itself: ${e.message} This notice waits for Approve.` };
    throw e;
  }
  // Stop may have been pressed during the waits above: read the promotion again, with no wait before begin (Codex P1 on PR 62).
  const after = ledger.readAll();
  const still = earnedRecord(after).find((t) => t.id === type)?.promoted;
  if (still?.entryId !== promoted.entryId) return { skipped: "Not started by itself: the promotion was stopped. This notice waits for Approve." };
  // Read again too: another notice may have started an automatic run during the waits.
  if (openAutoRuns(after).length) return { skipped: "Not started by itself: an earlier automatic fix has no proof yet. This notice waits for Approve." };
  m.used = true;
  const auto: AutoRun = { type, promotionId: promoted.entryId, promotedBy: promoted.who, promotedAt: promoted.at };
  const started = begin(m, pick.groups, plan, ready.ids, ready.servers, { approver: who(), auto });
  return { ...started, type, promotedBy: promoted.who, promotedAt: promoted.at };
}

/**
 * Goal 32: a promoted weekly patch, monthly image or rule fix starts by itself, after the step before it ended with no problem:
 * a patch scan, a patch install, a rule check. The same checks, the same fixed commands, the same read-back and proof as an approved run.
 * Anything over the limits, or any doubt, means nothing starts and the run waits for Approve, as before. Stop works at once: it is read again just before the start.
 */
const BY_ITSELF = "Defense Factory, by itself";
let autoStarting = false; // one automatic start at a time, from the first read to the line in the log (two steps that end together must not both start)
async function autoRun(type: FixType, prep: () => Promise<{ count: number; critical?: boolean; start: (auto: AutoRun, still: () => string | null) => Promise<unknown> } | null>): Promise<void> {
  if (autoStarting) { log(`earned: "${typeName(type)}" not started by itself: another automatic start is in progress`); return; }
  autoStarting = true;
  const same = (entries: ReturnType<typeof ledger.readAll>, id: string) => earnedRecord(entries).find((t) => t.id === type)?.promoted?.entryId === id;
  try {
    const line = promotedLine(type);
    const promoted = line && earnedRecord(ledger.readAll()).find((t) => t.id === type)?.promoted;
    if (!line || !promoted || promoted.entryId !== line.id) return;
    if (openAutoRuns(ledger.readAll()).length) { log(`earned: "${typeName(type)}" not started by itself: an earlier automatic run has no proof yet`); return; }
    const p = await prep();
    if (!p) return;
    const why = autoWhy(type, p, promoted.limit);
    if (why) { log(`earned: "${typeName(type)}": ${why}`); return; }
    // Stop may have been pressed during the waits above, or another run started: read again, with no wait before the start.
    const after = ledger.readAll();
    if (!same(after, promoted.entryId) || openAutoRuns(after).length) { log(`earned: "${typeName(type)}" not started by itself: stopped, or another automatic run is open`); return; }
    log(`earned: "${typeName(type)}" starts by itself (promoted by ${promoted.who})`);
    // The start itself reads the promotion and the open runs again right before its line is written: its own waits (AWS) come after the check above.
    const still = () => { const now = ledger.readAll(); return same(now, promoted.entryId) && !openAutoRuns(now).length ? null : "Not started by itself: stopped, or another automatic run is open."; };
    await p.start({ type, promotionId: promoted.entryId, promotedBy: promoted.who, promotedAt: promoted.at }, still);
  } catch (e) { log(`earned: "${typeName(type)}" not started by itself: ${(e as Error).message}`); }
  finally { autoStarting = false; }
}
const byItself = (promotedBy: string) => `${BY_ITSELF}, promoted by ${promotedBy}`;

/** After a clean weekly scan: install the missing patches, no restart, on at most the promoted number of servers. */
async function autoPatch(): Promise<void> {
  await autoRun("weekly-patch", async () => {
    const now = await patchingNow();
    if (!now.patches || now.servers.some((s) => !s.operation)) return null;
    const count = now.servers.filter((s) => s.missing > 0 || s.failed > 0).length;
    return { count, start: (auto, still) => startInstall({ set: now.set, restart: false }, byItself(auto.promotedBy), APPROVAL, beforePatching, auto, still) };
  });
}

/** After a clean rule check: the fixed fixes on this project's own resources, none for a critical rule. */
async function autoRules(): Promise<void> {
  await autoRun("rule-fix", async () => {
    const now = await rulesNow();
    if (!now.checked || !now.offers.length) return null;
    const count = now.offers.reduce((n, o) => n + o.targets.length, 0);
    return { count, critical: now.offers.some((o) => o.severity === "critical"),
      start: (auto, still) => startFix({ set: now.set, fixes: now.offers.map((o) => o.fix) }, byItself(auto.promotedBy), APPROVAL, beforeRules, auto, still) };
  });
}

/** After a weekly install: the monthly image, when the builder misses no patch and the newest image is a month old. */
async function autoImage(): Promise<void> {
  await autoRun("monthly-image", async () => {
    const now = await imagesNow();
    if (now.cannotMake || !now.due.overdue) return null;
    return { count: 1, start: (auto, still) => startMake(byItself(auto.promotedBy), APPROVAL, beforeImages, auto, still) };
  });
}

/** A run of a promoted type wrote its proof. When it did not hold, the promotion ends at once, with a line in the log. */
function provedRun(type: FixType): void {
  const rec = earnedRecord(ledger.readAll()).find((t) => t.id === type);
  if (rec && !rec.promoted && rec.demoted?.who === BY_ITSELF) demoteAfter([type], rec.demoted.why);
}
hooks.scanned = autoPatch;
hooks.installed = async () => { await autoImage(); };
hooks.checked = autoRules;
hooks.proved = provedRun;

// ---------- roll-back ----------

const rollingBack = new Set<string>();

/** Takes back the confirmed changes of a fix that stopped half-way. A person asks for it; each change is undone once and read back. */
async function startRollback(body: { entryId?: string }) {
  const entryId = String(body.entryId ?? "");
  // An imported line is evidence from another Mac. It never authorizes a roll-back on this lab.
  // Refused before any wait, reservation, account or server lookup, log line, or operation.
  const known = ledger.readAll().find((e) => e.id === entryId);
  if (known?.imported) throw new Refusal(409, "This line came from another Mac. It is evidence only, so nothing is rolled back.");
  // A roll-back that failed can leave a second offer: the snapshot (Goal 17). The page shows it at once, while the first
  // roll-back still writes its last lines. A person who presses it in that moment waits for it here, up to 15 seconds.
  // (A full lab run pressed that fast, and was refused.)
  // What the person saw when pressing: if new offers appear while it waits, they never saw them, so the press is refused (they press again).
  const offerKey = () => JSON.stringify((ledger.readAll().find((e) => e.id === entryId)?.proof?.undo ?? []).filter((u) => u.state === "offered").map((u) => `${u.server}|${u.how ?? ""}|${u.transaction}`));
  const seen = rollingBack.has(entryId) ? offerKey() : "";
  for (let i = 0; i < 60 && rollingBack.has(entryId); i++) await sleep(250);
  if (seen && offerKey() !== seen) throw new Refusal(409, "The roll-back offers changed while this press waited. Look at the page, then press again.");
  const entry = ledger.readAll().find((e) => e.id === entryId);
  const proof = entry?.proof;
  const offered = proof?.undo?.filter((u) => u.state === "offered") ?? [];
  if (rollingBack.has(entryId)) throw new Refusal(409, "A roll-back of this fix is still running. Wait until it is done.");
  if (!entry || !proof || entry.mode !== "LAB" || entry.kind !== "approved" || !offered.length) throw new Refusal(409, "There is no roll-back to run for this fix.");
  if (patchingBusy()) throw new Refusal(409, "Weekly patching is running on these servers. Wait until it is done.");
  if (imagesBusy()) throw new Refusal(409, "Image work is running on these servers. Wait until it is done.");
  if (rulesBusy()) throw new Refusal(409, "A rule check or a rule fix is running. Wait until it is done.");
  if (costsBusy()) throw new Refusal(409, "A tidy-up is running. Wait until it is done.");
  if (checkingStill.size) throw new Refusal(409, "A check of whether a fix still holds is running. Wait until it is done.");
  // Reserved before the first wait: a second click in another tab is refused above (Codex P1 on PR 31).
  rollingBack.add(entryId);
  let ids: Map<string, string>, line: ReturnType<typeof ledger.record>;
  try {
    await checkAccount(true);
    // Only the same servers count: a new server with the same name never had this change.
    const born = Date.parse(proof.plan.createdAt);
    ids = new Map((await instances()).filter((s) => Date.parse(s.launched) < born).map((i) => [i.name, i.id]));
    const servers = [...new Set(offered.map((u) => u.server))];
    const gone = servers.filter((s) => !ids.has(s));
    if (gone.length) throw new Refusal(409, `${gone.join(", ")} is not the same running server any more. Nothing was rolled back.`);
    for (const r of runs.values()) if (r.state === "running" && r.servers.some((s) => servers.includes(s))) throw new Refusal(409, "A fix is running on these servers. Wait until it is done.");
    // The decision is on disk before anything is sent to a server.
    patchProof(entryId, (p) => ({ ...p, undo: p.undo?.map((u) => (u.state === "offered" ? { ...u, state: "running", note: "Rolling back…" } : u)) }));
    line = ledger.record({ kind: "rollback", mode: "LAB", who: who(), approval: APPROVAL,
      what: `Roll back ${offered.map((u) => (u.how === "snapshot" ? `${u.server} to the snapshot taken before the fix (${u.pkg})` : `${u.pkg} on ${u.server}`)).join(", ")}`, outcome: "Started" });
  } catch (e) { rollingBack.delete(entryId); throw e; }
  log(`roll-back for ${proof.plan.digest.slice(0, 8)} started: ${line.what} (${APPROVAL})`);
  void finishRollback(entryId, line.id, ids).finally(() => rollingBack.delete(entryId));
  return { ok: true };
}

async function finishRollback(entryId: string, lineId: string, ids: Map<string, string>) {
  const todo = proofOf(entryId)?.undo?.filter((u) => u.state === "running") ?? [];
  const tag = `defense-factory roll-back ${lineId.slice(-6)}`;
  // A package change that could not be undone on the server (the earlier version is gone) can still go back with the snapshot
  // taken before the fix (Goal 17). That offer is written together with the result, so the page never misses it.
  const withFallback = (p: Proof): Proof => {
    const more = snapshotFallback(p.results, p.undo ?? [], p.snapshots ?? []);
    return more.length ? { ...p, undo: [...(p.undo ?? []), ...more] } : p;
  };
  // The results, "Still open", the scanner note and the summary follow the roll-back in the same write (validation #75/1).
  const settle = (u: Undo, state: Undo["state"], note: string) => patchProof(entryId, (p) => withFallback(afterRollback({ ...p,
    undo: p.undo?.map((x) => (x.server === u.server && x.transaction === u.transaction && x.how === u.how && x.state === "running" ? { ...x, state, note } : x)) })));
  let stopped = false;
  for (const u of todo) {
    // A package roll-back is not started after one that did not complete. A server that goes back to its snapshot does not depend on the others.
    if (stopped && u.how !== "snapshot") { settle(u, "failed", NOT_STARTED_NOTE); continue; }
    const id = ids.get(u.server) ?? "";
    let state: Undo["state"] = "failed", note = "The roll-back did not complete. It was not tried again.";
    try {
      if (u.how === "snapshot") {
        // The whole server goes back to the snapshot taken before the fix. AWS replaces the disk and restarts the server. Sent once.
        const r = await restoreBefore(id, u.server, entryId, 15 * 60_000);
        log(`${tag} ${u.server} to the snapshot: ${r.status} ${r.status === "Success" ? "" : r.error ?? ""}`);
        if (r.status === "Unknown") { state = "unknown"; note = "We do not know if the server went back to the snapshot. It was not tried again."; }
        else if (r.status !== "Success") note = `The server did not go back to the snapshot. ${clean(r.error ?? "")} It was not tried again.`;
        else {
          await healthAfter(id, `${tag} health`);
          const c = await runDocument(CHECK_DOCUMENT, id, [...new Set(u.packages.map((k) => k.name))], false, 90_000, `${tag} check`);
          const has = c.status === "Success" ? parseCheck(c.output).packages : new Map<string, string[]>();
          const back = u.packages.every((k) => newest(has.get(k.name)) === k.from);
          state = back ? "done" : "failed";
          note = back ? `The server went back to the snapshot taken before the fix, and restarted once. Checked: ${u.packages.map((k) => `${k.name} is ${k.from} again`).join(", ")}.`
            : "The server went back to the snapshot, but it does not show the earlier versions. It was not tried again.";
        }
        settle(u, state, note);
        if (state !== "done") stopped = true;
        continue;
      }
      const r = await undoUpdate(id, u.transaction, 10 * 60_000, tag);
      log(`${tag} ${u.server} ${u.pkg}: ${r.status} command ${r.commandId || "none"} ${r.status === "Success" ? "" : r.error ?? ""}`);
      if (r.status === "Unknown") { state = "unknown"; note = "We do not know if the roll-back ran. It was not tried again."; }
      // The package manager says so when the earlier version cannot be installed again (Goal 17). The page then offers the snapshot.
      else if (/Cannot find rpm nevra|No package .* available/.test(`${r.output} ${r.error ?? ""}`)) note = "The roll-back did not complete: the server cannot get the earlier version any more. It was not tried again.";
      if (r.status === "Success") {
        await sleep(CHECK_PAUSE_MS);
        const c = await runDocument(CHECK_DOCUMENT, id, u.packages.map((k) => k.name), false, 90_000, `${tag} check`);
        const has = c.status === "Success" ? parseCheck(c.output).packages : new Map<string, string[]>();
        const back = u.packages.every((k) => newest(has.get(k.name)) === k.from);
        state = back ? "done" : "failed";
        note = back ? `Rolled back and checked: ${u.packages.map((k) => `${k.name} is ${k.from} again`).join(", ")}.`
          : "The roll-back ran, but the server does not show the earlier versions. It was not tried again.";
      }
    } catch (e) { state = "unknown"; note = "We do not know if the roll-back ran. It was not tried again."; log(`${tag} stopped: ${(e as Error).message}`); }
    settle(u, state, note);
    if (state !== "done") stopped = true;
  }
  const done = todo.length > 0 && !stopped;
  // The servers changed again: ask the scanner on each one once to look now, so its list is right for the next fix.
  await Promise.all([...new Set(todo.map((u) => u.server))].map(async (server) => {
    const r = await scanNow(ids.get(server) ?? "", `${tag} scan again`);
    log(`${tag} scan again ${server}: ${r.asked ? `asked, command ${r.commandId}` : `not asked. ${r.why}`}`);
  }));
  const proof = patchProof(entryId, (p) => withFallback(!p.results.some((r) => r.status === "fixed") && p.scanner?.state === "waiting"
    ? { ...p, scanner: { state: "not-checked", at: new Date().toISOString(), note: "The changes were rolled back, so there was nothing for the scanner to confirm." } } : p));
  const servers = new Set(todo.map((u) => u.server)).size;
  // The summary from before the roll-back counted the servers as they were then: the AI agent writes it again from the new facts.
  let after = proof;
  if (after && !after.summary && after.results.some((r) => r.status === "rolled-back")) {
    const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
    const text = await summaryOf(after, use, tag);
    if (text) after = patchProof(entryId, (p) => (p.summary ? p : { ...p, summary: text })) ?? after;
  }
  const more = (after?.undo ?? []).filter((u) => u.how === "snapshot" && u.state === "offered");
  const outcome = done ? `Rolled back and checked on ${plural(servers, "server")}`
    : more.length ? `The roll-back did not complete. ${plural(more.length, "server")} can go back to the snapshot taken before the fix` : "The roll-back did not complete. A person decides";
  // The snapshots are kept only while a roll-back can still use them. The proof then says that they were deleted (validation #75/5).
  if (done && after?.snapshots?.length && !after.undo?.some((u) => u.state === "offered")) {
    const n = await deleteSnapshotsBefore(entryId);
    log(`${tag}: ${n} snapshot${n === 1 ? "" : "s"} from before the fix deleted; the roll-back is done`);
    // A second roll-back of one run finds nothing left to delete: the count only grows.
    after = patchProof(entryId, (p) => (p.snapshotsTaken ? { ...p, snapshotsDeleted: Math.min(p.snapshotsTaken, (p.snapshotsDeleted ?? 0) + n) } : p)) ?? after;
  }
  ledger.patch(lineId, { outcome, ...(after ? { proof: after } : {}) });
  log(`${tag} finished: ${outcome}`);
}

/** After a restart of the bridge, go on waiting for the scanner where a recent run left off. Nothing is asked twice. */
function resumeScannerChecks() {
  for (const e of ledger.readAll()) {
    const p = e.proof;
    // A roll-back that was running when the bridge stopped is not sent again. A person reads the server first.
    if (e.mode === "LAB" && e.kind === "approved" && p?.undo?.some((u) => u.state === "running")) {
      patchProof(e.id, (now) => ({ ...now, undo: now.undo?.map((u) => (u.state === "running"
        ? { ...u, state: "unknown", note: "The bridge stopped during the roll-back. It was not tried again. Read the server first." } : u)) }));
    }
    if (e.mode !== "LAB" || e.kind !== "approved" || p?.scanner?.state !== "waiting") continue;
    if (Date.now() - Date.parse(p.finishedAt) < SCANNER_MAX_MS) void confirmWithScanner(e.id, p);
    else ledger.patch(e.id, { proof: { ...p, scanner: { ...p.scanner, state: "not-checked", at: new Date().toISOString(), note: "The bridge was stopped before Amazon Inspector looked again." } } });
  }
}

function decline(body: { matchId?: string; groupIds?: string[]; reason?: string }) {
  const { m, chosen } = chosenGroups(body);
  if (m.used) throw new Refusal(409, "This list was already decided.");
  m.used = true;
  const servers = new Set(chosen.flatMap((g) => g.servers.map((s) => s.name))).size;
  const reason = String(body.reason ?? "No reason").slice(0, 80);
  ledger.record({ kind: "declined", mode: "LAB", who: who(), approval: APPROVAL, notice: m.dropId, what: `${plural(servers, "server")} from ${m.files.join(", ")} (${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")})`, outcome: `Nothing ran. Reason: ${reason}${notFixed(chosen)}` });
  return { ok: true };
}

/**
 * A person confirms that the "hosted" or the "not ours" rows of a drop need no action.
 * It writes one line to the log. It reads nothing from AWS and sends nothing to any server.
 */
function confirmAnswer(body: { matchId?: string; outcome?: string }) {
  const m = matches.get(String(body.matchId ?? ""));
  if (!m) throw new Refusal(404, "This list is not known any more. Drop the files again.");
  const outcome = body.outcome === "hosted" || body.outcome === "not-ours" ? body.outcome : null;
  if (!outcome) throw new Refusal(400, "Only \"hosted\" and \"not ours\" can be confirmed this way.");
  // Rows that a person confirmed before, for an earlier notice, need no second confirm.
  const rows = (m.match.register ?? []).filter((r) => r.outcome === outcome && !r.before);
  if (!rows.length) throw new Refusal(400, "There is nothing of this kind to confirm.");
  if (m.confirmed.has(outcome)) throw new Refusal(409, "This was already confirmed.");
  m.confirmed.add(outcome);
  const what = rows.map((r) => `${r.product ?? r.name} (${r.cves.length === 1 ? r.cves[0] : plural(r.cves.length, "CVE")})`).join(", ");
  ledger.record({ kind: outcome, mode: "LAB", who: who(), approval: APPROVAL, notice: m.dropId, what: `${what} from ${m.files.join(", ")}`.slice(0, 600),
    outcome: `Confirmed: ${OUTCOME_LABEL[outcome].toLowerCase()}. Nothing was sent to any server.` });
  log(`answer ${outcome}: confirmed for ${plural(rows.length, "product")}; no command sent`);
  return { ok: true };
}

/**
 * Takes the lines of a memory file into the log. It reads nothing from AWS and sends nothing.
 * The lines are marked as imported. They cannot hide a live finding: the scanner and the servers are asked first, every time.
 */
function importMemory(body: { file?: unknown }) {
  const have = new Set(ledger.readAll().map((e) => e.id));
  const read = readImport(body.file, have);
  if (read.problem) throw new Refusal(400, read.problem);
  ledger.append(read.add);
  log(`memory import: ${plural(read.add.length, "line")} added, ${read.skipped} already here, ${read.refused} not usable`);
  return { added: read.add.length, skipped: read.skipped, refused: read.refused };
}

// ---------- http ----------

const ALLOWED_HOSTS = new Set([PORT, PAGE_PORT].flatMap((p) => [`127.0.0.1:${p}`, `localhost:${p}`]));
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PAGE_PORT}`, `http://localhost:${PAGE_PORT}`]);
/** A passkey is tied to "localhost" (Goal 27), so only that address of the page, or of the new console (M3), can use one. */
const SIGNIN_ORIGINS = new Set([PAGE_PORT, CONSOLE_PAGE].filter(Boolean).map((p) => `http://localhost:${p}`));

/** One kind of work on the servers at a time: a fix or a roll-back from the Security tab, weekly patching, or image work. */
const securityWork = () => ([...runs.values()].some((r) => r.state === "running") ? "A fix is running on these servers. Wait until it is done."
  : rollingBack.size ? "A roll-back is running. Wait until it is done."
  : checkingStill.size ? "A check of whether a fix still holds is running. Wait until it is done."
  : shieldBusy() ? "A shield or an undo is running. Wait until it is done." : null);
const PATCHING = "Weekly patching is running on these servers. Wait until it is done.";
const IMAGES = "Image work is running on these servers. Wait until it is done.";
const RULES = "A rule check or a rule fix is running. Wait until it is done.";
const TIDY = "A tidy-up is running. Wait until it is done.";
const beforePatching = () => securityWork() ?? (imagesBusy() ? IMAGES : rulesBusy() ? RULES : costsBusy() ? TIDY : null);
const beforeImages = () => securityWork() ?? (patchingBusy() ? PATCHING : rulesBusy() ? RULES : costsBusy() ? TIDY : null);
const beforeRules = () => securityWork() ?? (patchingBusy() ? PATCHING : imagesBusy() ? IMAGES : costsBusy() ? TIDY : null);
const beforeShield = () => beforeRules() ?? (rulesBusy() ? RULES : null);
const beforeTidy = () => securityWork() ?? (patchingBusy() ? PATCHING : imagesBusy() ? IMAGES : rulesBusy() ? RULES : null);

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 8 * 1024 * 1024) throw new Refusal(413, "Too much data."); chunks.push(chunk as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>; } catch { throw new Refusal(400, "The request could not be read."); }
}

/**
 * Who sends this request. With a people list the page names the person in a header, and the name must be on the list.
 * With a passkey registered (Goal 27) the name is never taken from the page: it is the person of the signed-in session.
 */
async function actorOf(req: IncomingMessage): Promise<Actor> {
  const list = await loadPeople();
  let signed: Person | null;
  try { signed = await whoPasses(list, String(req.headers["x-df-session"] ?? "")); }
  catch (e) { if (e instanceof SigninRefusal) throw new Refusal(e.status, e.message); throw e; }
  if (signed) {
    const text = `${showPerson(signed)}, signed in`;
    return { who: APPROVAL === "TEST" ? `${TEST_ACTOR}, as ${text}` : text, person: signed };
  }
  if (!list.file) return { who: APPROVER };
  let name = "";
  try { name = decodeURIComponent(String(req.headers["x-df-person"] ?? "")).slice(0, 80); } catch { /* not a name */ }
  const person = findPerson(list.people, name);
  if (!person) throw new Refusal(400, list.people.length ? "Pick your name at the top of the page first." : `The people list cannot be used. ${list.problems[0] ?? "It has no names."}`);
  return { who: APPROVAL === "TEST" ? `${TEST_ACTOR}, as ${showPerson(person)}` : showPerson(person), person };
}

/** Only this Mac's own page may talk to the bridge: the same rule for every route, the live agent feed included. */
const fromThisPage = (req: IncomingMessage): boolean =>
  ALLOWED_HOSTS.has(String(req.headers.host)) && (!req.headers.origin || ALLOWED_ORIGINS.has(String(req.headers.origin)));

/** The last time the closed findings of Amazon Inspector were asked for, and if that worked. Shown in Audit. Not asked on its own: no extra AWS call. */
let inspectorLast: { ok: boolean; at: string } | null = null;

async function route(req: IncomingMessage): Promise<unknown> {
  const url = new URL(req.url ?? "/", "http://local");
  const path = url.pathname;
  if (!fromThisPage(req)) throw new Refusal(403, "Not allowed.");
  if (req.method === "GET") {
    // commandsSent: how many commands this bridge has sent to servers since it started. The tests read it to prove "nothing was sent".
    if (path === "/api/health") { await checkAccount(); return { ok: true, mode: "LAB", approval: APPROVAL, approver: APPROVER, region: REGION, commandsSent: commandsSent(), role: (await identityNow())?.role ?? null }; }
    // AWS's own record of one log line (Goal 15). Read-only.
    if (path === "/api/trail") return trailFor(String(url.searchParams.get("entry") ?? ""));
    // The people list of this Mac (Goal 8). Names only; there is no secret in it.
    if (path === "/api/earned") return earnedNow();
    if (path === "/api/fleet") return fleetNow();
    // How fresh each source of the fixed version is (Goal 20 phase B M5). Facts only: the page words them.
    if (path === "/api/feeds") return { alas: { fetchedAt: loadAlas()?.fetchedAt ?? null, newestUpdated: loadAlas()?.newestUpdated ?? null }, inspector: inspectorLast ?? { ok: null } };
    if (path === "/api/inbox") return { ...(await inboxNow()), mailbox: await mailboxOn() };
    // signin: a passkey is registered, so every change needs a signed-in person (Goal 27). `registered`: the names that have one.
    if (path === "/api/people") { const list = await loadPeople(); 
      // An unreadable passkey file counts as "sign-in on": the page must never offer a name pick then.
      try { return { file: list.file, people: list.people, problems: list.problems, signin: await signinOn(), registered: await registered(), password: await passwordOn() }; }
      catch (e) { if (e instanceof SigninRefusal) return { file: list.file, people: list.people, problems: [...list.problems, e.message], signin: true, registered: [], password: false }; throw e; } }
    if (path === "/api/servers") return { servers: await labServers(await instances()) };
    // Goal AE (#626): servers this product did not set up, read with a read-only role. Nothing is sent to them.
    if (path === "/api/watched") return watchedNow();
    // Goal J (#561): where each lab server listens (its own socket table only). One read-only command to each server; nothing changes.
    // Only the servers the page names (Codex P2 on #564): the row's own servers, never the rest of the lab.
    if (path === "/api/listeners") {
      const names = [...new Set(url.searchParams.getAll("server"))];
      if (!names.length || names.length > 20 || names.some((n) => !/^[\w.:-]{1,80}$/.test(n))) throw new Refusal(400, "Name between 1 and 20 servers.");
      const chosen = (await instances()).filter((i) => names.includes(i.name));
      const servers = await listenersNow(chosen);
      // Goal X (#613): the AWS network rules of the servers whose socket table was read. Describe calls only.
      const nets = await networkNow(chosen.filter((i) => servers.some((s) => s.name === i.name && s.read)));
      return { servers: servers.map((s) => (s.read && nets.has(s.name) ? { ...s, net: nets.get(s.name) } : s)),
        limits: [...nets.values()].some(netRead) ? `The server's own socket table was read. ${REACH_LIMITS}` : EXPOSURE_LIMITS };
    }
    // Goal Z (#616): the asked CVE numbers found in the libraries of a few app folders on each named server. One read-only command to each server.
    if (path === "/api/libraries") {
      const names = [...new Set(url.searchParams.getAll("server"))];
      if (!names.length || names.length > 20 || names.some((n) => !/^[\w.:-]{1,80}$/.test(n))) throw new Refusal(400, "Name between 1 and 20 servers.");
      const cves = [...new Set(url.searchParams.getAll("cve"))];
      if (cves.length > 60 || cves.some((c) => !/^CVE-\d{4}-\d{4,7}$/.test(c))) throw new Refusal(400, "Name at most 60 CVE numbers.");
      const chosen = (await instances()).filter((i) => names.includes(i.name));
      return { servers: await librariesNow(chosen, cves), limits: LIBRARY_LIMITS, folders: LIBRARY_FOLDERS };
    }
    // Goal Y (#619): the dry run of a shield. It reads one service and the security group rules; it changes nothing.
    if (path === "/api/shield/plan") {
      const server = url.searchParams.get("server") ?? "", service = url.searchParams.get("service") ?? "";
      if (!/^[\w.:-]{1,80}$/.test(server) || !/^[\w.@-]{1,60}$/.test(service)) throw new Refusal(400, "Name one server and one service.");
      return { plan: await shieldPlan(server, service), limits: SHIELD_LIMITS };
    }
    if (path === "/api/ledger") return { entries: ledger.readAll().slice(0, 1000) };
    // The memory as one file, to carry it to another Mac. Names only: the log never holds an account number or a resource identifier.
    if (path === "/api/memory/export") return makeExport(ledger.readAll());
    if (path === "/api/patching") return patchingNow();
    const job = /^\/api\/patching\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (job) return patchJob(job[1]);
    if (path === "/api/costs") return costsNow();
    const costWork = /^\/api\/costs\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (costWork) return costJob(costWork[1]);
    if (path === "/api/containers") return containersNow();
    if (path === "/api/functions") return functionsNow();
    const functionWork = /^\/api\/functions\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (functionWork) return functionJob(functionWork[1]);
    const containerWork = /^\/api\/containers\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (containerWork) return containerJob(containerWork[1]);
    if (path === "/api/rules") return rulesNow();
    const ruleWork = /^\/api\/rules\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (ruleWork) return ruleJob(ruleWork[1]);
    if (path === "/api/images") return imagesNow();
    const imageWork = /^\/api\/images\/jobs\/([0-9a-f-]{36})$/.exec(path);
    if (imageWork) return imageJob(imageWork[1]);
    const run = /^\/api\/runs\/([0-9a-f-]{36})$/.exec(path);
    if (run) { const r = runs.get(run[1]); if (!r) throw new Refusal(404, "Run not found."); return { state: r.state, results: r.results, proof: r.proof }; }
  }
  if (req.method === "POST") {
    // A custom header and a JSON body: another web site cannot send this without the browser asking first, and we never say yes.
    if (req.headers["x-defense-factory"] !== "page" || !String(req.headers["content-type"]).startsWith("application/json")) throw new Refusal(403, "Not allowed.");
    const body = await readBody(req);
    // The sign-in routes are open: they are how a person gets a session (Goal 27). Every one is checked inside.
    if (path.startsWith("/api/signin/")) {
      const list = await loadPeople();
      if (!list.file) throw new Refusal(400, "There is no people list, so there is nothing to sign in to.");
      try {
        if (path === "/api/signin/me") {
          const person = sessionPerson(String(req.headers["x-df-session"] ?? "").slice(0, 100), list.people);
          if (!person) throw new Refusal(401, "Not signed in.");
          return { name: person.name, role: person.role, email: person.email ?? null, ...(sessionFacts(String(req.headers["x-df-session"] ?? "").slice(0, 100)) ?? {}) };
        }
        return await signinRoute(path, body, list.people, SIGNIN_ORIGINS);
      } catch (e) { if (e instanceof SigninRefusal) throw new Refusal(e.status, e.message); throw e; }
    }
    // Goal AE (#626): a change asked for a watched server is refused here too, whoever asks and whatever the page does. No AWS call.
    if (path === "/api/watched/change") throw new Refusal(403, watchedRefusal(typeof body?.server === "string" && /^[\w .:()-]{1,80}$/.test(body.server) ? body.server : "This server"));
    const sender = await actorOf(req);
    // The work of this request runs in AWS under a session with the sender's name (Goal 15).
    return actor.run(sender, () => session.run({ name: sessionName(sender.person?.name ?? "", APPROVAL === "TEST"), began: Date.now() }, async () => {
    await awsEnv();
    if (path === "/api/runs/second") return secondApproval(body);
    if (path === "/api/runs/second/decline") return declineSecond(body);
    if (path === "/api/replied") return replied(body);
    if (path === "/api/still/check") return stillCheck(body);
    if (path === "/api/still/check-all") return stillCheckAll();
    if (path === "/api/deferrals/record") return deferralRecord(body);
    if (path === "/api/deferrals/end") return deferralEnd(body);
    if (path === "/api/owners/set") return ownerSet(body);
    if (path === "/api/review-answers/record") return reviewAnswer(body);
    if (path === "/api/fleet") return setFleet(body);
    if (path === "/api/earned/promote") return promote(body);
    if (path === "/api/earned/demote") return demote(body);
    // The mail folder (Goal 18): read one mail file; after the drop, move the mails that were read into "read".
    if (path === "/api/inbox/read" || path === "/api/inbox/done" || path === "/api/inbox/pull") {
      try {
        if (path === "/api/inbox/read") return await inboxRead(body);
        // The test mailbox (Goal 36): new mail is copied into the mail folder. Receive only.
        if (path === "/api/inbox/pull") { const r = await pullMailbox(); log(`test mailbox: ${plural(r.fetched, "new mail")} copied to the mail folder`); return r; }
        const r = await inboxDone(body); log(`mail folder: ${plural(r.moved, "mail file")} read and moved to "read"`); return r;
      } catch (e) { if (e instanceof InboxRefusal) throw new Refusal(e.status, e.message); throw e; }
    }
    // A scanned PDF (Goal 18): text recognition on this Mac. It reads only, and nothing leaves the Mac.
    if (path === "/api/scan") { try { const r = await readScan(body); log(`scan read: ${r.pages} page${r.pages === 1 ? "" : "s"}, ${r.text.length} characters, ${r.seconds} s`); return r; } catch (e) { if (e instanceof OcrRefusal) throw new Refusal(e.status, e.message); throw e; } }
    if (path === "/api/explain") return explainRow(body);
    if (path === "/api/notes/save") return saveNote(body);
    if (path === "/api/match") return doMatch(body.files as { name: string; text: string }[], fromPage(body.problems, 300), fromPage(body.names, 120), body.readOnly === true, body.recordOnly === true);
    if (path === "/api/runs") return startRun(body);
    if (path === "/api/decline") return decline(body);
    if (path === "/api/answers") return confirmAnswer(body);
    if (path === "/api/memory/import") return importMemory(body);
    if (path === "/api/rollbacks") return startRollback(body);
    if (path === "/api/patching/scan") return startScan(who(), APPROVAL, beforePatching);
    if (path === "/api/patching/install") { const windowLate = await windowGate(body.restart === true, body); return startInstall(body, who(), APPROVAL, beforePatching, undefined, windowLate); }
    if (path === "/api/containers/check") return startContainerCheck(who(), APPROVAL);
    if (path === "/api/containers/rebuild") return startContainerRebuild(body, who(), APPROVAL);
    if (path === "/api/containers/propose") return startContainerPropose(body, who(), APPROVAL);
    if (path === "/api/functions/check") return startFunctionCheck(who(), APPROVAL);
    if (path === "/api/functions/fix") return startFunctionFix(body, who(), APPROVAL);
    if (path === "/api/costs/check") return startCostCheck(who(), APPROVAL);
    if (path === "/api/costs/tidy") return startTidy(body, who(), APPROVAL, beforeTidy);
    // A check only reads (Prowler): it does not wait for patching, image work or a tidy-up. A second check or a running rule fix still stops it.
    if (path === "/api/rules/check") return startCheck(who(), APPROVAL, () => null);
    if (path === "/api/rules/fix") return startFix(body, who(), APPROVAL, beforeRules);
    // Goal Y (#619): after Approve. The shield and its undo. Not a fix: the line says "Shielded, not fixed".
    if (path === "/api/shield/apply") return shieldApply(body, who(), APPROVAL, beforeShield);
    if (path === "/api/shield/undo") return shieldUndo(body, who(), APPROVAL, beforeShield);
    if (path === "/api/images/make") return startMake(who(), APPROVAL, beforeImages);
    if (path === "/api/images/replace") return startReplace(body, who(), APPROVAL, beforeImages);
    if (path === "/api/images/rollback") return startImageRollback(who(), APPROVAL, beforeImages);
    if (path === "/api/images/delete") return startDelete(who(), APPROVAL, beforeImages);
    throw new Refusal(404, "Not found.");
    }));
  }
  throw new Refusal(404, "Not found.");
}

/**
 * The live steps of the AI agent for the sidebar (Goal 14), as server-sent events. Watch only: GET, no body, nothing can be started here.
 * The same host and origin rule as every other route (fromThisPage).
 */
function agentEvents(req: IncomingMessage, res: ServerResponse): void {
  if (!fromThisPage(req)) {
    res.writeHead(403, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "Not allowed." })); return;
  }
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
  // Send the headers and a first line now: without it the page gets nothing, and says "Connecting", until the first event or heartbeat.
  res.flushHeaders();
  res.write("retry: 3000\n\n");
  // The SSE id lets a reconnecting page say what it has seen (Last-Event-ID), so no step shows twice.
  const send = (n: number, e: unknown) => res.write(`id: ${n}\ndata: ${JSON.stringify(e)}\n\n`);
  const feed = watchAgent(send, Number(req.headers["last-event-id"]) || 0);
  feed.recent.forEach((r) => send(r.seq, r.e));
  const beat = setInterval(() => res.write(": still here\n\n"), 25_000);
  req.on("close", () => { clearInterval(beat); feed.stop(); });
}

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  if (req.method === "GET" && req.url === "/api/agent/events") return agentEvents(req, res);
  route(req).then(
    (data) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(data)); },
    (e: unknown) => {
      const status = e instanceof Refusal || e instanceof PatchRefusal || e instanceof ImageRefusal || e instanceof RuleRefusal || e instanceof ShieldRefusal || e instanceof CostRefusal || e instanceof ContainerRefusal || e instanceof FunctionRefusal || e instanceof TrailRefusal ? e.status : 502;
      const message = clean(e instanceof Error ? e.message : "Something went wrong.");
      if (status >= 500) log(`error ${req.method} ${req.url}: ${message}`);
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: message }));
    });
});

// Loopback only. The bridge never listens on the network.
server.listen(PORT, "127.0.0.1", () => { log(`bridge ready on http://127.0.0.1:${PORT} (lab, ${REGION}, approvals: ${APPROVAL}); log file ${ledger.LEDGER_FILE.replace(/^.*\/\.local/, "~/.local")}`); resumeScannerChecks(); teamMemory.start(log); });
