# Decisions (ADRs)

One short file for each technology decision: what we chose, why, who decided, and where the proof is. The picture of the result is [`ARCHITECTURE.md`](../../ARCHITECTURE.md). The live work is [`GOALS.md`](../../GOALS.md); it is not a decision record.

| # | Decision | Date | Decided by | Status |
|---|---|---|---|---|
| [0001](0001-intent-and-first-interview.md) | Intent and the first interview: one page, approve once, proof back | 10 Nov 2026 | Amit | Accepted |
| [0002](0002-web-stack.md) | Web stack: React, Vite, TypeScript, Tailwind and Radix; Hono and SQLite | 12 Nov 2026 | Amit | Accepted |
| [0003](0003-refine-kept-thin.md) | Refine core only, kept thin behind one folder | 12 to 13 Nov 2026 | Amit named it; architect kept it thin | Accepted |
| [0004](0004-no-heavy-ui-kit.md) | No Ant Design: Radix and Tailwind, with the blue theme as tokens | 12 to 13 Nov 2026 | Amit | Accepted |
| [0005](0005-option-b-structure.md) | A kernel and modules, one `findings` table, built inside this repository | 13 Nov 2026 | Chief of staff; Codex agreed | Accepted |
| [0006](0006-copilotkit-not-adopted.md) | CopilotKit is not adopted; a watch-only sidebar instead | 12 Nov 2026 | Amit ("later"); architect built it | Accepted |
| [0007](0007-console-never-calls-aws.md) | The console never calls AWS; the bridge is the only door | 10 to 13 Nov 2026 | Amit; architect wrote the rule | Accepted |
| [0008](0008-agentcore-reader.md) | AgentCore runs the AI reader | 12 to 13 Nov 2026 | Amit; chief of staff; Codex advised | Accepted (Goal 38 open) |
| [0009](0009-old-page-retires.md) | The old page `app/` retires after Goal 41 | 14 Nov 2026 | Chief of staff | Accepted, in progress |
| [0010](0010-restart-outside-window-reason.md) | A restart outside the window: the reason comes with the approval, on a new request | 16 Nov 2026 | Architect proposes; chief of staff decides | Proposed |

**Who decided.** *Amit* means his own words (the quote is in the file). *Chief of staff* is the delegated manager ([`POLICY.md`](../../POLICY.md)). *Architect* and *Codex* are the agents that designed and reviewed. Dates are the real dates (SGT).

## Add an ADR

Copy the shape of any file above: **Status, Date, Decided by, Sources**, then **Context, Decision, Consequences**. Keep it to one screen. Number it next. Change a decision with a new ADR that says "Supersedes 000N" and mark the old one "Superseded by 00NN"; do not rewrite history. Add a row here.
