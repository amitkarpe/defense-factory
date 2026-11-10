# Specification

Status: ACTIVE for Goals 1 and 2 of `GOALS.md` (the page on sample data, and the real loop in the lab)
Context: `PERSONAL`
Environment: `LAB` (AWS profile `amit`, Region `ap-southeast-1`) and `LOCAL` (the page runs on Amit's Mac)

## Objective

Security advisories are handled by hand today: finding what is affected, fixing it and proving it. Defense Factory makes this one calm page. Full intent: `INTENT.md`.

## Outcome

Phase 1: on one page, drop a vulnerability advisory, see the affected EC2 lab servers, press Approve once, and get a proof page after the patch ran and was checked again.

## Authority

Authority is in `POLICY.md`, not here. This file says what must be true and how it is proven.

## MUST

- One tab, one job. Short and visual. The recommended choice is pre-selected.
- Approve means apply. One Approve covers the exact frozen selection shown.
- The agent reads and prepares only. Fixed, reviewed AWS tools run the change.
- Every drop and every decision is recorded: who, what, when, result.
- After a fix, check again about three times with a pause before calling a server "not fixed". The check repeats; the fix does not.
- Sample results and real lab results are labelled differently and never mixed.
- Throwaway servers come from code, carry lifecycle tags and an end time, and delete themselves when idle or too old.

In the lab (Goals 2 and 3):

- The scanner (Amazon Inspector) decides what is affected. The advisory only names CVE numbers.
- A fix that needs a restart is shown apart and starts unticked.
- A server can be asked to do fixed things only: update named packages, report installed versions, take back one update, and let the scanner look again now (all defined in `lab/servers.yaml`). The page and the AI agent cannot send any other command.
- The decision is written to the log on disk before anything is sent to a server.
- Two checks after a fix: the version is read back from the server at once; the scanner's agreement is recorded when it has looked again.
- Faster agreement: by itself the scanner on a server looks again only at start-up and every three hours. After a confirmed fix each fixed server is asked once to let it look now, so the scanner agrees in minutes. The wait for the scanner is bounded, and the proof shows how long it took to agree.
- Safe failure: fixes run one server at a time. A fix that is not confirmed stops the run; the next fix and the next server are not started. After a restart fix the server must be back and on the new version before the next server starts.
- After a run that stopped half-way, the page shows what really changed on each server and offers a roll-back of the confirmed changes on the server that failed. A person asks for it; it runs once, is read back, and is recorded. A restart fix is never rolled back automatically.
- A fix already installed is not offered again, even while the scanner still lists it.
- Memory: an advisory item that an earlier approved fix closed on the same servers is shown as handled, with the date and the proof, and starts no new task. The memory is the log of approved fixes; there is no second store. A live finding always wins over the memory, and a new server with an old name was never fixed.
- No false "all clear": when the scanner is silent about a package but the server has an older version than the advisory's, the page says the scanner may not be finished and a person decides.
- The AI agent has no tools. Its rows pass the same checks as any file; a CVE number that is not in the text is dropped. What it used is recorded.
- Real-world intake: a notice can be dropped as a text file or a PDF, or pasted. The page reads the text of a PDF itself (bounded size and pages; nothing in the PDF runs). The CVE numbers and packages the agent found are shown before the one Approve; then the same loop runs.
- An Approve pressed by an agent in a test is recorded as a test approval, never as a human one.
- Account numbers and resource identifiers never reach the page, the proof or Git. The page shows server names only.

In the lab (Goal 4, every notice gets an answer):

- Every row of a dropped notice ends in one of four outcomes: **Fix** (the scanner lists the CVE on a server; the usual loop), **Hosted, no action** (we use the product, the vendor runs and patches it), **Not ours** (we do not use it), or **Needs a person** (we run it, and no fixed command can patch it yet).
- The scanner decides first. The product register is asked only about a row that has no scanner finding. A row for a package that is installed on a server and already safe is shown as already safe, never as "Not ours".
- The product register is one small JSON file: a list of products, each with `name`, optional other names (`also`), optional parts such as libraries (`parts`), who patches it (`patchedBy`: `vendor` or `us`), an `owner` and a short `note`. `vendor` gives "Hosted, no action"; `us` gives "Needs a person", with the owner named. No line gives "Not ours". Linux packages on EC2 are not in the register.
- The register in Git holds sample products only (`lab/scenarios/product-register.json`). A real list stays outside Git (`~/.config/defense-factory/product-register.json`).
- "Hosted, no action" and "Not ours" only write a record, after one click. Nothing is sent to any server for them.
- Every dropped file is untrusted: a size limit, nothing in it runs (no macros, no formulas), only its text or cell values go on.

## Out of scope

- Containers, Docker images, S3 buckets and Lambda functions.
- Excel intake, mailbox intake, and PDFs that are scans (no text). (A notice as plain text, pasted text or a text PDF is read by the AI agent.)
- A paid knowledge base for the memory. (The "already handled" memory reads the local log since Goal 3.)
- A live agent sidebar; the 72-hour and 7-day clock.
- Runs with no Approve.

Hard safety boundaries are in `POLICY.md`.

## Phases / Milestones

- Phase 1: EC2 servers only (Goals 1 and 2 in `GOALS.md`).
- Phase 2: vendor patch notices and the "already handled" memory.
- Phase 3: Operations track, starting with routine patching.

Do not stop between routine approved steps only to ask for permission again (see `POLICY.md`).

## Verification

One command runs the whole loop on fresh lab servers with a browser test (`lab/e2e.sh`). Amit completes the loop alone in about five minutes, twice in a row. The proof page and the Audit tab show the same decision. AWS is read back after the fix. Demo servers are deleted afterwards.

## Acceptance

The success evidence in the intent is recorded as PASS, FAIL or UNVERIFIED in the owning pull request.
