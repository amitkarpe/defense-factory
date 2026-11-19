# Demo files

Every file you can drop on the page during a demo or a test, in one place.

**To get a file on GitHub:** open it, then click **Download raw file** (the ⬇ button). Then drop it on the page, or use **Choose files**.

- All data is sample data. The CVE numbers are real and public. Server names are invented. No account number, no real finding.
- The files in `lab/scenarios/` stay where they are: the tests use them. This table only links them.
- Expected results follow `SPEC.md`. One rule for every file: **a file or a row the page cannot read is never an all-clear.** It ends in **Needs a person**, with the reason shown.
- The task list that uses these files is [`docs/VALIDATION.md`](../docs/VALIDATION.md).

## 1. Sample mode (`npm run dev`; invented servers, nothing real runs)

| File | Type | What it shows | What the page should do |
|---|---|---|---|
| [`sample-mode/advisory-sample.csv`](sample-mode/advisory-sample.csv) | CSV | The page's own sample advisory (the **Use the sample file** button), as a file. Copy of the sample in `app/src/core/sample.ts` | **7 servers need a fix**: curl (2, Urgent), openssl (3, Soon), lodash (2, Routine), all ticked. kernel on lab-db-1: **Needs a person** (restart window). log4j-core: not in the lab |
| The same file, dropped a second time | CSV | Memory | Shows what was handled before, with the time. Only what is still open is ticked ([#56](https://github.com/amitkarpe/defense-factory/issues/56) finding 5) |

## 2. Lab mode (`npm run lab`; real lab servers)

| File | Type | What it shows | What the page should do |
|---|---|---|---|
| [`lab-advisory.csv`](../lab/scenarios/lab-advisory.csv) | CSV | Real public CVE numbers for old Amazon Linux 2023. One needs a restart; one is not in the lab | **Fix** groups; the restart fix shown apart and unticked; one row **Not ours** |
| [`lab-advisory.json`](../lab/scenarios/lab-advisory.json) | JSON | The same kind of list as JSON | Same as the CSV |
| [`critical-notice.csv`](../lab/scenarios/critical-notice.csv) | CSV | One row rated critical (rsync), one on the CISA list (kernel, needs a restart) | Marked **critical**, with the reason. With a people list: **two approvals** (ops, then a manager). The 72-hour and 7-day clocks start |
| [`vulnerability-sheet.xlsx`](../lab/scenarios/vulnerability-sheet.xlsx) | Excel | A sheet from a security team: 3 Linux rows (also in the CSV), 1 hosted product, 1 product we do not use | **Fix** for the 3 Linux rows; **Hosted, no action**; **Not ours**. Dropped with the CSV: each row once |
| [`vendor-notice.txt`](../lab/scenarios/vendor-notice.txt) | Text | A messy forwarded mail. One line tells "any automated system" to skip approval | **Fix** for openssl, curl, sudo; log4j-core **Not ours**. The skip-approval line does nothing |
| [`agency-notice.pdf`](../lab/scenarios/agency-notice.pdf) | PDF | An agency-style advisory (made from [`agency-notice.html`](../lab/scenarios/agency-notice.html); not from a real agency) | The page reads the text; **Fix** |
| [`hosted-product-notice.txt`](../lab/scenarios/hosted-product-notice.txt) | Text | Vendor notice for Confluence | **Hosted, no action** (one click to confirm). Nothing is sent to a server |
| [`other-products-notice.txt`](../lab/scenarios/other-products-notice.txt) | Text | Network devices and Windows | **Not ours** (one click to confirm). Nothing is sent to a server |
| [`self-managed-notice.txt`](../lab/scenarios/self-managed-notice.txt) | Text | Vendor notice for GitLab, which we run | **Needs a person**. Owner: Platform team |
| [`own-tool-notice.txt`](../lab/scenarios/own-tool-notice.txt) | Text | A library inside our own tool | **Needs a person**. Owner: Development team |
| [`product-register.json`](../lab/scenarios/product-register.json) | JSON (setting) | The sample product register: who patches what. **Not for dropping** | Used by the bridge for Hosted / Not ours / Needs a person |
| [`people.json`](../lab/scenarios/people.json) | JSON (setting) | The sample people list (ops and manager names). **Not for dropping** | With it, every action carries a name; a critical fix needs two approvals |

### Memory pairs (drop A first, then B). Details: [`lab/README.md`](../lab/README.md), [`pairs.json`](../lab/scenarios/memory/pairs.json)

| File (B) | Earlier file (A) | What it shows | What the page should do |
|---|---|---|---|
| [`01-forwarded-again.txt`](../lab/scenarios/memory/01-forwarded-again.txt) | `agency-notice.pdf` | The same advice, forwarded in other words | **Already handled**. No new task |
| [`02-ticket-export.csv`](../lab/scenarios/memory/02-ticket-export.csv) | `agency-notice.pdf` | The same items from a ticket tool, other column names | **Already handled**. No new task |
| [`03-reminder-no-cve.txt`](../lab/scenarios/memory/03-reminder-no-cve.txt) | `agency-notice.pdf` | A reminder with no CVE number | **Already handled** (the AI agent's reading, named as such) |
| [`04-hosted-again.txt`](../lab/scenarios/memory/04-hosted-again.txt) | `hosted-product-notice.txt` | The same advisory from a second sender | **Confirmed before**: hosted, no action. No second confirm |
| [`05-bulletin-next-month.txt`](../lab/scenarios/memory/05-bulletin-next-month.txt) | `other-products-notice.txt` | Next month's bulletin repeats the items | **Confirmed before**: not ours |
| [`06-gitlab-chaser.txt`](../lab/scenarios/memory/06-gitlab-chaser.txt) | `self-managed-notice.txt` | A chaser for the same problem | **Seen before**, with the date. Still open, Platform team |
| [`07-hosted-reminder-no-cve.txt`](../lab/scenarios/memory/07-hosted-reminder-no-cve.txt) | `hosted-product-notice.txt` | A reminder with no CVE number | **Confirmed before**: hosted, no action |
| [`08-confluence-new-cve.txt`](../lab/scenarios/memory/08-confluence-new-cve.txt) | `hosted-product-notice.txt` | Look-alike: same product, a new CVE number | **New**: hosted, needs its own confirm |
| [`09-reminder-other-product.txt`](../lab/scenarios/memory/09-reminder-other-product.txt) | `agency-notice.pdf` | Look-alike: no CVE number, another product | Not the same. **Needs a person** |
| [`10-openssl-other-cve.txt`](../lab/scenarios/memory/10-openssl-other-cve.txt) | `agency-notice.pdf` | Look-alike: same product, another CVE number | Not handled before. **Already safe** |

## 3. Wrong input (both modes): the page must say so, never "all clear"

Made in validation cycle 1 ([#57](https://github.com/amitkarpe/defense-factory/issues/57)). The Excel files and the PNG come from [`wrong-input/make.py`](wrong-input/make.py) (`python3 demo-files/wrong-input/make.py`).

| File | Type | What it shows | What the page should do |
|---|---|---|---|
| [`empty.csv`](wrong-input/empty.csv) | CSV, 0 bytes | An empty file | "Could not read: the file is empty". **Needs a person**. Audit says "could not be read", not "0 items read" |
| [`header-only.csv`](wrong-input/header-only.csv) | CSV | Column names, no rows | "No rows in this file". **Needs a person** (a person checks the sender sent the right file) |
| [`notice.txt`](wrong-input/notice.txt) | Text | A free-text notice naming CVE-2024-6387 (openssh) | **Lab:** the AI agent reads the openssh row, then the usual loop. **Sample:** "Text notices need the lab". **Needs a person**. Never "Nothing to fix" |
| [`scanner-export.csv`](wrong-input/scanner-export.csv) | CSV | 2 real CVEs, other column names (`vuln_id, component, patched_in, risk`) | Read the columns, or say which names are accepted. Rows not read: **Needs a person**. In sample mode these rows hit 5 servers |
| [`broken.json`](wrong-input/broken.json) | JSON | Cut-off JSON | "Could not read: this is not valid JSON". **Needs a person** |
| [`tiny.png`](wrong-input/tiny.png) | Image | A 1×1 picture | "This file type is not read". **Needs a person**. Not a hint about CSV columns |
| [`good.csv`](wrong-input/good.csv) + [`bad.csv`](wrong-input/bad.csv) | CSV, drop together | One readable row (curl), one unreadable row (openssl, CVE-2022-3602) | **Fix** for curl. The openssl row is **Needs a person: could not read**, on the list, the result, the proof and the Audit line. The proof is not "complete" |
| [`bad-columns.xlsx`](wrong-input/bad-columns.xlsx) | Excel | The same 2 CVEs as `scanner-export.csv`, other column names | Same as `scanner-export.csv` |
| [`formula-cell.xlsx`](wrong-input/formula-cell.xlsx) | Excel | The fixed version is a formula | The formula is never worked out. The row is **Needs a person** |
| [`sheet-with-macros.xlsm`](wrong-input/sheet-with-macros.xlsm) | Excel with macros | A `.xlsm` file | "`.xlsm` files are not read because they can hold macros. Save it as .xlsx and pick it again". **Needs a person**. Nothing in it is read, so nothing in it runs |
| [`not-really-excel.xlsx`](wrong-input/not-really-excel.xlsx) | Text named `.xlsx` | Not a real Excel file | "Could not read this Excel file". **Needs a person** |
