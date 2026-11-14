# 0001. Intent and the first interview

- **Status:** Accepted
- **Date:** 10 Nov 2026
- **Decided by:** **Amit**, in his own words (the interview). The agent drafted `INTENT.md`; Amit accepted it.
- **Sources:** [`INTENT.md`](../../INTENT.md) · [`intent/0001-project-bootstrap/interview.md`](../../intent/0001-project-bootstrap/interview.md)

## Context

Amit's Ops team gets vulnerability lists and vendor patch notices from other departments and from its own team. Today the work is manual and slow: files are mailed to oneself, one laptop has email and another has production access, and a script needs an exact CSV. Finding which servers match is the hardest part; the fix is complex; then someone has to tell the sender.

## Decision

Build one calm page: drop an advisory, see the affected servers, **approve once**, get proof that the fix ran and was checked.

```
drop advisory -> affected servers -> Approve once -> fix runs -> re-check -> proof page
```

- First file: a vulnerability list. Next: vendor and agency patch notices.
- First place to look: **EC2 servers in a personal lab.** Containers, images, S3 and Lambda come later, but the design must allow them.
- Success: "I do it alone in 5 minutes", twice in a row. The end purpose is a demo for the department.
- A simple log first; a smart "already handled" memory later.

## Consequences

- Every later choice is tested against one question: does it keep the loop short and the proof clear?
- Work stays in the lab. PROD and office accounts are stop gates (`POLICY.md`).
- Later surfaces (containers, images, S3, Lambda) were added as modules, not rewrites.
