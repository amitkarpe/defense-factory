# Approval map

**Use:** find out who must say yes before a fix or a "no action" answer, and what each one accepts as proof. Ask each owner the same questions. One page per owner. The answers decide what the product must record.

**Why:** the product writes evidence. If the TISO, the change board and the scanner owner each want a different form, we must know before we build one more screen.

```
 advisory ──▶ [scanner owner] ──▶ [TISO] ──▶ [change board] ──▶ [implementation request] ──▶ change ──▶ evidence back
                 who sees it       who says     who allows the    who is told to do it
                 first             risk level   window
```

## Owners to ask

| Owner | Name (role only) | Asked on | Done |
|---|---|---|---|
| TISO (security officer) | | | ☐ |
| Change board (CAB) | | | ☐ |
| Implementation request (who raises and who receives it) | | | ☐ |
| Scanner owner (Inspector, Nessus, other) | | | ☐ |
| Team lead (who approves in the team) | | | ☐ |

## Questions: ask each owner

| # | Question | Answer |
|---|---|---|
| 1 | What do you decide, in one sentence? What can you **not** decide? | |
| 2 | What do you need **before** you say yes? (a form, a ticket, a CVE list, a test result) | |
| 3 | How long does a yes take today? Best case, usual, worst case. | |
| 4 | Is there a **fast path** for an urgent or critical fix? Who opens it, and what does it skip? | |
| 5 | What **evidence** do you accept after the change? (a scan report, a screenshot, a command output, a signed note) | |
| 6 | What evidence do you **refuse**? Why? | |
| 7 | Who may give the **second** approval? Can the same person give both? | |
| 8 | When is "no action" or "not ours" acceptable, and who confirms it? Is it written down? | |
| 9 | What must be **in the record** so an auditor can follow it later? How long is it kept, and where? | |
| 10 | What do you wish people sent you that they do not? | |

## What each owner accepts as evidence

Fill from questions 5 and 6. A tick means "accepts today".

| Evidence | TISO | Change board | Implementation request | Scanner owner | Team lead |
|---|---|---|---|---|---|
| Scanner shows the finding closed (which scanner?) | | | | | |
| Installed version read back from the server | | | | | |
| Command output or log | | | | | |
| Screenshot | | | | | |
| Signed or named approval with date | | | | | |
| Machine-made proof page / export | | | | | |
| Other: | | | | | |

## Decision rows (one per kind of advisory)

| Kind | Who must approve | Fast path? | Second approver? | Evidence needed | Typical wait |
|---|---|---|---|---|---|
| Critical, exploited | | | | | |
| High, not exploited | | | | | |
| Medium / Low | | | | | |
| Hosted / vendor patches it | | | | | |
| Not ours | | | | | |

## After the round

1. Where do two owners **ask for the same thing in two forms**?
2. Where does one owner **block** the others (a ticket that must exist first)?
3. Which evidence is accepted by **everyone**? (Build that first.)
