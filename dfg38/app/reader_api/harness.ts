// The one call to the Harness. Limits are fixed here, not taken from the caller. No tool is offered (the name below matches no tool).
import { BedrockAgentCoreClient, InvokeHarnessCommand } from "@aws-sdk/client-bedrock-agentcore";

const NO_TOOLS = "no_tools_allowed";
const client = new BedrockAgentCoreClient({});

export async function askHarness(harnessArn: string, text: string): Promise<{ text: string; usage: { tokensIn: number; tokensOut: number } }> {
  const res = await client.send(new InvokeHarnessCommand({
    harnessArn, runtimeSessionId: crypto.randomUUID(), maxIterations: 1, maxTokens: 1500, timeoutSeconds: 60, allowedTools: [NO_TOOLS],
    messages: [{ role: "user", content: [{ text }] }],
  }));
  let out = "", tokensIn = 0, tokensOut = 0;
  for await (const event of (res.stream ?? []) as AsyncIterable<Record<string, any>>) {
    if (event.runtimeClientError || event.internalServerException || event.validationException) throw new Error("The reader reported an error.");
    // The reader has no tools. If it ever asks for one, stop: something is set up wrongly.
    if (event.contentBlockStart?.start?.toolUse ?? event.contentBlockDelta?.delta?.toolUse) throw new Error("The reader tried to use a tool. Stopped.");
    const piece = event.contentBlockDelta?.delta?.text;
    if (typeof piece === "string") out += piece;
    const usage = event.metadata?.usage;
    if (usage) { tokensIn += Number(usage.inputTokens ?? 0); tokensOut += Number(usage.outputTokens ?? 0); }
  }
  return { text: out, usage: { tokensIn, tokensOut } };
}
