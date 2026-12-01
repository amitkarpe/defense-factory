# Defense Factory

One calm page for cloud security work: drop a security advisory, see the affected servers, approve once, and get proof that the fix ran and was checked.

```
drop advisory -> affected servers -> Approve once -> fix runs -> re-check -> proof page
```

To try the page (the console) on sample data, see `app/README.md`.

Phase 1 covers EC2 servers in a personal lab. See `INTENT.md` and `GOALS.md`.

## Start Here

For agents, `AGENTS.md` is the single entry point (Claude Code reaches it through `CLAUDE.md`). It carries a copy of the Amit core, so every agent, including cloud agents, knows how Amit works.

| File | Job | Needed |
|---|---|---|
| `README.md` | What this is, for people | Always |
| `AGENTS.md` | Agent entry: the Amit core, read order, rules | Always |
| `CLAUDE.md` | One line: `@AGENTS.md`, so Claude Code loads it | Always |
| `INTENT.md` | Why and what, accepted by the owner | Always |
| `POLICY.md` | The one authority source: allowed, needs the owner's word, not allowed, stop gates | Always |
| `SECURITY.md` | What is trusted, what must never happen, and how a finding is judged. A guide; `POLICY.md` wins | Before a security change or review |
| `SPEC.md` | Requirements and proof | Always |
| `GOALS.md` | The live goal, plan, questions for the owner, progress | Always |
| `ENV.md` | Runtime, tool and cloud facts | When needed |
| `CONTEXT.md` | Current state for restart across many sessions | When needed |
| `INIT.md` | One-time setup. Done for this repository | Kept as a record |
| `intent/` | Change-level intent records, and the first interview | When a change needs one |
| `console/`, `app/`, `bridge/`, `lab/` | The page (the console), the shared logic, the local bridge to the lab, and the lab from code. Each has a README | To run or change the product |
| `demo-files/` | Every file to drop on the page in a demo or a test, with what the page should do | To demo or validate |
| `ARCHITECTURE.md`, `docs/adr/` | One page, one picture of the parts; one short file for each technology decision ([index](docs/adr/README.md)). Releases: `docs/RELEASES.md` | To know why it is built this way |
| `docs/` | Lifecycle (`docs/AI_NATIVE_SDLC.md`), the future register (`docs/FUTURE.md`), cloud setup, `docs/archive/` | On a trigger |

For optional laptop-free deployment of a Codex Cloud app, see [Cloud-first quickstart](docs/CLOUD_FIRST_QUICKSTART.md). It is a reference workflow, not an extra approval or bootstrap gate.

Cloudflare is an opt-in path: [six-file static starter](examples/cloudflare-static/README.md),
[owner onboarding and new-project checklist](docs/CLOUDFLARE_WORKERS_ONBOARDING.md),
and [release evidence / recovery receipt](docs/DEPLOYMENT_EVIDENCE.md). The template
provisions nothing and carries no provider credentials or active root deployment config.
Complete `INIT.md` first; the owner's `<app-name>.amitk.life` convention is optional
for other owners. Use native Git Builds only after the one owner integration gate.

Do not use this README as a second copy of the agent bootstrap policy.

## Template Model

One fact has one home. Authority lives only in `POLICY.md`; requirements in `SPEC.md`; the why in `INTENT.md`; the live work in `GOALS.md`. Files that are no longer used move to `docs/archive/`; nothing useful is deleted.

The Amit core is written once, in the private `amitkarpe/agents` repository (`~/.agents/config/CORE.md`), and loads at every launch on his machines. `AGENTS.md` only points to it; never paste a copy, because a copy goes stale.

Historical detail belongs in Git history, closed Issues/PRs, or `docs/history/` when needed — not in `CONTEXT.md`.

Reusable cross-project policy belongs in the canonical `amitkarpe/agents` repository, read locally from `~/.agents/` (kept current at session start), and should normally be referenced rather than recopied here. Machine-specific facts belong in the active `~/.agents/host/HOST.md` when available.

Preserve useful local knowledge. Context-loading economy means reading the right file at the right time, not deleting information.
