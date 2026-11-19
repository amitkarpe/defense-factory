# defense-factory factory

Factory-Version: 2026-11-19.1

Project part of the factory. The core is `~/git/manager/kit/FACTORY.md`; read it first.
This repo's `POLICY.md` wins over both files. Keep this file at 80 lines or less.

## Manager

- Manager (chief of staff) for this repo: the Claude "Chief of staff (manager)" session in `amitkarpe/manager`.
- Owner: Amit. Stop gates go to Amit as one question, through the manager.

## Lanes (at most 3)

| Lane | Goal (Issue) | Builder (role in sessions.tsv) | Worktree | Branch |
|---|---|---|---|---|
| 1 | #467 Goal F | builder | the builder's own worktree | per milestone |
| 2 | #493 small cleanup (factory pilot) | oc-builder (OpenCode) | ~/git/worktrees/defense-factory/factory-pilot | factory/pilot |

## Roles -> who

| Role | Who (tool, model) |
|---|---|
| manager | Claude session in amitkarpe/manager |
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
  only the manager merges by hand, for the three always-STOP cases in `kit/FACTORY.md` section 3
- Ledger: `factory/ledger.tsv` (made by `~/git/manager/factory/gate.sh record`)

## Stop gates

The core list (PROD, office accounts, credentials or secrets, anything public, deleting
other people's data, one step over USD 5). This repo adds: no DEV AWS account until Amit
names one. Lab steps inside an approved goal are pre-approved (`POLICY.md`, #499).

## Lab

- Personal lab only: profile `lab`, Region `ap-southeast-1`. One stack per worker
  (`DF_LAB_NAME=validator` for the validator). Every try ends with `lab/lab.sh down`
  and `lab/lab.sh status` reading `NONE`.

## How to ask

Open an Issue in `amitkarpe/manager`, label `factory-question`, title `defense-factory: <question>`.
Keep working on anything it does not block.
