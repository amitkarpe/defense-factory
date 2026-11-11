// The AI agent: a reader on Amazon Bedrock AgentCore with no tools.
// It turns a free-text notice into rows, and writes a short summary of a finished run.
// Its answer is data. The bridge checks every row again, and the scanner decides what is affected.
// It never sees an account number or a resource identifier, and it cannot start anything.

import { PROFILE, REGION, aws, clean } from "./aws.ts";
import { sdkKeys } from "./identity.ts";
import { readCompare, type Compared, type EarlierNotice } from "../app/src/core/memory.ts";
import { showAgentUse } from "../app/src/core/agentcost.ts";

const NAME = "defense_factory_advisory_reader";
/** The same value as in lab/agent.sh. */
const NO_TOOLS = "no_tools_allowed";
export interface AgentUse { calls: number; tokensIn: number; tokensOut: number }
export interface AgentRow { cve: string; package: string; fixed_version: string; severity: string; title: string }

let arn: { value: string | null; at: number } | null = null;
/** The model the agent was made with, read from AgentCore (get-harness). "" when not known: the page then shows tokens only, no price. */
let model = "";
let client: { send: (command: unknown) => Promise<{ stream?: AsyncIterable<Record<string, any>> }> } | null = null;
let Invoke: (new (input: unknown) => unknown) | null = null;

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

async function ask(task: "EXTRACT" | "SUMMARIZE" | "COMPARE", document: string, use: AgentUse): Promise<Record<string, unknown>> {
  const harnessArn = await agentArn();
  if (!harnessArn || !(await load())) throw new Error("The AI reader is not available.");
  // The closing tag is removed from the text, so the document cannot pretend to end early.
  const text = `TASK: ${task}\n<document>\n${document.replaceAll("</document>", "")}\n</document>`;
  // allowedTools: AgentCore offers every agent a shell tool and a file tool by default. This name matches no tool, so none is offered.
  const res = await client!.send(new Invoke!({ harnessArn, runtimeSessionId: crypto.randomUUID(), maxIterations: 1, maxTokens: 1500, timeoutSeconds: 60, allowedTools: [NO_TOOLS],
    messages: [{ role: "user", content: [{ text }] }] }));
  let out = "";
  use.calls += 1;
  for await (const event of res.stream ?? []) {
    if (event.runtimeClientError || event.internalServerException || event.validationException) throw new Error("The AI reader reported an error.");
    // The agent has no tools. If it ever asks for one, stop: something is set up wrongly.
    const tool = event.contentBlockStart?.start?.toolUse ?? event.contentBlockDelta?.delta?.toolUse;
    if (tool) throw new Error(`The AI reader tried to use a tool${typeof tool.name === "string" ? ` (${tool.name.slice(0, 40)})` : ""}. Stopped.`);
    const piece = event.contentBlockDelta?.delta?.text;
    if (typeof piece === "string") out += piece;
    const usage = event.metadata?.usage;
    if (usage) { use.tokensIn += Number(usage.inputTokens ?? 0); use.tokensOut += Number(usage.outputTokens ?? 0); }
  }
  const start = out.indexOf("{"), end = out.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI reader gave no usable answer.");
  try { return JSON.parse(out.slice(start, end + 1)) as Record<string, unknown>; } catch { throw new Error("The AI reader gave no usable answer."); }
}

const short = (value: unknown, max: number) => clean(String(value ?? "")).slice(0, max);
/** A product name from a notice as one word: "Cisco IOS XE" becomes "cisco-ios-xe". Linux package names stay as they are. */
const packageName = (value: unknown) => short(value, 100).toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9@._+/-]/g, "").replace(/^[^a-z0-9@]+/, "") || "unknown";

/** The first version number in the agent's answer: "8.3.3, 8.4.3 and 8.5.2" gives "8.3.3". "0" when there is none; the scanner decides anyway. */
const firstVersion = (value: unknown) => /[0-9][A-Za-z0-9.+:~_-]{0,59}/.exec(short(value, 120))?.[0].replace(/[.,:;-]+$/, "") || "0";

/** The most text the AI reader takes. A longer notice is refused before this, never cut (Codex P1 on PR 33). */
export const AGENT_TEXT_LIMIT = 20_000;

/** Reads a free-text notice. Rows that name a CVE not present in the text are dropped: the agent may not invent. */
export async function extract(text: string, use: AgentUse): Promise<{ summary: string; rows: AgentRow[]; dropped: number }> {
  if (text.length > AGENT_TEXT_LIMIT) throw new Error(`the text is longer than ${AGENT_TEXT_LIMIT} characters`);
  const answer = await ask("EXTRACT", text, use);
  const seen = text.toUpperCase();
  const all = Array.isArray(answer.rows) ? (answer.rows as Record<string, unknown>[]).slice(0, 200) : [];
  const rows = all.filter((r) => r && typeof r === "object" && /^CVE-\d{4}-\d{4,7}$/.test(String(r.cve)) && seen.includes(String(r.cve)))
    .map((r) => ({ cve: String(r.cve), package: packageName(r.package), fixed_version: firstVersion(r.fixed_version),
      severity: short(r.severity, 10).toLowerCase(), title: short(r.title, 120) }));
  return { summary: short(answer.summary, 300), rows, dropped: all.length - rows.length };
}

/**
 * Is a notice with no CVE number the same advice as one of a few earlier notices? The agent only gives its reading.
 * The bridge then checks the items of that earlier notice again, so a live finding is never hidden.
 * Anything that is not a clear, valid answer counts as "not sure".
 */
export async function compare(text: string, earlier: EarlierNotice[], use: AgentUse): Promise<Compared> {
  const list = earlier.map((e, i) => ({ n: i + 1, file: e.file, received: e.at.slice(0, 10), about: e.summary, items: e.items.slice(0, 40).map((x) => `${x.cve} ${x.pkg}`) }));
  // "EARLIER:" is removed from the notice, so the notice cannot bring its own list.
  const answer = await ask("COMPARE", `${text.slice(0, 12_000).replaceAll("EARLIER:", "")}\nEARLIER:\n${JSON.stringify(list)}`, use);
  return readCompare(answer, earlier.length, short(answer.reason, 200));
}

/** Two plain sentences about a finished run, from the facts only. */
export async function summarize(facts: unknown, use: AgentUse): Promise<string> {
  return short((await ask("SUMMARIZE", `FACTS_JSON ${JSON.stringify(facts)}`, use)).summary, 400);
}

export const showUse = (u: AgentUse) => showAgentUse(u, model);
