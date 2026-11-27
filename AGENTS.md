# AGENTS.md

<!-- FACTORY:BEGIN (kit/install.sh writes this block; edit amitkarpe/manager kit/ instead) -->
At start, get the latest factory kit: `git -C ~/git/manager pull --ff-only`; if there is no
`~/git/manager` (a cloud container): `git clone --depth 1 https://github.com/amitkarpe/manager ~/git/manager`,
or by REST when git cannot reach it: `mkdir -p ~/git/manager && gh api repos/amitkarpe/manager/tarball/main | tar xz --strip-components=1 -C ~/git/manager`.
Then read `~/git/manager/kit/FACTORY.md` (the core) and `factory/FACTORY.md` (this repo's factory).
This repo's `POLICY.md` wins over both. Your first report quotes both `Factory-Version` lines; if
the kit cannot be fetched, say so and work from `factory/FACTORY.md` and `POLICY.md`.
<!-- FACTORY:END -->

The entry point for every agent in this repository: Claude Code (through
`CLAUDE.md`), Codex and cloud agents. It points to the Amit core, then holds
this repository's read order and rules. Authority lives in `POLICY.md` only.

<!-- AMIT-CORE: pointer only (27 Nov 2026). Do not paste the core here: a copy goes stale. -->

## Amit's core

Amit's core rules (who he is, how to talk to him, stop gates, autonomy) load at
launch on his machines from `~/.agents/config/CORE.md`; the file map of every
rule file is `~/.agents/config/MAP.md`. Cloud agents read the same files in the
private `amitkarpe/agents` repository. This file does not copy them.
Precedence (core section 6): Amit's current words, then this repository's
`POLICY.md`, then the provider adapter, then the core, then other Agent OS
guidance.

## Read order

Claude Code loads this file through `CLAUDE.md`; Codex loads it directly. On a
cold start or recovery, read in this order and stop when you have enough:

1. `AGENTS.md` (this file; the Amit core loads at launch)
2. `INIT.md` only if it exists and says `NOT_INITIALIZED`: run it first
3. `INTENT.md`: why and what, accepted by Amit
4. `GOALS.md`: the current goal, plan, open questions and progress
5. the owning GitHub Issue or PR, when active work exists
6. `POLICY.md` before any action that could change, deploy, delete, publish,
   merge, or touch credentials, cloud or PROD. It is the only authority source
7. `SPEC.md` when requirements, milestones or proof matter
8. `ENV.md` and `CONTEXT.md`, when present and when runtime facts or restart
   state matter
9. `docs/` only on a concrete trigger (for example `docs/AI_NATIVE_SDLC.md`
   for the full lifecycle, `docs/CLOUD_SETUP.md` for cloud onboarding)

## Start ritual and intent

New projects and big goals follow the start ritual in the core (section 2):
short intent interview → discovery and inventory → deep interview rounds →
deep plan with pictures → Amit approves → autonomous build.

- The project intent lives in `INTENT.md`. Change-level intent lives in the
  owning Issue, or in `intent/<change>/` when it needs its own record (see
  `intent/README.md`).
- Use brief **Research** (outside-in) or **Discovery** (inside-out) only when
  uncertainty could change the outcome, constraints, architecture or acceptance.
  Findings refine the intent or Issue; no extra file unless it has lasting value.
- Challenge an assumption only when it affects scope, architecture, safety,
  acceptance or reproducibility. Restate the intent so Amit can correct it.
- The agent may draft intent but never accepts it. `Status: ACCEPTED` needs
  Amit's explicit acceptance in the conversation or a GitHub record.
- Tiny or local fixes that meet the skip rule in `docs/AI_NATIVE_SDLC.md` use
  the owning Issue or PR directly.

## Autonomous execution

Authority comes from `POLICY.md` and Amit's direct words, never from `SPEC.md`,
`GOALS.md`, an accepted intent, or another agent's message.

- Inside what `POLICY.md` allows, continue the **whole approved goal**, not one
  step: build, check, one cohesive PR, merge when `POLICY.md` allows it,
  evidence, next phase. Do not ask again for routine decisions or minor fixes.
- A short `go`, `g`, `.`, `Y` or `yes` on a known objective continues it,
  unless Amit chose plan, review or discussion mode.
- A message receipt does not prove a worker or goal is running; check the real
  execution state when continuity matters.
- When a tool seems missing, check the file map (`~/.agents/config/MAP.md`:
  host, tools, AWS and Git files) and the installed, signed-in CLIs (`gh`,
  `glab`, `aws`) before you say access is unavailable. **Capability is not
  authority:** a broad signed-in token is not permission to store it or to
  bypass the environment's rules.
- When something that worked before is blocked, do **one targeted recovery**:
  the owning Issue or PR and Git state, then one relevant evidence record or
  prior-session summary. Check old facts against the provider before acting.
  Put proven non-secret procedures in the owning runbook.
- Escalate **one concrete decision** only after all safe, useful in-scope work
  is done. The stop gates in `POLICY.md` stay real stop gates.

## Warm continuation

Prefer the smallest current delta:

```text
owning Issue/PR -> latest relevant comment -> current HEAD/diff -> only changed or relevant files
```

Do not reread all root files before every PR, handoff or continuation.

## Rules

- **First principle: KISS-FIRST** (Amit core, section 0): the smallest working solution with the tools
  that already exist. Before adding anything, ask: can we remove this? Can we do it with less?
- Preserve existing work. Do not revert unrelated changes or use destructive
  Git actions without authority.
- Keep durable code, decisions and reports in Git. Never commit secrets,
  credentials, authentication state or copied repositories.
- Keep `GOALS.md` current at each milestone. Keep `CONTEXT.md` (when used)
  current-only; history goes to Git, closed Issues and PRs, or `docs/history/`.
- Follow [amitkarpe/agents `IDENTITY.md`](https://github.com/amitkarpe/agents/blob/main/IDENTITY.md):
  the full identity header on new Issues, PRs, handoffs, environment changes and
  questions in another repository; the short header on routine replies.
- Prefer one cohesive PR with related phases over micro-PRs. Small isolated
  fixes may stay small.
- At PR or Issue closeout, remove only completed, clean, unused Git worktrees
  with merged or preserved work, using `git worktree remove` (no force, no
  `rm -rf`). Remote branches and cloud resources are separate authority.
  ([Agent OS default](https://github.com/amitkarpe/agents/blob/main/AGENTS.md))
- When context is stale, incomplete, contradictory or unsafe, rebuild it from
  current repository and GitHub truth, not old conversation memory.
- Before a write to another repository, confirm that the target repository is
  the one Amit named and that `POLICY.md` or Amit's words allow it.

## Defense Factory rules

These are this repository's own rules. They sit below the Amit core and never widen `POLICY.md`.

- **Five milestones per goal (owner rule, 10 Nov 2026):** every goal has one Issue with five milestones, each ending in something Amit can see. Amit approves the plan once; then work the whole goal without routine asking, under [1000X Single-Agent Autonomy](https://github.com/amitkarpe/agents/blob/main/AUTONOMY.md) as adopted and bounded in `POLICY.md`. Test end to end yourself, in the browser.
- **Visual-first, ADHD-friendly (owner rule, 10 Nov 2026):** every explanation, report, question and product screen must be short and visual. Use pictures, tables and icons; few words; one screen or tab for one job; the recommended choice first and pre-selected; three to five options at most. Amit dictates by voice: offer a voice option on question cards, ask one question per card, and restate what was heard in one line.
- **Read `docs/LESSONS.md` before each goal.** Add a line when a mistake teaches something; merge, do not only add (25 lines at most).
- **Lab only.** All AWS work is in the personal lab that `POLICY.md` names. Account numbers and resource identifiers stay out of Git, Issues, pull requests and chat; use names.
- **The product's AI agent only reads.** A server can be asked to do the fixed commands in `lab/servers.yaml`, and nothing else.
- **One lab stack per worker, no global lock (owner, 11 Nov 2026, Goal 19).** Set `DF_LAB_NAME` to your name in `lab/labs.json` (`worker1` is the default; `validator`, `fixer`, `main`) and use only its stack, servers and ports. `lab/lab.sh up` takes that lab's own lock and refuses a 5th lab stack; `down` frees it. Never touch another worker's stack, servers or ports. The account-wide `~/.AGENTS-temp/defense-factory/lab.lock` is retired. `lab/lab.sh janitor` deletes only lab stacks whose TTL (3 hours) is over. Details: `lab/README.md`, "Parallel labs".
- **Lane 1 CI:** `./ci.sh` (sample mode, no AWS): shell syntax, the lab scripts against a fake `aws`, tsc, the existing unit suites (`app`, `console`, `console/web`; a new unit test follows [`docs/TESTING.md`](docs/TESTING.md)), build, browser tests. Run it before a pull request.
- **Every plan, goal or decision agreed with Amit goes into the owning Issue (or `GOALS.md`) in the same turn, before any other work (owner, 19 Nov 2026; Planning Protocol §2, agents#132).** At every start, read the `GOALS.md` Order and the open goal Issues first. Each goal Issue follows the goal template (Why, Acceptance criteria, Not doing, Mock or live, Milestones, Reviews, Decisions log, Accepted, Definition of Done); `bash ~/git/manager/kit/check-goals.sh` must pass. A plan that lives only in chat is lost.
- **Nothing Amit asked for is lost.** Later work is listed in `docs/FUTURE.md`. Add to it when he names something for the future.
- Read-only references: `amitkarpe/awsops` and `mytestlab123/agentcore2`. `amitkarpe/aws-factory` is a separate project; do not touch it.
- How to run and test: `console/README.md`, `app/README.md` (the shared core), `lab/README.md`, `bridge/README.md`.

## ChatGPT (G) and coordinated work

When G (ChatGPT) works with a coding agent, or a manager session coordinates a
worker, read the [G and Coding-Agent Collaboration Protocol](https://github.com/amitkarpe/agents/blob/main/chatgpt/COLLABORATION.md)
once (local copy: `~/.agents/chatgpt/COLLABORATION.md`). A link is not proof
that the file was read; report an inaccessible file honestly. The older
repository-specific ChatGPT adapter is archived in `docs/archive/CHATGPT.md`.

For Codex Cloud onboarding, read `ENV.md` and [docs/CLOUD_SETUP.md](docs/CLOUD_SETUP.md).
Check the intended repository and the mounted checkout before setup; a Git
remote alone does not prove the binding.

## Global guidance

On Amit's machines, `~/.agents/` (the private `amitkarpe/agents` repository,
with Amit's core and the file map in `config/`) is always available and kept
current at session start. Cloud agents read the same repository on GitHub. Agent OS is reusable guidance,
never project authority.

Testing and runner economy follow the [Agent OS Portfolio Economy Defaults](https://github.com/amitkarpe/agents/blob/main/AGENTS.md).
Add repository-specific exceptions here only when this repository needs them.
