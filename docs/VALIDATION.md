# Validation: the acceptance task list

A builder has blind spots when testing their own work (Amit, 11 Nov 2026). So each cycle, a **validator** who did not build the page tests it end to end as a first-time ops engineer. The validator reports; the builder fixes; the validator tests again. The process: [manager#43](https://github.com/amitkarpe/manager/issues/43).

## Rules

- **Black-box.** Read `INTENT.md`, `SPEC.md`, the READMEs and closed goal Issues only. Not the code, not the tests, not the builder's session.
- **Persona:** a cloud ops engineer, new to the page, in a hurry, plain English.
- **Files:** [`demo-files/`](../demo-files/README.md). Each file there says what the page should do.
- **Sample mode:** start the console with `DF_LAB_NAME=validator npm run dev` in `console/` (page 4410, its server 4418). Never use or stop another worker's ports (4400, 4401, 4408). The header says **MOCK · SAMPLE DATA**; a MOCK console cannot reach the lab. (Since M5 the old page is a test harness only.)
- **Lab mode:** only in a lab cycle that the manager or Amit names, under `POLICY.md`. Approve only the files in `demo-files/`, only on this project's lab servers.
- **Sizes:** 1280×850, then 375 (phone). Reset the viewport at the end.
- **Report:** one Issue, label `validation`, title "Independent validation, cycle N: X findings". Do not re-report known findings: mark them "seen again".

## The tasks

| # | Task | Mode | Files | Pass when |
|---|---|---|---|---|
| 1 | Fix an advisory; skip one group on purpose; open the proof | Sample, Lab | `advisory-sample.csv`, `lab-advisory.csv` | The proof lists every item: fixed, skipped (by whom), needs a person, with CVE numbers |
| 2 | Decline with a reason; find it in Audit | Sample, Lab | same | Audit shows the reason, the name and the time. A reason that is not true (for example "Already handled" while the log shows open items) is questioned |
| 3 | Drop the same advisory twice | Sample, Lab | same, twice | The page says what was handled before, and when. Only open items are ticked |
| 4 | Drop wrong files | Sample, Lab | `demo-files/wrong-input/` | Never "all clear". A clear reason in view. **Needs a person**. Audit says "could not be read" |
| 5 | Operations tab: what can a new user understand and do | Sample, Lab | none | Each card says what it does and what is next. In the lab: scan, Approve, proof |
| 6 | Audit: search the memory (package, CVE, server, plain question); open a proof | Sample, Lab | after tasks 1–4 | Every drop and decision that touched the item is found, newest first. The proof from Audit equals the proof after the run |
| 7 | Phone width (375): tasks 1 and 2 | Sample | as task 1 | Done with no sideways page scroll; all three tabs visible; proof readable |
| 8 | Lab mode end to end | Lab | `lab-advisory.csv`, `critical-notice.csv` | Real servers fixed, read back, proof; a critical fix needs two named approvals |
| 9 | The "Use the lab" / "Use sample data" switch | Both | none | The mode is always visible. Moving to the lab is a choice the user sees. A reload keeps the chosen mode |
| 10 | Print or save the proof as a PDF | Both | after task 1 | One page, readable, the same facts as on screen |
| 11 | Excel intake | Sample, Lab | `vulnerability-sheet.xlsx`, wrong-input `.xlsx` / `.xlsm` | Good rows read; a formula is never worked out; `.xlsm` is refused with a reason |
| 12 | Pasted notice and text notices | Lab | `vendor-notice.txt`, `notice.txt`, the memory pairs | The rows the agent found are shown before Approve; the skip-approval line does nothing |
| 13 | Bulk buttons "All", "Urgent only", "None" | Sample | `advisory-sample.csv` | The ticks and the Approve count follow each button |

Add your own tasks when a first-time user would try something else.

## Score card (one row per task)

| # | Task | Done (Yes / Partly / No) | Clicks | Confusion (Low / Medium / High) | Evidence (page text or a screenshot) |
|---|---|---|---|---|---|

## Severity rule

| Severity | When |
|---|---|
| **High** | Safety or audit is wrong: something runs that should not, a mode is not what it says, or the proof or the log is wrong or leaves something out |
| **Medium** | The flow is unclear, or a record is wrong in a way a person can still catch |
| **Low** | Polish, wording, layout or accessibility |

List findings most severe first. Each finding: what you did, what you saw (quote the page), what you expected.

## After the report

1. The builder fixes, in one PR, and names the findings.
2. The validator re-tests the findings and marks each **Fixed**, **Not fixed** or **Changed**.
3. After 2–3 cycles, the process becomes a rule and a skill ([manager#43](https://github.com/amitkarpe/manager/issues/43)).
