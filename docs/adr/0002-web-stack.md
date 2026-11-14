# 0002. Web stack: React, Vite, TypeScript, Tailwind and Radix; Hono and SQLite

- **Status:** Accepted
- **Date:** 12 Nov 2026 (named), 13 Nov 2026 (confirmed)
- **Decided by:** **Amit**, in his own words, in four interview rounds on 12 Nov 2026, 23:0x–23:25 SGT: "develop these mock plus live... document the goal and start the work." The chief of staff recorded it. The architect confirmed it in Goal 40.
- **Sources:** [Issue #207](https://github.com/amitkarpe/defense-factory/issues/207) (Goal 39, "Stack (decided)") · [Issue #214](https://github.com/amitkarpe/defense-factory/issues/214) (Goal 40) · [`docs/foundation/M1.md`](../foundation/M1.md)

## Context

The first page (`app/`) was one big React file with a small server. It worked, but a second page, many tables and a sign-in needed a base that agents can copy. Amit wanted a modern stack that agents know well, proven first on one new tab with a big fake estate.

## Decision

| Layer | Choice |
|---|---|
| Page | React + Vite + TypeScript |
| Look | Tailwind and Radix parts, with our own tokens |
| Tables and forms | Refine core, headless ([ADR 0003](0003-refine-kept-thin.md)) |
| Server | Hono on Node |
| Store | SQLite through `node:sqlite` (built into Node; no extra package) |
| Dev and test | Vite; Node's test runner; Playwright for browser tests |

All free tools. Everything binds to 127.0.0.1.

## Consequences

- Agents (Claude and Codex) know this stack from memory, so routine features are fast.
- Node 24 or newer is needed; the server checks at start that `node:sqlite` has what it needs.
- The look can change in one token file and one folder of parts ([ADR 0004](0004-no-heavy-ui-kit.md)).
