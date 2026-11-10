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
- Goal record: `GOALS.md`, Goal 1 (Phase 1, EC2 servers only).
- No product code exists yet.
- Lab (profile `amit`, Singapore): read-only inventory done on 10 Nov 2026. No running servers; Inspector on; no patching set up; AgentCore harnesses ready. Details are in the intent.
- No AWS write, IAM or OIDC change has been made by this project.

## Active Work

- Issue: none
- PR: #1 (INIT: intent, goal record, repository contracts)
- Current milestone: bootstrap complete; Phase 1 build not started
- Blocker: Amit's OK to start the build

## Next Action

- On Amit's OK: build step 1 of `GOALS.md` (the page on sample data; no AWS).

## Restart

A fresh session should begin with `AGENTS.md` and the active Issue/PR when one exists.

Load `CONTEXT.md` only when current-state/recovery context is missing, stale, or needed to restore repository bindings. Then load any other conditional file required by the `AGENTS.md` read contract and continue.
