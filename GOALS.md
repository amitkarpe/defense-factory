# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Goal

**Goal 3: a loop you can trust on a busy day.** [Issue #14](https://github.com/amitkarpe/defense-factory/issues/14). Approved by the manager under Amit's delegation, 10 Nov 2026; Amit confirmed the delegation in the worker session the same day (`POLICY.md`, "Manager delegation").

| | |
|---|---|
| **GOAL** | The Phase 1 EC2 loop runs fast, fails safely, remembers what it handled, and takes a real vendor notice as input |
| **REAL BLOCKER** | None |
| **MINIMUM USEFUL ACTION** | Milestone 2: measure the time from fix to scanner agreement, then shorten it |
| **STOP CONDITION** | One `lab/e2e.sh` run on fresh lab servers covers milestones 2 to 5; evidence is in Issue #14; the servers are deleted and the deletion is proved |

## Plan

| # | Milestone | State |
|---|---|---|
| 1 | Close Goal 2 | done (evidence in [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8)) |
| 2 | Faster agreement: the scanner confirms a fix soon, with the measured time | active |
| 3 | Safe failure: partial state shown, roll-back offered, restarts one server at a time | next |
| 4 | Memory: an advisory already handled is shown as handled, with its proof | next |
| 5 | Real-world intake: a vendor notice as free text or PDF | next |

## Roadmap: the next ten goals

Amit, 10 Nov 2026: ten more goals, phase by phase. Each is one Issue with five milestones. For each goal the worker does the research and discovery, writes the plan in the Issue, and **the manager approves the plan before the build starts**. Each plan names its lab scope, its cost estimate and the stop gates it touches. The phases are from `INTENT.md`; the items are from `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

| Goal | Issue | Phase | What | State |
|---|---|---|---|---|
| 1 | closed | 1 | The page on sample data; lab servers from code | done |
| 2 | [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8) | 1 | A real fix on a real lab server, from the calm page | done (Amit's own try is open) |
| 3 | [Issue #14](https://github.com/amitkarpe/defense-factory/issues/14) | 1 | A loop you can trust on a busy day | active |
| 4 | [Issue #19](https://github.com/amitkarpe/defense-factory/issues/19) | 2 | Every notice gets an answer: fix, hosted (no action), not ours, or needs a person | next: full draft plan, waits for the manager |
| 5 | [Issue #20](https://github.com/amitkarpe/defense-factory/issues/20) | 2 | A memory the team can trust: the same notice in other words; search; export | next: full draft plan, waits for the manager |
| 6 | [Issue #21](https://github.com/amitkarpe/defense-factory/issues/21) | 3 | Routine patching every week, from the Operations tab | next: full draft plan, waits for the manager |
| 7 | [Issue #22](https://github.com/amitkarpe/defense-factory/issues/22) | 3 | A fresh server image every month | next: outline |
| 8 | [Issue #23](https://github.com/amitkarpe/defense-factory/issues/23) | 3 | The critical path, the 72-hour and 7-day clock, real names | next: outline |
| 9 | [Issue #24](https://github.com/amitkarpe/defense-factory/issues/24) | 3 | Rule checks (compliance and config) in the same loop | next: outline |
| 10 | [Issue #25](https://github.com/amitkarpe/defense-factory/issues/25) | 3 | Cost and tidy-up | next: outline |
| 11 | [Issue #26](https://github.com/amitkarpe/defense-factory/issues/26) | 4 | Earned automation: a proven fix runs with no Approve | next: outline |
| 12 | [Issue #27](https://github.com/amitkarpe/defense-factory/issues/27) | Later surface | Container images | next: outline |
| 13 | [Issue #28](https://github.com/amitkarpe/defense-factory/issues/28) | Later surface | Functions on an old base, and the demo for the Ops department | next: outline |

States: **next**, **active**, **done**. Stop gates that only Amit can open are named in each Issue; the ones seen so far: a new IAM role (Goals 5, 7, 8, 12, 13), an account-wide service (Goals 9, 12), anything of other projects (Goals 9, 10), a change to "Approve means apply" (Goal 11), sign-in secrets and public output (Goals 8, 13).

## Questions for Amit

- None open. Amit's own five-minute try of Goal 2 stays open; it blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 10 Nov 2026 — Goal 3 started. Amit handed approvals to the manager session ([pull request 17](https://github.com/amitkarpe/defense-factory/pull/17)) and confirmed it in the worker session.
- 10 Nov 2026 — Goal 2 built and proven on fresh lab servers, twice; one real defect found and fixed ([pull requests 10](https://github.com/amitkarpe/defense-factory/pull/10) and [15](https://github.com/amitkarpe/defense-factory/pull/15)). Evidence: Issue #8. Open point: on the second run the scanner did not agree within 45 minutes.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
