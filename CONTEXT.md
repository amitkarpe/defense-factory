# Context

Status: INITIALIZED

> `CONTEXT.md` is current-only recovery state. Do not keep milestone history, old resource IDs, completed plans, or chat transcripts here. Use Git history, closed Issues/PRs, or `docs/history/` for history.

## Project Identity

- Project: Defense Factory
- Primary Repository: `amitkarpe/defense-factory` (public since 2 Dec 2026; what may be written here: [#591](https://github.com/amitkarpe/defense-factory/issues/591))
- Primary Directory: `~/git/defense-factory`
- Read-only references: `amitkarpe/awsops`, `mytestlab123/agentcore2` (harvest proven parts only; no writes there)
- Not related: `amitkarpe/aws-factory` (separate project; do not touch)

## Current Truth

- Intent is ACCEPTED (10 Nov 2026): `INTENT.md`. Authority: `POLICY.md` (ACTIVE). 1000X Single-Agent Autonomy applies in the personal lab only. `SPEC.md` holds requirements only.
- Latest release: v0.13.0 (23 Nov 2026). What it does and what is NOT PROVEN: `GOALS.md` ("What Defense Factory does today") and `docs/releases/INDEX.md`.
- The console (`console/`) is the one page; `app/` keeps only the shared core (`src/core/`, `backend.ts`, sample data); `bridge/` is the local bridge to the lab; `lab/` makes the lab from code.
- Run it: `lab/lab.sh up`, then `npm run lab` in `app/`, then open the console at http://127.0.0.1:4400 (the lab `worker1`; another `DF_LAB_NAME` has its own ports, `lab/labs.json`). Checks with no AWS: `./ci.sh`. Whole loop with nobody clicking: `lab/e2e.sh`.
- The lab log is on the Mac, outside Git: `~/.local/share/defense-factory/ledger.jsonl`.
- In the lab account this project owns: one stack per worker, `defense-factory-lab-<name>` (only while servers are up; `DF_LAB_NAME`, default `worker1`), stack `defense-factory-agent` with the agent `defense_factory_advisory_reader`, and the bridge role `defense-factory-bridge`.
- The AI reader is offered no tool: `allowedTools` is `no_tools_allowed` on the harness and in every call (`lab/agent.sh status` checks it). AgentCore offers a `shell` and a file tool by default; keep this setting.

## Active Work

- Goal M ([#574](https://github.com/amitkarpe/defense-factory/issues/574)): a delete-first tidy, no new features. Done (23 Nov 2026). Hold until Amit or the chief of staff sends a goal.
- Blocker: none.

## Next Action

- Hold: no goal is queued. Times for people are in SGT.

## Restart

A fresh session should begin with `AGENTS.md` and the active Issue/PR when one exists.

Load `CONTEXT.md` only when current-state/recovery context is missing, stale, or needed to restore repository bindings. Then load any other conditional file required by the `AGENTS.md` read contract and continue.
