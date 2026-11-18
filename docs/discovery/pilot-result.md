# Pilot result: 10 public advisories

Status: **filled, 12 Nov 2026 (run 2).** Pilot from [`pilot-plan.md`](pilot-plan.md) (Goal 20, milestone 4, Issue #99). The correct answers were committed **before** the run: [`pilot-expected.md`](pilot-expected.md) (commit `1e9e871`, 11 Nov 2026, 23:58 SGT). One page.

**Who ran each row.** Every row is marked **Agent** (the agent acting as L1) or **Amit** (his own forwarded mail, his own try), and the two are counted apart. Agent rows are evidence of the page. Amit's rows are evidence of a real user. **This run has Agent rows only.**

**Office mail rows** (none in this run): numbers and file types only. Public advisories may be named.

**Run 1 is discarded.** Run 1 (00:56 to 01:02 SGT) ran before PR 106. A lab bug made every package check fail on the servers (19 of 19 "Failed" in AWS Systems Manager), so "not ours" rows became "needs a person". After PR 106 and `lab.sh update`, one check was sent by hand and succeeded. Then all 10 files ran again (run 2). Only run 2 is counted. Run 1's page text is kept apart in the pilot folder (`run/run1-discarded/`).

## TL;DR

| Kind of advisory | Rows | Page right | False all-clear | Minutes today → with the page (median, agent estimate) |
|---|---|---|---|---|
| **Server packages** (Amazon Linux notices A1–A5) | 5 | **5 of 5** (A5: kernel shown apart, not ticked, "the server restarts") | **0** | **10 → 1** |
| **Other vendors** (npm, Cloudflare, Chrome, Microsoft, AWS bulletin) | 6 | **3 of 6** | **0** | **8.5 → 5.5** |

**0 false all-clears in 11 rows.** The 3 misses went the safe way: "could not read" (A9, 2 rows) or one fix too many (A10). **3 of 4 targets met**; agreement is 73 % against 90 %. Amit decides.

## Run

| Field | Value |
|---|---|
| Date and time (SGT) | 12 Nov 2026, 01:12 to 01:17 (run 2) |
| Page version (commit) | `main` at `3112d0b` (PRs 76 to 106) |
| Mode | **Lab**: the validator's own stack (`DF_LAB_NAME=validator`), 2 servers from the image `al2023-ami-2023.7.20250512.0`. AI reader **on** (public text), about USD 0.008 at list price for the run. Approvals HUMAN; **Approve was not pressed** |
| Inventory | The lab servers' real packages and the sample register (`lab/scenarios/product-register.json`) |
| Advisories run | 10 of 10, one try each in run 2, fresh page for each file, the log empty at the start |
| Who gave the person's answers (role) | The agent acting as L1 (`pilot-expected.md`) |
| How "today" was timed | **Agent estimate**, by step. Not a stopwatch of a person. A1, A6 and A10 are still to be re-timed by Amit or Ops |
| Commands sent to servers | Run 2: 17 read-only package checks, **17 Success**, read back from AWS Systems Manager. No fix ran |
| Run stopped early? | Run 1 was discarded (lab bug, see above). Run 2 ran to the end |

## The four numbers

| # | Measure | Target | Agent rows | Amit rows | Met? |
|---|---|---|---|---|---|
| 1 | False all-clears and silent misses | 0 | **0** (11 rows) | — | ✅ |
| 2 | Agreement of answers (rows) | 90 % or more | **8 of 11 = 73 %** (7 of 11 = 64 % if A5's form counts as a difference) | — | ❌ |
| 3 | Median hands-on minutes: today → with the page | Half or less | **10 → 2** (agent estimate) | — | ✅ |
| 4 | Files read (AI reader on) | 8 of 10 or more | **8 of 10**; the 2 unread files say "Could not read … This is not an all-clear" | — | ✅ |

Also: worst minutes today → with the page: **15 → 15** (A6, not read). Share of rows that end as "Needs a person": **3 of 11 = 27 %**. Time from drop to answer on the page: median **7.1 seconds** (0.5 to 9.6).

"Minutes with the page" = about 1 minute to read the page and decide when the page is right, plus today's minutes for the steps the page does not do (agent estimate).

## Per advisory

| ID | Who | File type | Rows | Read? | Rows that agree | False all-clears | Minutes today | Minutes with the page | Note |
|---|---|---|---|---|---|---|---|---|---|
| A1 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 10 | 1 | sudo: Fix on 2 servers. Also marked **critical** (CVE-2025-32463 on the CISA list): two approvals. 9.6 s |
| A2 | Agent | .eml, link only | 1 | yes (AI) | 1 | 0 | 10 | 1 | openssl: Fix on 2 servers, with the fixed version, though the mail had none. 7.0 s |
| A3 | Agent | CSV | 1 | yes | 1 | 0 | 10 | 1 | libxml2: Fix on 2 servers. 4.6 s |
| A4 | Agent | JSON | 1 | yes | 1 | 0 | 10 | 1 | curl → curl-minimal: Fix on 2 servers. 4.5 s |
| A5 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 15 | 7 | kernel: in the Fix tile, **not ticked**, "the server restarts". A person still picks the restart window. 8.6 s |
| A6 | Agent | JSON, GitHub advisory format | 1 | **no** | 1 | 0 | 15 | 15 | "Could not read: item 1–4: no package name". Same answer (Needs a person), but for the wrong reason, so no owner is named |
| A7 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 9 | 1 | wrangler: Not ours, "not in the product register and no server has it". 6.1 s |
| A8 | Agent | .eml, text | 1 | yes (AI) | 1 | 0 | 6 | 3 | Chrome: Not ours, same reason. L1 still tells the desktop team (one CVE is exploited). 8.1 s |
| A9 | Agent | CSV, Microsoft export shape | 2 | **no** | 0 | 0 | 8 | 8 | "the first line must name the columns" |
| A10 | Agent | .eml, text | 1 | yes (AI) | 0 | 0 | 9 | 9 | Fix: kernel 6.1.188-233.385 on 2 servers, needs a restart, not ticked. The bulletin says EC2 needs no action. **One fix too many**, not a false all-clear. 7.1 s |

## Page answer against the correct answer (rows)

| Page ↓ / Correct → | Fix | Hosted | Not ours | Needs a person |
|---|---|---|---|---|
| Fix | **4** (A1–A4) | 1 (A10) | | 1 (A5, restart, not ticked) |
| Hosted, no action | **false all-clear**: 0 | | | **false all-clear**: 0 |
| Not ours | **false all-clear**: 0 | | **2** (A7, A8) | **false all-clear**: 0 |
| Needs a person | | | 2 (A9 ×2) | **1** (A6) |
| Row missing, no warning | **false all-clear**: 0 | | | **false all-clear**: 0 |

A "no action" answer where the correct answer is another "no action" answer (Hosted against Not ours) is a difference, not a false all-clear.

## Differences and their reasons

| ID | Who | Row | Page said | Correct | Reason |
|---|---|---|---|---|---|
| A5 | Agent | kernel | Fix, not ticked, restarts | Needs a person (restart window) | Form only: both stop for a person. Counted as agree in the 73 % |
| A6 | Agent | lodash | Needs a person (could not read) | Needs a person (Development team) | **Page**: the GitHub advisory JSON format is not read. Counted as agree; the owner is missing |
| A9 | Agent | Windows, Office | Needs a person (could not read) | Not ours | **Page**: the Microsoft export columns (`Product`, `Details`) are not read |
| A10 | Agent | kernel on KVM hosts | Fix (restart) | Hosted, no action | **Page (AI reader)**: it read the kernel versions in the text as a fix for our servers. It missed "EC2 … not affected. There is no action required" |

## Data handling

| Check | Yes / No |
|---|---|
| Every file came from a public vendor page (Amit, Issue #99), with its address and sha256 in `sources.csv` | Yes |
| The AI reader read public text only; the bridge ran on the validator's own lab stack | Yes |
| No office data, no account number in Git, Issues, pull requests or chat | Yes |
| The pilot folder after the run | Kept (`~/.AGENTS-temp/defense-factory/pilot/`: inputs, page text, screenshots, times; run 1 apart) |

## Decision (Amit)

By the plan's rule (all four targets for "continue"), this run is **not** "continue" yet: agreement is 73 %, the target is 90 %.

- [ ] **Continue to phase B** (all four targets met). 3 of 4 met. On server-package notices alone (A1–A5), all four are met
- [ ] **Runbook and report format, not a page** (no false all-clear, but a small saving or mostly "Needs a person"). Does not fit: the saving is large (10 → 2) and only 27 % end as "Needs a person"
- [ ] **Fix the core first, then run again** (a false all-clear, or under 8 files read). Not this run: 0 false all-clears, 8 of 10 read

Facts for the decision (not decided here):

1. The 3 misses are **2 formats** (GitHub advisory JSON: A6's owner; the Microsoft export: A9) and **1 AI reading** (A10: a "no action" bulletin became a fix).
2. Fixing those 3 would give 10 of 11 rows (91 %). A second run needs **new** advisories, so that the fixes are not tuned to these files.
3. A10 is the only miss that leads to work that is not needed (a restart). It is also the only miss that comes from the AI reader.

Amit's words and date (SGT):

## After Goal 20 (Issue #99): the three misses, fixed in code

Run above stays as it was. This part is a second run of the **pilot sample** (no AWS, AI reader off) on the same A1–A10 files, 12 Nov 2026. The pilot reads CSV, Excel and JSON only, so mails (A1, A2, A5, A7, A8, A10) show "Could not read" there.

| Row | Before | After | Proof |
|---|---|---|---|
| A6 lodash (GitHub advisory JSON) | "no package name", no owner | **Needs a person**, owner Development team, fixed in 4.18.0 | pilot sample, end to end |
| A9 Windows, Office (Microsoft export) | "Could not read" | **Not ours** (2 rows), with the source lines | pilot sample, end to end |
| A10 kernel (AWS bulletin) | Fix, restart, 2 servers | **Needs a person (one source only)**, with the quoted "no action" sentence. No fix. If no server had the kernel it would say "No action: the notice says so" | unit tests only. The AI reader runs in the lab |

Agreement: **10 of 11 = 91 %** (was 8 of 11 = 73 %). A10 does not agree with the expected "Hosted, no action" on purpose: the kernel is installed on our servers, a notice's "no action" is one source, so a person checks. That is the safe direction: 0 false all-clears, no fix. A6 counted as agree before, but for the wrong reason; now it agrees for the right one. A live scanner finding is never changed by a notice's "no action".

## After Goal 20 phase B, step 1 (Issue #99): ALAS as a second source

Third run of the **pilot sample** on the same A1–A10 files (no AWS, AI reader off), 12 Nov 2026, with the cached Amazon Linux 2023 advisories (ALAS, public feed, no account) served to the page.

- **Agreement: 10 of 11 = 91 %**, same as after Goal 20. **False all-clears: 0.** The page text of all ten notices is the same as in the run before. Honest reading: on this sample no row is "installed, scanner silent" with a notice the pilot can read, so ALAS had nothing to decide.
- Where ALAS does decide (the invented example notice, `lab/pilot/advisory-pilot-example.csv`, on the AL2023 inventory with the real feed): openssl, curl and kernel were "Needs a person (one source only)". They are now **Already on a safe version**, because Amazon's own advisories name a fixed version below what the server has (curl 8.3.0-1 backport, openssl 3.0.5-1, kernel 6.1.77-99). Nobody typed those numbers: the notice's own "fixed in" is never the second source.
- When Amazon names several advisories for one CVE and package, the **highest** version counts (one package name is one line on AL2023, so a server on a first, incomplete fix is not safe). The safe row says its source for Ops: "ALAS2023-… (Amazon) fixed in X, installed Y, feed from <date>", with the advisory id linked. A cache **older than 7 days is no source** (it can miss the advisory that finishes a fix): the row stays with a person, "Amazon feed is N days old: run lab/tools/alas-refresh.sh".
- The hostile notice ("fixed in 0.0.1") still stays with a person when ALAS is silent about the CVE, or names a version above the server's. Test: `pilot.spec.ts` (the unit file was replaced by the pilot steps).
- A notice that says a higher version than the server has stays a person (Amazon often backports under an older number): a look by a person, never an all-clear.

## After Goal 20 phase B, step 5 (Issue #99): freshness rules, re-measured

Fourth run of the **pilot sample** on the same A1–A10 files (no AWS, AI reader off), 12 Nov 2026, with the ALAS cache (made today) and OSV.dev reachable.

- **Agreement: 10 of 11 = 91 %**, same as after Goal 20 and after steps 1–4. **False all-clears: 0.** The page text of all ten notices is identical to the run before: on this sample no readable notice is an installed, scanner-silent row, so the extra sources had nothing to decide and the new "could not be read" sentences had nothing to say.
- The Audit tab now has a "Where the fixed versions come from" card: one line per source with its cache age (here: ALAS and OSV.dev both "12 Nov 2026 (today)"). A feed that is old (over 7 days), unreachable or without a cache is a marked problem line that says what happens ("Not used until then", "Those parts go to a person").
- A row that needs a source that could not be read says so and stays with a person: "No Amazon advisories are cached…", "OSV.dev could not be read and nothing is cached.", "Amazon Inspector's closed findings could not be read." Tests: `feeds.test.ts`, `pilot.spec.ts`.

## Limits of this result

- 10 advisories show a direction, not a rate. All rows are **Agent** rows: no real user yet.
- "Today" minutes are an **agent estimate**; A1, A6 and A10 wait for a stopwatch.
- "Minutes with the page" counts no waiting and no fix time. Fixes and approvals were not part of this run (the cycle 6 lab part tests them).
- The answers depend on the sample register.
