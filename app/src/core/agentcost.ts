// What the AI agent costs, in dollars (Goal 14). Pure logic: tokens times the list price of the model.
// An estimate, not a bill. A model that is not in the table shows tokens only; the page never guesses a price.

/** USD per 1,000 tokens. Amazon Nova 2 Lite, global inference profile, billed in ap-southeast-1, from the AWS Price List API (read 11 Nov 2026). */
export const AGENT_PRICE: Record<string, { in: number; out: number; name: string }> = {
  "global.amazon.nova-2-lite-v1:0": { in: 0.00041, out: 0.00339, name: "Nova 2 Lite" },
  // The direct providers (Issue #474), USD per million tokens in / out. Haiku 5.5 (prompts up to 100,000 tokens) 0.10 / 0.50: the table of
  // platform.claude.com/docs/en/about-claude/pricing, read 18 Nov 2026. gpt-6-luna 0.10 / 0.50: developers.openai.com/api/docs/pricing, read
  // 18 Nov 2026 through a page-fetch summary, not checked against a bill. List prices, an estimate.
  "claude-haiku-5-5": { in: 0.0001, out: 0.0005, name: "Claude Haiku 5.5" },
  "gpt-6-luna": { in: 0.0001, out: 0.0005, name: "GPT-6 luna" },
};
/** The model that lab/agent.sh creates when DF_AGENT_MODEL is not set. */
export const DEFAULT_AGENT_MODEL = "global.amazon.nova-2-lite-v1:0";

export interface AgentUseFacts { calls: number; tokensIn: number; tokensOut: number }

/** The cost in USD, or null when the price of this model is not known. */
export function agentDollars(model: string, tokensIn: number, tokensOut: number): number | null {
  const p = AGENT_PRICE[model];
  return p ? (tokensIn / 1000) * p.in + (tokensOut / 1000) * p.out : null;
}

/** "USD 0.0038", or "under USD 0.0001" for a very small sum. */
export function showDollars(usd: number): string {
  return usd < 0.0001 ? "under USD 0.0001" : `USD ${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
}

/** The one line for the page and the log: calls, tokens, and the dollars when the price is known. */
export function showAgentUse(u: AgentUseFacts, model: string = DEFAULT_AGENT_MODEL): string {
  const usd = agentDollars(model, u.tokensIn, u.tokensOut);
  return `AI agent: ${u.calls} call${u.calls === 1 ? "" : "s"}, ${u.tokensIn.toLocaleString("en-US")} tokens in, ${u.tokensOut.toLocaleString("en-US")} out`
    + (usd === null ? "" : `, about ${showDollars(usd)} (${AGENT_PRICE[model].name} list price)`);
}

/** Goal 38 M4: an Audit line from the AgentCore reader ends with ". Trace <32 hex>". This splits it and builds the X-Ray page of that trace in the lab region (the trace id has no account in it). */
export function splitTrace(agent: string): { text: string; id?: string; url?: string } {
  const m = /\. Trace ([0-9a-f]{32})$/.exec(agent);
  if (!m) return { text: agent };
  const id = m[1];
  return { text: agent.slice(0, m.index), id, url: `https://ap-southeast-1.console.aws.amazon.com/cloudwatch/home?region=ap-southeast-1#xray:traces/1-${id.slice(0, 8)}-${id.slice(8)}` };
}

/**
 * The trace id that the Runtime call itself answers with (Goal F, #467 M2), as 32 hex. This is the id of the INVOKE response, not the
 * reader's own trace of its Harness call (`trace` in the reader's reply, Goal 38 M4): the bridge uses it only when the reader sent none.
 * It takes the W3C `traceparent` (00-<32 hex>-<16 hex>-<2 hex>) or the X-Ray `Root=1-<8 hex>-<24 hex>` form, or 32 hex as it is.
 * Anything else, and an all-zero id, gives "" (no trace is better than a wrong one).
 */
export function traceOfInvoke(traceParent?: unknown, traceId?: unknown): string {
  const ok = (hex: string) => (/^[0-9a-f]{32}$/.test(hex) && !/^0+$/.test(hex) ? hex : "");
  if (typeof traceParent === "string") {
    const m = /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(traceParent.trim().toLowerCase());
    if (m && ok(m[1])) return m[1];
  }
  if (typeof traceId === "string") {
    const t = traceId.trim().toLowerCase();
    const root = /(?:^|;)root=1-([0-9a-f]{8})-([0-9a-f]{24})(?:;|$)/.exec(t);
    if (root) return ok(root[1] + root[2]);
    return ok(t);
  }
  return "";
}
