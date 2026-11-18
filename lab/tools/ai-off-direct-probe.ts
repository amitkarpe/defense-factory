// Lab 2 (#474): with DF_AI_PROVIDER=openai|anthropic and a key set, how many outbound provider calls does one extract() make?
// fetch is replaced by a counter that answers HTTP 500, so nothing leaves the machine. Prints one JSON line.
import { agentProblem, extract } from "../../bridge/agent.ts";

// DF_PROBE_FETCH=refusal: the provider answers 200 with no text (an OpenAI refusal, content null) but with usage; the billed tokens must still be counted.
let fetches = 0;
const refusal = process.env.DF_PROBE_FETCH === "refusal";
const status = /^\d{3}$/.test(process.env.DF_PROBE_FETCH ?? "") ? Number(process.env.DF_PROBE_FETCH) : 500; // DF_PROBE_FETCH=401 etc.: the provider answers that status
globalThis.fetch = (async () => { fetches += 1; return refusal ? new Response(JSON.stringify({ choices: [{ message: { content: null, refusal: "no" } }], usage: { prompt_tokens: 900, completion_tokens: 30 } })) : new Response("{}", { status }); }) as typeof fetch;
const use = { calls: 0, tokensIn: 0, tokensOut: 0 };
let error = "";
try { await extract("a notice", use); } catch (e) { error = (e as Error).message; }
console.log(JSON.stringify({ fetches, error, problem: await agentProblem(), use }));
