# Specification

Status: ACTIVE for step 1 of `GOALS.md` (the page on sample data; Amit's OK, 10 Nov 2026). Every AWS step stays gated as listed under Authorized.
Context: `PERSONAL`
Environment: `LAB` (AWS profile `amit`, region `ap-southeast-1`) and `LOCAL` (the page runs on Amit's Mac)

## Objective

Security advisories are handled by hand today: finding what is affected, fixing it and proving it. Defense Factory makes this one calm page. Full intent: `intent/0001-project-bootstrap/intent.md`.

## Outcome

Phase 1: on one page, drop a vulnerability advisory, see the affected EC2 lab servers, press Approve once, and get a proof page after the patch ran and was re-checked.

## Authorized

| Action | State |
|---|---|
| Repository work in this repository: branch, commit, pull request | Authorized |
| Read-only inventory of the lab (profile `amit`, Singapore) | Authorized (Amit, 10 Nov 2026) |
| Create or change any AWS resource, including throwaway servers | Not authorized yet; needs Amit's explicit OK |
| Run a patch on lab servers | Needs one human Approve for the exact selection, each time |
| IAM, OIDC, network or public exposure changes | Not authorized |
| Delete any resource | Not authorized |
| Merge | Amit only |

For `PERSONAL` + `LAB`/`DEV`, explicitly authorized deterministic work may include repo-owned implementation, deployment, cloud resource creation/mutation, validation, reset, and cleanup without asking resource-by-resource.

For `WORK` and especially `PROD`, grant only the bounded authority actually intended. Read-only investigation may be standing authority when explicitly stated; mutation requires proportionate approval in this SPEC or the current user instruction.

Repository visibility is not an authority signal. Private does not mean personal; public does not mean unrestricted.

## Autonomous Operating Contract

Once this SPEC is ACTIVE and the owning intent/Issue is accepted, execute
approved milestones continuously: discover -> implement -> focused validation
-> one cohesive PR -> authorized merge (when explicitly included in this
SPEC's Authorized scope or owning Issue/current instruction) -> evidence ->
continue. Never infer merge permission from intent acceptance or an ACTIVE
SPEC that authorizes only editing/PR creation. Do not ask the owner to approve
each routine change, retry of a harmless local check,
or already-authorized LAB/DEV operation. For long tasks, record durable
execution IDs and reconcile the existing execution before attempting a retry.

**Host capability:** When an MCP or previous session is absent, verify
task-relevant host guidance and installed/authenticated `gh`, `glab`, or
`aws` CLI before claiming access is unavailable. Verify the exact repository,
environment, role and intended operation separately; authentication alone
does not authorize the mutation.

**Past-success recovery:** On a genuinely unfamiliar blocker with evidence
of previous success, search only the owning Issue/PR and current source first,
then the relevant non-secret evidence index or Codex summary. Record the
verified resolution in existing documentation, not a competing memory file.

**Escalation:** Exhaust useful work within scope, then report one specific
external owner decision with evidence. Never self-approve credentials,
persistent secret storage, PROD, destructive changes, public exposure,
broad IAM, unbounded cost or unsafe duplicate executions.

## MUST

- One tab, one job. Short and visual. The recommended choice is pre-selected.
- Approve means apply. One Approve covers the exact frozen selection shown.
- The agent reads and prepares only. Fixed, reviewed AWS tools run the change.
- Every drop and every decision is recorded: who, what, when, result.
- After a fix, re-check about three times with a pause before calling a server "not fixed".
- Mock results and real lab results are labelled differently and never mixed.
- Throwaway servers carry lifecycle tags and an end date, and are stopped after a demo.

## MUST NOT

- No work, company, GovTech or production account. Personal lab only.
- No account identifiers, resource identifiers, secrets or private findings in Git.
- No work data. Public CVE identifiers only.
- No spend that could pass USD 100 total without asking.
- No arbitrary agent-written commands against AWS.
- No blind retry of a write with an unknown result; read the provider first.
- No touching the stopped retained host, the Lightsail instances, the awsops Issue #89 fixtures, or anything this project did not create.
- No writes to `awsops`, `agentcore2` or `aws-factory`.

## Phases / Milestones

Group related work into a cohesive useful package, normally several tightly coupled tasks or 2-3 phases sharing one outcome and trust boundary.

- Phase 1: EC2 servers only (steps 0–5 in `GOALS.md`).
- Phase 2: vendor patch notices and the "already handled" memory.
- Phase 3: Operations track, starting with routine patching.

Do not stop between routine approved phases merely to request permission again.

## Verification

Amit completes the loop alone in about five minutes, twice in a row. The proof page and the Audit tab show the same decision. The provider is read back after the fix. Demo servers are stopped afterwards.

## Stop Gates

Stop and ask only when required by a real boundary, for example:

- target repository/account/environment does not match the approved scope;
- work would enter PROD or another higher-risk environment without authority;
- destructive/non-recoverable data loss, credential/secret mutation, public exposure, or material cost is not explicitly approved;
- implementation would materially widen architecture, security/trust boundary, or external integration beyond the milestone;
- required validation fails or current state is ambiguous/unsafe.

Technical failure remains a blocker even when mutation is otherwise authorized.

## Acceptance

The success evidence in the intent is recorded as PASS, FAIL or UNVERIFIED in the owning pull request.
