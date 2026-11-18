// Lab 2 (#474): with DF_AI_PROVIDER=openai|anthropic and a key set, how many outbound provider calls does one extract() make?
// fetch is replaced by a counter that answers HTTP 500, so nothing leaves the machine. Prints one JSON line.
import { agentProblem, extract } from "../../bridge/agent.ts";

let fetches = 0;
globalThis.fetch = (async () => { fetches += 1; return new Response("{}", { status: 500 }); }) as typeof fetch;
let error = "";
try { await extract("a notice", { calls: 0, tokensIn: 0, tokensOut: 0 }); } catch (e) { error = (e as Error).message; }
console.log(JSON.stringify({ fetches, error, problem: await agentProblem() }));
