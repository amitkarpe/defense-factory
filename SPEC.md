# Specification

Status: ACTIVE for step 1 of `GOALS.md` (the page on sample data)
Context: `PERSONAL`
Environment: `LAB` (AWS profile `amit`, Region `ap-southeast-1`) and `LOCAL` (the page runs on Amit's Mac)

## Objective

Security advisories are handled by hand today: finding what is affected, fixing it and proving it. Defense Factory makes this one calm page. Full intent: `intent/0001-project-bootstrap/intent.md`.

## Outcome

Phase 1: on one page, drop a vulnerability advisory, see the affected EC2 lab servers, press Approve once, and get a proof page after the patch ran and was checked again.

## Authority

Authority is in `POLICY.md`, not here. This file says what must be true and how it is proven.

## MUST

- One tab, one job. Short and visual. The recommended choice is pre-selected.
- Approve means apply. One Approve covers the exact frozen selection shown.
- The agent reads and prepares only. Fixed, reviewed AWS tools run the change.
- Every drop and every decision is recorded: who, what, when, result.
- After a fix, check again about three times with a pause before calling a server "not fixed". The check repeats; the fix does not.
- Sample results and real lab results are labelled differently and never mixed.
- Throwaway servers come from code, carry lifecycle tags and an end time, and delete themselves when idle or too old.

## Out of scope

- Containers, Docker images, S3 buckets and Lambda functions.
- Email, Excel, PDF and free-text intake.
- Vendor patch notices and the "already handled" memory.
- A live agent sidebar; the 72-hour and 7-day clock.
- Runs with no Approve.

Hard safety boundaries are in `POLICY.md`.

## Phases / Milestones

- Phase 1: EC2 servers only (steps 0–5 in `GOALS.md`).
- Phase 2: vendor patch notices and the "already handled" memory.
- Phase 3: Operations track, starting with routine patching.

Do not stop between routine approved steps only to ask for permission again (see `POLICY.md`).

## Verification

Amit completes the loop alone in about five minutes, twice in a row. The proof page and the Audit tab show the same decision. AWS is read back after the fix. Demo servers are deleted afterwards.

## Acceptance

The success evidence in the intent is recorded as PASS, FAIL or UNVERIFIED in the owning pull request.
