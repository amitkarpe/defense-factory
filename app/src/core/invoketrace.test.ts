// The trace id of the Runtime call's own response (#467 M2): W3C and X-Ray forms give the same 32 hex; anything else gives none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTrace, traceOfInvoke } from "./agentcost.ts";
import { runtimePayload, type AgentUse } from "../../../bridge/agent.ts";

const HEX = "0123456789abcdef0123456789abcdef";

test("a W3C traceparent gives its trace id", () => {
  assert.equal(traceOfInvoke(`00-${HEX}-0123456789abcdef-01`), HEX);
  assert.equal(traceOfInvoke(`00-${HEX.toUpperCase()}-0123456789ABCDEF-01`), HEX);
});

test("an X-Ray Root id gives the same 32 hex that the Audit link turns back into 1-<8>-<24>", () => {
  const id = traceOfInvoke(undefined, "Root=1-01234567-89abcdef0123456789abcdef;Parent=53995c3f42cd8ad8;Sampled=1");
  assert.equal(id, HEX);
  assert.match(splitTrace(`AI agent. Trace ${id}`).url ?? "", /#xray:traces\/1-01234567-89abcdef0123456789abcdef$/);
  assert.equal(traceOfInvoke(undefined, HEX), HEX);
});

test("the W3C id wins over the X-Ray one; nothing usable, an all-zero id or the wrong shape gives none", () => {
  assert.equal(traceOfInvoke(`00-${HEX}-0123456789abcdef-01`, "Root=1-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbb"), HEX);
  for (const bad of [undefined, null, 5, "", "nope", `00-${"0".repeat(32)}-0123456789abcdef-01`, "Root=1-xyz", `01-${HEX}-0123456789abcdef-01`])
    assert.equal(traceOfInvoke(bad, bad), "", String(bad));
});

test("the second reading of one decision brings the first reading's trace, so both sit under one trace; the first brings none", () => {
  const use: AgentUse = { calls: 0, tokensIn: 0, tokensOut: 0 };
  assert.deepEqual(JSON.parse(runtimePayload("SUMMARIZE", "x", use)), { task: "SUMMARIZE", text: "x" });
  use.trace = HEX; use.traceFrom = "reader";
  assert.deepEqual(JSON.parse(runtimePayload("DOCS", "q", use)), { task: "DOCS", text: "q", trace: HEX });
  // An id that came from the invoke response (not the reader) is never sent back, nor is anything that is not 32 hex.
  assert.deepEqual(JSON.parse(runtimePayload("DOCS", "q", { ...use, traceFrom: "invoke" })), { task: "DOCS", text: "q" });
  assert.deepEqual(JSON.parse(runtimePayload("DOCS", "q", { ...use, trace: "nothex" })), { task: "DOCS", text: "q" });
});
