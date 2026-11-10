// The local bridge between the page and the personal lab.
// It listens on this Mac only. It reads the lab, prepares the plan, and after
// Approve runs the two fixed commands from lab/servers.yaml. Start: npm run lab (in app/).

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { MAX_BYTES, mergeAdvisories, parseAdvisory } from "../app/src/core/advisory.ts";
import { dropAlreadyFixed, isFixed, matchFindings, olderThanAdvisory, type Installed } from "../app/src/core/lab.ts";
import type { FixGroup, MatchResult } from "../app/src/core/match.ts";
import { compareVersionRelease, parseEvr, showEvr } from "../app/src/core/rpm.ts";
import { makePlan, runPlan, type FixProvider, type Plan, type Target, type TargetResult } from "../app/src/core/run.ts";
import { scannerPause, showSeconds, summarize, type Approval, type Proof, type ScannerCheck } from "../app/src/core/ledger.ts";
import { CHECK_DOCUMENT, UPDATE_DOCUMENT, checkAccount, clean, findingsFor, instances, labServers, parseCheck, runDocument, scanNow, PACKAGE_NAME, REGION } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { agentProblem, extract, showUse, summarize as agentSummary, type AgentUse } from "./agent.ts";

const PORT = Number(process.env.DF_BRIDGE_PORT ?? 4401);
const PAGE_PORT = Number(process.env.DF_PAGE_PORT ?? 4400);
/** Set only by an agent running a lab test. Such approvals are never counted as a human approval. */
const APPROVAL: Approval = process.env.DF_APPROVER === "test-agent" ? "TEST" : "HUMAN";
const APPROVER = APPROVAL === "TEST" ? "TEST approval by agent" : "Ops engineer (you)";
const DOER = "AWS Systems Manager, fixed command defense-factory-update-packages";
const REVIEWER = "Version read back from each server, then Amazon Inspector";
const CHECK_PAUSE_MS = Number(process.env.DF_CHECK_PAUSE_MS ?? 5000);
const RESTART_WAIT_MS = Number(process.env.DF_RESTART_WAIT_MS ?? 45_000);
/** The longest pause between two looks at the scanner, and how long to go on looking after a fix. */
const SCANNER_PAUSE_MS = Number(process.env.DF_SCANNER_PAUSE_MS ?? 180_000);
const SCANNER_MAX_MS = Number(process.env.DF_SCANNER_MAX_MS ?? 45 * 60_000);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);

interface AgentNote { file: string; summary: string; rows: number }
interface Match { files: string[]; match: MatchResult; used: boolean; at: number; notes: AgentNote[] }
/** Files that are a table go straight to the parser. Anything else is free text for the AI reader. */
const isTable = (name: string, text: string) => {
  if (/\.(csv|json)$/i.test(name)) return true;
  try { JSON.parse(text); return true; } catch { return false; } // a mail that starts with "[EXTERNAL]" is still free text
};
interface Run { state: "running" | "done"; results: TargetResult[]; proof?: Proof; servers: string[] }
const matches = new Map<string, Match>();
const runs = new Map<string, Run>();
const newId = () => crypto.randomUUID();

class Refusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

// ---------- match ----------

async function doMatch(inputs: { name: string; text: string }[]) {
  if (!Array.isArray(inputs) || inputs.length > 20) throw new Refusal(400, "Send between 1 and 20 files.");
  const problems: string[] = [];
  const parsed = [];
  const notes: AgentNote[] = [];
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  for (const f of inputs) {
    const name = String(f?.name ?? "file").slice(0, 120);
    const text = String(f?.text ?? "");
    if (text.length > MAX_BYTES) { problems.push(`${name}: the file is larger than 256 KB`); continue; }
    if (isTable(name, text)) { parsed.push(parseAdvisory(text, name)); continue; }
    // Free text: the AI agent reads it. Its rows go through the same checks as any file.
    const why = await agentProblem();
    if (why) { problems.push(`${name}: this is free text. ${why}`); continue; }
    try {
      const read = await extract(text, use);
      parsed.push(parseAdvisory(JSON.stringify(read.rows), name));
      if (read.dropped) problems.push(`${name}: ${plural(read.dropped, "row")} from the AI reader did not match the text and were dropped`);
      notes.push({ file: name, summary: read.summary, rows: read.rows.length });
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
  for (const pair of silent) { const [server, pkg] = pair.split("|"); if (PACKAGE_NAME.test(pkg)) want.get(server)?.add(pkg); }
  const now = await installedNow(want, servers);
  let match = dropAlreadyFixed(listed, now);
  const behind = olderThanAdvisory(merged.items, findings, now);
  if (behind.length) {
    const named = new Set(behind.flatMap((p) => p.cves.map((c) => `${p.pkg} (${c})`)));
    match = { ...match, needsPerson: [...match.needsPerson, ...behind], notHere: match.notHere.filter((n) => !named.has(n)), scannerBehind: true };
  }
  const files = inputs.map((f) => String(f?.name ?? "file").slice(0, 120));
  const matchId = newId();
  matches.set(matchId, { files, match, used: false, at: Date.now(), notes });
  for (const [id, m] of matches) if (Date.now() - m.at > 6 * 3600_000) matches.delete(id);
  const affected = new Set(match.groups.flatMap((g) => g.servers.map((s) => s.name))).size;
  ledger.record({ kind: "drop", mode: "LAB", who: APPROVER, approval: APPROVAL, what: files.join(", ") || "No readable file",
    outcome: `${plural(merged.items.length, "item")} read, ${plural(affected, "server")} affected`, ...(use.calls ? { agent: showUse(use) } : {}) });
  return { matchId, files, itemCount: merged.items.length, problems: merged.problems, match, notes };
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
  const key = (t: Target) => `${t.server}|${t.pkg}`;
  const names = (t: Target) => (t.packages ?? [{ name: t.pkg, fixed: t.fixedVersion }]).map((p) => p.name);
  return {
    mode: "LAB",
    async apply(t) {
      const id = ids.get(t.server);
      if (!id) return "failed";
      const r = await runDocument(UPDATE_DOCUMENT, id, names(t), !!t.restart, 16 * 60_000, `defense-factory run ${runId}`);
      log(`run ${runId} update ${t.server} ${t.pkg}: ${r.status} command ${r.commandId || "none"} ${r.status === "Success" ? "" : r.output}`);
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
      return ok ? "fixed" : "still-affected";
    },
    evidence: (t) => facts.get(key(t)) ?? "",
  };
}

async function startRun(body: { matchId?: string; groupIds?: string[] }) {
  const { m, chosen } = chosenGroups(body);
  if (!chosen.length) throw new Refusal(400, "Tick at least one group.");
  if (m.used) throw new Refusal(409, "This list was already decided. Drop the files again.");
  await checkAccount(true);
  const live = await instances();
  const ids = new Map(live.map((i) => [i.name, i.id]));
  const plan = await makePlan(m.files, chosen);
  const servers = [...new Set(plan.targets.map((t) => t.server))];
  const gone = servers.filter((s) => !ids.has(s));
  if (gone.length) throw new Refusal(409, `${gone.join(", ")} is not running any more. Drop the files again.`);
  for (const r of runs.values()) if (r.state === "running" && r.servers.some((s) => servers.includes(s))) throw new Refusal(409, "A fix is already running on these servers.");
  m.used = true;

  // The decision is on disk before anything is sent to a server.
  const entry = ledger.record({ kind: "approved", mode: "LAB", who: APPROVER, approval: APPROVAL,
    what: `${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")} on ${plural(servers.length, "server")}`, outcome: "Started" });
  const runId = newId();
  const run: Run = { state: "running", results: plan.targets.map((t) => ({ ...t, status: "waiting", checks: 0, note: "" })), servers };
  runs.set(runId, run);
  log(`run ${runId} started: ${entry.what} (${APPROVAL})`);
  void finishRun(runId, run, plan, m, chosen, ids, entry.id);
  return { runId, plan };
}

async function finishRun(runId: string, run: Run, plan: Plan, m: Match, chosen: FixGroup[], ids: Map<string, string>, entryId: string) {
  const provider = labProvider(ids, runId);
  const slot = new Map(plan.targets.map((t, i) => [`${t.server}|${t.pkg}`, i]));
  try {
    // Servers run side by side. On one server the fixes go one after another.
    await Promise.all(run.servers.map((server) => runPlan({ ...plan, targets: plan.targets.filter((t) => t.server === server) }, provider, {
      pauseMs: CHECK_PAUSE_MS,
      onUpdate: (part) => { for (const r of part) run.results[slot.get(`${r.server}|${r.pkg}`)!] = r; },
    })));
  } catch (e) {
    log(`run ${runId} stopped: ${(e as Error).message}`);
    for (const r of run.results) if (!["fixed", "not-fixed", "needs-person"].includes(r.status)) { r.status = "needs-person"; r.note = "The run stopped early. This server was not confirmed."; }
  }
  const sum = summarize(run.results);
  const picked = new Set(chosen.map((g) => g.id));
  const proof: Proof = {
    plan, results: run.results, finishedAt: new Date().toISOString(),
    openItems: [...sum.open,
      ...m.match.groups.filter((g) => !picked.has(g.id)).map((g) => `${g.servers.map((s) => s.name).join(", ")}: ${g.pkg} → ${g.fixedVersion} was not selected${g.restart ? " (needs a restart)" : ""}.`),
      ...m.match.needsPerson.map((p) => `${p.server}: ${p.pkg}. ${p.reason}`)],
    mode: "LAB", approver: APPROVER, approval: APPROVAL, doer: DOER, reviewer: REVIEWER,
  };
  // Ask the scanner on each fixed server once to look again now; by itself it looks only every three hours.
  // After a restart it looks again by itself, so a server whose last fix was a restart fix is not asked.
  const lastFix = (server: string) => run.results.filter((r) => r.server === server).pop();
  const fixedServers = [...new Set(run.results.filter((r) => r.status === "fixed" && r.cves?.length).map((r) => r.server))];
  let asked = 0;
  await Promise.all(fixedServers.filter((s) => !lastFix(s)?.restart).map(async (server) => {
    const r = await scanNow(ids.get(server) ?? "", `defense-factory run ${runId} scan again`);
    if (r.asked) asked++;
    log(`run ${runId} scan again ${server}: ${r.asked ? `asked, command ${r.commandId}` : `not asked. ${r.why}`}`);
  }));
  const restarted = fixedServers.some((s) => lastFix(s)?.restart);
  proof.scanner = { state: "waiting", at: new Date().toISOString(), ...(asked ? { asked } : {}),
    note: asked ? `Amazon Inspector has not looked again yet. It was asked to look now on ${plural(asked, "server")}; this takes a few minutes.`
      : restarted ? "Amazon Inspector has not looked again yet. After a restart it looks again by itself; this takes a few minutes."
      : "Amazon Inspector has not looked again yet. By itself it looks every three hours." };
  // The AI agent writes two sentences from the facts. If it cannot, the proof is complete without them.
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  if (!(await agentProblem())) {
    try {
      proof.summary = await agentSummary({ advisory: plan.files, servers_fixed: sum.fixed, servers_total: sum.total,
        results: run.results.map((r) => ({ server: r.server, package: r.pkg, result: r.status, note: r.note })), still_open: proof.openItems }, use);
    } catch (e) { log(`run ${runId} summary skipped: ${(e as Error).message}`); }
  }
  run.proof = proof;
  run.state = "done";
  const outcome = sum.fixed === sum.total ? `${sum.fixed} of ${plural(sum.total, "server")} fixed and checked`
    : `${sum.fixed} of ${plural(sum.total, "server")} fixed. ${plural(sum.total - sum.fixed, "server")} need a person`;
  ledger.patch(entryId, { outcome, proof, ...(use.calls ? { agent: showUse(use) } : {}) });
  log(`run ${runId} finished: ${outcome}`);
  void confirmWithScanner(entryId, proof, run);
}

/**
 * The slow second opinion. Changes nothing; only reads the scanner until it has looked again.
 * It looks often at first and less often later, and stops after SCANNER_MAX_MS.
 * It works from the proof alone, so it can pick up again after the bridge restarts.
 */
async function confirmWithScanner(entryId: string, proof: Proof, run?: Run) {
  const pairs = new Set(proof.results.filter((r) => r.status === "fixed").flatMap((r) => (r.cves ?? []).map((c) => `${r.server}|${c}`)));
  const cves = [...new Set([...pairs].map((p) => p.split("|")[1]))];
  const servers = new Set([...pairs].map((p) => p.split("|")[0]));
  const born = Date.parse(proof.plan.createdAt);
  const fixedAt = Date.parse(proof.finishedAt);
  const asked = proof.scanner?.asked;
  const save = (scanner: ScannerCheck) => {
    const next = { ...proof, scanner: { ...scanner, ...(asked ? { asked } : {}) } };
    if (run) run.proof = next;
    ledger.patch(entryId, { proof: next });
    log(`scanner for ${proof.plan.digest.slice(0, 8)}: ${scanner.state}${scanner.seconds ? ` after ${scanner.seconds} s` : ""}`);
  };
  const at = () => new Date().toISOString();
  if (!pairs.size) return save({ state: "not-checked", at: at(), note: "Nothing was fixed, so there was nothing for the scanner to confirm." });
  let left = pairs.size;
  while (Date.now() - fixedAt < SCANNER_MAX_MS) {
    await sleep(scannerPause(Date.now() - fixedAt, SCANNER_PAUSE_MS));
    try {
      // Only the same servers count: a new server with the same name was never fixed by this run.
      const same = (await instances()).filter((s) => servers.has(s.name) && Date.parse(s.launched) < born);
      if (!same.length) return save({ state: "not-checked", at: at(), note: "The servers were deleted before Amazon Inspector looked again." });
      left = (await findingsFor(cves, same)).filter((f) => pairs.has(`${f.server}|${f.cve}`)).length;
      if (left === 0) {
        const seconds = Math.round((Date.now() - fixedAt) / 1000);
        return save({ state: "agrees", at: at(), seconds,
          note: `The scanner agrees, ${showSeconds(seconds)} after the fix. Amazon Inspector no longer reports ${cves.length === 1 ? "this CVE" : `these ${cves.length} CVEs`} on the fixed servers.` });
      }
    } catch (e) { log(`scanner read failed: ${(e as Error).message}`); }
  }
  save({ state: "disagrees", at: at(), note: `Amazon Inspector still reports ${plural(left, "finding")} ${showSeconds((Date.now() - fixedAt) / 1000)} after the fix.` });
}

/** After a restart of the bridge, go on waiting for the scanner where a recent run left off. Nothing is asked twice. */
function resumeScannerChecks() {
  for (const e of ledger.readAll()) {
    const p = e.proof;
    if (e.mode !== "LAB" || p?.scanner?.state !== "waiting") continue;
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
  ledger.record({ kind: "declined", mode: "LAB", who: APPROVER, approval: APPROVAL, what: `${plural(servers, "server")} from ${m.files.join(", ")}`, outcome: `Nothing ran. Reason: ${reason}` });
  return { ok: true };
}

// ---------- http ----------

const ALLOWED_HOSTS = new Set([PORT, PAGE_PORT].flatMap((p) => [`127.0.0.1:${p}`, `localhost:${p}`]));
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PAGE_PORT}`, `http://localhost:${PAGE_PORT}`]);

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 6 * 1024 * 1024) throw new Refusal(413, "Too much data."); chunks.push(chunk as Buffer); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>; } catch { throw new Refusal(400, "The request could not be read."); }
}

async function route(req: IncomingMessage): Promise<unknown> {
  const url = new URL(req.url ?? "/", "http://local");
  const path = url.pathname;
  // Only this Mac's own page may talk to the bridge.
  if (!ALLOWED_HOSTS.has(String(req.headers.host))) throw new Refusal(403, "Not allowed.");
  if (req.headers.origin && !ALLOWED_ORIGINS.has(String(req.headers.origin))) throw new Refusal(403, "Not allowed.");
  if (req.method === "GET") {
    if (path === "/api/health") { await checkAccount(); return { ok: true, mode: "LAB", approval: APPROVAL, approver: APPROVER, region: REGION }; }
    if (path === "/api/servers") return { servers: await labServers(await instances()) };
    if (path === "/api/ledger") return { entries: ledger.readAll().slice(0, 200) };
    if (path === "/api/example") {
      const name = "lab-advisory.csv";
      return { name, text: await readFile(new URL(`../lab/scenarios/${name}`, import.meta.url), "utf8") };
    }
    const run = /^\/api\/runs\/([0-9a-f-]{36})$/.exec(path);
    if (run) { const r = runs.get(run[1]); if (!r) throw new Refusal(404, "Run not found."); return { state: r.state, results: r.results, proof: r.proof }; }
  }
  if (req.method === "POST") {
    // A custom header and a JSON body: another web site cannot send this without the browser asking first, and we never say yes.
    if (req.headers["x-defense-factory"] !== "page" || !String(req.headers["content-type"]).startsWith("application/json")) throw new Refusal(403, "Not allowed.");
    const body = await readBody(req);
    if (path === "/api/match") return doMatch(body.files as { name: string; text: string }[]);
    if (path === "/api/runs") return startRun(body);
    if (path === "/api/decline") return decline(body);
  }
  throw new Refusal(404, "Not found.");
}

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  route(req).then(
    (data) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(data)); },
    (e: unknown) => {
      const status = e instanceof Refusal ? e.status : 502;
      const message = clean(e instanceof Error ? e.message : "Something went wrong.");
      if (status >= 500) log(`error ${req.method} ${req.url}: ${message}`);
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: message }));
    });
});

// Loopback only. The bridge never listens on the network.
server.listen(PORT, "127.0.0.1", () => { log(`bridge ready on http://127.0.0.1:${PORT} (lab, ${REGION}, approvals: ${APPROVAL}); log file ${ledger.LEDGER_FILE.replace(/^.*\/\.local/, "~/.local")}`); resumeScannerChecks(); });
