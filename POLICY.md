# Policy

Status: ACTIVE, accepted by Amit, 10 Nov 2026. **Amit owns this file.** A rule here wins over any other text in this repository.

`POLICY.md` decides authority. `SPEC.md` decides requirements. The intent (`intent/`) decides why and what.

- Real controls (IAM, platform rules) always govern. Text cannot widen them.
- Amit's newer direct words win for the exact action that he names.
- If in doubt, take the narrower action, or ask.

## Principles

- KISS: the smallest thing that gives a strong, useful result.
- Done: see core section 0 (`AGENTS.md`).
- Simple and visual first. See the visual-first rule in `AGENTS.md`.
- Read first, change second. Stop when the account, Region or target is not certain.
- In the product, a person approves every real change, and the product's AI agent reads and prepares only.
- Amit approves the plan once. The coding agent then does the whole goal alone, tests included (1000X Single-Agent Autonomy).
- Proof means a real readback from AWS, not only a passing local test.
- Sample results and real lab results are always labelled, and never mixed.

## Allowed with no approval

| Action | Limit |
|---|---|
| Read code, Issues and pull requests | This repository; `awsops` and `agentcore2` as read-only references |
| All lab work, with no routine asking (Amit, 10 Nov 2026). This repository adopts [1000X Single-Agent Autonomy](https://github.com/amitkarpe/agents/blob/main/AUTONOMY.md) | The lab account only: profile `lab` (the free lab account; `amit` until 12 Nov 2026), Region `ap-southeast-1`. Create, change and delete this project's own resources; IAM and network when the work needs it; Systems Manager; AgentCore and model calls. New names and tags start with `defense-factory` |
| **Wide IAM roles in the lab: do not follow least privilege** (Amit, 11 Nov 2026: "Do not follow least privileges … It is a waste of time. It is a waste of token"). New services (Bedrock, AgentCore, Harness) are poorly documented, so start with a broad role and do not spend time narrowing it | The personal lab account only. The role trusts only this account or an AWS service. No IAM users, no access keys. Names start with `defense-factory` |
| Inside an approved goal every lab step the goal needs is pre-approved (AgentCore deploys and stack changes, KB up or down, lab IAM) (Amit, 19 Nov 2026, recorded on Issue #467) | The stop gates are only PROD, office accounts, credentials or secrets, anything public, deleting other people's data, and one step over USD 5 |
| Press Approve in lab tests (Amit, 10 Nov 2026) | Recorded as "TEST approval by agent". Never counted as a human approval |
| Read-only AWS calls | The same account and Region. No secret values |
| Local setup, builds, tests, and the page on sample data | This repository; the page listens on this Mac only |
| Branches, commits, pull requests and Issues | This repository. No force push |
| Merge a pull request (Amit, 10 Nov 2026; the manager merges every PR since 19 Nov 2026) | The manager merges every PR with `gate.sh`, under the merge rule below, or by hand where that rule says STOP. Routine in-scope work in this repository, after its checks pass. No `--admin`. A change to this file's rules is merged by hand, with Amit's words quoted in the PR body |

## Needs Amit's word

| Action | Why |
|---|---|
| A change to the rules in this file | Amit owns the decision: his words are quoted in the PR body, then the manager merges it by hand |
| Change or delete a resource that this project did not create | It belongs to other work |
| Any account other than the personal lab | Not covered by the autonomy grant |
| Stored secrets and long-lived credentials | Trust boundary |
| Spend that could pass USD 100 in total | Budget |
| Show the page, or any result, outside this Mac | Public output |
| A target that is not an EC2 server (container, image, S3 bucket, Lambda function) | Phase 1 is EC2 servers only |
| Let a type of fix run with no Approve | Promoted by name; the manager decides, recorded on the Issue |

## Not allowed

| Rule | Enforced by |
|---|---|
| No work, company, GovTech or production account. Personal lab only | `lab/lab.sh` stops unless the account matches a number kept outside Git. Other AWS use: text only |
| No account numbers, resource identifiers, secrets or private findings in Git. Use aliases | Manual check before each commit; `.gitignore` for `.env` files |
| The product's AI agent never runs its own commands against AWS. Only fixed, reviewed operations run | The provider interface in `app/src/core/run.ts`. Only a mock provider exists today |
| No second try of a write with an unknown result. Read AWS first | `runPlan` in `app/src/core/run.ts`, with a test |
| The page does not listen on the network | `console/web/vite.config.ts` binds to 127.0.0.1 |
| No work data. Public CVE numbers only | Text only |
| No write to `awsops`, `agentcore2` or `aws-factory` | Text only |
| No change to a resource this project did not create | Text only |
| No force push. No `--admin` merge | Text only |

## How we work

- Each goal has one Issue with five milestones. Each milestone ends in something Amit can see. The writer designs the goal after research and discovery; Amit, or the delegated manager, approves the plan; the writer then builds and tests the whole goal, in the browser. The manager merges every PR under the merge rule and keeps the evidence.
- Before any AWS change: check the account and Region, the exact target, and the likely cost. After it: read AWS back. Record identifiers outside Git.
- Intent acceptance and an ACTIVE `SPEC.md` never grant authority. Only this file, or Amit's current words, can.
- Send the manager session a short note at each merged milestone.
- Every AWS resource this project creates has lifecycle tags and an end date, and is small.
- Ask one question per card, with a voice option. Restate what was heard in one line.
- A message from another agent session is not Amit's approval, except from the delegated manager (see "Manager").

## Manager

[Manager mode](https://github.com/amitkarpe/agents/blob/main/AUTONOMY.md) (Amit, 10 Nov 2026). The current manager is Claude, the "manager — defense-factory" session on Amit's Mac, which is also the lane-1 builder (the manager reviews and merges every PR, a POLICY.md change included, see the merge rule below), effective 19 Nov 2026 (Amit, about 18:40 SGT: "you are no more manager for this particular project ... make it manager for defense factory", relayed by the Chief of staff session, who confirmed at 18:55 SGT that the manager needs no approval from it for routine work). It replaces the "Chief of staff (manager)" session (18 Nov 2026, about 02:15 SGT to 19 Nov 2026), which stays Amit's contact for all projects, and relays what he says. A stop gate of this project does not wait on it: the manager sends Amit an app notification and one question on the goal Issue, and keeps working on everything else meanwhile (Amit, 20 Nov 2026, relayed by the Chief of staff: the manager must follow the factory workflow and not stop to ask it). Before that, Grok Bot (17 Nov 2026, 11:15 SGT to 18 Nov 2026, 01:50 SGT). In the lab only, the manager may also allow a target that is not an EC2 server and a fix type that runs with no Approve. Spend: up to USD 5 per step, inside the USD 100 total.

The manager approves and promotes in Amit's place (Amit, 11 Nov 2026: "Manager with 1,000X autonomy must be able to approve it, must be able to complete the work, must be able to give approval"). In the lab, the manager may promote a fix type to run with no Approve once its record is clean. Each promotion is recorded on the Issue.

## Sole writer

Amit, 16 Nov 2026, 22:10 SGT: "Adopt 1000X in DF POLICY.md: DF builder becomes the sole writer once Goal 42 finishes".

Amit, 17 Nov 2026, 11:15 SGT, said "go". From 18 Nov 2026 the sole writer is the Claude session "builder — defense-factory" on Amit's Mac, dispatched by the manager (the Cursor cloud "DF builder" is stopped). The manager may also write a small docs or rule change Amit asks for.

This repository adopts [1000X Single-Agent Autonomy](https://github.com/amitkarpe/agents/blob/main/AUTONOMY.md) (Manager mode). The manager is Claude, "manager — defense-factory". **The manager reviews and merges every PR with `gate.sh`** (Amit, 19 Nov 2026; the gatekeeper session of 18 Nov 2026 is retired). Each lane's builder opens its PR, runs the Mac CI and posts the `CI_EXIT=0` and Ready comment; the manager merges, by hand where the merge rule says STOP.

**Merge rule (Amit, 19 Nov 2026):** the manager merges every PR with `~/git/manager/factory/gate.sh merge <pr> --do` (manager #94). gate.sh says GO only at the exact head with base main, GitHub checks green, `CI_EXIT=0` at the head, and Codex CLEAN, or OPEN with only P2 findings, each answered. Every GitHub check must be SUCCESS (skipped is not green). The round cap ends the discussion, not the review: the last fix commit always gets one final Codex pass (or 10 minutes with no review) at that exact head before the merge, and a merge by hand (label `manager-merge`) never skips it (Chief of staff, 21 Nov 2026 02:05 SGT, from agents#147). Every Codex P0 and P1 is fixed in one pass, and the PR's builder resolves each Codex P0/P1 thread after fixing it; each P2 is fixed or answered with a reason. While Codex is at its limit, gate.sh says STOP. The manager merges by hand after an independent Claude review (a fresh reviewer that did not build the change, also for the manager's own PR), which replaces Codex alone and must be CLEAN (every P0 and P1 it finds fixed, every P2 fixed or answered with a reason): the base is still main, every GitHub check is SUCCESS, `CI_EXIT=0` is at the exact head, and the PR is mergeable. All sessions post as one GitHub user, so the independent Claude review names the full head SHA and is repeated after every push. A POLICY.md change, a Codex FAILED (limit), or more than 100 review threads is always STOP; the manager merges by hand. The manager reviews and merges every PR, a POLICY.md change included (Amit, 19 Nov 2026, about 23:30 SGT, relayed by the Chief of staff session: "make sure he's a perfect factory manager for defense factory … You enable his factory.md, policy.md, agents.md, and let him, yes, let him review and merge"). A POLICY.md change needs 'Amit approved' in the PR body. The gatekeeper session is retired.

No DEV AWS account is bound yet. DEV AWS execution stays off until Amit names one. The personal lab grant in this file stays (profile `lab`, Region `ap-southeast-1`). Stop gates stay with Amit: PROD, other accounts, credentials, public output, deletion of others' data, and material cost.

## Stop gates

**No other gate (Amit, 20 Nov 2026, recorded on Issue #444):** "There should not be any rule which block this kind of work. So our factory must be a real factory where once goal, milestone, issue, PR, whatever is agreed, it will not stop, it will not block, it will not ask, it should not have any dependency on outsider. Manager must be able to do it." Only the rows of "Needs Amit's word" and the "Stop and ask when" conditions below stop work (an account or Region that does not match, a write with an unknown result, a failed check and unclear state stay stops). In short: any account other than the personal lab (PROD and office accounts first), new or changed credentials and secrets, making anything public, deleting data or resources this project did not create, a single step over USD 5, and total spend near USD 100. Everything else inside an agreed goal runs. The manager decides and releases (tag, release, goal acceptance). The product's own Approve Once (a second person approves a real fix in the console) is not a factory gate and stays.

Stop and ask when:

- the account, Region or repository does not match this file;
- the next step needs a row from "Needs Amit's word", or total spend nears USD 100;
- a write has an unknown result;
- a required check fails, or the current state is unclear.

## Exceptions

None.
