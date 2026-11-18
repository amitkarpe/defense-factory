// A direct AI provider for the reader (Issue #474), beside AgentCore. Pure logic: what is sent, what is read back, and the daily cap.
// The bridge (bridge/agent.ts) does the fetch. No tools are sent: the model can only answer in text, and nothing it writes is run.
// Before any text leaves for an outside API, every account number, resource identifier, ARN and private address is replaced.

import { scrub } from "./reader.ts";

export type Provider = "agentcore" | "anthropic" | "openai";

/** The provider from DF_AI_PROVIDER. Unset is agentcore; any other word is null (the bridge then says so). */
export function providerOf(value: string | undefined): Provider | null {
  const v = (value ?? "").trim().toLowerCase();
  return v === "" || v === "agentcore" ? "agentcore" : v === "anthropic" || v === "openai" ? v : null;
}

/** The name of the environment variable that holds each provider's key. Only the name is ever shown. */
export const KEY_NAME = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" } as const;
/** The small model of each provider (DF_AI_MODEL replaces it). List prices are in agentcost.ts. */
// OpenAI's deprecations page (read 18 Nov 2026) lists gpt-5-nano for shutdown on 11 Dec 2026 and names gpt-6-luna as its replacement.
export const DEFAULT_MODEL = { anthropic: "claude-haiku-5-5", openai: "gpt-6-luna" } as const;
/** The most the model may write for one answer. The answers are short JSON. */
export const MAX_TOKENS = 1500;
export const DEFAULT_DAILY_CALLS = 200;

const PRIVATE_ADDRESS = /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b|\bip-\d{1,3}-\d{1,3}-\d{1,3}-\d{1,3}\b/g;

/**
 * Every IPv6 address, public or private (one simple rule: no list of ranges to get wrong). An address has either a "::" (any hex around it,
 * so fd12:3456:789a:1:: , fe80::%en0 , ::1 , fc00:: ) or all 8 groups (or 6 groups and an IPv4 tail); a zone (%en0, %eth-0: any run up to a space or a colon) goes with it.
 * A clock (20:16:48), "std::vector" and "CVE-2024-6387: x" are not addresses and stay.
 */
const IPV6 = /(?<![\w:.])(?:[0-9a-f:]*::[0-9a-f:]*(?:\d{1,3}(?:\.\d{1,3}){3})?|(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){6}\d{1,3}(?:\.\d{1,3}){3})(?:%[^\s:]+)?(?![\w:])/gi;
/**
 * BEST EFFORT, NOT A GUARANTEE. The mask removes the shapes it knows; an id shape that no rule here knows goes through. What it covers: account numbers, ARNs (any partition),
 * keys and tokens (scrub), private IPv4, every IPv6 address, and resource ids by two tiers: (a) letters (words joined by "-"), then one letters-and-digits token of 8 to 32
 * characters with at least one digit and at least one letter (an all-digit tail such as kernel-20261118 or build-20261118 is a date or build number and stays) (fsmt-…, pl-…, vpce-svc-…, an RDS id db-ABC1…, a kind that does not exist yet); (b) the same letters, then 20 or more UPPER-CASE letters and no digit
 * (cluster-ABCDEFGHIJKLMNOPQRSTUVWXYZ; a lower-case name such as python-internationalization stays). The kind stays, the tail goes. CVE ids, dates and versions have no such tail.
 * The real protections are elsewhere: the direct provider is off unless a person sets DF_AI_PROVIDER and a key, agentcore is the default, lab 2 never calls out, the daily cap holds.
 */
const RESOURCE_ID = /\b([a-z]{1,12}(?:-[a-z]{1,12})*)-(?=[0-9a-z]*\d)(?=[0-9a-z]*[a-z])[0-9a-z]{8,32}\b/gi;
/** Tier (b), case-sensitive on purpose: AWS ids with no digit are upper case; a lower-case package name (python-internationalization) must stay. */
const RESOURCE_ID_UPPER = /\b([A-Za-z]{1,12}(?:-[A-Za-z]{1,12})*)-[A-Z]{20,}\b/g;
/** What scrub() leaves of an ARN or an account number: an ARN of any partition and case (arn:aws-cn:, arn:aws-us-gov:, ARN:AWS:), an account written 1234-5678-9012. */
const ARN = /\barn:[a-z0-9-]+:[^\s"'\\]*/gi;
const DASHED_ACCOUNT = /(?<![\d-])\d{4}-\d{4}-\d{4}(?![\d-])/g;

/** The text with the shapes this file knows replaced (best effort, not a guarantee; see RESOURCE_ID): account numbers, ARNs, resource ids, private IPv4 addresses, every IPv6 address and key shapes. Public CVE numbers stay. */
export const maskOutbound = (text: string): string => scrub(text).replace(ARN, "(resource)").replace(DASHED_ACCOUNT, "(account)").replace(RESOURCE_ID, "($1)").replace(RESOURCE_ID_UPPER, "($1)").replace(PRIVATE_ADDRESS, "(address)").replace(IPV6, "(address)");

export interface ProviderRequest { url: string; headers: (key: string) => Record<string, string>; body: Record<string, unknown> }

/**
 * Effort is sent only for a model known to take it, else nothing (the model's own default: it works, it only thinks more inside the 1,500-token limit).
 * Read 18 Nov 2026: developers.openai.com/api/docs/models/gpt-6-luna lists none, low, medium (default), high, xhigh, max, and not "minimal";
 * the reasoning guide says gpt-6-astra rejects "none" (HTTP 400), so a family match like /^gpt-6/ would break a DF_AI_MODEL override.
 * The gpt-5 line (gpt-5, -mini, -nano, with a dated snapshot) takes "minimal"; later gpt-5.x do not, so they are not matched.
 */
const reasoningFor = (model: string): Record<string, string> =>
  model === "gpt-6-luna" ? { reasoning_effort: "none" } : /^gpt-5(-mini|-nano)?(-\d{4}-\d{2}-\d{2})?$/.test(model) ? { reasoning_effort: "minimal" } : {};

/** The request for one question. `text` is the wrapped document (TASK line and <document>); it is masked here, once, so no caller can forget. */
export function providerRequest(provider: "anthropic" | "openai", model: string, system: string, text: string): ProviderRequest {
  const user = maskOutbound(text);
  if (provider === "anthropic")
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: (key) => ({ "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }),
      body: { model, max_tokens: MAX_TOKENS, system, messages: [{ role: "user", content: user }] },
    };
  return {
    url: "https://api.openai.com/v1/chat/completions",
    headers: (key) => ({ "content-type": "application/json", authorization: `Bearer ${key}` }),
    body: {
      model,
      max_completion_tokens: MAX_TOKENS,
      ...reasoningFor(model), // a reasoning model would spend the limit on thinking
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    },
  };
}

/** The token counts first, then the text. `out` is null when the answer has no usable text (a refusal, a cut answer, another shape): the call was still billed, so the caller adds the tokens and then rejects it. */
export function providerAnswer(provider: "anthropic" | "openai", json: any): { out: string | null; tokensIn: number; tokensOut: number } {
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  if (provider === "anthropic") {
    const out = Array.isArray(json?.content) ? json.content.map((b: any) => (b?.type === "text" && typeof b.text === "string" ? b.text : "")).join("") : null;
    return { out, tokensIn: n(json?.usage?.input_tokens), tokensOut: n(json?.usage?.output_tokens) };
  }
  const out = json?.choices?.[0]?.message?.content;
  return { out: typeof out === "string" ? out : null, tokensIn: n(json?.usage?.prompt_tokens), tokensOut: n(json?.usage?.completion_tokens) };
}

/** The daily cap: counts a call and says whether it may go. The day is UTC. A new day starts at zero. */
export function takeCall(state: { day: string; n: number }, limit: number, now: number): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) { state.day = day; state.n = 0; }
  if (state.n >= limit) return false;
  state.n += 1;
  return true;
}
