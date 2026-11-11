# Pilot result (template)

Status: **empty template.** Fill it after the pilot run ([`pilot-plan.md`](pilot-plan.md), Goal 20 milestone 4). One page.

**Who ran each row.** Mark every row **Agent** (the agent acting as L1) or **Amit** (his own forwarded mail, his own try). Count them apart. Agent rows are evidence of the page. Amit's rows are evidence of a real user. Never add them into one number.

**Office mail rows:** numbers and file types only: no advisory titles, no rows, no names, no account numbers, no screenshots of real notices. Public advisories may be named.

## Run

| Field | Value |
|---|---|
| Date and time (SGT) | |
| Page version (commit) | |
| Mode | Sample, no bridge, AI reader off |
| Inventory option (A: pilot inventory file / B: intake only) | |
| Advisories run | of 10 |
| Who gave the person's answers (role) | |
| How "today" was timed (records / re-timed / guess) | |
| Run stopped early? Why? | |

## The four numbers

| # | Measure | Target | Agent rows | Amit rows | Met? |
|---|---|---|---|---|---|
| 1 | False all-clears and silent misses | 0 | | | |
| 2 | Agreement of answers (rows) | 90 % or more | of rows = % | of rows = % | |
| 3 | Median hands-on minutes: today → with the page | Half or less | → | → | |
| 4 | Files read (AI reader as in the run table) | 8 of 10 or more | of | of | |

Also: worst minutes today → with the page: ____ → ____. Share of rows that end as "Needs a person": ____ %.

## Per advisory

| ID | Who (Agent / Amit) | File type | Rows | Read? (yes / part / no) | Rows that agree | False all-clears | Minutes today | Minutes with the page | Note |
|---|---|---|---|---|---|---|---|---|---|
| A1 | | | | | | | | | |
| A2 | | | | | | | | | |
| A3 | | | | | | | | | |
| A4 | | | | | | | | | |
| A5 | | | | | | | | | |
| A6 | | | | | | | | | |
| A7 | | | | | | | | | |
| A8 | | | | | | | | | |
| A9 | | | | | | | | | |
| A10 | | | | | | | | | |

## Page answer against the correct answer (rows)

| Page ↓ / Correct → | Fix | Hosted | Not ours | Needs a person |
|---|---|---|---|---|
| Fix | | | | |
| Hosted, no action | **false all-clear** | | | **false all-clear** |
| Not ours | **false all-clear** | | | **false all-clear** |
| Needs a person | | | | |
| Row missing, no warning | **false all-clear** | | | **false all-clear** |

A "no action" answer where the correct answer is another "no action" answer (Hosted against Not ours) is a difference, not a false all-clear.

## Differences and their reasons

| ID | Who | Row (product only) | Page said | Correct | Reason (page wrong / person wrong / inventory wrong / unclear notice) |
|---|---|---|---|---|---|
| | | | | | |

## Data handling

| Check | Yes / No |
|---|---|
| Every file was brought by Amit, redacted or permitted | |
| The AI reader was off; no bridge; no AWS call | |
| No advisory text in Git, Issues, pull requests or chat | |
| The pilot folder after the run: deleted / kept by Amit | |

## Decision (Amit)

- [ ] **Continue to phase B** (all four targets met)
- [ ] **Runbook and report format, not a page** (no false all-clear, but small saving or mostly "Needs a person")
- [ ] **Fix the core first, then run again** (a false all-clear, or under 8 files read)

Amit's words and date (SGT):

## Limits of this result

10 advisories show a direction, not a rate. Not tested: fixes, approvals, new advisories, the AI reader.
