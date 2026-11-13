import assert from "node:assert/strict";
import { test } from "node:test";
import { agentDollars, showAgentUse, showDollars, splitTrace } from "./agentcost.ts";

const NOVA = "global.amazon.nova-2-lite-v1:0";

test("dollars are tokens times the list price per 1,000 tokens", () => {
  // 10,000 in at 0.00041 plus 2,000 out at 0.00339 = 0.0041 + 0.00678
  assert.ok(Math.abs(agentDollars(NOVA, 10_000, 2_000)! - 0.01088) < 1e-9);
  assert.equal(agentDollars(NOVA, 0, 0), 0);
});

test("a model with no price shows no dollars and no guess", () => {
  assert.equal(agentDollars("some.other-model", 1000, 1000), null);
  const line = showAgentUse({ calls: 1, tokensIn: 900, tokensOut: 120 }, "some.other-model");
  assert.equal(line, "AI agent: 1 call, 900 tokens in, 120 out");
});

test("the line names the call count, the tokens and the dollars", () => {
  const line = showAgentUse({ calls: 3, tokensIn: 4210, tokensOut: 600 }, NOVA);
  assert.match(line, /^AI agent: 3 calls, 4,210 tokens in, 600 out, about USD 0\.0038 \(Nova 2 Lite list price\)$/);
});

test("very small and larger sums are shown in plain form", () => {
  assert.equal(showDollars(0.00002), "under USD 0.0001");
  assert.equal(showDollars(0.0038), "USD 0.0038");
  assert.equal(showDollars(0.5), "USD 0.50");
});

test("an Audit line may end with a trace id; only a plain 32-character id becomes an X-Ray link", () => {
  const id = "6af5d822794265d2630187bf59875ec3";
  const line = showAgentUse({ calls: 1, tokensIn: 900, tokensOut: 120 }, NOVA);
  assert.deepEqual(splitTrace(`${line}. Trace ${id}`), { text: line, id, url: "https://ap-southeast-1.console.aws.amazon.com/cloudwatch/home?region=ap-southeast-1#xray:traces/1-6af5d822-794265d2630187bf59875ec3" });
  assert.deepEqual(splitTrace(line), { text: line });
  assert.deepEqual(splitTrace(`${line}. Trace 6af5d8"><script>`), { text: `${line}. Trace 6af5d8"><script>` });
});
