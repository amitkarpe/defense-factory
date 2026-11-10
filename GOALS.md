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

**After Goal 3 (Amit, 10 Nov 2026):** ten more goals, phase by phase. Each is one Issue with five milestones. The worker does the research and discovery, writes the plan in this structure, and the manager approves it. Candidates come from `INTENT.md` (phases) and `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

## Questions for Amit

- None open. Amit's own five-minute try of Goal 2 stays open; it blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 10 Nov 2026 — Goal 3 started. Amit handed approvals to the manager session ([pull request 17](https://github.com/amitkarpe/defense-factory/pull/17)) and confirmed it in the worker session.
- 10 Nov 2026 — Goal 2 built and proven on fresh lab servers, twice; one real defect found and fixed ([pull requests 10](https://github.com/amitkarpe/defense-factory/pull/10) and [15](https://github.com/amitkarpe/defense-factory/pull/15)). Evidence: Issue #8. Open point: on the second run the scanner did not agree within 45 minutes.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
