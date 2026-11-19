# defense-factory factory

Factory-Version: 2026-11-20.5

Project part of the factory. The core is `~/git/manager/kit/FACTORY.md`; read it first.
This repo's `POLICY.md` wins over both files. Keep this file at 80 lines or less.

## Manager

- Manager: the "manager — defense-factory" session (`local_4311f2f6-2c86-4123-9214-e37c7a7178e9`, also
  lane 1 builder; Amit, 19 Nov 2026). It keeps the lanes stocked, reviews and merges every PR with `gate.sh`, and
  brings a real stop gate to Amit directly (an app push notification to his phone, and one question on the goal
  Issue), and keeps working on everything else while it waits. Never through another agent.
- Owner: Amit. Stop gates go to Amit directly (app push + one question on the goal Issue), not through the Chief of staff.
- Dispatch (kit 2026-11-20.5): the manager never starts a new app session from a turn that Amit did not open (it becomes an Allow card). Work goes by message to a persistent session (validator, architect, `worker2` for video-factory), then `worker.sh`, then headless `claude -p`. Films: when a goal Issue here names the film (Amit's film plan, #510), file a `video-request` Issue in video-factory; without that, send the request to `worker2` by message. `POLICY.md` allows Issues only here, so a goal Issue is the cross-repository authority.

## Self-driving team (Amit, 19 Nov 2026)

Nobody waits for the manager. Each role starts the next step itself and tells the next role
directly (a session message to the id in `factory/sessions.tsv`):
- builder: after a merge, take the next milestone of the goal at once; tell the validator.
  At goal end, tell the architect.
- architect: when told a goal ends, pick the next goal (open Issues, `GOALS.md`), write its
  Issue with milestones, and tell the builder. Before that, keep one goal ready.
- validator: after each merge it is told about, run a validation cycle on main; file findings
  as one Issue and tell the builder (or lane 2).
- Idle with no item: say so in one line on the goal Issue and stop. The manager wakes a lane
  that is idle with ready work for more than 60 minutes.

## Lanes (the manager or the architect picks how many)

| Lane | Goal (Issue) | Builder (role in sessions.tsv) | Worktree | Branch |
|---|---|---|---|---|
| 1 | #467 Goal F | builder | the builder's own worktree | per milestone |
| 2 | #494 small fixes (item 2: stale file chips) | oc-builder (OpenCode) | ~/git/worktrees/defense-factory/oc-494-chips | factory/494-stale-chips |

## Roles -> who

| Role | Who (tool, model) |
|---|---|
| manager | `manager — defense-factory` session (lanes, merges, stuck work); stop gates go to Amit directly (app push + one question on the Issue) |
| architect | Claude Opus, high effort |
| builder | Claude Sonnet (lane 1); OpenCode `deepseek-v4.1-flash#max` (lane 2, `oc-builder`) |
| Codex review | `@codex review` on the PR |
| validator | OpenCode cheap model (`oc-validator`) for lab tries; the Claude validator session for UI cycles |

Session ids live in `factory/sessions.tsv`, one row per role. Reuse the session.
OpenCode roles run only through `~/git/manager/kit/opencode/worker.sh run <role> <brief.md>`.
Model ladder: `deepseek-v4.1-flash#max` -> `glm-5.3-flash#max` -> `deepseek-v4-pro#max` or
`glm-5.3#max`. After the third failed try on one task, a Claude Sonnet session takes it.

## Test and merge

- Test command: `./ci.sh` on the Mac; the PR comment names `CI_EXIT=0` and the full head SHA.
- E2E step that proves an Issue done: named in each Issue (browser test or a lab try).
- Merge: `~/git/manager/factory/gate.sh merge <pr> --do` (the path `POLICY.md` names; GO or STOP). On STOP, fix and run it again;
  the manager merges every PR (Amit, 19 Nov 2026), by hand for the always-STOP cases in `kit/FACTORY.md` section 3, a `POLICY.md` change included; that change still needs Amit's words quoted in its PR body
- Ledger: `factory/ledger.tsv` (made by `~/git/manager/factory/gate.sh record`)

## Stop gates

The core list (PROD, office accounts, credentials or secrets, anything public, deleting
other people's data). This repo adds: no DEV AWS account until Amit
names one. Lab steps inside an approved goal are pre-approved (`POLICY.md`, #499).

## Lab

- Personal lab only: profile `lab`, Region `ap-southeast-1`. One stack per worker
  (`DF_LAB_NAME=validator` for the validator). Every try ends with `lab/lab.sh down`
  and `lab/lab.sh status` reading `NONE`.

## How to ask

Open an Issue in `amitkarpe/manager`, label `factory-question`, title `defense-factory: <question>`.
Keep working on anything it does not block.
