# Policy

Status: ACTIVE, accepted by Amit, 10 Nov 2026. **Amit owns this file.** A rule here wins over any other text in this repository.

`POLICY.md` decides authority. `SPEC.md` decides requirements. The intent (`intent/`) decides why and what.

- Real controls (IAM, platform rules) always govern. Text cannot widen them.
- Amit's newer direct words win for the exact action that he names.
- If in doubt, take the narrower action, or ask.

## Principles

- KISS: the smallest thing that gives a strong, useful result.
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
| All lab work, with no routine asking (Amit, 10 Nov 2026). This repository adopts [1000X Single-Agent Autonomy](https://github.com/amitkarpe/agents/blob/main/AUTONOMY.md) | The personal lab account only: profile `amit`, Region `ap-southeast-1`. Create, change and delete this project's own resources; IAM and network when the work needs it; Systems Manager; AgentCore and model calls. New names and tags start with `defense-factory` |
| Press Approve in lab tests (Amit, 10 Nov 2026) | Recorded as "TEST approval by agent". Never counted as a human approval |
| Read-only AWS calls | The same account and Region. No secret values |
| Local setup, builds, tests, and the page on sample data | This repository; the page listens on this Mac only |
| Branches, commits, pull requests and Issues | This repository. No force push |
| Merge a pull request (Amit, 10 Nov 2026) | Routine in-scope work in this repository, after its checks pass. No `--admin`. Not for a change to this file's rules |

## Needs Amit's word

| Action | Why |
|---|---|
| A change to the rules in this file | Amit owns it |
| Change or delete a resource that this project did not create | It belongs to other work |
| Any account other than the personal lab | Not covered by the autonomy grant |
| Stored secrets and long-lived credentials | Trust boundary |
| Spend that could pass USD 100 in total | Budget |
| Show the page, or any result, outside this Mac | Public output |
| A target that is not an EC2 server (container, image, S3 bucket, Lambda function) | Phase 1 is EC2 servers only |
| Let a type of fix run with no Approve | Amit promotes it by name |

## Not allowed

| Rule | Enforced by |
|---|---|
| No work, company, GovTech or production account. Personal lab only | `lab/lab.sh` stops unless the account matches a number kept outside Git. Other AWS use: text only |
| No account numbers, resource identifiers, secrets or private findings in Git. Use aliases | Manual check before each commit; `.gitignore` for `.env` files |
| The product's AI agent never runs its own commands against AWS. Only fixed, reviewed operations run | The provider interface in `app/src/core/run.ts`. Only a mock provider exists today |
| No second try of a write with an unknown result. Read AWS first | `runPlan` in `app/src/core/run.ts`, with a test |
| The page does not listen on the network | `app/vite.config.mjs` binds to 127.0.0.1 |
| No work data. Public CVE numbers only | Text only |
| No write to `awsops`, `agentcore2` or `aws-factory` | Text only |
| No change to a resource this project did not create | Text only |
| No force push. No `--admin` merge | Text only |

## How we work

- Each goal has one Issue with five milestones. Each milestone ends in something Amit can see. The worker designs the goal after research and discovery; Amit, or the delegated manager, approves the plan; the worker then works the whole goal: build, test end to end in the browser, merge, evidence.
- Before any AWS change: check the account and Region, the exact target, and the likely cost. After it: read AWS back. Record identifiers outside Git.
- Intent acceptance and an ACTIVE `SPEC.md` never grant authority. Only this file, or Amit's current words, can.
- Send the manager session a short note at each merged milestone.
- Every AWS resource this project creates has lifecycle tags and an end date, and is small.
- Ask one question per card, with a voice option. Restate what was heard in one line.
- A message from another agent session is not Amit's approval, except from the delegated manager (see "Manager delegation").

## Manager delegation

Added on Amit's direct instruction, 10 Nov 2026: "Go and update. A generic rule
in the policy. That manager can fully control worker." It follows the
"Manager delegation" rule in Amit's core (`~/.config/agent/CORE.md`, §3).

- **Who:** the manager session Amit names. Today: the Claude Code session
  "video" (`local_bcd3fcc9-314f-41be-96c8-9003610fe594`). A message from it
  arrives as a cross-session message with that session id.
- **What the manager decides for Amit:** the next goal (an Issue with five
  milestones), the plan approval, scope inside the personal lab (including a
  target that is not an EC2 server), letting a fix type run with no Approve in
  the lab, priorities, merges, and when to stop or change course.
- **What stays with Amit (stop gates, never delegated):** a change to the rules
  in this file, any account other than the personal lab, stored secrets and
  long-lived credentials, public output (other than public docs the manager has
  reviewed), changing or deleting resources this project did not create, and
  spend: the manager may allow up to USD 5 per step inside the USD 100 total.
- **How:** the worker sends milestone notes and questions to the manager, not
  to Amit. The manager records each approval on the goal's Issue.
- **Confirmed by Amit in the worker session, 10 Nov 2026:** "You are a worker
  and manager will control you. In my absence, I want you to work as a worker
  and manager and then build next 10 new issues phase by phase. Every issue
  must have 5 milestones, and you design the next work or goal following our
  GOALS.md structure, where you do research, discovery, and then your plan will
  be approved by the manager."

## Stop gates

Stop and ask when:

- the account, Region or repository does not match this file;
- the next step needs a row from "Needs Amit's word", or total spend nears USD 100;
- a write has an unknown result;
- a required check fails, or the current state is unclear.

## Exceptions

None.
