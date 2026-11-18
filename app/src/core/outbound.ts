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
export const DEFAULT_MODEL = { anthropic: "claude-haiku-5-5", openai: "gpt-5-nano" } as const;
/** The most the model may write for one answer. The answers are short JSON. */
export const MAX_TOKENS = 1500;
export const DEFAULT_DAILY_CALLS = 200;

const PRIVATE_ADDRESS = /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b|\bip-\d{1,3}-\d{1,3}-\d{1,3}-\d{1,3}\b/g;

/** The text with account numbers, ARNs, resource identifiers (i-, ami-, snap-, vol- …), private addresses and key shapes replaced. Public CVE numbers stay. */
export const maskOutbound = (text: string): string => scrub(text).replace(PRIVATE_ADDRESS, "(address)");

export interface ProviderRequest { url: string; headers: (key: string) => Record<string, string>; body: Record<string, unknown> }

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
      ...(/^(gpt-5|o\d)/.test(model) ? { reasoning_effort: "minimal" } : {}), // a reasoning model would spend the limit on thinking
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    },
  };
}

/** The text and the token counts of a provider's answer. Throws "no usable answer" when the shape is not the expected one. */
export function providerAnswer(provider: "anthropic" | "openai", json: any): { out: string; tokensIn: number; tokensOut: number } {
  const bad = () => new Error("The AI reader gave no usable answer.");
  if (provider === "anthropic") {
    if (!Array.isArray(json?.content)) throw bad();
    const out = json.content.map((b: any) => (b?.type === "text" && typeof b.text === "string" ? b.text : "")).join("");
    return { out, tokensIn: Number(json.usage?.input_tokens ?? 0), tokensOut: Number(json.usage?.output_tokens ?? 0) };
  }
  const out = json?.choices?.[0]?.message?.content;
  if (typeof out !== "string") throw bad();
  return { out, tokensIn: Number(json.usage?.prompt_tokens ?? 0), tokensOut: Number(json.usage?.completion_tokens ?? 0) };
}

/** The daily cap: counts a call and says whether it may go. The day is UTC. A new day starts at zero. */
export function takeCall(state: { day: string; n: number }, limit: number, now: number): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) { state.day = day; state.n = 0; }
  if (state.n >= limit) return false;
  state.n += 1;
  return true;
}
