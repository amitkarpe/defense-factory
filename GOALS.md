# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Goal

**Goal 2: a real fix on a real lab server, from the calm page.** Approved by Amit, 10 Nov 2026 ("Approved, go"), [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8).

| | |
|---|---|
| **GOAL** | On the calm page, a dropped advisory leads to a real patch on real lab servers, with proof |
| **REAL BLOCKER** | None |
| **MINIMUM USEFUL ACTION** | Amit runs `lab/lab.sh up` and `npm run lab`, and tries the loop himself |
| **STOP CONDITION** | One browser test runs the whole loop on fresh lab servers; evidence is in Issue #8 |

## Plan

| # | Milestone | State |
|---|---|---|
| 1 | Real servers on the page | done |
| 2 | Real match | done |
| 3 | Real fix | done |
| 4 | Real proof | done |
| 5 | The agent on AgentCore | done |
| Proof | The whole loop on fresh lab servers (`lab/e2e.sh`) | done, two runs; evidence in Issue #8. Open point: on the second run the scanner did not agree within 45 minutes |
| Acceptance | Amit's own five-minute try, twice | open |

Next goals come from `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

## Questions for Amit

- Goal 3 ([Issue #14](https://github.com/amitkarpe/defense-factory/issues/14)) was proposed by the manager under Amit's delegation; start it? Recommended: yes. It is not started; the worker waits for Amit's own word.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 10 Nov 2026 — Whole loop proven on fresh lab servers, twice. The first run found a real defect (a false "all clear" while the scanner was still working); fixed in [pull request 15](https://github.com/amitkarpe/defense-factory/pull/15). Servers deleted after each run. Evidence: Issue #8.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 2 built: the real loop in the lab, milestones 1 to 5 ([pull request 10](https://github.com/amitkarpe/defense-factory/pull/10)).
- 10 Nov 2026 — Goal 2 approved; 1000X Single-Agent Autonomy adopted for the personal lab ([pull request 9](https://github.com/amitkarpe/defense-factory/pull/9)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
