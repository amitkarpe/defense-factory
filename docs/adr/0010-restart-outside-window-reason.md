# 0010. A restart outside the window: the reason comes with the approval, on a new request

- **Status:** Accepted (Goal 42, FUTURE rows 40 and 66)
- **Date:** 16 Nov 2026
- **Decided by:** chief of staff, 16 Nov 2026 (the architect proposed; condition 4 of Goal 42). No bridge rule changes.
- **Sources:** [`docs/foundation/G42.md`](../foundation/G42.md) · [Issue #356](https://github.com/amitkarpe/defense-factory/issues/356) · Codex P1 on PR #264 · `docs/foundation/M1.md` 4.3 · `bridge/server.ts` `windowGate`

## Context

A fix that restarts servers is refused outside the maintenance window. The bridge lets a **manager** start it anyway, with a written reason, and writes a `window-override` line. Today on the console:

| Step | Who | What happens |
|---|---|---|
| Ask | Ben (ops) | A command is recorded. Any reason he types is **not kept** |
| Approve | Mei (manager, did not ask) | The approval drawer has "Approve outside the window": her own reason goes to the bridge |
| Approve, no reason | Mei | The bridge refuses; the request ends as "Did not start" and is **final** (M1 4.3: a new try is a new command) |
| Try again | Ben, then Mei | A new ask; Mei approves with her reason |

Row 66 asks: should a refused fix stay **open** on the same request, so Mei adds her reason there?

## Decision

**Keep it as it is. A refused request stays final. The reason is written by the approving manager, at the approval of a new request.** Do not reopen a request.

| Option | Who gives the reason | Cost | Verdict |
|---|---|---|---|
| **A. Keep (final refusal, new ask)** | The approving manager, at the approval | One more ask, when the manager approved without a reason | **Chosen** |
| B. Reopen the same request | The same manager, after her own approval was refused | A new state, so one request carries two decisions; "one request, one decision" and the proof's single approver both get fuzzy | No |
| C. The asker adds the reason when asking | The asker | Breaks the rule: the reason must never come from the person who asks (Codex P1, #264) | Never |

To make A cheaper without a rule change, **M4 shows the window words on the approval** (row 63: "Closed now: a fix that restarts a server waits until HH:00"), so a manager picks "Approve outside the window" the first time. No bridge change.

## The test (it exists; M2 adds only the refusal-is-final line)

- `console/server/modules/operations/fixes.test.ts`: an asker's `windowReason` is **not kept**; the bridge gets only the **approving manager's** decision text (`Mei: the patch cannot wait`); the request's public target holds no free text.
- `console/server/modules/operations/fixes.test.ts`: a command that takes no reason **refuses** one (400).
- `console/web/e2e/lab/fleet.spec.ts`: outside the window, the first approval is refused ("Did not start"); Ben asks again; Mei approves with her reason; the Audit shows one `Restart outside the window` line.
- The bridge: only a manager may override (`mayOverride`, with a people list).
- **M2 adds:** an approval of a request that ended as "Did not start" is refused (409), so a refused request can never be approved again.
- `console/server/kernel/commands.test.ts`: after "Did not start", the same manager's approval is refused (409, "This request did not start. Ask again.") and another manager's is 409; a done request still answers the same approval again with its view.

## Consequences

- Rows 40 and 66 close with this decision: row 40's notice fixes are done (PR #270); row 66 becomes "decided: not reopened". No bridge change, no new state.
- Row 63's window words (M4) are the one small change that follows.
- If a manager later needs the same request to continue, a new ADR that says "Supersedes 0010" decides it, with the second-approval test above first.
