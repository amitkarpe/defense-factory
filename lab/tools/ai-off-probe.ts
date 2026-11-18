// Lab 2 (#475): what the bridge's AI path does in this lab, with no real AWS. Used by lab/tools/test-lab2.sh with a fake `aws` (DF_AWS_COMMAND).
// Prints one JSON line: whether the lab says AI off, what agentProblem() says, and what one Bedrock/AgentCore call through aws() does.
import { agentProblem } from "../../bridge/agent.ts";
import { AI_OFF, aws } from "../../bridge/aws.ts";

let gate = "passed";
try { await aws(["bedrock-agentcore-control", "list-harnesses"]); } catch (e) { gate = (e as Error).message; }
console.log(JSON.stringify({ aiOff: AI_OFF, problem: await agentProblem(), gate }));
