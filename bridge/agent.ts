// The AI agent: a reader on Amazon Bedrock AgentCore with no tools.
// It turns a free-text notice into rows, and writes a short summary of a finished run.
// Its answer is data. The bridge checks every row again, and the scanner decides what is affected.
// It never sees an account number or a resource identifier, and it cannot start anything.

import { PROFILE, REGION, aws, clean } from "./aws.ts";
import { sdkKeys } from "./identity.ts";
import { readCompare, type Compared, type EarlierNotice } from "../app/src/core/memory.ts";
import { agentDollars, showAgentUse, showDollars } from "../app/src/core/agentcost.ts";
import { createFeed } from "../app/src/core/agentfeed.ts";
import type { AgentTask } from "../app/src/core/agentsteps.ts";
import { AGENT_TEXT_LIMIT, compareDocument, readerRows, wrapDocument, type ReaderRow } from "../app/src/core/reader.ts";

export { AGENT_TEXT_LIMIT };

const NAME = "defense_factory_advisory_reader";
/** The same value as in lab/agent.sh. */
const NO_TOOLS = "no_tools_allowed";
export interface AgentUse { calls: number; tokensIn: number; tokensOut: number }
export type AgentRow = ReaderRow;

let arn: { value: string | null; at: number } | null = null;
/** The model the agent was made with, read from AgentCore (get-harness). "" when not known: the page then shows tokens only, no price. */
let model = "";
let client: { send: (command: unknown) => Promise<{ stream?: AsyncIterable<Record<string, any>> }> } | null = null;
let Invoke: (new (input: unknown) => unknown) | null = null;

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
  if (arn && Date.now() - arn.at < 60_000) return arn.value;
  const rows = await aws<[string, string, string][]>(["bedrock-agentcore-control", "list-harnesses", "--query", `harnesses[?harnessName=='${NAME}'].[arn,status,harnessId]`]).catch(() => []);
  const ready = rows?.[0]?.[1] === "READY";
  arn = { value: ready ? rows[0][0] : null, at: Date.now() };
  // The price follows the model the agent really uses (Codex P2 on PR 82), not a setting of this bridge.
  model = ready ? await aws<string>(["bedrock-agentcore-control", "get-harness", "--harness-id", rows[0][2], "--query", "harness.model.bedrockModelConfig.modelId"]).then((m) => (typeof m === "string" ? m : "")).catch(() => "") : "";
  return arn.value;
}

async function load(): Promise<boolean> {
  if (client && Invoke) return true;
  try {
    const sdk = await import("@aws-sdk/client-bedrock-agentcore");
    const { fromIni } = await import("@aws-sdk/credential-providers");
    client = new sdk.BedrockAgentCoreClient({ region: REGION, credentials: async () => (await sdkKeys()) ?? fromIni({ profile: PROFILE })() }) as never;
    Invoke = sdk.InvokeHarnessCommand as never;
    return true;
  } catch { return false; }
}

/** Why the agent cannot be used right now, or "" when it can. */
export async function agentProblem(): Promise<string> {
  if (!(await load())) return "The AI reader's packages are not installed. Run: npm install (in bridge/).";
  if (!(await agentArn())) return "The AI reader is not set up. Run: lab/agent.sh up";
  return "";
}

async function ask(task: AgentTask, document: string, use: AgentUse, what: string, runId: string, closes = true): Promise<Record<string, unknown>> {
  const harnessArn = await agentArn();
  if (!harnessArn || !(await load())) throw new Error("The AI reader is not available.");
  const ids = { threadId: threadOf(use), runId };
  emit({ type: "RUN_STARTED", ...ids, timestamp: Date.now(), what: clean(what).slice(0, 120) });
  emit({ type: "STEP_STARTED", ...ids, timestamp: Date.now(), stepName: task });
  try {
    const answer = await askOnce(task, document, use, harnessArn, ids);
    emit({ type: "STEP_FINISHED", ...ids, timestamp: Date.now(), stepName: task });
    if (closes) emit({ type: "RUN_FINISHED", ...ids, timestamp: Date.now() });
    return answer;
  } catch (e) {
    emit({ type: "RUN_ERROR", ...ids, timestamp: Date.now(), message: clean((e as Error).message).slice(0, 200) });
    throw e;
  }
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
  const start = out.indexOf("{"), end = out.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI reader gave no usable answer.");
  try { return JSON.parse(out.slice(start, end + 1)) as Record<string, unknown>; } catch { throw new Error("The AI reader gave no usable answer."); }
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

/** Two plain sentences about a finished run, from the facts only. */
export async function summarize(facts: unknown, use: AgentUse): Promise<string> {
  const answer = await ask("SUMMARIZE", `FACTS_JSON ${JSON.stringify(facts)}`, use, "the proof of a finished run", crypto.randomUUID());
  return short(answer.summary, 400);
}

export const showUse = (u: AgentUse) => showAgentUse(u, model);
