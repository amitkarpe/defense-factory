// The trace id of the Runtime call's own response (#467 M2): W3C and X-Ray forms give the same 32 hex; anything else gives none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTrace, traceOfInvoke } from "./agentcost.ts";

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
