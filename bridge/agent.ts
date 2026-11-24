// The AI agent: a reader on Amazon Bedrock AgentCore with no tools, or (DF_AI_PROVIDER=anthropic|openai) a direct provider with no tools.
// It turns a free-text notice into rows, and writes a short summary of a finished run.
// Its answer is data. The bridge checks every row again, and the scanner decides what is affected.
// It never sees an account number or a resource identifier, and it cannot start anything.

import { readFileSync } from "node:fs";
import { AI_OFF, AI_OFF_WHY, PROFILE, REGION, aws, clean } from "./aws.ts";
import { sdkKeys } from "./identity.ts";
import { readCompare, type Compared, type EarlierNotice } from "../app/src/core/memory.ts";
import { agentDollars, showAgentUse, showDollars, traceOfInvoke } from "../app/src/core/agentcost.ts";
import { createFeed } from "../app/src/core/agentfeed.ts";
import type { AgentTask } from "../app/src/core/agentsteps.ts";
import { AGENT_TEXT_LIMIT, answerObject, askAgain, compareDocument, readerRows, wrapDocument, type ReaderRow } from "../app/src/core/reader.ts";
import { DEFAULT_DAILY_CALLS, DEFAULT_MODEL, KEY_NAME, providerAnswer, providerOf, providerRequest, takeCall, type Provider } from "../app/src/core/outbound.ts";

export { AGENT_TEXT_LIMIT };

const NAME = "defense_factory_advisory_reader";
/** The same value as in lab/agent.sh. */
const NO_TOOLS = "no_tools_allowed";
export interface AgentUse { calls: number; tokensIn: number; tokensOut: number; trace?: string; traceFrom?: "reader" | "invoke" } // trace: the AgentCore trace of the first reading (Goal 38 M4)
export type AgentRow = ReaderRow;

let arn: { value: string | null; at: number } | null = null;
/** The model the agent was made with, read from AgentCore (get-harness). "" when not known: the page then shows tokens only, no price. */
let model = "";
let client: { send: (command: unknown) => Promise<{ stream?: AsyncIterable<Record<string, any>> }> } | null = null;
let Invoke: (new (input: unknown) => unknown) | null = null;
let InvokeRuntime: (new (input: unknown) => unknown) | null = null;

/** Goal 38: the reader now runs behind a Runtime adapter (agentcore-cli project dfg38, runtime reader_api). The old hand-made reader stays as the fallback until the new one is proven. */
const RUNTIME_NAME = process.env.DF_READER_RUNTIME || "dfg38_default_reader_api";
let runtimeCache: { value: string | null; at: number } | null = null;
/** The Runtime adapter's ARN when it is READY. Null when it is not deployed or when DF_READER=harness asks for the old reader. */
async function runtimeArn(): Promise<string | null> {
  if (AI_OFF) return null;
  if (process.env.DF_READER === "harness") return null;
  if (runtimeCache && Date.now() - runtimeCache.at < 60_000) return runtimeCache.value;
  const rows = await aws<[string, string][]>(["bedrock-agentcore-control", "list-agent-runtimes", "--query", `agentRuntimes[?agentRuntimeName=='${RUNTIME_NAME}'].[agentRuntimeArn,status]`]).catch(() => []);
  runtimeCache = { value: rows?.[0]?.[1] === "READY" ? rows[0][0] : null, at: Date.now() };
  if (runtimeCache.value) model = process.env.DF_AGENT_MODEL || "global.amazon.nova-2-lite-v1:0"; // the model of the harness in dfg38/app/reader/harness.yaml
  return runtimeCache.value;
}

// ---------- the live feed for the agent sidebar (Goal 14): AG-UI-shaped events, watch only ----------
const feed = createFeed(Date.now());
const emit = feed.emit;
export const watchAgent = feed.watch;
const threads = new WeakMap<AgentUse, string>();
/** One thread per piece of work (one drop, one run): its calls share it. */
function threadOf(use: AgentUse): string {
  let id = threads.get(use);
  if (!id) { id = crypto.randomUUID(); threads.set(use, id); }
  return id;
}

/** Finds the agent by name. Null when it was not created (lab/agent.sh up) or is not ready. */
async function agentArn(): Promise<string | null> {
  if (AI_OFF) return null;
  if (arn && Date.now() - arn.at < 60_000) return arn.value;
  const rows = await aws<[string, string, string][]>(["bedrock-agentcore-control", "list-harnesses", "--query", `harnesses[?harnessName=='${NAME}'].[arn,status,harnessId]`]).catch(() => []);
  const ready = rows?.[0]?.[1] === "READY";
  arn = { value: ready ? rows[0][0] : null, at: Date.now() };
  // The price follows the model the agent really uses (Codex P2 on PR 82), not a setting of this bridge.
  model = ready ? await aws<string>(["bedrock-agentcore-control", "get-harness", "--harness-id", rows[0][2], "--query", "harness.model.bedrockModelConfig.modelId"]).then((m) => (typeof m === "string" ? m : "")).catch(() => "") : "";
  return arn.value;
}

async function load(): Promise<boolean> {
  if (AI_OFF) return false; // lab 2: the AgentCore packages are not even loaded
  if (client && Invoke) return true;
  try {
    const sdk = await import("@aws-sdk/client-bedrock-agentcore");
    const { fromIni } = await import("@aws-sdk/credential-providers");
    client = new sdk.BedrockAgentCoreClient({ region: REGION, credentials: async () => (await sdkKeys()) ?? fromIni({ profile: PROFILE })() }) as never;
    Invoke = sdk.InvokeHarnessCommand as never;
    InvokeRuntime = sdk.InvokeAgentRuntimeCommand as never;
    return true;
  } catch { return false; }
}

// ---------- a direct provider (Issue #474): DF_AI_PROVIDER=anthropic|openai. The default is agentcore. ----------
// The key comes from the environment (the bridge start loads ../.env). Only the NAME of a missing key is ever shown.
// The two keys are taken out of process.env at once: every child command of the bridge (aws, docker, trivy, prowler) copies process.env,
// and none of them may get a key.
const KEYS: Record<"anthropic" | "openai", string | undefined> = { anthropic: process.env[KEY_NAME.anthropic], openai: process.env[KEY_NAME.openai] };
delete process.env[KEY_NAME.anthropic];
delete process.env[KEY_NAME.openai];
const calls = { day: "", n: 0 };
const dailyCap = () => { const n = Number(process.env.DF_AI_DAILY_CALLS); return process.env.DF_AI_DAILY_CALLS && Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_CALLS; };
const stopped = () => `The AI reader stopped: today's limit of ${dailyCap()} calls is reached.`;
let promptText: string | null = null;
/** The same system prompt as the AgentCore harness. */
const systemPrompt = () => promptText ??= readFileSync(new URL("../dfg38/app/reader/system-prompt.md", import.meta.url), "utf8");
const directProblem = (p: "anthropic" | "openai"): string => {
  if (AI_OFF) return AI_OFF_WHY; // a lab with the AI off makes no outbound call to a provider either
  if (!KEYS[p]) return `The AI reader has no key: ${KEY_NAME[p]} is not set.`;
  const day = new Date().toISOString().slice(0, 10);
  return calls.day === day && calls.n >= dailyCap() ? stopped() : "";
};

/** One question to the provider: plain fetch, no SDK, no tools. The key is in a header and nowhere else; no header and no body is logged. */
async function askDirect(provider: "anthropic" | "openai", task: AgentTask, document: string, use: AgentUse, ids: { threadId: string; runId: string }): Promise<Record<string, unknown>> {
  if (AI_OFF) throw new Error(AI_OFF_WHY); // the last line before the network: lab 2 never calls a provider
  const key = KEYS[provider];
  if (!key) throw new Error(`The AI reader has no key: ${KEY_NAME[provider]} is not set.`);
  if (!takeCall(calls, dailyCap(), Date.now())) throw new Error(stopped());
  model = process.env.DF_AI_MODEL || DEFAULT_MODEL[provider];
  const req = providerRequest(provider, model, systemPrompt(), wrapDocument(task, document));
  use.calls += 1;
  let raw: string;
  try {
    const res = await fetch(req.url, { method: "POST", headers: req.headers(key), body: JSON.stringify(req.body), signal: AbortSignal.timeout(60_000) });
    if (res.status === 429) throw new Error(`The AI reader (${provider}) is rate limiting: try again in a minute.`); // not asked again at once: it would fall inside the same window
    if (!res.ok) throw new Error(`The AI reader (${provider}) failed: HTTP ${res.status}.`);
    raw = await res.text();
  } catch (e) {
    throw new Error(/^The AI reader \(/.test((e as Error).message) ? (e as Error).message : `The AI reader (${provider}) could not be reached.`);
  }
  let answer: ReturnType<typeof providerAnswer>;
  try { answer = providerAnswer(provider, JSON.parse(raw)); } catch { throw new Error("The AI reader gave no usable answer."); }
  // The tokens are counted first: a refusal or an empty answer was billed too, and the retry will bill again.
  use.tokensIn += answer.tokensIn; use.tokensOut += answer.tokensOut;
  const usd = agentDollars(model, answer.tokensIn, answer.tokensOut);
  emit({ type: "CUSTOM", ...ids, timestamp: Date.now(), name: "usage", value: { tokensIn: answer.tokensIn, tokensOut: answer.tokensOut, cost: usd === null ? "" : `about ${showDollars(usd)}` } });
  if (answer.out === null) throw new Error("The AI reader gave no usable answer.");
  return answerObject(answer.out);
}

/** Why the agent cannot be used right now, or "" when it can. */
export async function agentProblem(): Promise<string> {
  if (AI_OFF) return AI_OFF_WHY;
  const provider = providerOf(process.env.DF_AI_PROVIDER);
  if (!provider) return "DF_AI_PROVIDER must be agentcore, anthropic or openai.";
  if (provider !== "agentcore") return directProblem(provider);
  if (!(await load())) return "The AI reader's packages are not installed. Run: npm install (in bridge/).";
  if (!(await runtimeArn()) && !(await agentArn())) return "The AI reader is not set up. Run: lab/agent.sh up";
  return "";
}

async function ask(task: AgentTask, document: string, use: AgentUse, what: string, runId: string, closes = true): Promise<Record<string, unknown>> {
  if (AI_OFF) throw new Error(AI_OFF_WHY);
  const provider: Provider | null = providerOf(process.env.DF_AI_PROVIDER);
  if (!provider) throw new Error("DF_AI_PROVIDER must be agentcore, anthropic or openai.");
  const direct = provider === "agentcore" ? null : provider;
  const rt = direct ? null : await runtimeArn();
  const harnessArn = direct ? "" : (rt ?? await agentArn()) ?? "";
  if (!direct && (!harnessArn || !(await load()))) throw new Error("The AI reader is not available.");
  const ids = { threadId: threadOf(use), runId };
  emit({ type: "RUN_STARTED", ...ids, timestamp: Date.now(), what: clean(what).slice(0, 120) });
  emit({ type: "STEP_STARTED", ...ids, timestamp: Date.now(), stepName: task });
  try {
    // The model sometimes gives no usable answer and the Runtime then answers 500: the lab found it in two runs in a row (a notice
    // came back as "A person reads it"). The same question is asked again, three times in all; each retry shows in the sidebar.
    const answer = await askAgain(
      () => direct ? askDirect(direct, task, document, use, ids) : rt ? askRuntime(task, document, use, rt, ids) : askOnce(task, document, use, harnessArn, ids),
      (attempt, of) => {
        console.warn(`[agent] ${task}: no usable answer, asking again (try ${attempt + 1} of ${of})`);
        emit({ type: "CUSTOM", ...ids, timestamp: Date.now(), name: "retry", value: { attempt, of } });
      });
    emit({ type: "STEP_FINISHED", ...ids, timestamp: Date.now(), stepName: task });
    if (closes) emit({ type: "RUN_FINISHED", ...ids, timestamp: Date.now() });
    return answer;
  } catch (e) {
    emit({ type: "RUN_ERROR", ...ids, timestamp: Date.now(), message: clean((e as Error).message).slice(0, 200) });
    throw e;
  }
}

/**
 * What the Runtime adapter is sent. A reading that follows another reading of the same decision (the document search after the summary) brings that
 * reading's trace id, so both sit under ONE trace and the id on the panel and the Audit line finds both (Goal F M3). The first reading brings none.
 */
export function runtimePayload(task: AgentTask, document: string, use: AgentUse): string {
  return JSON.stringify({ task, text: document, ...(use.trace && use.traceFrom === "reader" && /^[0-9a-f]{32}$/.test(use.trace) ? { trace: use.trace } : {}) });
}

/** Goal 38: the same question through the Runtime adapter. The adapter takes only {task, text}, calls the Harness with fixed limits and no tool, and returns {answer, usage}. */
async function askRuntime(task: AgentTask, document: string, use: AgentUse, runtimeArn: string, ids: { threadId: string; runId: string }): Promise<Record<string, unknown>> {
  // The adapter builds the task line and the document tags itself; the bridge sends the raw notice.
  const res = await client!.send(new InvokeRuntime!({ agentRuntimeArn: runtimeArn, runtimeSessionId: `df-${crypto.randomUUID()}`, contentType: "application/json", accept: "application/json",
    payload: new TextEncoder().encode(runtimePayload(task, document, use)) })) as unknown as { response?: { transformToString: () => Promise<string> }; traceId?: string; traceParent?: string };
  use.calls += 1;
  const body = await res.response?.transformToString();
  let parsed: { answer?: unknown; trace?: unknown; usage?: { tokensIn?: unknown; tokensOut?: unknown } };
  try { parsed = JSON.parse(body ?? ""); } catch { throw new Error("The AI reader gave no usable answer."); }
  if (!parsed.answer || typeof parsed.answer !== "object" || Array.isArray(parsed.answer)) throw new Error("The AI reader gave no usable answer.");
  const tokensIn = Number(parsed.usage?.tokensIn ?? 0), tokensOut = Number(parsed.usage?.tokensOut ?? 0);
  use.tokensIn += tokensIn; use.tokensOut += tokensOut;
  if (!use.trace && typeof parsed.trace === "string" && /^[0-9a-f]{32}$/.test(parsed.trace)) use.trace = parsed.trace; // one trace id per decision: the first reading
  // The reader of Goal 38 M4 sends its own trace. A reader deployed before that sends none: then the id of the invoke response is used, and the log says so.
  if (!use.trace) { const t = traceOfInvoke(res.traceParent, res.traceId); if (t) { use.trace = t; use.traceFrom = "invoke"; } } else if (!use.traceFrom) use.traceFrom = "reader";
  const usd = agentDollars(model, tokensIn, tokensOut);
  emit({ type: "CUSTOM", ...ids, timestamp: Date.now(), name: "usage", value: { tokensIn, tokensOut, cost: usd === null ? "" : `about ${showDollars(usd)}` } });
  return parsed.answer as Record<string, unknown>;
}

async function askOnce(task: AgentTask, document: string, use: AgentUse, harnessArn: string, ids: { threadId: string; runId: string }): Promise<Record<string, unknown>> {
  // Every copy of the closing tag is removed from the text, so the document cannot pretend to end early (core/reader.ts).
  const text = wrapDocument(task, document);
  // allowedTools: AgentCore offers every agent a shell tool and a file tool by default. This name matches no tool, so none is offered.
  const res = await client!.send(new Invoke!({ harnessArn, runtimeSessionId: crypto.randomUUID(), maxIterations: 1, maxTokens: 1500, timeoutSeconds: 60, allowedTools: [NO_TOOLS],
    messages: [{ role: "user", content: [{ text }] }] }));
  let out = "";
  use.calls += 1;
  let tokensIn = 0, tokensOut = 0;
  try {
    for await (const event of res.stream ?? []) {
      if (event.runtimeClientError || event.internalServerException || event.validationException) throw new Error("The AI reader reported an error.");
      // The agent has no tools. If it ever asks for one, stop: something is set up wrongly.
      const tool = event.contentBlockStart?.start?.toolUse ?? event.contentBlockDelta?.delta?.toolUse;
      if (tool) throw new Error(`The AI reader tried to use a tool${typeof tool.name === "string" ? ` (${tool.name.slice(0, 40)})` : ""}. Stopped.`);
      const piece = event.contentBlockDelta?.delta?.text;
      if (typeof piece === "string") out += piece;
      const usage = event.metadata?.usage;
      if (usage) { tokensIn += Number(usage.inputTokens ?? 0); tokensOut += Number(usage.outputTokens ?? 0); }
    }
  } finally {
    use.tokensIn += tokensIn; use.tokensOut += tokensOut; // what came before a failure still counts in the dollars
  }
  const usd = agentDollars(model, tokensIn, tokensOut);
  emit({ type: "CUSTOM", ...ids, timestamp: Date.now(), name: "usage", value: { tokensIn, tokensOut, cost: usd === null ? "" : `about ${showDollars(usd)}` } });
  return answerObject(out);
}

const short = (value: unknown, max: number) => clean(String(value ?? "")).slice(0, max);
/** Reads a free-text notice. Rows that name a CVE not present in the text are dropped: the agent may not invent. */
export async function extract(text: string, use: AgentUse, what = "a notice"): Promise<{ summary: string; rows: AgentRow[]; dropped: number }> {
  if (text.length > AGENT_TEXT_LIMIT) throw new Error(`the text is longer than ${AGENT_TEXT_LIMIT} characters`);
  const runId = crypto.randomUUID();
  const answer = await ask("EXTRACT", text, use, what, runId, false); // this run ends after the rows are counted
  const found = readerRows(answer, text);
  emit({ type: "CUSTOM", threadId: threadOf(use), runId, timestamp: Date.now(), name: "rows", value: { found: found.rows.length, dropped: found.dropped } });
  emit({ type: "RUN_FINISHED", threadId: threadOf(use), runId, timestamp: Date.now() });
  return { summary: short(answer.summary, 300), ...found };
}

/**
 * Is a notice with no CVE number the same advice as one of a few earlier notices? The agent only gives its reading.
 * The bridge then checks the items of that earlier notice again, so a live finding is never hidden.
 * Anything that is not a clear, valid answer counts as "not sure".
 */
export async function compare(text: string, earlier: EarlierNotice[], use: AgentUse, what = "a notice"): Promise<Compared> {
  const list = earlier.map((e, i) => ({ n: i + 1, file: e.file, received: e.at.slice(0, 10), about: e.summary, items: e.items.slice(0, 40).map((x) => `${x.cve} ${x.pkg}`) }));
  // Every "EARLIER:" is removed from the notice, so the notice cannot bring its own list (core/reader.ts).
  const answer = await ask("COMPARE", compareDocument(text, JSON.stringify(list)), use, what, crypto.randomUUID());
  return readCompare(answer, earlier.length, short(answer.reason, 200));
}

/** Two plain sentences about a finished run (or, with `what`, one notice row), from the facts only. */
export async function summarize(facts: unknown, use: AgentUse, what = "the proof of a finished run"): Promise<string> {
  const answer = await ask("SUMMARIZE", `FACTS_JSON ${JSON.stringify(facts)}`, use, what, crypto.randomUUID());
  return short(answer.summary, 400);
}

/**
 * One question to the document search (task DOCS, Goal F #467 M3): the reader has one read-only search tool of the knowledge base, and
 * its answer counts only with a quote found word for word in the passage it retrieved (dfg38 reader_api). Only the AgentCore reader has
 * that tool; a direct provider gives none, so it returns undefined and the panel simply has no Why line.
 */
export async function docs(question: string, use: AgentUse): Promise<Record<string, unknown> | undefined> {
  if (providerOf(process.env.DF_AI_PROVIDER) !== "agentcore") return undefined;
  return ask("DOCS", question, use, "a search of the documents", crypto.randomUUID());
}

/** The model of the last call and the tokens of this use, as numbers (the page shows them under an AI answer). No model name: no footer. */
export const usageOf = (u: AgentUse) => (model ? { model, tokensIn: u.tokensIn, tokensOut: u.tokensOut } : undefined);

export const showUse = (u: AgentUse) => showAgentUse(u, model) + (u.trace ? `. Trace ${u.trace}` : "");
