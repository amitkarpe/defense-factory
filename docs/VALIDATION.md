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

Two lists. **Each task is in exactly one list, and its pass line says only what that mode can show.** Sample has **no proof, no Print**, and its Audit is a **fixed example log** (your drops and decisions do not appear in it). Run the Sample list first; run the Lab list only in a lab cycle.

### Sample tasks (no proof, fixed example Audit)

| # | Task | Files | Pass when |
|---|---|---|---|
| S1 | Fix an advisory; skip one group on purpose. As Ben, drop the file, Record it, untick one group, Ask to fix. Then switch to Mei, open Approvals and Approve. Ticks appear only after "Record it". **A critical group needs a second person.** Keep **curl** (Urgent, the only critical group) ticked and untick another group: then, still as **Mei**, click "Ask for the second approval"; switch to **Dev** and Approve (the first approver cannot give the second one) | `advisory-sample.csv` | The page says "The fix ran: N servers fixed and healthy." and the skipped group is not fixed. A critical fix is finished only after the second person's approval |
| S2 | Decline. As Ben, drop the file, Record it, then click "Ask to decline" (beside "Ask to fix"); Mei (not Ben) decides in Approvals. There is no reason box. **Critical variant (curl ticked):** Ben asks to fix; Mei approves (the first approval); Mei clicks "Ask to decline it" in Approvals; Dev decides | `advisory-sample.csv` | The decline request is visible in Approvals for the second person. Known findings (#439): no reason box. Do not report it as new; mark it "seen again" |
| S3 | Drop the same advisory twice | `advisory-sample.csv`, twice | The page says what was handled before, and when. Only open items are ticked. Known: fails in Sample until the sample log fills "handled before" (#439 slice, after v0.3.0); do not report it as a new finding |
| S4 | Drop wrong files, one case at a time (the cases are the lines of the last column) | `demo-files/wrong-input/` | A line says only what was seen or what a spec asserts.<br>Seen in the Sample console on this head, no spec asserts these lines (the validator judges them). In each case the answer shows State "A person reads it", Rows read 0, Servers that need a fix 0, For a person 1.<br>`empty.csv`: the Read button stays off, so nothing is read; the code says "empty.csv is empty." (`console/web/src/modules/notice/ReadNotice.tsx:554`; that line was not seen on screen)<br>`header-only.csv`: "header-only.csv: no rows in this file, only the column names"<br>`notice.txt`: "notice.txt: a notice as text is read in the lab only, by the AI agent. Here, use CSV, Excel or JSON"<br>`scanner-export.csv`: "scanner-export.csv: no column for cve and fixed_version. The columns here are: vuln_id, component, patched_in, risk"<br>`broken.json`: "broken.json: this is not valid JSON"<br>`tiny.png`: "tiny.png: this is not a text file. Use CSV, Excel or JSON, or a mail file (.eml) with one of these attached"<br>`good.csv` + `bad.csv` together: `app/src/core/validation.test.ts:55-56` (inline text): only curl is a fix group, 1 unread row. The Record button for this pair: not asserted by a spec: the validator judges it<br>`bad-columns.xlsx`: not asserted by a spec: the validator judges it<br>`formula-cell.xlsx`: `app/src/core/core.test.ts:288-289` (CSV text named x.xlsx): a row that starts with "=" gives 0 items. The file itself: not asserted by a spec: the validator judges it<br>`sheet-with-macros.xlsm`: not asserted by a spec: the validator judges it<br>`not-really-excel.xlsx`: `app/src/core/core.test.ts:277` (a CSV text named .xlsx): "not a readable Excel file" |
| S5 | Operations tab: what can a new user understand and do | none | Each card says what it does and what is next |
| S6 | Audit: search the example log (package, CVE, server, plain question) | none | Every example line that touched the item is found, newest first. Your own drops and decisions do not appear (the log is fixed); do not report that as a finding |
| S7 | Phone width (375): tasks S1 and S2 | as S1 | Done with no sideways page scroll; all three tabs visible; the fix result readable |
| S8 | The "Use the lab" / "Use sample data" switch | none | The mode is always visible. Moving to the lab is a choice the user sees. A reload keeps the chosen mode |
| S9 | Excel intake, one case at a time (the cases are the lines of the last column) | `lab/scenarios/vulnerability-sheet.xlsx`, `demo-files/wrong-input/formula-cell.xlsx`, `demo-files/wrong-input/sheet-with-macros.xlsm` | A line says only what its spec asserts.<br>`vulnerability-sheet.xlsx`: `app/src/core/core.test.ts:261-267` (5 rows, no problems) and `console/web/e2e/notice.spec.ts:229-245` (the answer for that file contains "Rows read" and "5")<br>`formula-cell.xlsx`: `app/src/core/core.test.ts:288-289` (CSV text named x.xlsx): a row that starts with "=" gives 0 items. The file itself: not asserted by a spec: the validator judges it<br>`sheet-with-macros.xlsm`: not asserted by a spec: the validator judges it |

### Lab tasks (a real proof, a real Audit line)

| # | Task | Files | Pass when |
|---|---|---|---|
| L1 | Fix an advisory end to end; skip one group on purpose; open the proof. As Ben, drop the file, Record it, untick one group, Ask to fix; Mei opens Approvals and Approves. With `lab-advisory.csv` (no critical group) Mei's one approval starts the fix. With `critical-notice.csv` do **not** untick rsync (the only critical group; that unticking it disables "Ask to fix" is not asserted by a spec): the kernel restart group already starts unticked, and it is the skipped group (`console/web/e2e/lab/critical.spec.ts:89-91`: rsync ticked, kernel not ticked, "Ask to fix 1 group" enabled). Mei approves, then clicks "Ask for the second approval", and Dev approves (the first approver cannot give the second one) | `lab-advisory.csv`, `critical-notice.csv` | Real servers fixed and read back. The proof lists every item: fixed, skipped (by whom, for `lab-advisory.csv`; for `critical-notice.csv` the skipped kernel group is unticked by default, and no spec asserts whom the proof names for it), needs a person, with CVE numbers. A critical fix needs two named approvals |
| L2 | Decline; find it in Audit. As Ben, drop the file, Record it, then click "Ask to decline"; Mei (not Ben) decides in Approvals. **Critical variant (`critical-notice.csv`):** Ben asks to fix; Mei approves (the first approval); Mei clicks "Ask to decline it" in Approvals; Dev decides | same | Audit shows the decision, the name and the time. Known finding (#439): no reason box. Do not report it as new; mark it "seen again" |
| L3 | Drop the same advisory twice | `lab-advisory.csv`, twice | The page says what was handled before, and when. Only open items are ticked |
| L4 | Drop wrong files, one case at a time (the cases are the lines of the last column) | `demo-files/wrong-input/` | Whether a case has a Record button, and so an Audit line, is read from the page for that file (the button shows only for a read with a fix or a confirmation, `console/web/src/modules/notice/ReadNotice.tsx:588-592`). A line says only what its spec asserts.<br>`empty.csv`: `app/src/core/validation.test.ts:30,38-44` (inline text of that name): "the file is empty", 0 items, 0 fix groups<br>`header-only.csv`: `app/src/core/validation61.test.ts:121-125` (inline text): 0 items, "no rows in this file, only the column names"<br>`notice.txt`: `app/src/core/validation.test.ts:31,38-44` (inline text): "the first line must name the columns", 0 items, 0 fix groups. Lab reading by the AI agent: not asserted by a spec: the validator judges it<br>`scanner-export.csv`: `app/src/core/validation.test.ts:32,38-44` (inline text): "no column for package and fixed_version", 0 items, 0 fix groups<br>`broken.json`: `app/src/core/validation.test.ts:33,38-44` (inline text): "not valid JSON", 0 items, 0 fix groups<br>`tiny.png`: `app/src/core/validation.test.ts:34,38-44` (a PNG header named photo.png): "not a text file", 0 items, 0 fix groups<br>`good.csv` + `bad.csv` together: `app/src/core/validation.test.ts:55-56` (inline text): only curl is a fix group, 1 unread row. `app/src/core/validation.test.ts:57` (ledger outcome, not page text) says "Could not read: 1 row"; `app/src/core/validation.test.ts:60-61` (core backend, after Approve) keeps it open on the proof. The Record button for this pair: not asserted by a spec: the validator judges it<br>`bad-columns.xlsx`: not asserted by a spec: the validator judges it<br>`formula-cell.xlsx`: `app/src/core/core.test.ts:288-289` (CSV text named x.xlsx): a row that starts with "=" gives 0 items. The file itself: not asserted by a spec: the validator judges it<br>`sheet-with-macros.xlsm`: not asserted by a spec: the validator judges it<br>`not-really-excel.xlsx`: `app/src/core/core.test.ts:277` (a CSV text named .xlsx): "not a readable Excel file" |
| L5 | Operations tab in the lab | none | Each card says what it does and what is next. The lab path shows scan, Approve, proof |
| L6 | Audit: search the memory (package, CVE, server, plain question); open a proof. Run after L1 to L3 | after L1 to L3 | Every recorded drop and decision that touched the item is found, newest first. A file from L4 is in Audit only if you recorded it (that a read writes no line: FUTURE row 48, the bridge's read-only read; no spec asserts it for a file of L4). The proof from Audit equals the proof after the run |
| L7 | Phone width (375): tasks L1 and L2 | as L1 | Done with no sideways page scroll; all three tabs visible; the proof readable |
| L8 | Print or save the proof as a PDF. The proof exists only after the run ends, so run L1 first | after L1 | One page, readable, the same facts as on screen |
| L9 | Pasted notice and text notices | `vendor-notice.txt`, `notice.txt`, the memory pairs | The rows the agent found are shown before Approve; the skip-approval line does nothing |

### Not built (skip)

Bulk buttons "All", "Urgent only", "None": the console has one tick per group and no bulk buttons ([`docs/FUTURE.md`](FUTURE.md) row 67). Skip this task; do not report it as a finding.

Add your own tasks when a first-time user would try something else.

## Score card (one row per task)

| # (S1 to S9, L1 to L9) | Task | Done (Yes / Partly / No) | Clicks | Confusion (Low / Medium / High) | Evidence (page text or a screenshot) |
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
