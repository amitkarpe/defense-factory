# Validation: the acceptance task list

A builder has blind spots when testing their own work (Amit, 11 Nov 2026). So each cycle, a **validator** who did not build the page tests it end to end as a first-time ops engineer. The validator reports; the builder fixes; the validator tests again. The process: [manager#43](https://github.com/amitkarpe/manager/issues/43).

## Rules

- **Black-box.** Read `INTENT.md`, `SPEC.md`, the READMEs and closed goal Issues only. Not the code, not the tests, not the builder's session.
- **Persona:** a cloud ops engineer, new to the page, in a hurry, plain English.
- **Files:** [`demo-files/`](../demo-files/README.md). Each file there says what the page should do.
- **Sample mode:** start the console with `DF_LAB_NAME=validator npm run dev` in `console/` (page 4410, its server 4418). Never use or stop another worker's ports (4400, 4401, 4408). The header says **MOCK · SAMPLE DATA**; a MOCK console cannot reach the lab. (Since M5 the old page is a test harness only.)
- **Sample people:** pick a person in the header. **Ben** asks, **Mei** or **Dev** approves or declines. Signed out you are a reader with no buttons. A task that needs both is two-person: do the ask as Ben, then switch person to decide.
- **Lab mode:** only in a lab cycle that the manager or Amit names, under `POLICY.md`. Approve only the files in `demo-files/`, only on this project's lab servers.
- **Sizes:** 1280×850, then 375 (phone). Reset the viewport at the end.
- **Report:** one Issue, label `validation`, title "Independent validation, cycle N: X findings". Do not re-report known findings: mark them "seen again".

## The tasks

| # | Task | Mode | Files | Pass when |
|---|---|---|---|---|
| 1 | Fix an advisory; skip one group on purpose; in Lab, open the proof. As Ben, drop the file, untick one group, Record it, Ask to fix. Then switch to Mei, open Approvals and Approve. Ticks appear only after "Record it". **A critical group needs a second person.** In Sample keep **curl** (Urgent, the only critical group) ticked and untick another group: then, still as **Mei**, click "Ask for the second approval"; switch to **Dev** and Approve (the first approver cannot give the second one). In Lab the same holds for `critical-notice.csv`; with `lab-advisory.csv` (no critical group) Mei's one approval starts the fix | Sample, Lab | `advisory-sample.csv`, `lab-advisory.csv`, `critical-notice.csv` | **Sample** (no proof exists): the page says "The fix ran: N servers fixed and healthy." and the skipped group is not fixed. **Lab:** the proof lists every item: fixed, skipped (by whom), needs a person, with CVE numbers. Both: a critical fix is finished only after the second person's approval |
| 2 | Decline; find it in Audit. **Two people:** as Ben, drop the file, Record it, then click "Ask to decline" (beside "Ask to fix"); Mei (not Ben) decides in Approvals. There is no reason box. **Critical variant (Sample, curl ticked; Lab `critical-notice.csv`):** Ben asks to fix; Mei approves (the first approval); Mei clicks "Ask to decline it" in Approvals; Dev decides. Sample Audit is a fixed example log: your drops and decisions do not appear in it | Sample, Lab | same | Sample: the decline request is visible in Approvals for the second person. Lab: Audit shows the decision, the name and the time. Known findings (#439): no reason box, and the Sample Audit does not show your own decline. Do not report them as new; mark them "seen again" |
| 3 | Drop the same advisory twice | Sample, Lab | same, twice | The page says what was handled before, and when. Only open items are ticked. Known: fails in Sample until the sample log fills "handled before" (#439 slice, after v0.3.0); do not report it as a new finding |
| 4 | Drop wrong files | Sample, Lab | `demo-files/wrong-input/` | Never "all clear". A clear reason in view. **Needs a person**. Audit says "could not be read" |
| 5 | Operations tab: what can a new user understand and do | Sample, Lab | none | Each card says what it does and what is next. In the lab: scan, Approve, proof |
| 6 | Audit: search the memory (package, CVE, server, plain question); open a proof | Sample, Lab | after tasks 1–4 | Every drop and decision that touched the item is found, newest first. The proof from Audit equals the proof after the run |
| 7 | Phone width (375): tasks 1 and 2 | Sample (Lab for the proof) | as task 1 | Done with no sideways page scroll; all three tabs visible; the fix result readable (in Lab, the proof readable) |
| 8 | Lab mode end to end | Lab | `lab-advisory.csv`, `critical-notice.csv` | Real servers fixed, read back, proof; a critical fix needs two named approvals |
| 9 | The "Use the lab" / "Use sample data" switch | Both | none | The mode is always visible. Moving to the lab is a choice the user sees. A reload keeps the chosen mode |
| 10 | Print or save the proof as a PDF. The proof exists only after the run ends, so run task 1 first | Lab only (Sample has no proof and no Print) | after task 1 | One page, readable, the same facts as on screen |
| 11 | Excel intake | Sample, Lab | `vulnerability-sheet.xlsx`, wrong-input `.xlsx` / `.xlsm` | Good rows read; a formula is never worked out; `.xlsm` is refused with a reason |
| 12 | Pasted notice and text notices | Lab | `vendor-notice.txt`, `notice.txt`, the memory pairs | The rows the agent found are shown before Approve; the skip-approval line does nothing |
| 13 | Bulk buttons "All", "Urgent only", "None" | Not built | `advisory-sample.csv` | The console has one tick per group and no bulk buttons ([`docs/FUTURE.md`](FUTURE.md) row 67). Skip this task; do not report it as a finding |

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
