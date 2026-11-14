# 0003. Refine is kept thin

- **Status:** Accepted
- **Date:** 12 Nov 2026 (Refine named), 13 Nov 2026 (kept thin)
- **Decided by:** **Amit** named Refine core in the stack. **Architect** (with Codex review) kept it thin in the Foundation spec; accepted 13 Nov 2026, 07:28 SGT.
- **Sources:** [Issue #207](https://github.com/amitkarpe/defense-factory/issues/207) · [`docs/foundation/M1.md`](../foundation/M1.md) · [pull request #224](https://github.com/amitkarpe/defense-factory/pull/224)

## Context

Refine gives data providers, tables and permission questions. It also has its own UI packages, router and conventions. If the whole app leans on them, a change in Refine is a change everywhere.

## Decision

Use **Refine core only**, headless, behind one folder of data providers (`web/src/kernel/data`). No Refine UI package. Our own parts draw the screen. A module talks to the data layer through the kernel, not to Refine directly.

## Consequences

- The grid, the page shell and the look are ours; Refine can be replaced by changing one folder.
- A little more code for tables than a full Refine kit.
- Modules follow one pattern ([`docs/foundation/MODULE.md`](../foundation/MODULE.md)); `console/contract/rules.test.ts` fails when a module imports more than the pattern allows.
