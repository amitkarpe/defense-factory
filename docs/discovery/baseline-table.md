# Baseline table

**Use:** measure how it is **today**, before our tool. Amit (or the team) fills it from tickets, mail and scanner exports for the last 6 to 12 months. We compare against this later. No baseline means no proof that we helped.

**Why:** we claim "faster, fewer touches, less no-action noise". These rows are the "before".

```
 advisories per month ──▶ time to reply / close ──▶ share with no action ──▶ how the fix was done
     (by source)             (median and worst)        (hosted / not ours / safe)     (image roll vs in place)
```

Rules: use counts and minutes, not names. No account numbers or server identifiers. Say how you counted ("one ticket = one advisory", "one mail = one advisory"). If a number is a guess, write "guess".

## Period and method

| Field | Value |
|---|---|
| Period (from, to) | |
| Where the data came from (ticket tool, mailbox, scanner) | |
| How "one advisory" was counted | |
| Filled by / date (SGT) | |

## 1. Advisories per month, by source

| Source | Month 1 | Month 2 | Month 3 | Month 4 | Month 5 | Month 6 | Total | Notes |
|---|---|---|---|---|---|---|---|---|
| Scanner (Inspector, Nessus: name it) | | | | | | | | |
| Vendor mail / bulletin | | | | | | | | |
| Internal security team | | | | | | | | |
| Government / agency alert | | | | | | | | |
| Other: | | | | | | | | |
| **All** | | | | | | | | |

## 2. Time to reply and time to close

"Reply" = first answer to whoever sent it. "Close" = evidence accepted. Minutes or hours, say which. Use the median (the middle one) and the worst.

| Severity | Count | Median to reply | Worst to reply | Median to close | Worst to close | Biggest single wait (and for what) |
|---|---|---|---|---|---|---|
| Critical | | | | | | |
| High | | | | | | |
| Medium / Low | | | | | | |

## 3. Share with no action

Of all advisories in the period:

| Outcome | Count | Share of all |
|---|---|---|
| Fix needed | | |
| Hosted / vendor patches it (no action) | | |
| Not ours (no action) | | |
| Already fixed / safe | | |
| Needs a person to decide | | |

How long does a "no action" answer take, and who signs it off?

> 

## 4. Image roll vs in-place

How were the fixes **done**?

| Way | Count | Median minutes (hands-on) | Median wait | Rollbacks | Notes |
|---|---|---|---|---|---|
| **Image roll** (new image, replace the server) | | | | | |
| **In place** (update packages on the running server) | | | | | |
| Other / manual | | | | | |

## 5. Touches and re-work

| Measure | Value |
|---|---|
| People touched one advisory (median) | |
| Advisories sent back at least once (count, share) | |
| Advisories with a failed or rolled-back fix | |
| Evidence asked for twice | |

## After filling

1. Which row is **biggest** in time? (That is where to aim.)
2. Which row is **least sure**? (Measure it again, better.)
3. Which two numbers would you show your manager as the "before"?
