# Pilot result: 10 public advisories (run 1)

Status: **filled, 12 Nov 2026.** Pilot from [`pilot-plan.md`](pilot-plan.md) (Goal 20, milestone 4, Issue #99). The correct answers were committed **before** the run: [`pilot-expected.md`](pilot-expected.md) (commit `1e9e871`, 11 Nov 2026, 23:58 SGT). One page.

**Who ran each row.** Every row is marked **Agent** (the agent acting as L1) or **Amit** (his own forwarded mail, his own try), and the two are counted apart. Agent rows are evidence of the page. Amit's rows are evidence of a real user. **This run has Agent rows only.**

**Office mail rows** (none in this run): numbers and file types only. Public advisories may be named.

## TL;DR

| Kind of advisory | Rows | Page right | False all-clear | Minutes today → with the page (median, agent estimate) |
|---|---|---|---|---|
| **Server packages** (Amazon Linux notices A1–A5) | 5 | **5 of 5** (A5: kernel shown apart, not ticked, "the server restarts") | **0** | **10 → 1** |
| **Other vendors** (npm, Cloudflare, Chrome, Microsoft, AWS bulletin) | 6 | **1 of 6** | **0** | **9 → 9**: the page hands the row back to a person |

**0 false all-clears in 11 rows.** Every miss went the safe way: "Needs a person", or one fix too many (A10). By the plan's own rule (section 7) the result is **"zero false all-clears, but a small saving"**. Amit decides.

## Run

| Field | Value |
|---|---|
| Date and time (SGT) | 12 Nov 2026, 00:56 to 01:02 |
| Page version (commit) | `main` at `ac71af1` (PRs 76 to 105) |
| Mode | **Lab**: the validator's own stack (`DF_LAB_NAME=validator`), 2 servers from the image `al2023-ami-2023.7.20250512.0`. AI reader **on** (public text): 6 calls, about USD 0.008 at list price. Approvals HUMAN; **Approve was not pressed** |
| Inventory | The lab servers' real packages and the sample register (`lab/scenarios/product-register.json`). Not the pilot inventory file (option A is for sample mode) |
| Advisories run | 10 of 10, one try each, fresh page for each file, the log empty at the start |
| Who gave the person's answers (role) | The agent acting as L1 (`pilot-expected.md`) |
| How "today" was timed | **Agent estimate**, by step. Not a stopwatch of a person. A1, A6 and A10 are still to be re-timed by Amit or Ops |
| Commands sent to servers | 19, all the read-only package check (`…-check-packages`), read back from AWS Systems Manager. No fix ran |
| Run stopped early? | No |

## The four numbers

| # | Measure | Target | Agent rows | Amit rows | Met? |
|---|---|---|---|---|---|
| 1 | False all-clears and silent misses | 0 | **0** (11 rows) | — | ✅ |
| 2 | Agreement of answers (rows) | 90 % or more | **6 of 11 = 55 %** (5 of 11 = 45 % if A5's form counts as a difference) | — | ❌ |
| 3 | Median hands-on minutes: today → with the page | Half or less | **10 → 6.5** (65 %, agent estimate) | — | ❌ |
| 4 | Files read (AI reader on) | 8 of 10 or more | **8 of 10**; the 2 unread files say "Could not read … This is not an all-clear" | — | ✅ |

Also: worst minutes today → with the page: **15 → 15** (A6, not read). Share of rows that end as "Needs a person": **5 of 11 = 45 %**. Time from drop to answer on the page: median **7.9 seconds** (0.5 to 10.1).

"Minutes with the page" = about 1 minute to read the page and decide when the page is right, plus today's minutes when the page hands the row back to a person (agent estimate).

## Per advisory

| ID | Who | File type | Rows | Read? | Rows that agree | False all-clears | Minutes today | Minutes with the page | Note |
|---|---|---|---|---|---|---|---|---|---|
| A1 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 10 | 1 | sudo: Fix on 2 servers. Also marked **critical** (CVE-2025-32463 on the CISA list): two approvals. 9.6 s |
| A2 | Agent | .eml, link only | 1 | yes (AI) | 1 | 0 | 10 | 1 | openssl: Fix on 2 servers, fixed version found though the mail had none. 8.1 s |
| A3 | Agent | CSV | 1 | yes | 1 | 0 | 10 | 1 | libxml2: Fix on 2 servers. 4.6 s |
| A4 | Agent | JSON | 1 | yes | 1 | 0 | 10 | 1 | curl → curl-minimal: Fix on 2 servers. 4.5 s |
| A5 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 15 | 7 | kernel: in the Fix tile, **not ticked**, "the server restarts". A person still picks the restart window. 10.1 s |
| A6 | Agent | JSON, GitHub advisory format | 1 | **no** | 1 | 0 | 15 | 15 | "Could not read: item 1–4: no package name". Same answer (Needs a person), but for the wrong reason |
| A7 | Agent | .eml, text | 1 | yes (AI) | 0 | 0 | 9 | 9 | wrangler: Needs a person, "no lab server answered" (wrong reason: both answered). The AI listed the CVE twice |
| A8 | Agent | .eml, text | 1 | yes (AI) | 0 | 0 | 6 | 6 | Chrome: Needs a person (9 CVE numbers) |
| A9 | Agent | CSV, Microsoft export shape | 2 | **no** | 0 | 0 | 8 | 8 | "the first line must name the columns" |
| A10 | Agent | .eml, text | 1 | yes (AI) | 0 | 0 | 9 | 9 | Fix: kernel 6.1.188-233.385 on 2 servers, needs a restart, not ticked. The bulletin says EC2 needs no action. **One fix too many**, not a false all-clear |

## Page answer against the correct answer (rows)

| Page ↓ / Correct → | Fix | Hosted | Not ours | Needs a person |
|---|---|---|---|---|
| Fix | **4** (A1–A4) | 1 (A10) | | 1 (A5, restart, not ticked) |
| Hosted, no action | **false all-clear**: 0 | | | **false all-clear**: 0 |
| Not ours | **false all-clear**: 0 | | | **false all-clear**: 0 |
| Needs a person | | | 4 (A7, A8, A9 ×2) | **1** (A6) |
| Row missing, no warning | **false all-clear**: 0 | | | **false all-clear**: 0 |

A "no action" answer where the correct answer is another "no action" answer (Hosted against Not ours) is a difference, not a false all-clear.

## Differences and their reasons

| ID | Who | Row | Page said | Correct | Reason |
|---|---|---|---|---|---|
| A5 | Agent | kernel | Fix, not ticked, restarts | Needs a person (restart window) | Form only: both stop for a person. Counted as agree in the 55 % |
| A6 | Agent | lodash | Needs a person (could not read) | Needs a person (Development team) | **Page**: the GitHub advisory JSON format is not read. Right answer, wrong reason, so no owner is named |
| A7 | Agent | wrangler | Needs a person | Not ours | **Inventory**: the register does not list it, and an unknown product is never "Not ours" (the one-source rule). **Page**: the reason "no lab server answered" is wrong |
| A8 | Agent | Chrome | Needs a person | Not ours | **Inventory**: no register line for desktop software |
| A9 | Agent | Windows, Office | Needs a person (could not read) | Not ours | **Page**: the Microsoft export columns (`Product`, `Details`) are not read. **Inventory**: no register line for Windows or Office |
| A10 | Agent | kernel on KVM hosts | Fix (restart) | Hosted, no action | **Page**: the AI read the kernel versions in the text as a fix for our servers. It missed "EC2 … not affected. There is no action required" |

## Data handling

| Check | Yes / No |
|---|---|
| Every file came from a public vendor page (Amit, Issue #99), with its address and sha256 in `sources.csv` | Yes |
| The AI reader read public text only; the bridge ran on the validator's own lab stack | Yes |
| No office data, no account number in Git, Issues, pull requests or chat | Yes |
| The pilot folder after the run | Kept (`~/.AGENTS-temp/defense-factory/pilot/`: inputs, page text, screenshots, times) |

## Decision (Amit)

By the plan's rule, this run is row 2. The split by kind of advisory is the main finding.

- [ ] **Continue to phase B** (all four targets met). Not met in this run. On server-package notices alone (A1–A5), all four are met
- [ ] **Runbook and report format, not a page** (no false all-clear, but a small saving or mostly "Needs a person"). **This run's numbers**
- [ ] **Fix the core first, then run again** (a false all-clear, or under 8 files read). Not this run

Facts that may change the decision (for Amit, not decided here):

1. Four of the six misses are **register lines**: Chrome, Windows, Office and Wrangler, with an owner. That is a setting, not code.
2. Two are **formats**: GitHub advisory JSON and the Microsoft export. Each is a small reader.
3. One is **the AI reader**: a bulletin that says "no action" became a fix (A10). This is the only miss that leads to work that is not needed.

Amit's words and date (SGT):

## Limits of this result

- 10 advisories show a direction, not a rate. All rows are **Agent** rows: no real user yet.
- "Today" minutes are an **agent estimate**; A1, A6 and A10 wait for a stopwatch.
- "Minutes with the page" counts no waiting and no fix time. Fixes and approvals were not part of this run (the cycle 6 lab part tests them).
- The answers depend on the sample register. A real register changes rows A6 to A9.
