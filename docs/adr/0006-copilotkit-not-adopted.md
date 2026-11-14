# 0006. CopilotKit is not adopted

- **Status:** Accepted (revisit when Amit wants to talk to the agent)
- **Date:** 12 Nov 2026
- **Decided by:** **Amit** said CopilotKit comes "later" (12 Nov 2026). The **architect** built the small version in Goal 14. The chief of staff recorded the rest.
- **Sources:** [`docs/FUTURE.md`](../FUTURE.md) row 16 · [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) (Goal 14) · commits `8c0238d`, `72b12e4` ([pull request #93](https://github.com/amitkarpe/defense-factory/pull/93)) · [Issue #207](https://github.com/amitkarpe/defense-factory/issues/207)

## Context

Amit asked for a live view of the AI agent's steps. CopilotKit (with the AG-UI protocol) is a chat and tools layer with its own runtime.

## Decision

Do **not** adopt CopilotKit. Goal 14 built a **watch-only sidebar** ("Agent steps") with no library: AG-UI-shaped events on one local route (`/api/agent/events`, 127.0.0.1). No chat box and no tool. The event shape stays AG-UI-compatible.

## Consequences

- No big dependency and no second runtime for a chat the product does not need.
- If Amit wants to talk to the agent, CopilotKit or a thin chat is the next step; the events are already in its shape.
- The console does not show the sidebar yet; it is not in Goal 40's scope.
