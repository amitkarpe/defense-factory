// The one call to the Harness. Limits are fixed here, per task, not taken from the caller. Three tasks offer no tool; LABSTATUS offers one read tool.
import { BedrockAgentCoreClient, InvokeHarnessCommand } from "@aws-sdk/client-bedrock-agentcore";
import { LIMITS, MEMORY_ACTOR, MEMORY_TASKS, NO_TOOLS, ToolResults, type Passage, type Task } from "./task.ts";

const client = new BedrockAgentCoreClient({});

/** The model of the Harness YAMLs, repeated here because a per-call model replaces the whole model setting. */
const MODEL_ID = "global.amazon.nova-2-lite-v1:0";

export type HarnessReply = { text: string; passages: Passage[]; tools: string[]; usage: { tokensIn: number; tokensOut: number }; blocked: boolean; trace: string };

export async function askHarness(harnessArn: string, task: Task, text: string, session?: string, callerTrace?: string): Promise<HarnessReply> {
  const { allowedTools, maxIterations } = LIMITS[task];
  // Goal 38 M3: every model call runs behind the Guardrail. No Guardrail set up means no call (fail closed), never an unguarded one.
  const guardrailIdentifier = process.env.GUARDRAIL_ARN, guardrailVersion = process.env.GUARDRAIL_VERSION;
  if (!guardrailIdentifier || !guardrailVersion) throw new Error("The reader is not set up (no guardrail).");
  // Goal 38 M4: one trace per decision. The id is made here (W3C trace context), sent with the call and returned, so the Audit line can name it.
  // Goal F M3: a caller may bring the id (32 hex), so the two readings of one explain (the summary and the document search) share one trace.
  const trace = callerTrace ?? crypto.randomUUID().replaceAll("-", "");
  const res = await client.send(new InvokeHarnessCommand({
    traceParent: `00-${trace}-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}-01`,
    harnessArn, runtimeSessionId: session ?? crypto.randomUUID(), ...(MEMORY_TASKS.includes(task) ? { actorId: MEMORY_ACTOR } : {}), maxIterations, maxTokens: 1500, timeoutSeconds: 60, allowedTools,
    model: { bedrockModelConfig: { modelId: MODEL_ID, apiFormat: "converse_stream", additionalParams: { guardrailConfig: { guardrailIdentifier, guardrailVersion, trace: "enabled" } } } },
    messages: [{ role: "user", content: [{ text }] }],
  }));
  let out = "", tokensIn = 0, tokensOut = 0, blocked = false;
  const tools: string[] = [];
  const results = new ToolResults(); // the search results of the tool, joined from the streamed pieces: what a DOCS quote is checked against
  for await (const event of (res.stream ?? []) as AsyncIterable<Record<string, any>>) {
    if (event.runtimeClientError || event.internalServerException || event.validationException) throw new Error("The reader reported an error.");
    // A task with no tool: if the reader ever asks for one, stop, something is set up wrongly. LABSTATUS: the names are kept as evidence.
    const tool = event.contentBlockStart?.start?.toolUse;
    if (tool && allowedTools[0] === NO_TOOLS) throw new Error("The reader tried to use a tool. Stopped.");
    if (tool && typeof tool.name === "string") tools.push(tool.name.slice(0, 80));
    if (event.messageStop?.stopReason === "guardrail_intervened") blocked = true; // a block is a refusal, never a finding
    const started = event.contentBlockStart?.start?.toolResult;
    if (started) { results.start(); results.add(started); }
    const piece0 = event.contentBlockDelta?.delta?.toolResult;
    if (piece0) results.add(piece0);
    const piece = event.contentBlockDelta?.delta?.text;
    if (typeof piece === "string") out += piece;
    const usage = event.metadata?.usage;
    if (usage) { tokensIn += Number(usage.inputTokens ?? 0); tokensOut += Number(usage.outputTokens ?? 0); }
  }
  return { text: out, passages: results.passages(), tools, usage: { tokensIn, tokensOut }, blocked, trace };
}
