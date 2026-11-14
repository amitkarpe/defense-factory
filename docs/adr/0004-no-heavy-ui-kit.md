# 0004. No Ant Design and no heavy kit: Radix and Tailwind

- **Status:** Accepted
- **Date:** 12 Nov 2026 (no Ant Design), 13 Nov 2026, morning ("B + blue theme")
- **Decided by:** **Amit**, in his own words: "no Ant Design" (12 Nov); "B + blue theme" (13 Nov, in chat; the chief of staff recorded it).
- **Sources:** [Issue #207](https://github.com/amitkarpe/defense-factory/issues/207) · [the look is decided](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6840169042) · [R3 comparison](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6834220537)

## Context

Amit's main worry with earlier tries was the GUI. In R2 and R3 (13 Nov 2026) the architect built A and B and Codex Sol built C: **A** and **B** on Tailwind and shadcn/ui, **C** on Ant Design. C had a blue look Amit liked, and a grid fault near every 200th row (Codex Astra: a loader bug, not a kit limit).

## Decision

Keep **B's kit**: shadcn-style parts on Radix and Tailwind, in one folder (`kernel/ui`). Add **C's blue look** as tokens in `theme/tokens.css`. No Ant Design and no other heavy kit. Build a new part in `kernel/ui` only when the first module needs it.

## Consequences

- Small bundle, and the look changes in one token file.
- We own the parts: accessibility and tests are our job (Radix gives the base).
- Dark mode and the blue theme are tokens, not forks of a kit.
