// Safety rule (docs/TESTING.md): no account numbers, resource identifiers or secrets in output. Here: nothing of the kind leaves for an
// outside AI provider, no tool is offered to the model, the key is only in a header, and the daily cap stops the calls (Issue #474).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isNoUsableAnswer } from "./reader.ts";
import { DEFAULT_MODEL, maskOutbound, providerAnswer, providerRequest, takeCall } from "./outbound.ts";

const KEY = "sk-test-0123456789abcdefghijklmnop";
// A notice and a run's facts as they can reach the reader: an account, an ARN, an instance id, a volume, private addresses, a host name, a key.
const SECRET_BITS = ["123456789012", "arn:aws:iam::123456789012:role/ops", "i-0abc1234def567890", "vol-0cfd7cc67a000e0f8", "10.0.3.17", "172.20.1.9", "192.168.4.2", "ip-10-0-3-17", "fd12:3456:789a::7", "fe80::1", "fc00:abcd::2", "fd12:3456:789a:1::", "fe80::%en0", "fe80::1%eth-0", "::1", "fc00::", "2001:db8:85a3:0:0:8a2e:370:7334", "2001:db8::8a2e:370:7334", "db-ABC1DEFGHIJKL2MNOPQRSTUV3W", "cluster-ABCDEFGHIJKLMNOPQRSTUVWXYZ", "cluster-abcd1234efgh", "tenant-k9x2m4p7q1", "fsmt-0123456789abcdef8", "pl-0123456abcabcabc1", "zzz-0123456789abcdef0", "vpce-svc-0123456789abcdef0", "tgw-attach-0123456789abcdef0", "arn:aws-cn:s3:::bucket/key", "arn:aws-us-gov:iam::123456789012:role/x", "ARN:AWS:ec2:ap-southeast-1::vol", "1234-5678-9012", "fs-0123456789abcdef0", "nat-0a1b2c3d4e5f60789", "rtb-0a1b2c3d4e5f60789", "igw-0a1b2c3d4e5f60789", "eipalloc-0a1b2c3d4e5f60789", "vpce-0a1b2c3d4e5f60789", "tgw-0a1b2c3d4e5f60789", KEY];
const NOTICE = `Fix CVE-2024-6387 in openssh on ${SECRET_BITS.join(" and ")}. Account 123456789012 owns it.`;
const leaks = (text: string) => SECRET_BITS.filter((bit) => text.includes(bit));

test("the text that leaves has no account, ARN, instance id, private address or key; the CVE stays", () => {
  assert.deepEqual(leaks(NOTICE).sort(), [...SECRET_BITS].sort()); // positive control: the sample really holds every one of them
  for (const provider of ["anthropic", "openai"] as const) {
    const req = providerRequest(provider, DEFAULT_MODEL[provider], "SYSTEM", `TASK: EXTRACT\n<document>\n${NOTICE}\n</document>`);
    const sent = JSON.stringify(req.body);
    assert.deepEqual(leaks(sent), [], `${provider} request still holds a secret`);
    assert.match(sent, /CVE-2024-6387/);
    assert.equal("tools" in req.body, false, "no tool is offered");
    assert.equal(JSON.stringify(req.headers(KEY)).includes(KEY), true, "the key is in a header");
  }
  assert.deepEqual(leaks(maskOutbound(NOTICE)), []);
  assert.ok(!/en0|eth|-0/.test(maskOutbound("link fe80::%en0 up and fe80::1%eth-0 up"))); // the zone goes with the address
  // Negative control: what only looks a little like an address stays (a clock, a C++ scope, a CVE line, a MAC address).
  const plain = "Fixed in openssl-3.0.8-1.el9 and kernel-5.10.0-1234, kernel-20261118, build-20261118, 2026-11-18 build 2024-6387, pre-release-1.2.3, x-df-console, a well-known-hyphenated-wordlike-thing, python-internationalization, node-internationalization-support, Fixed-Internationalization. At 20:16:48 SGT the std::vector and Class::method for CVE-2024-6387: openssh, MAC aa:bb:cc:dd:ee:ff, at 02:00:00 on Mon.";
  assert.equal(maskOutbound(plain), plain);
});

test("the OpenAI default model is not gpt-5-nano (shut down 11 Dec 2026) and gets a valid effort", () => {
  assert.equal(DEFAULT_MODEL.openai, "gpt-6-luna");
  const eff = (model: string) => (providerRequest("openai", model, "S", "T").body as any).reasoning_effort;
  assert.deepEqual([eff("gpt-6-luna"), eff("gpt-5-mini"), eff("gpt-5-nano-2025-08-07")], ["none", "minimal", "minimal"]);
  // An override that is not known to take an effort gets none sent (gpt-6-astra rejects "none" with a 400; gpt-5.1 and o-models do not list "minimal").
  for (const other of ["gpt-6-astra", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-5.1", "o3", "some-other"]) assert.equal(eff(other), undefined, other);
});

test("the provider's answer is read; a wrong shape or a refusal has no text but keeps its tokens", () => {
  assert.deepEqual(providerAnswer("anthropic", { content: [{ type: "text", text: '{"a":1}' }], usage: { input_tokens: 5, output_tokens: 2 } }), { out: '{"a":1}', tokensIn: 5, tokensOut: 2 });
  assert.deepEqual(providerAnswer("openai", { choices: [{ message: { content: '{"a":1}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }), { out: '{"a":1}', tokensIn: 5, tokensOut: 2 });
  // A refusal (content null) or an answer with no text was billed: the tokens are read, the text is null, and the bridge counts them, then rejects it.
  assert.deepEqual(providerAnswer("openai", { choices: [{ message: { content: null, refusal: "no" } }], usage: { prompt_tokens: 900, completion_tokens: 30 } }), { out: null, tokensIn: 900, tokensOut: 30 });
  assert.deepEqual(providerAnswer("anthropic", { content: [], stop_reason: "refusal", usage: { input_tokens: 800, output_tokens: 20 } }), { out: "", tokensIn: 800, tokensOut: 20 });
  assert.deepEqual(providerAnswer("openai", { choices: [] }), { out: null, tokensIn: 0, tokensOut: 0 });
  assert.deepEqual(providerAnswer("anthropic", {}), { out: null, tokensIn: 0, tokensOut: 0 });
});

test("the daily cap stops the calls and a new day starts again", () => {
  const state = { day: "", n: 0 };
  const noon = Date.UTC(2026, 10, 18, 12);
  assert.deepEqual([1, 2, 3].map(() => takeCall(state, 2, noon)), [true, true, false]);
  assert.equal(takeCall(state, 2, noon + 24 * 3600_000), true);
});

test("only a broken provider is asked again: HTTP 5xx retries; 429, 400 and 401 do not", () => {
  const err = (status: number) => new Error(`The AI reader (openai) failed: HTTP ${status}.`);
  assert.deepEqual([500, 502, 503].map((c) => isNoUsableAnswer(err(c))), [true, true, true]);
  assert.deepEqual([429, 400, 401, 403, 404].map((c) => isNoUsableAnswer(err(c))), [false, false, false, false, false]);
  assert.equal(isNoUsableAnswer(new Error("The AI reader (openai) could not be reached.")), false);
});
