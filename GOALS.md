# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Goal

**Goal 5: a memory the team can trust.** [Issue #20](https://github.com/amitkarpe/defense-factory/issues/20). Milestones 1 to 4 are done (11 Nov 2026). Milestone 5: the paper comparison is done; the spike waits for Amit's yes or no.

| | |
|---|---|
| **GOAL** | The page recognises the same notice in other words, answers "what did we do about X?", and the memory can move to a new Mac |
| **REAL BLOCKER** | Milestone 5 needs a new IAM role. That is Amit's own word |
| **MINIMUM USEFUL ACTION** | None for the worker. The manager picks the next goal |
| **STOP CONDITION** | Milestones 1 to 4 are merged; one `lab/e2e.sh` run on fresh lab servers; evidence in Issue #20; servers deleted. Then stop and send the manager one note. Milestone 5 (a knowledge base) needs a new IAM role: that is Amit's own word |

## Plan

| # | Milestone | State |
|---|---|---|
| 1 | Research and discovery: sample pairs, measured miss rate | done: pull request 39. Repeats recognised 2 of 7 |
| 2 | Notice-level memory, with no AI | done: pull request 40. 5 of 7 |
| 3 | Same advice, other words (the AI agent compares; "not sure" goes to a person) | done: pull request 41. 7 of 7; look-alikes kept apart 3 of 3 |
| 4 | Ask the memory, and move it (search, export, import) | done: pull request 41. 31 of 31 lines moved; the same answers |
| 5 | Knowledge base: GO or NO-GO, with numbers | the paper comparison is done ([the comparison](https://github.com/amitkarpe/defense-factory/issues/20#issuecomment-6772842204)): the worker recommends NO-GO for now. A lab spike needs Amit's yes to a new IAM role |

## Roadmap: the next ten goals

Amit, 10 Nov 2026: ten more goals, phase by phase. Each is one Issue with five milestones. For each goal the worker does the research and discovery, writes the plan in the Issue, and runs the goal end to end (`POLICY.md`, "Manager"; KISS, Amit, 10 Nov 2026). **Order (Amit, 11 Nov 2026, recorded by the manager on Issues 21, 22 and 24): Goal 6, then 7, then 9, back to back.** When a goal closes, the worker starts the next one; it stops at any stop gate and at USD 5 for one goal. **Goals 8 and 10 to 16 are parked until Amit picks them** (label `parked`). Each plan names its lab scope, its cost estimate and the stop gates it touches. The phases are from `INTENT.md`; the items are from `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

| Goal | Issue | Phase | What | State |
|---|---|---|---|---|
| 1 | closed | 1 | The page on sample data; lab servers from code | done |
| 2 | [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8) | 1 | A real fix on a real lab server, from the calm page | done (Amit's own try is open) |
| 3 | [Issue #14](https://github.com/amitkarpe/defense-factory/issues/14) | 1 | A loop you can trust on a busy day | done |
| 4 | [Issue #19](https://github.com/amitkarpe/defense-factory/issues/19) | 2 | Every notice gets an answer: fix, hosted (no action), not ours, or needs a person | done |
| 5 | [Issue #20](https://github.com/amitkarpe/defense-factory/issues/20) | 2 | A memory the team can trust: the same notice in other words; search; export | milestones 1 to 4 done; milestone 5 waits for Amit (a new IAM role) |
| 6 | [Issue #21](https://github.com/amitkarpe/defense-factory/issues/21) | 3 | Routine patching every week, from the Operations tab | next: starts when Goal 5 closes |
| 7 | [Issue #22](https://github.com/amitkarpe/defense-factory/issues/22) | 3 | A fresh server image every month | next: after Goal 6. Plain image copy; no Image Builder, no new role |
| 8 | [Issue #23](https://github.com/amitkarpe/defense-factory/issues/23) | 3 | The critical path, the 72-hour and 7-day clock, real names | parked: outline |
| 9 | [Issue #24](https://github.com/amitkarpe/defense-factory/issues/24) | 3 | Rule checks (compliance and config) in the same loop | next: after Goal 7. Prowler, read-only, from the Mac; no Config, no Security Hub |
| 10 | [Issue #25](https://github.com/amitkarpe/defense-factory/issues/25) | 3 | Cost and tidy-up | parked: outline |
| 11 | [Issue #26](https://github.com/amitkarpe/defense-factory/issues/26) | 4 | Earned automation: a proven fix runs with no Approve | parked: outline |
| 12 | [Issue #27](https://github.com/amitkarpe/defense-factory/issues/27) | Later surface | Container images | parked: outline |
| 13 | [Issue #28](https://github.com/amitkarpe/defense-factory/issues/28) | Later surface | Functions on an old base, and the demo for the Ops department | parked: outline |
| 14 | [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) | Page | The page, a little smarter: agent sidebar, "why" switch, Refine in Audit, the agent's cost in dollars | parked: outline |
| 15 | [Issue #45](https://github.com/amitkarpe/defense-factory/issues/45) | Lab | Lab trust: an audit trail, a narrow role for the bridge, a human sign-in for Approve | parked: outline |
| 16 | [Issue #46](https://github.com/amitkarpe/defense-factory/issues/46) | Later surface | S3 buckets | parked: outline |

States: **next**, **active**, **done**, **parked**. Stop gates that only Amit can open are named in each Issue; the ones seen so far: a new IAM role (Goals 5, 7, 8, 12, 13), an account-wide service (Goals 9, 12), anything of other projects (Goals 9, 10), a change to "Approve means apply" (Goal 11), sign-in secrets and public output (Goals 8, 13).

## Questions for Amit

- None open. Amit's own five-minute try of Goal 2 stays open; it blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 10 Nov 2026 — Goal 4 done ([Issue #19](https://github.com/amitkarpe/defense-factory/issues/19); pull requests [35](https://github.com/amitkarpe/defense-factory/pull/35), [36](https://github.com/amitkarpe/defense-factory/pull/36), [38](https://github.com/amitkarpe/defense-factory/pull/38)). One full run on fresh lab servers, 23:03 to 23:20 SGT: four notices end in the four outcomes; a confirm of "hosted" or "not ours" writes one log line and sends no command; an Excel file and three files at once give one list; every notice has a reply page that prints as a PDF. One real defect found in the lab and fixed (an installed package under another name was called "not ours"). Servers deleted.
- 10 Nov 2026 — Goal 4, milestones 1 and 2 done, with no AWS: six sample notices with the outcome each must end in; the product register (`app/src/core/register.ts`, sample list in `lab/scenarios/product-register.json`); 16 unit tests pass. Milestones 3 to 5 need the lab.
- 10 Nov 2026 — Goal 3 done ([Issue #14](https://github.com/amitkarpe/defense-factory/issues/14); pull requests [30](https://github.com/amitkarpe/defense-factory/pull/30), [31](https://github.com/amitkarpe/defense-factory/pull/31), [32](https://github.com/amitkarpe/defense-factory/pull/32), [33](https://github.com/amitkarpe/defense-factory/pull/33)). One full run on fresh lab servers, 21:45 to 22:01 SGT: the scanner agrees 98 seconds after a fix (before: more than 31 minutes); a fix that fails stops the run, shows what changed and rolls back; the same advisory again starts no new task; a notice as text, pasted text or PDF runs the same loop. Servers deleted.
- 10 Nov 2026 — Roadmap of the next ten goals written (Issues 19 to 28, [pull request 29](https://github.com/amitkarpe/defense-factory/pull/29)). The manager approved Goal 4.
- 10 Nov 2026 — Goal 3 started. Amit handed approvals to the manager session ([pull request 17](https://github.com/amitkarpe/defense-factory/pull/17)) and confirmed it in the worker session.
- 10 Nov 2026 — Goal 2 built and proven on fresh lab servers, twice; one real defect found and fixed ([pull requests 10](https://github.com/amitkarpe/defense-factory/pull/10) and [15](https://github.com/amitkarpe/defense-factory/pull/15)). Evidence: Issue #8. Open point: on the second run the scanner did not agree within 45 minutes.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
