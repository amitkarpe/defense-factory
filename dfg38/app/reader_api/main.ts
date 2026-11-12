// reader_api: the Runtime adapter in front of the Harness "reader" (Goal 38, M1).
// It accepts three task types only, applies fixed limits, calls the Harness with no tools, and returns one validated JSON object.
// It runs no second reasoning loop. The bridge still checks every row again; the scanner decides what is affected.
import { BedrockAgentCoreApp } from "bedrock-agentcore/runtime";
import { z } from "zod";
import { askHarness } from "./harness.ts";
import { TASKS, TEXT_LIMIT, answerOf, envelope } from "./task.ts";

// A caller can send ONLY these two fields. Anything else (a model, a tool, a role, a target) is refused.
const request = z.object({ task: z.enum(TASKS), text: z.string().min(1).max(TEXT_LIMIT) }).strict();

const app = new BedrockAgentCoreApp({
  invocationHandler: {
    requestSchema: request,
    async process(payload) {
      const harnessArn = process.env.HARNESS_ARN;
      if (!harnessArn) throw new Error("The reader is not set up (no HARNESS_ARN).");
      let reply: Awaited<ReturnType<typeof askHarness>>;
      try { reply = await askHarness(harnessArn, envelope(payload.task, payload.text)); } catch (e) { console.error("harness call failed:", (e as Error).name, (e as Error).message); throw e; }
      const { text, usage } = reply;
      return JSON.stringify({ ...answerOf(text), usage }); // a string: the reply is then plain JSON text whatever the content type
    },
  },
});

app.run({ port: parseInt(process.env.PORT ?? "8080") });
