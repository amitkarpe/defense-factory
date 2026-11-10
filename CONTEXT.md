# Context

Status: INITIALIZED

> `CONTEXT.md` is current-only recovery state. Do not keep milestone history, old resource IDs, completed plans, or chat transcripts here. Use Git history, closed Issues/PRs, or `docs/history/` for history.

## Project Identity

- Project: Defense Factory
- Primary Repository: `amitkarpe/defense-factory` (private)
- Primary Directory: `~/git/defense-factory`
- Read-only references: `amitkarpe/awsops`, `mytestlab123/agentcore2` (harvest proven parts only; no writes there)
- Not related: `amitkarpe/aws-factory` (separate project; do not touch)

## Current Truth

- First intent is ACCEPTED (10 Nov 2026): `intent/0001-project-bootstrap/intent.md`.
- Authority: `POLICY.md` (ACTIVE). 1000X Single-Agent Autonomy applies in the personal lab only. `SPEC.md` holds requirements only.
- Goal 1 is done: the page on sample data (`app/`), self-deleting lab servers from code (`lab/`).
- Goal 2 (Issue #8) is built: a local bridge (`bridge/`) connects the page to the lab. Drop, real match from Amazon Inspector, Approve, real fix through two fixed Systems Manager commands, read-back, proof, and a log on disk. An AI agent on Amazon Bedrock AgentCore reads free-text notices.
- Run it: `lab/lab.sh up`, then `npm run lab` in `app/`, then open http://127.0.0.1:4400. Whole loop with nobody clicking: `lab/e2e.sh`.
- The lab log is on the Mac, outside Git: `~/.local/share/defense-factory/ledger.jsonl`.
- In the lab account this project owns: stack `defense-factory-lab` (only while servers are up) and stack `defense-factory-agent` with the agent `defense_factory_advisory_reader`. Nothing else was created or changed.

## Active Work

- Issue: #8 (Goal 2). Evidence per milestone is recorded there.
- Open: Amit's own five-minute try, twice, is the final acceptance.
- Blocker: none

## Next Action

- Amit tries the loop himself. Then pick Goal 3 from `ROADMAP.md`.

## Restart

A fresh session should begin with `AGENTS.md` and the active Issue/PR when one exists.

Load `CONTEXT.md` only when current-state/recovery context is missing, stale, or needed to restore repository bindings. Then load any other conditional file required by the `AGENTS.md` read contract and continue.
