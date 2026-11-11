# Pilot plan: a read-only test on past advisories

Status: **plan, not authority.** Goal 20, milestone 1 (Issue #99). Written 12 Nov 2026; updated the same day for public advisories (next section). `POLICY.md` is unchanged: personal lab only, and the stop gates stay.

## Update, 12 Nov 2026: the pilot runs on public advisories

Amit (12 Nov 2026, about 00:20 SGT, recorded on Issue #99): the advisories are **public vendor notices** (AWS, npm, Cloudflare, Google, Microsoft) forwarded by mail. Agents may collect them and act in his place.

| Point | Before (office mail) | Now (public advisories) |
|---|---|---|
| Who brings the files | Amit, redacted or permitted | **The agent collects them** from the vendors' own pages. Each file has its source address and sha256 in `sources.csv` |
| File types | What Amit had | The types Ops gets: a mail (`.eml`) with the text, a mail with a link only, a CSV, a JSON |
| Where it runs | Sample mode, no bridge | **The validator's own lab stack**, lab mode. Option C in section 2, now allowed |
| Inventory | Option A or B (section 2) | **The lab servers' real packages** and the sample product register |
| AI reader | Off | **On**: the text is public. Office mail still follows section 5 |
| Person's answers | Written by a person before the run | Written by the agent as L1 **and committed before the run**: [`pilot-expected.md`](pilot-expected.md). Amit says which answer is right where they differ |
| Today's minutes | Records or a stopwatch | Estimates by step in `pilot-expected.md`; Amit or Ops re-times **3 of 10** with a stopwatch |
| May the agent see the files | No | Yes: public text |

Section 5 still applies in full to office mail that Amit forwards later.

**Purpose.** Prove or disprove the problem before we build more. About 10 **past** advisories go through **intake and the four answers only**. Nothing is fixed. We measure time and correctness against how the work is done today.

**Inputs.** About 10 past advisories that **Amit brings** (redacted, or permitted). A person's answer for each one. The page in sample (read-only) mode. The rules in [`policy-check.md`](policy-check.md).

**Outputs.** One filled [`pilot-result.md`](pilot-result.md), and one decision from the list in [section 7](#7-stop-criteria-and-the-decision).

**Limits.** Read-only. No AWS call, no lab, no office account, no fix, no approval. An agent never asks for real data and never reads a real file that Amit did not bring.

```
 Amit brings 10 past advisories ─▶ a person answers each one (today's way, timed)
                                 └▶ the page answers each one (timed)
                                        │
                     compare ◀──────────┘      ▶ pilot-result.md ▶ Amit decides
```

## TL;DR

| Question | Answer |
|---|---|
| What runs? | Intake (the page reads the file) and the four answers. **No fix, no Approve.** |
| Where? | On the Mac, in sample mode, with **no bridge**. Nothing leaves the Mac. |
| Is the AI reader on? | **No. It is off for the pilot** (see [section 5](#5-data-handling-rules)). |
| What decides success? | **Zero false all-clears**, good agreement with a person, and a real time saving. |
| What if it fails? | We accept "a runbook and a report, not a page". |

## 1. The four answers

Each row of a notice gets one answer. The pilot checks each row against the answer a person gives.

| Answer | Meaning |
|---|---|
| **Fix** | We run it, the version is affected, and a fix exists. |
| **Hosted, no action** | A vendor runs and patches it. |
| **Not ours** | We do not run it. |
| **Needs a person** | The page cannot decide (a restart, no fixed version, an unreadable part). |

A fifth outcome matters most: **"Could not read this file"**. It is never an all-clear.

## 2. One thing to settle before the pilot: the inventory

**Known limit, found while writing this plan.** In sample mode the page matches a notice against **invented** servers. The answers "Hosted" and "Not ours" come from a product register, and today only the lab bridge reads one (`DF_REGISTER_FILE`). So on Amit's real advisories, sample mode as it is can test **intake**, but its four answers would be about invented servers.

| Option | What Amit brings | What it tests | Cost |
|---|---|---|---|
| **A. Pilot inventory file (recommended)** | The advisories, plus one small table: product, version, "ours / hosted / not ours". Roles and product names only; no host names, no account numbers | Intake **and** the four answers | Built: `npm run pilot` makes sample mode read this file and a register with no bridge ([lab/pilot/README.md](../../lab/pilot/README.md)). No AWS |
| B. Intake only | The advisories | Can the page read each file, and does it list the right rows? The answers are judged on paper by the person | No code. A weaker result |
| C. Lab bridge with a register | — | The four answers | **Not for this pilot.** It needs AWS and the lab; the pilot is read-only with no AWS |

The plan below is written for option A. With option B, the measures in rows 2 and 3 of section 4 are filled from the paper comparison only, and the result page must say so.

## 3. Protocol

| Step | Who | What |
|---|---|---|
| 1. Choose | Amit | About 10 past advisories. A mix: at least 2 with no action, 2 with a fix, 1 mail with an attachment, 1 PDF or scan, 1 that was hard. All closed, none current |
| 2. Clear | Amit | Each one is redacted or permitted (section 5). Give each a number, A1 to A10. Keep the real titles out of Git |
| 3. Person's answer | Amit, or the person who did it | For each advisory, on paper: each row and its answer (one of the four). Write this **before** the page run, so the page cannot lead |
| 4. Time "today" | Amit | See section 4, "How to time today" |
| 5. Page run | Agent and Amit together, on the Mac | Sample mode, no bridge, AI reader off. Drop each file once. Start a timer at the drop. Stop it when Amit can read all the answers. Do not press Approve |
| 6. Record | Agent | For each advisory: the page's answer per row, the minutes, and what was unreadable. Numbers only, no notice text |
| 7. Compare | Agent drafts, Amit checks | Row by row against step 3. Every difference gets a reason |
| 8. Result | Agent | Fill `pilot-result.md`. Amit decides |

Rules for the run:

- One try per file. A second try is a new row, marked "retry".
- The agent does not change code, sample data or the inventory file between advisories. A bug found in the run is written down, not fixed.
- If the page and the person differ, the person is **not** assumed right. Amit says which answer was correct.

## 4. What is measured

| # | Measure | How | Unit |
|---|---|---|---|
| 1 | **Minutes per advisory, today and with the page** | Today: see below. Page: timer from the drop to "all answers read" | Minutes, median and worst |
| 2 | **Agreement of each answer** | Rows where the page's answer equals the correct answer ÷ all rows | Percent, and a 4 × 4 table (page answer against correct answer) |
| 3 | **False all-clear count** | Rows where the page says no action (Hosted, Not ours, or the row is missing) and the correct answer is Fix or Needs a person | Count. **The most important number** |
| 4 | **Unreadable files** | Files where the page says "Could not read", and files it read only in part | Count, by file type |
| 5 | Silent misses | Rows that are in the advisory and not on the page, with no warning | Count (each one is also a false all-clear) |
| 6 | Needs a person share | Rows that end as "Needs a person" ÷ all rows | Percent. Too high means the page moves work, it does not remove it |

**How to time "today".**

- **Best: from records.** For each past advisory, take the times from the ticket or the mail thread: arrived, first answer, closed. Write hands-on minutes if the record has them; write "guess" if it is a guess.
- **Hands-on time for the same step only.** The pilot covers "read the notice and decide the answer for each row". It does not cover the fix. So "today" is the minutes for that step, not the days to close. Use the rows "read" and "affected?" of [`advisory-timeline.md`](advisory-timeline.md).
- **If no record has minutes:** Amit (or the person who does this work) answers 3 of the 10 again from a blank page with a stopwatch, without the product, and writes "re-timed". A re-timed number is faster than the first time, so it is fair to the old way.
- Waiting time (for a person, a window, a scan) is written in its own column. The page cannot remove a wait for a person.

## 5. Data handling rules

From [`policy-check.md`](policy-check.md). No public source gives a class for an advisory sent to an agency or for scan findings: the data owner decides. Until then, treat them as not public.

| Rule | For the pilot |
|---|---|
| **The AI reader is off.** | **Yes, it must be off.** It uses a **global** model profile, so a request can be processed in any commercial Region; that does not meet "hosted in Singapore". Zero Data Retention is not settled. And the pilot has no bridge, so the reader cannot run. Free-text notices and text-only mails then show "Could not read" on the page; count them under measure 4 and let the person answer them |
| Who brings data | Amit only. An agent never asks a person or a system for real data |
| What may come | A redacted copy, or a file that Amit is permitted to use this way. If Amit is not sure, the file stays out |
| Redaction | Remove account numbers, host names, internal addresses, names of people, and ticket numbers. Product names, versions and public CVE numbers stay: the page needs them |
| Where the files live | One folder on the Mac, outside every Git repository (for example `~/.AGENTS-temp/defense-factory/pilot/`). Never in Git, an Issue, a pull request or chat |
| What leaves the Mac | Nothing. Sample mode with no bridge makes no AWS call and no model call. Scanned PDFs are not read in this mode |
| Other AI tools | The advisory text is not pasted into any chat or AI tool. The coding agent that helps with the run works on a personal device with a commercial model, so it **does not open the files**: Amit drops them, and the agent records the numbers Amit reads out or the row counts on the page. **Open question for Amit:** if a file is fully redacted and permitted, may the agent see the page? Default: no |
| What goes into Git | `pilot-result.md` with numbers, file types and A1 to A10 only. No titles, no rows, no screenshots of real notices |
| After the pilot | Amit deletes the folder, or keeps it under his own rule. The result page says which |

## 6. Success criteria

All four must be true for "the page helps".

| # | Criterion | Target |
|---|---|---|
| 1 | False all-clears and silent misses | **0** |
| 2 | Agreement of answers | **90 % of rows or more**, and every difference has a reason |
| 3 | Time | The median hands-on minutes with the page is **half or less** of today, for the same step |
| 4 | Files | At least **8 of 10** files are read with the AI reader off, or the unread ones clearly say "Could not read" |

The targets are a first proposal. Amit can change them **before** the run, not after.

## 7. Stop criteria and the decision

**Stop the run at once if:**

- a file turns out to hold data that is not redacted or not permitted;
- anything would need an office account, a credential, the lab, or the AI reader;
- the page shows a **false all-clear on the first 3 advisories**: stop, record it, and go to the decision.

**The decision (one of three), made by Amit from the result page:**

| Result | Decision |
|---|---|
| All four success criteria met | **Continue to phase B**: a thin layer over AWS managed services, sized from these numbers |
| Zero false all-clears, but the time saving is small or most rows end as "Needs a person" | **The answer is a runbook and a report format, not a page.** Keep the method (the four answers, the proof format). Stop building the page |
| One or more false all-clears, or under 8 files read | **Fix the core first** (milestone 2), then run the pilot again with new advisories. Do not show the page to others |

We accept the second and third results. They are not a failure of the pilot.

## 8. What Amit must do (and only Amit)

1. Choose option A or B in section 2.
2. Bring about 10 past advisories, cleared (section 5), and the inventory table if option A.
3. Write the person's answers before the run, and time "today".
4. Answer the open question in section 5.
5. Read `pilot-result.md` and decide.

## Not covered

- Fixes, approvals, batches, proofs, images, costs, rule checks: not part of this pilot.
- New advisories as they arrive: this pilot uses past ones only.
- 10 advisories is a small number. The result shows a direction, not a rate.
