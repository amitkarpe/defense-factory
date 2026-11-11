# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Goal

**Goal 17: the loop, more exact.** [Issue #48](https://github.com/amitkarpe/defense-factory/issues/48). Active since 11 Nov 2026. No new decision is needed; lab only.

| | |
|---|---|
| **GOAL** | The wait for the scanner is learned per fix type; a fix that restarted a server can be undone; a fix can be undone when the old version is gone; fixes run in batches with a health check between |
| **REAL BLOCKER** | None |
| **MINIMUM USEFUL ACTION** | Milestone 1: the scanner timing per fix type, measured from the evidence logs, then the refined plan in the Issue |
| **STOP CONDITION** | The five milestones are merged; one lab run on four fresh servers; evidence in Issue #48; everything deleted. Then Goal 18 starts |

## Plan

The five milestones are in [Issue #48](https://github.com/amitkarpe/defense-factory/issues/48). The worker refines them after research and discovery; no approval is needed (`POLICY.md`, "Manager").

## Roadmap: the next ten goals

Amit, 10 Nov 2026: ten more goals, phase by phase. Each is one Issue with five milestones. For each goal the worker does the research and discovery, writes the plan in the Issue, and runs the goal end to end (`POLICY.md`, "Manager"; KISS, Amit, 10 Nov 2026). **Order (Amit, 11 Nov 2026, about 01:00 SGT, recorded by the manager on each Issue): Goals 6, 7, 9, 10, 8, 15, 11, 17, 18, 14, 16, 12, 13, back to back.** When a goal closes, the worker starts the next one with no new word. It stops at: another account, a secret, public output, a resource this project did not make, USD 5 for one goal, or a failed check it cannot fix. Then it sends the manager one note. Each plan names its lab scope, its cost estimate and the stop gates it touches. The phases are from `INTENT.md`; the items are from `docs/FUTURE.md`. Authority and stop gates: `POLICY.md`.

| Goal | Issue | Phase | What | State |
|---|---|---|---|---|
| 1 | closed | 1 | The page on sample data; lab servers from code | done |
| 2 | [Issue #8](https://github.com/amitkarpe/defense-factory/issues/8) | 1 | A real fix on a real lab server, from the calm page | done (Amit's own try is open) |
| 3 | [Issue #14](https://github.com/amitkarpe/defense-factory/issues/14) | 1 | A loop you can trust on a busy day | done |
| 4 | [Issue #19](https://github.com/amitkarpe/defense-factory/issues/19) | 2 | Every notice gets an answer: fix, hosted (no action), not ours, or needs a person | done |
| 5 | [Issue #20](https://github.com/amitkarpe/defense-factory/issues/20) | 2 | A memory the team can trust: the same notice in other words; search; export | done. The knowledge-base spike was measured and deleted: the local memory stays (recorded by the manager on the Issue) |
| 6 | [Issue #21](https://github.com/amitkarpe/defense-factory/issues/21) | 3 | Routine patching every week, from the Operations tab | done |
| 7 | [Issue #22](https://github.com/amitkarpe/defense-factory/issues/22) | 3 | A fresh server image every month | done |
| 8 | [Issue #23](https://github.com/amitkarpe/defense-factory/issues/23) | 3 | The critical path, the 72-hour and 7-day clock, real names | done |
| 9 | [Issue #24](https://github.com/amitkarpe/defense-factory/issues/24) | 3 | Rule checks (compliance and config) in the same loop | done |
| 10 | [Issue #25](https://github.com/amitkarpe/defense-factory/issues/25) | 3 | Cost and tidy-up | done |
| 11 | [Issue #26](https://github.com/amitkarpe/defense-factory/issues/26) | 4 | Earned automation: a proven fix runs with no Approve | done. On Amit's page no fix type is promoted yet: the manager or Amit promotes there |
| 12 | [Issue #27](https://github.com/amitkarpe/defense-factory/issues/27) | Later surface | Container images | queued, number 12 of 13 |
| 13 | [Issue #28](https://github.com/amitkarpe/defense-factory/issues/28) | Later surface | Functions on an old base, and the demo for the Ops department | queued, number 13 of 13. The demo stays private, in this repository |
| 14 | [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) | Page | The page, a little smarter: agent sidebar, "why" switch, Refine in Audit, the agent's cost in dollars | queued, number 10 of 13 |
| 15 | [Issue #45](https://github.com/amitkarpe/defense-factory/issues/45) | Lab | Lab trust: AWS's own record for each action, a role for the bridge, the person as the name of the AWS session | done. A real sign-in stays open |
| 16 | [Issue #46](https://github.com/amitkarpe/defense-factory/issues/46) | Later surface | S3 buckets | queued, number 11 of 13 |
| 17 | [Issue #48](https://github.com/amitkarpe/defense-factory/issues/48) | 3 | The loop, more exact: re-check timing per fix type; undo after a restart; batches | active |
| 18 | [Issue #49](https://github.com/amitkarpe/defense-factory/issues/49) | 2 | More ways in: emails (.eml files in a folder), scanned PDFs, other product kinds | queued, number 9 of 13. `.eml` files dropped in a folder; no mailbox login |

States: **queued**, **active**, **done**. Authority and stop gates: `POLICY.md` (wide IAM roles are allowed in the lab; the manager approves in Amit's place). Items 21, 22 and 23 of `docs/FUTURE.md` stay Amit's decisions.

## Questions for Amit

- None open. Amit's own five-minute try of Goal 2 stays open; it blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 11 Nov 2026 — Goal 11 done ([Issue #26](https://github.com/amitkarpe/defense-factory/issues/26); [pull request 62](https://github.com/amitkarpe/defense-factory/pull/62)): earned automation. Each fix type has a record from the log (card "Earned automation", Operations tab). A clean record is 5 fixes in a row from at least 2 runs, each read back and confirmed by the scanner. One full run on fresh lab servers, 11:19 to 12:19 SGT: 18 browser tests passed; the bridge refused the ops engineer; the sample manager promoted the no-restart fix type; a vim notice was fixed on 2 servers with no Approve (read back from AWS); a bind fix that was broken on purpose stopped on server a and ended the promotion at once; the same notice then waited for Approve again. The promotion was a test promotion by an agent, in the log of the test. Deleted and read back at 12:20 SGT.
- 11 Nov 2026 — Goal 15 done ([Issue #45](https://github.com/amitkarpe/defense-factory/issues/45); [pull request 60](https://github.com/amitkarpe/defense-factory/pull/60)): lab trust. The bridge works as the role `defense-factory-bridge` (short-lived keys, in memory); the person on the page is the name of the AWS session; each Audit line shows AWS's own record from CloudTrail event history (no trail). One full run on fresh lab servers, 09:38 to 10:40 SGT, all of it under the role: 17 browser tests passed; the critical fix shows its 6 changes under the manager's session; the first approval shows reads only; the tidy-up shows its two deletes; a cost check shows 0 changes. The last read-back line of the run stopped on a limit of the read-back tool (one answer of event history holds fewer calls than a long test session makes); the tool now asks by the name of the call, and the same run was read back again: 2 fix commands under the manager's session. Sample names; test approvals by an agent. Deleted and read back at 10:52 SGT; the role stays.
- 11 Nov 2026 — Goal 8 done ([Issue #23](https://github.com/amitkarpe/defense-factory/issues/23); [pull request 55](https://github.com/amitkarpe/defense-factory/pull/55)): the critical path, the clock and names. One full run on fresh lab servers, 08:34 to 09:34 SGT: 16 browser tests passed; a critical sample notice (one item rated critical, one on the CISA list of flaws that attackers use); the first approval started nothing; the bridge refused the first approver and another ops engineer as the second; after the manager's approval rsync was fixed on 2 servers and read back from AWS; the proof names both; the 72-hour and 7-day clock on the page, and "overdue" with the page clock 8 days ahead. Sample names; test approvals by an agent. Deleted and read back at 09:34 SGT.
- 11 Nov 2026 — Goal 10 done ([Issue #25](https://github.com/amitkarpe/defense-factory/issues/25); [pull request 53](https://github.com/amitkarpe/defense-factory/pull/53)): cost and tidy-up in the Operations tab. One full run on fresh lab servers, 06:58 to 07:54 SGT: 15 browser tests passed; the cost check read the lab account in seconds and showed 4 things that look unused (up to USD 5.78 a month), 2 of them planted leftovers of this project (USD 0.15 a month); one Approve deleted both; AWS read back: gone; other work read back unchanged. Deleted and read back at 07:54 SGT.
- 11 Nov 2026 — Goal 9 done ([Issue #24](https://github.com/amitkarpe/defense-factory/issues/24); [pull request 52](https://github.com/amitkarpe/defense-factory/pull/52)): rule checks in the Operations tab. Prowler 5.48.0 on the Mac, read-only. One full run on fresh lab servers, 05:54 to 06:49 SGT: 14 browser tests passed; a full check in 5 minutes (484 failed findings, 18 on this project's resources); one Approve made 4 changes on this project's resources (1 open inbound rule removed, termination protection on, detailed monitoring on for 2 servers); Prowler checked again in 20 seconds: 5 of 5 approved findings pass; other work read back unchanged. Deleted and read back at 06:50 SGT.
- 11 Nov 2026 — Goal 7 done ([Issue #22](https://github.com/amitkarpe/defense-factory/issues/22); [pull request 51](https://github.com/amitkarpe/defense-factory/pull/51)): the monthly image in the Operations tab. One full run on fresh lab servers, 04:23 to 05:12 SGT: 13 browser tests passed; two images of the patched builder (6 and 3 minutes); after one Approve both servers were replaced from the newest image, one at a time (about 2.5 minutes each), each new server checked: 0 missing, 0 waiting for a restart; the old image deleted; a roll-back to the base image; AWS read back after each part. Deleted and read back at 05:12 SGT: stack, 0 images, 0 snapshots.
- 11 Nov 2026 — Goal 5 done ([Issue #20](https://github.com/amitkarpe/defense-factory/issues/20)): the manager ran the knowledge-base spike (05:04 SGT): the knowledge base finds 7 of 7 repeats but keeps 0 of 3 look-alikes apart (2 of 3 with the best score limit). The local memory stays. Everything of the spike is deleted.
- 11 Nov 2026 — Goal 6 done ([Issue #21](https://github.com/amitkarpe/defense-factory/issues/21); [pull request 50](https://github.com/amitkarpe/defense-factory/pull/50)): weekly patching in the Operations tab. One full run on fresh lab servers, 02:51 to 03:20 SGT: 11 browser tests passed; 91 approved patches installed on 2 servers, one server at a time, no restart; the page and AWS Patch Manager showed the same numbers; the weekly scan ran once. Found on the way: a server with 1 GiB ran out of memory on the full patch set, and the page stopped safely; the lab servers now have 2 GiB.
- 11 Nov 2026 — Goal 5 ([Issue #20](https://github.com/amitkarpe/defense-factory/issues/20)): milestones 1 to 4 done (pull requests 39 to 41): repeats recognised 7 of 7, look-alikes kept apart 3 of 3; search, export and import. Milestone 5: the paper comparison says no knowledge base for now; the lab spike is stopped at an AWS Marketplace agreement for the embeddings model (Amit's decision).
- 10 Nov 2026 — Goal 4 done ([Issue #19](https://github.com/amitkarpe/defense-factory/issues/19); pull requests [35](https://github.com/amitkarpe/defense-factory/pull/35), [36](https://github.com/amitkarpe/defense-factory/pull/36), [38](https://github.com/amitkarpe/defense-factory/pull/38)). One full run on fresh lab servers, 23:03 to 23:20 SGT: four notices end in the four outcomes; a confirm of "hosted" or "not ours" writes one log line and sends no command; an Excel file and three files at once give one list; every notice has a reply page that prints as a PDF. One real defect found in the lab and fixed (an installed package under another name was called "not ours"). Servers deleted.
- 10 Nov 2026 — Goal 4, milestones 1 and 2 done, with no AWS: six sample notices with the outcome each must end in; the product register (`app/src/core/register.ts`, sample list in `lab/scenarios/product-register.json`); 16 unit tests pass. Milestones 3 to 5 need the lab.
- 10 Nov 2026 — Goal 3 done ([Issue #14](https://github.com/amitkarpe/defense-factory/issues/14); pull requests [30](https://github.com/amitkarpe/defense-factory/pull/30), [31](https://github.com/amitkarpe/defense-factory/pull/31), [32](https://github.com/amitkarpe/defense-factory/pull/32), [33](https://github.com/amitkarpe/defense-factory/pull/33)). One full run on fresh lab servers, 21:45 to 22:01 SGT: the scanner agrees 98 seconds after a fix (before: more than 31 minutes); a fix that fails stops the run, shows what changed and rolls back; the same advisory again starts no new task; a notice as text, pasted text or PDF runs the same loop. Servers deleted.
- 10 Nov 2026 — Roadmap of the next ten goals written (Issues 19 to 28, [pull request 29](https://github.com/amitkarpe/defense-factory/pull/29)). The manager approved Goal 4.
- 10 Nov 2026 — Goal 3 started. Amit handed approvals to the manager session ([pull request 17](https://github.com/amitkarpe/defense-factory/pull/17)) and confirmed it in the worker session.
- 10 Nov 2026 — Goal 2 built and proven on fresh lab servers, twice; one real defect found and fixed ([pull requests 10](https://github.com/amitkarpe/defense-factory/pull/10) and [15](https://github.com/amitkarpe/defense-factory/pull/15)). Evidence: Issue #8. Open point: on the second run the scanner did not agree within 45 minutes.
- 10 Nov 2026 — Repository layout from repo-starter adopted ([pull request 11](https://github.com/amitkarpe/defense-factory/pull/11)).
- 10 Nov 2026 — Goal 1 done: the page on sample data, and lab servers from code (pull requests [2](https://github.com/amitkarpe/defense-factory/pull/2) and [4](https://github.com/amitkarpe/defense-factory/pull/4)).
