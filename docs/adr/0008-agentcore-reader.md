# 0008. AgentCore for the AI reader

- **Status:** Accepted for the reader; the wider AgentCore goal is still open
- **Date:** 12 Nov 2026 (Goal 38); 13 Nov 2026 (the console's use)
- **Decided by:** **Amit**, in his own words (12 Nov 2026): "We should prove that we are using AgentCore as backend for all agentic AI work." The **chief of staff** wrote Goal 38. **Codex Astra** recommended the narrow console path (13 Nov 2026, 10:45 SGT).
- **Sources:** [Issue #183](https://github.com/amitkarpe/defense-factory/issues/183) · PRs [#196](https://github.com/amitkarpe/defense-factory/pull/196), [#199](https://github.com/amitkarpe/defense-factory/pull/199), [#202](https://github.com/amitkarpe/defense-factory/pull/202), [#204](https://github.com/amitkarpe/defense-factory/pull/204), [#205](https://github.com/amitkarpe/defense-factory/pull/205) · [`dfg38/README.md`](../../dfg38/README.md) · [Astra's recommendation](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6842258904)

## Context

Before Goal 38 the reader was one hand-made harness with no tools and no memory. Amit wanted AgentCore to be the real backend, with its parts shown working.

## Decision

Use Amazon Bedrock AgentCore, deployed from code in `dfg38/` (agentcore-cli 1.0.2), in the lab:

| Part | What |
|---|---|
| Runtime and Harness | The reader (`reader_api`, `reader`) |
| Gateway, Cedar policy, a Lambda | Two read-only tools: lab status (task `LABSTATUS`) and knowledge-base search (task `DOCS`); default deny |
| Memory | `advisor` harness memory |
| Managed knowledge base | Over `kb/corpus` |
| Guardrail | Fails closed |
| Trace | One per decision |

All five milestones were proven live in the lab (12 Nov 2026). The **product** path uses only the reader Runtime tasks **EXTRACT, COMPARE and SUMMARIZE** (`bridge/agent.ts`), with a fallback to the old harness. The bridge calls it; the console does not. Memory, the knowledge base and the two Gateway tools are proven but not yet called by the product: the bridge sends no tools.

## Consequences

- The reader is read-only by design: policy is default deny, and the guardrail fails closed.
- Cost and region limits stay in the lab (profile `lab`). Cross-region model routing means Singapore is not a Singapore-only processing guarantee (Astra).
- The console does not show the trace link yet (the old page did); next uses are ranked in Astra's comment.
- Goal 38 stays open until the product uses the other parts or says plainly it should not.
