# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## Order

*How it is built and why: [`ARCHITECTURE.md`](ARCHITECTURE.md) and the [decisions](docs/adr/README.md). Releases: [`docs/RELEASES.md`](docs/RELEASES.md).*

**The order (Amit, 20 Nov 2026 11:57 SGT: "lets finish all goals first then start video"):** **F → C → D → Linux → V (the training video and its release) → E (container images, #533).** C, D and Linux are done and released; Goal V's milestones 1 to 5 are done (both films are on the private v0.5.0 release page); one question to Amit is open (a public copy). **Target (Amit, 12:20 SGT "it can be faster"): all done by Sun 22 Nov 2026.** Lanes run in parallel except the real-account lab runs, which never overlap.

| Order | Goal | Issue | State |
|---|---|---|---|
| 1 | **F** — AI explains a row (v0.5.0) | [#467](https://github.com/amitkarpe/defense-factory/issues/467) | **Released** (v0.5.0, 20 Nov 2026); acceptance said by Amit, 20 Nov 2026 11:55 SGT ("approve, accept", via the chief of staff). M1 to M6 merged |
| 2 | **C** — trust the data, find then fix | [#444](https://github.com/amitkarpe/defense-factory/issues/444) | **Done and released** ([v0.6.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.6.0), 20 Nov 2026, tagged by the manager). Accepted by Amit (20 Nov 2026 11:55 SGT). M1 to M5 merged (#414, #520, #522, #523, #527) |
| 3 | **D** — two accounts | [#172](https://github.com/amitkarpe/defense-factory/issues/172) | **Done and released** ([v0.7.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.7.0), 20 Nov 2026, tagged by the manager). M1 and M2 (#521), M3 (#528), M4 (#529: real run 6 PASSED in `lab` and `amit`, both torn down and read back clean, CloudTrail shows nothing crossing). M5 close-out #531. Acceptance by the manager. #172 closed. |
| 4 | **Linux** — `./ci.sh` without the Mac | [#434](https://github.com/amitkarpe/defense-factory/issues/434) | Built in parallel (no AWS) on the Linux box and merged (#525, Mac CI exit 0, Codex clean). Accepted by the manager (no wait) |
| 5 | **V** — films: introduction video (managers, CXO) and training video (ops engineers) | [#510](https://github.com/amitkarpe/defense-factory/issues/510) | **Built and published privately.** Milestones 1 to 5 done: the introduction video (90.8 s) and the training video (5:26, 12 chapters) are on the private [v0.5.0 release page](https://github.com/amitkarpe/defense-factory/releases/tag/v0.5.0). The training film shows the v0.5.0 console (its "Coming" chapter lists scanner findings and a second account, since shipped in v0.6.0 and v0.7.0). **One question to Amit on #510:** a public copy on the video-demo page (default: stay private). |
| 6 | **E** — container images: find, propose one fix, build a candidate, before and after, a person approves | [#533](https://github.com/amitkarpe/defense-factory/issues/533) | **Current.** Accepted by the DF manager (21 Nov 2026, fits `INTENT.md`), under Amit's delegation ("Go ahead delegate the goal for all managers", relayed 00:51 SGT). Carries out [#477](https://github.com/amitkarpe/defense-factory/issues/477). Milestones 1 to 3 run in Sample mode (no AWS); 4 and 5 run in the existing `lab` account (preflight first, teardown read back to NONE). Lab 2 ([#475](https://github.com/amitkarpe/defense-factory/issues/475)) is an optional later step, not a dependency. The standing approval is left out on purpose (a later goal, a `POLICY.md` change) |

The manager keeps this table true. Each v0.N.0 release gets the pictures, the manager's release, then a short film (`docs/RELEASES.md`).

**Released: Goal F — a person clicks a row and the AI explains it, with a source under each line, and writes nothing (accepted by Amit, 20 Nov 2026)** — [#467](https://github.com/amitkarpe/defense-factory/issues/467). Released as [v0.5.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.5.0) on `62d490b` (20 Nov 2026), on Amit's word "Yes, release v0.5.0" after he saw the pictures.

**Done: Goal B — one advisory in, one real lab server fixed and checked** — [#443](https://github.com/amitkarpe/defense-factory/issues/443). Released as [v0.4.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.4.0) on `82b3546` (19 Nov 2026, 09:18 SGT), on Amit's word "Yes, tag v0.4.0" after he reviewed the pictures of two hands-free runs.

- [x] 1 to 5: the AI path writes nothing (#449 full lab run on `73797ce`: 4p and 6t, 0 changing calls); approve, fix and check real servers; roll back a stopped fix; a batch stops on the first failure (step 6b); `lab/try-proof.sh` passed twice, 12 of 12 steps, teardown 0 servers and 0 disks (#469).
- Open: the direct AI provider is not proven in the lab ([#474](https://github.com/amitkarpe/defense-factory/issues/474), keys).

**Done: Goal 42 — the console does what a person needs from the old page** — [#356](https://github.com/amitkarpe/defense-factory/issues/356). Plan: [`docs/foundation/G42.md`](docs/foundation/G42.md) (approved by the chief, 16 Nov 2026). 20 of the 27 gap rows stay (8 groups); 7 are not done, with reasons in `docs/FUTURE.md`.

- [x] 1 Notices: the reply page, the 72-hour clock, several files in one record (PRs #364 to #433).
- [x] 2 Fix runs: the failure page, Roll back, the PDF proof; ADR 0010 for a restart outside the window (#371 to #375).
- [x] 3 The proof, in rows: one reader of the proof, per server and per finding (#384 to #400).
- [x] 4 Choices: pick the rule fixes, pick 1 to 10 servers, the window state, the reason on a restart approval (#407 to #413).
- [x] 5 Own profile (#420), the lab gate (#429), the stopped fix judged by what a manager sees (#432): done (5.1 to 5.3). The full lab run passed: run 10, 18 Nov 2026, 07:04 to 08:59 SGT, every step from the start, exit 0, torn down to stack NONE ([#418](https://github.com/amitkarpe/defense-factory/issues/418)). v0.3.0 is tagged and published at `0eb5221` (the merge of the notes, #440), after `./ci.sh` was green on it (18 Nov 2026, 11:03 SGT).
- Lab run [#418](https://github.com/amitkarpe/defense-factory/issues/418): two checks of one kind were stale (Record after three files; the stopped note wanted one server order). The checks now judge what a manager sees. Run 3 passed that check and stopped on the reply page, which read the log copy once. The page now looks again for a few seconds before it says the notice is not in the log, and the lab check waits for Open. This is not a stale-spec change. This change starts no AWS. Runs 4 to 9 stopped on other causes (each cause is on [#418](https://github.com/amitkarpe/defense-factory/issues/418)); run 10 passed.

**Done: Goal 41 — the lab loop and pilot mode on the console; the old page is deleted** — [#271](https://github.com/amitkarpe/defense-factory/issues/271). Plan: [`docs/foundation/G41.md`](docs/foundation/G41.md). Release notes: [`docs/RELEASES.md`](docs/RELEASES.md) (v0.2.0).

- [x] 1 Pilot mode · 2 The lab kit and the notice steps · 3 The routine work · 4 The whole loop on the console only (PRs #279 to #352).
- [x] M3 proof: one full real-lab run from the start (run 11, 16 Nov 2026, 02:50 to 04:33 SGT): exit 0, 0 failed; teardown read back 0 / 0 / 0, stack NONE ([#325](https://github.com/amitkarpe/defense-factory/issues/325)).
- [x] 5 The old page leaves (#353): 71 files, about 7,900 lines deleted. Learning pass: #354.
- [x] v0.2.0: tagged and published (the tag exists; release "v0.2.0: one page, the console (Goal 41)"). Left for later then: `docs/FUTURE.md` rows 44 to 66; after Goal 42 only rows 44, 46, 48, 52 to 54 and 62, and the "Still open" parts of kept rows.

**Done: Goal 40, M5 — the fixed commands, the switch, the old page as a test harness** — [#214](https://github.com/amitkarpe/defense-factory/issues/214). Plan and close-out: [`docs/foundation/M5.md`](docs/foundation/M5.md).

- [x] 1 Patching (#264) · 2 Images (#267) · 3 Rules and Costs (#268) · 4 Containers and Functions (#269) · 5 The fix run (#270) · 6 to 8 Nothing is lost, the switch, the harness (#272) · 9 Close-out (14 Nov 2026, 16:03 SGT LIVE look: 28 routes = the closed list; 0 `aws` calls by the console; the lab files unchanged).
- Small review notes: [#245](https://github.com/amitkarpe/defense-factory/issues/245).

**Done: Goal 40, M4 — the Operations cards as read pages** (PRs 256 to 262, close-out 14 Nov 2026, 02:35 SGT). Plan: [`docs/foundation/M4.md`](docs/foundation/M4.md).

**Done: Goal 40, M3 — sign-in, one store, and the AI reader in LIVE** (PRs 246 to 252, merged 13 Nov 2026, last at 23:11 SGT; close-out #254). Plan: [`docs/foundation/M3.md`](docs/foundation/M3.md).

**Done: Goal 40, M2 — the read views in the console** (PRs 236 to 244, merged 13 Nov 2026, last at 20:36 SGT).
- [x] Automation, Fleet, People, Estate (Codex), Notice (MOCK), ⌘K palette, hash chain, the second-look rule, the Overview home page.
- [x] The old Estate tab and `server/` retired; PRs 210 to 212 closed, branches kept. `./ci.sh` green on each; 0 `aws` calls.

**Done: Goal 40, M1 — the foundation kernel and the Audit module** (PRs 224 to 233, merged 13 Nov 2026).
- [x] Five slices merged; `./ci.sh` green on each; Codex built saved views from `docs/foundation/MODULE.md`.
- [x] The one live look (13 Nov 2026, 16:08 SGT): a LIVE console server read the lab's log on this Mac. Total 15 = `readStrict()`; the newest ids equal the old route's slice; 0 `aws` calls; the log file did not change.

**Earlier: read-only lab leftovers** — [#152](https://github.com/amitkarpe/defense-factory/issues/152).
One script and one Markdown table: EC2, EBS, S3, IAM roles, CloudFormation and
AgentCore resources without exact `project=defense-factory`. Profile `lab` only;
Singapore and global IAM. No changes, deletes, object bodies or secrets.
Names, project tag, age and estimates; unknown costs and failed reads stay visible.
Redacted live sample: 204 rows, 39 exact-tagged project resources excluded;
all listed metadata reads succeeded, 13 Nov 2026, 02:07 SGT. No AWS changes.
Full CI on port 4700 passed at 02:12 SGT: five inventory tests, 433 units,
16 emulator checks, 55 sample browser checks and two sign-in checks. One PR for review.

**Goal 39 parked** — [#207](https://github.com/amitkarpe/defense-factory/issues/207).
Claude owns the base and feature pattern; Codex waits for base acceptance.
M1 #208 was already merged when the pause instruction arrived.
M2 #209 approved, merging after main (13 Nov 2026); M3 #210 is left unchanged. M4 #211 is a draft at 9426ef6;
full CI passed 13 Nov 2026, 01:53 SGT. Existing M5 #212 is also parked as a draft;
no further M5 work. Branches, clip and private proof are preserved.

**Goal 14: the page, a little smarter.** [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44). Done 12 Nov 2026 ([pull request 82](https://github.com/amitkarpe/defense-factory/pull/82), [pull request 93](https://github.com/amitkarpe/defense-factory/pull/93)). Next in the manager's queue: Goals 12, 13 and 16 are parked (Amit, 11 Nov 2026, about 23:46 SGT).

| | |
|---|---|
| **GOAL** | A live agent sidebar to watch the agent, an always-on switch for the "why" sentence, Refine when the Audit tab grows, and the agent's cost in dollars |
| **REAL BLOCKER** | None |
| **MINIMUM USEFUL ACTION** | None: the goal is done |
| **STOP CONDITION** | Met: the five milestones are merged; one full lab run on the final head passed; evidence in Issue #44 |

## Plan

The five milestones are in [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) and are all merged.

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
| 12 | [Issue #27](https://github.com/amitkarpe/defense-factory/issues/27) | Later surface | Container images | done 12 Nov 2026 (PRs 131, 134, 135, 137). Live proof on the lab; the immutable-tag read-back is in the close-out PR |
| 13 | [Issue #28](https://github.com/amitkarpe/defense-factory/issues/28) | Later surface | Functions on an old base, and the demo for the Ops department | done 12 Nov 2026 ([pull request 140](https://github.com/amitkarpe/defense-factory/pull/140)): Functions card, `lab.sh functions plant\|clear`, live step 6l, and the Ops demo pack in `demo/` (private, no video) |
| 14 | [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) | Page | The page, a little smarter: agent sidebar, "why" switch, Refine in Audit, the agent's cost in dollars | done |
| 15 | [Issue #45](https://github.com/amitkarpe/defense-factory/issues/45) | Lab | Lab trust: AWS's own record for each action, a role for the bridge, the person as the name of the AWS session | done. A real sign-in stays open |
| 16 | [Issue #46](https://github.com/amitkarpe/defense-factory/issues/46) | Later surface | S3 buckets | done 12 Nov 2026 (PRs 125, 126, 128) |
| 17 | [Issue #48](https://github.com/amitkarpe/defense-factory/issues/48) | 3 | The loop, more exact: re-check timing per fix type; undo after a restart; batches | done |
| 18 | [Issue #49](https://github.com/amitkarpe/defense-factory/issues/49) | 2 | More ways in: emails (.eml files in a folder), scanned PDFs, other product kinds | done |
| 19 | [Issue #73](https://github.com/amitkarpe/defense-factory/issues/73) | Lab | Parallel labs: one stack per worker (`DF_LAB_NAME`), no global lab lock; tags, at most 4 stacks, a janitor; lane 1 CI (`./ci.sh`) | done 11 Nov 2026 ([pull request 76](https://github.com/amitkarpe/defense-factory/pull/76)): two labs ran side by side and tore down to zero |
| 21 | [Issue #127](https://github.com/amitkarpe/defense-factory/issues/127) | Lab | AWS Emulator spike: the bridge's AWS calls tested on a local fake AWS inside `./ci.sh` | done |
| 22 | [Issue #138](https://github.com/amitkarpe/defense-factory/issues/138) | Lab | The local emulator is Floci, with IAM enforcement on | done |
| 23 | [Issue #150](https://github.com/amitkarpe/defense-factory/issues/150) | Lab | Cost and resources per project: the `project` tag, a budget and a resource group; `lab/lab.sh project`; [docs/COST.md](docs/COST.md) | built 12 Nov 2026; Cost Explorer by tag shows after up to 24 hours |
| 27 | [Issue #151](https://github.com/amitkarpe/defense-factory/issues/151) | Page | A real sign-in for Approve: passkeys, so the approver is a person who proved who they are | in review (the pull request is linked in the Issue) |
| 28 | [Issue #166](https://github.com/amitkarpe/defense-factory/issues/166) | Page, lab | Other people sign in: e-mail and password through an Amazon Cognito user pool in the lab account, a profile page, passkeys kept | in review (the pull request is linked in the Issue) |
| 29 | [Issue #167](https://github.com/amitkarpe/defense-factory/issues/167) | Lab | An open-source scanner for the lab servers (Trivy, through Systems Manager) where Amazon Inspector is not in the account, so `lab/e2e.sh` passes in the free lab account | in review (the pull request is linked in the Issue) |
| 36 | [Issue #173](https://github.com/amitkarpe/defense-factory/issues/173) | Page | Mailbox intake: new mail in an AgentMail test inbox is copied into the mail folder (receive only), then read with one click | in review |
| 33 | [Issue #171](https://github.com/amitkarpe/defense-factory/issues/171) | Lab, page | Bigger fleets: 2 to 8 servers with a vCPU quota check, a batch size, a restart window with a manager override, and a monthly image made by EC2 Image Builder and tested before use | in review (M1 to M3 merged; M4 and M5 are pull requests linked in the Issue) |

**What's next:** the roadmap is done. Only Amit's items 21 to 23 of `docs/FUTURE.md` are left, and they stay his decisions.

States: **queued**, **active**, **done**. Authority and stop gates: `POLICY.md` (wide IAM roles are allowed in the lab; the manager approves in Amit's place). Items 21, 22 and 23 of `docs/FUTURE.md` stay Amit's decisions.

## Questions for Amit

- **May the introduction video and the training video go on the public video-demo page?** Asked on [#510](https://github.com/amitkarpe/defense-factory/issues/510), 21 Nov 2026. Default: stay private. It blocks nothing.
- Amit's own five-minute try of Goal 2 stays open; it blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 17 Nov 2026, 03:15 SGT — [#397](https://github.com/amitkarpe/defense-factory/issues/397) done ([pull request 402](https://github.com/amitkarpe/defense-factory/pull/402), merge 5aa6dbe): an imported memory proof cannot authorize a local roll-back. Mac proof: [comment](https://github.com/amitkarpe/defense-factory/issues/397#issuecomment-6924383481).
- 17 Nov 2026, 00:19 SGT — [#396](https://github.com/amitkarpe/defense-factory/issues/396) done ([pull request 399](https://github.com/amitkarpe/defense-factory/pull/399), merge 7b4033b): a failed rule re-check keeps the recorded not-run words. Mac proof: [comment](https://github.com/amitkarpe/defense-factory/issues/396#issuecomment-6920736266).
- 12 Nov 2026 — Roadmap close-out (worker1). Goals 12, 13, 16 and 19 set to done, Goals 21 and 22 added as done; the old Issues 119, 91, 61, 74, 13 and 12 closed with their evidence, Issue 8 kept open for Amit's own try. Live carry-over from Issue 27: one `lab.sh containers plant`; AWS read back `imageTagMutability` = IMMUTABLE; an overwrite push of the tag `a-old` was refused by the registry ("cannot be overwritten because the tag is immutable") and its digest did not change; then `containers clear`, read back 0 repos, the lab's lock freed. What is next: only Amit's items 21 to 23 of `docs/FUTURE.md`.
- 12 Nov 2026 — Goal 14 done ([Issue #44](https://github.com/amitkarpe/defense-factory/issues/44); [pull request 82](https://github.com/amitkarpe/defense-factory/pull/82), [pull request 93](https://github.com/amitkarpe/defense-factory/pull/93)): the page, a little smarter. The agent's cost in dollars (Nova 2 Lite list price, read from the harness, shown as an estimate), an always-on "why" switch, an Audit filter (newest 25, "Show more"), and a watch-only agent sidebar: AG-UI-shaped events over one local server-sent-events route (`GET /api/agent/events`, this Mac only, no chat box, no tool). No library was added (FUTURE rows 16 to 18). One full lab run on the final head passed (exit 0, fresh stack deleted, zero left); a real notice on the live stream showed RUN_STARTED, the step, the tokens and dollars, the row count and RUN_FINISHED. The proof also found a real bug: the #95 package-name pattern made both package documents fail on every server (the SSM agent's regex limit); fixed in [pull request 106](https://github.com/amitkarpe/defense-factory/pull/106). Issue #77 (sample Operations) is done too.
- 11 Nov 2026 — Goal 18 done ([Issue #49](https://github.com/amitkarpe/defense-factory/issues/49); [pull request 72](https://github.com/amitkarpe/defense-factory/pull/72)): more ways in. A `.eml` mail dropped on the page, or saved in a mail folder on this Mac (`DF_INBOX_DIR`, no mailbox login; a read mail moves to `read`), is read with its attachments and a forwarded mail. A scanned PDF is read on this Mac (Apple Vision, 30 pages at most; the page says how many pages were not read). GitLab, MongoDB, Docker and npm notices get an answer by version: the version in the product register against the fixed version of its own release line; a prerelease always goes to a person. Reviews: `/code-review` 10 findings (7 fixed, 3 left, small), Codex 3 findings (all fixed). Full lab e2e on `07c781e` passed (exit 0, step 6m included), the lab was read back empty; then main (PR 78) was merged in and the manager approved that head with no re-run (validator cycle 5 tests the combined main). 100 unit tests. Next: Goal 14.
- 11 Nov 2026 — Goal 19 ([Issue #73](https://github.com/amitkarpe/defense-factory/issues/73)), milestones 1 to 4 in code (fixer, no lab, no AWS call): `DF_LAB_NAME` (default `worker1`, table `lab/labs.json`) sets the stack, the servers, the five fixed commands, the weekly scan, the tag `Lab`, the evidence folder, the log of another lab, the AWS session name and the ports; every query and delete keeps to its own stack or `Lab` tag. Stacks carry `Owner`, `Lab` and `TTL` (3 hours); `lab.sh up` refuses a 5th lab stack; `lab.sh janitor` deletes only expired lab stacks. One lock per lab replaces the account-wide `lab.lock`. `./ci.sh` runs every check that needs no AWS: 81 unit tests, `lab.sh` against a fake `aws` (5 checks), 22 browser tests in sample mode. Milestone 5 (two labs at once in the lab) is next, by worker1.
- 11 Nov 2026 — Goal 17 done ([Issue #48](https://github.com/amitkarpe/defense-factory/issues/48); [pull request 68](https://github.com/amitkarpe/defense-factory/pull/68)): the loop, more exact. The scanner's timing is learned per fix type from the log. A fix runs in batches (the first server alone, then two at a time) with a health check after each batch. Each server gets a snapshot of its disk before its fix; a restart fix, and a package change whose earlier version is gone, go back to it. One full run on fresh lab servers, 17:17 to 18:35 SGT: 21 browser tests passed; on four servers a bind fix ran in three batches; a planted unhealthy server stopped a wget fix, its package roll-back failed, and the snapshot took the server back; a kernel fix that restarted a server went back to its snapshot; all read back from AWS; no snapshot was left. Deleted and read back at 18:36 SGT.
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
