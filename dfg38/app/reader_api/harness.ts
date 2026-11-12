// The one call to the Harness. Limits are fixed here, per task, not taken from the caller. Three tasks offer no tool; LABSTATUS offers one read tool.
import { BedrockAgentCoreClient, InvokeHarnessCommand } from "@aws-sdk/client-bedrock-agentcore";
import { LIMITS, NO_TOOLS, type Task } from "./task.ts";

const client = new BedrockAgentCoreClient({});

export async function askHarness(harnessArn: string, task: Task, text: string): Promise<{ text: string; tools: string[]; usage: { tokensIn: number; tokensOut: number } }> {
  const { allowedTools, maxIterations } = LIMITS[task];
  const res = await client.send(new InvokeHarnessCommand({
    harnessArn, runtimeSessionId: crypto.randomUUID(), maxIterations, maxTokens: 1500, timeoutSeconds: 60, allowedTools,
    messages: [{ role: "user", content: [{ text }] }],
  }));
  let out = "", tokensIn = 0, tokensOut = 0;
  const tools: string[] = [];
  for await (const event of (res.stream ?? []) as AsyncIterable<Record<string, any>>) {
    if (event.runtimeClientError || event.internalServerException || event.validationException) throw new Error("The reader reported an error.");
    // A task with no tool: if the reader ever asks for one, stop, something is set up wrongly. LABSTATUS: the names are kept as evidence.
    const tool = event.contentBlockStart?.start?.toolUse;
    if (tool && allowedTools[0] === NO_TOOLS) throw new Error("The reader tried to use a tool. Stopped.");
    if (tool && typeof tool.name === "string") tools.push(tool.name.slice(0, 80));
    const piece = event.contentBlockDelta?.delta?.text;
    if (typeof piece === "string") out += piece;
    const usage = event.metadata?.usage;
    if (usage) { tokensIn += Number(usage.inputTokens ?? 0); tokensOut += Number(usage.outputTokens ?? 0); }
  }
  return { text: out, tools, usage: { tokensIn, tokensOut } };
}
