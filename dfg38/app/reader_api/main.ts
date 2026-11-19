// reader_api: the Runtime adapter in front of the Harness "reader" (Goal 38, M1).
// It accepts three task types only, applies fixed limits, calls the Harness with no tools, and returns one validated JSON object.
// It runs no second reasoning loop. The bridge still checks every row again; the scanner decides what is affected.
import { BedrockAgentCoreApp } from "bedrock-agentcore/runtime";
import { z } from "zod";
import { askHarness } from "./harness.ts";
import { MEMORY_TASKS, SESSION_ID, TASKS, TEXT_LIMIT, TRACE_ID, answerOf, checkCitation, envelope } from "./task.ts";

// A caller can send ONLY these fields. Anything else (a model, a tool, a role, a target) is refused.
// "session" is only for NOTE and RECALL. "trace" (32 hex) lets the caller put several readings of one decision under one trace.
const request = z.object({ task: z.enum(TASKS), text: z.string().min(1).max(TEXT_LIMIT), session: z.string().regex(SESSION_ID).optional(), trace: z.string().regex(TRACE_ID).optional() }).strict()
  .refine((r) => !r.session || MEMORY_TASKS.includes(r.task), { message: "session is only for NOTE and RECALL" });

const app = new BedrockAgentCoreApp({
  invocationHandler: {
    requestSchema: request,
    async process(payload) {
      try {
        const harnessArn = MEMORY_TASKS.includes(payload.task) ? process.env.ADVISOR_ARN : process.env.HARNESS_ARN;
        if (!harnessArn) throw new Error("The reader is not set up (no harness ARN).");
        const { text, passages, usage, tools, blocked, trace } = await askHarness(harnessArn, payload.task, envelope(payload.task, payload.text), payload.session, payload.trace);
        if (blocked) return JSON.stringify({ blocked: true, reason: "guardrail", usage, trace }); // no answer object: the caller treats it as a refusal
        const parsed = answerOf(text);
        const answer = payload.task === "DOCS" ? { answer: checkCitation(parsed.answer, passages) } : parsed;
        return JSON.stringify({ ...answer, usage, trace, ...(tools.length ? { tools } : {}) }); // a string: the reply is then plain JSON text whatever the content type
      } catch (e) { // log here: an error thrown after the stream has started only shows as "Cannot write headers" and hides the cause
        console.error("reader_api failed:", (e as Error).name, (e as Error).message);
        throw e;
      }
    },
  },
});

app.run({ port: parseInt(process.env.PORT ?? "8080") });
