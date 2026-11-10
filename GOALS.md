# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Goal

**Goal 4: every notice gets an answer.** [Issue #19](https://github.com/amitkarpe/defense-factory/issues/19). The manager approved the plan on 10 Nov 2026, with five conditions (in the Issue), under Amit's delegation (`POLICY.md`, "Manager delegation").

| | |
|---|---|
| **GOAL** | Every dropped notice ends in one of four clear outcomes: fix, hosted (no action), not ours, or needs a person. Each has a record and a one-page reply |
| **REAL BLOCKER** | None |
| **MINIMUM USEFUL ACTION** | Milestone 3: the four outcomes on the page, proven in the lab. It starts when the manager says go |
| **STOP CONDITION** | One `lab/e2e.sh` run on fresh lab servers covers milestones 2 to 5; evidence is in Issue #19; the servers are deleted and the deletion is proved. Cost cap for the goal: USD 2 |

## Plan

| # | Milestone | State |
|---|---|---|
| 1 | Research and discovery, written down: six sample notices, the product register's shape | done, [pull request 35](https://github.com/amitkarpe/defense-factory/pull/35) |
| 2 | Product register: what we use, and who patches it | done; unit-tested, no AWS |
| 3 | The four outcomes on the page | next; waits for the manager's go |
| 4 | Excel intake and many notices at once | next; the spreadsheet package waits for the manager's OK |
| 5 | The reply page for the team that sent the notice | next |

## Roadmap: the next ten goals

Amit, 10 Nov 2026: ten more goals, phase by phase. Each is one Issue with five milestones. For each goal the worker does the research and discovery, writes the plan in the Issue, and **the manager approves the plan before the build starts**. Each plan names its lab scope, its cost estimate and the stop gates it touches. The phases are from `INTENT.md`; the items are from `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

| Goal | Issue | Phase | What | State |
|---|---|---|---|---|
| 1 | closed | 1 | The page on sample data; lab servers from code | done |
| 2 | [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8) | 1 | A real fix on a real lab server, from the calm page | done (Amit's own try is open) |
| 3 | [Issue #14](https://github.com/amitkarpe/defense-factory/issues/14) | 1 | A loop you can trust on a busy day | done |
| 4 | [Issue #19](https://github.com/amitkarpe/defense-factory/issues/19) | 2 | Every notice gets an answer: fix, hosted (no action), not ours, or needs a person | active (plan approved by the manager, 10 Nov 2026) |
| 5 | [Issue #20](https://github.com/amitkarpe/defense-factory/issues/20) | 2 | A memory the team can trust: the same notice in other words; search; export | next: full draft plan; goes to the manager when Goal 4 is near its end |
| 6 | [Issue #21](https://github.com/amitkarpe/defense-factory/issues/21) | 3 | Routine patching every week, from the Operations tab | next: full draft plan; goes to the manager when Goal 4 is near its end |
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

- 10 Nov 2026 — Goal 4, milestones 1 and 2 done, with no AWS: six sample notices with the outcome each must end in; the product register (`app/src/core/register.ts`, sample list in `lab/scenarios/product-register.json`); 16 unit tests pass. Milestones 3 to 5 need the lab.
- 10 Nov 2026 — Goal 3 done ([Issue #14](https://github.com/amitkarpe/defense-factory/issues/14); pull requests [30](https://github.com/amitkarpe/defense-factory/pull/30), [31](https://github.com/amitkarpe/defense-factory/pull/31), [32](https://github.com/amitkarpe/defense-factory/pull/32), [33](https://github.com/amitkarpe/defense-factory/pull/33)). One full run on fresh lab servers, 21:45 to 22:01 SGT: the scanner agrees 98 seconds after a fix (before: more than 31 minutes); a fix that fails stops the run, shows what changed and rolls back; the same advisory again starts no new task; a notice as text, pasted text or PDF runs the same loop. Servers deleted.
- 10 Nov 2026 — Roadmap of the next ten goals written (Issues 19 to 28, [pull request 29](https://github.com/amitkarpe/defense-factory/pull/29)). The manager approved Goal 4.
- 10 Nov 2026 — Goal 3 started. Amit handed approvals to the manager session ([pull request 17](https://github.com/amitkarpe/defense-factory/pull/17)) and confirmed it in the worker session.
- 10 Nov 2026 — Goal 2 built and proven on fresh lab servers, twice; one real defect found and fixed ([pull requests 10](https://github.com/amitkarpe/defense-factory/pull/10) and [15](https://github.com/amitkarpe/defense-factory/pull/15)). Evidence: Issue #8. Open point: on the second run the scanner did not agree within 45 minutes.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
