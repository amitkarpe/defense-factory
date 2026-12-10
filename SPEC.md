# Specification

Status: ACTIVE for Goals 1 and 2 of `GOALS.md` (the page on sample data, and the real loop in the lab)
Context: `PERSONAL`
Environment: `LAB` (AWS profile `lab`, Region `ap-southeast-1`) and `LOCAL` (the page runs on Amit's Mac)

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

- The scanner decides what is affected. The advisory only names CVE numbers. The scanner is Amazon Inspector where the account has it; where it does not (the free lab account, known gap #157), it is Trivy (open source), run on each lab server through the fixed command `scan-oss` (Goal 29, Issue #167). `DF_SCANNER=auto|inspector|oss` picks it. Trivy looks each time it is asked, reads only the package list, and a run that did not give an answer is an error, never "no finding".
- A fix that needs a restart is shown apart and starts unticked.
- A server can be asked to do fixed things only: update named packages, report installed versions, take back one update, and let the scanner look again now (all defined in `lab/servers.yaml`). The page and the AI agent cannot send any other command.
- The decision is written to the log on disk before anything is sent to a server.
- Two checks after a fix: the version is read back from the server at once; the scanner's agreement is recorded when it has looked again.
- Faster agreement: by itself the scanner on a server looks again only at start-up and every three hours. After a confirmed fix each fixed server is asked once to let it look now, so the scanner agrees in minutes. The wait for the scanner is bounded, and the proof shows how long it took to agree.
- Safe failure: fixes run in batches: the first server alone, then two at a time (Goal 17; with two servers this is one server at a time). A fix that is not confirmed stops the run; the next fix and the next batch are not started. After a restart fix the server must be back and on the new version before the next batch starts.
- Fleet settings (Goal 33, Issue #171): the batch size (1, 2, 4 or 8; the default is 2) and a **restart window** are set by a manager on the Operations tab. A fix that restarts a server (a restart fix, or weekly patching with a restart) starts only inside the window, in Singapore time (it may cross midnight). Outside it the start is refused. A manager can start it anyway with a reason, which is kept as a "Restart outside the window" line of the log. A roll-back is never held by the window. Proven live on six servers with batch size 4 (three batches: 1, 4 and 1) and a closed window overridden with a reason (`lab/e2e.sh`, step 6f).
- After a run that stopped half-way, the page shows what really changed on each server and offers a roll-back of the confirmed changes on the server that failed. A person asks for it; it runs once, is read back, and is recorded. A restart fix is never rolled back automatically.
- A fix already installed is not offered again, even while the scanner still lists it.
- Memory: an advisory item that an earlier approved fix closed on the same servers is shown as handled, with the date and the proof, and starts no new task. The memory is the log of approved fixes. With team memory on (Goal 31, Issue #168: `DF_TEAM_MEMORY=1` and the table of `lab/team-memory.sh`), the memory lines of every lab are also kept in one shared table in the lab account, and another lab takes them in as imported lines; otherwise there is no second store. A live finding always wins over the memory, and a new server with an old name was never fixed.
- No false "all clear": when the scanner is silent about a package but the server has an older version than the advisory's, the page says the scanner may not be finished and a person decides.
- The AI agent is offered no tool. Amazon Bedrock AgentCore gives every agent a shell tool and a file tool by default; the list of allowed tools on our agent, and in every call from the bridge, matches no tool. A call in which a tool request still shows up is stopped. Its rows pass the same checks as any file; a CVE number that is not in the text is dropped. What it used is recorded.
- Real-world intake: a notice can be dropped as a text file or a PDF, or pasted. The page reads the text of a PDF itself (bounded size and pages; nothing in the PDF runs). The CVE numbers and packages the agent found are shown before the one Approve; then the same loop runs.
- An Approve pressed by an agent in a test is recorded as a test approval, never as a human one.
- Account numbers and resource identifiers never reach the page, the proof or Git. The page shows server names only.

In the lab (Goal 4, every notice gets an answer):

- Every row of a dropped notice ends in one of four outcomes: **Fix** (the scanner lists the CVE on a server; the usual loop), **Hosted, no action** (we use the product, the vendor runs and patches it), **Not ours** (we do not use it), or **Needs a person** (we run it, and no fixed command can patch it yet).
- The scanner decides first. The product register is asked only about a row that has no scanner finding. A row for a package that is installed on a server and already safe is shown as already safe, never as "Not ours".
- A notice can name a package by another name than the server uses ("curl" is `curl-minimal` on Amazon Linux 2023). The read-only check asks for the name and for what provides the name, in the notice's spelling and in lower case. So an installed package is never called "Not ours"; when it is older than the notice asks for and the scanner is silent, a person looks.
- "Not ours" needs an answer from every online server. With no server online, or a server that did not answer, a row that could be a package is never called "Not ours": the page says it could not be checked, and a person checks.
- "Not ours" rests on the register and on that check, not on the scanner. A scanner finding always wins: when the same notice is dropped again later and the scanner lists the CVE, the row is a fix.
- A product that has a line in the register is not a package on a server: nothing is asked of any server for it, not even the read-only version check.
- With no product register file, no row is called "Hosted" or "Not ours". The page then shows such rows as "no open finding in the lab", as before.
- The product register is one small JSON file: a list of products, each with `name`, optional other names (`also`), optional parts such as libraries (`parts`), who patches it (`patchedBy`: `vendor` or `us`), an `owner` and a short `note`. `vendor` gives "Hosted, no action"; `us` gives "Needs a person", with the owner named. No line gives "Not ours". Linux packages on EC2 are not in the register.
- The register in Git holds sample products only (`lab/scenarios/product-register.json`). A real list stays outside Git (`~/.config/defense-factory/product-register.json`).
- "Hosted, no action" and "Not ours" only write a record, after one click. Nothing is sent to any server for them. The bridge counts every command it sends; the browser test reads that count before and after each confirm.
- Every dropped file is untrusted: a size limit, nothing in it runs (no macros, no formulas), only its text or cell values go on.
- An Excel file (`.xlsx`) is read in the browser: the first sheet, cell values only, as CSV text. Limits: 1 MB, 20 MB unpacked (checked from the file's own table of contents before anything is unpacked), 500 rows, 40 columns. A formula is never worked out. `.xls` and `.xlsm` are not read. The reader is `read-excel-file` (MIT), pinned to one exact version.
- Many files at once give one list. The same CVE for the same package in two files is one row. Each file still gets its own answer.
- The reply page: one page per dropped notice, made from the log. It shows when the notice was received, what each item applies to, what was done, who confirmed it and when, and the proof of a fix. It says "Closed" only when every item is closed: a fix read back, a no-action outcome confirmed by a person, or nothing to do. It prints as a PDF. Nothing is sent to the sender; a person sends it.

In the lab (Goal 5, a memory the team can trust):

- The memory is the log. The line of every drop keeps the answer for each notice: products, CVE numbers and outcome. Every decision names its drop. There is no second store.
- Compared by facts first, with no AI: the CVE number and the outcome. Names differ between notices; CVE numbers do not. For a product in the register, the product must be the same too.
- **Confirmed before:** a "hosted" or "not ours" row whose CVE number a person confirmed with the same outcome for an earlier notice needs no second confirm. A row that was seen but never confirmed does not count.
- **Seen before:** a "needs a person" row is shown with the date of the earlier notice. It stays open.
- A row with known and new CVE numbers is split: the new part is a normal row, with its own confirm.
- The scanner, the installed check and the register are asked first, every time. The memory is asked only about rows that they leave. So the memory cannot hide a live finding or an old installed package, and a changed register starts again.
- When nothing is new (every fix handled before, every no-action row confirmed before), the drop is one "already handled" line in the log, and no new task starts.
- **The same advice in other words.** A free-text notice with no CVE number is compared by the AI agent with at most five earlier notices (the ones that came up most recently; notices with the same CVE numbers count once, and the first one is the record). The agent answers same, different or not sure, with one sentence of reason. On "same", the items of that earlier notice are checked again now, like any dropped file: scanner first. So the agent's reading cannot hide a live finding. The page and the log name it as the agent's reading. "Different" and "not sure" end as "Needs a person: a person reads it".
- **Every notice gets an answer, also one that cannot be read:** no CVE number and no earlier notice that fits means "Needs a person".
- **Ask the memory.** The Audit tab has a search box over the log: a product, a CVE number, a server or a file name, also as a plain question ("what did we do about OpenSSL?").
- **Move the memory.** The memory exports as one JSON file (lab lines only; names, dates and outcomes; no account number, no resource identifier) and imports on another Mac. An import only adds lines; a line that is already there is skipped; every line is checked, and a part that cannot be read is dropped; imported lines are marked. The file stays outside Git.

In the lab (Goal 6, routine patching every week, in the Operations tab):

- No advisory is needed. AWS Patch Manager says which **approved** patches each lab server misses. "Approved" is the AWS default list for Amazon Linux 2023 (security patches rated Critical or Important, and bug fixes, 7 days after release). This project does not change that list, and makes no patch group.
- **Scan** by one click, or by the weekly schedule. A scan reports and changes nothing on the server.
- **Approve** covers the exact list the page shows. If the lab has another list at that moment, nothing runs: scan again.
- **Install**: the AWS document `AWS-RunPatchBaseline`, with three fixed parameters only (install, one snapshot for all servers so they get the same list, and restart or not). One server at a time. The next server starts only when the one before is done. It stops at the first problem. An install is sent once; an unknown result goes to a person.
- **No restart by default.** A restart is a separate tick. Without it the patches are installed, and the page and the proof name the servers that wait for a restart.
- **Proof**: the patch state before and after (read back from Patch Manager), who approved, what did the work, and which servers wait for a restart. It is in the log and prints as a PDF.
- **The weekly rhythm**: the page shows the last scan, the last install and when the next install is due (7 days after the last one). The lab stack owns one weekly schedule, scan only, for its own two servers. An install never runs from a schedule; it always waits for Approve.
- Weekly patching and a fix from the Security tab never run at the same time.

In the lab (Goal 7, a fresh server image every month, in the Operations tab):

- **Two ways to make the image.** (1) A plain copy of a patched server: the builder is lab server a; the page refuses to make an image while the builder misses an approved patch (weekly patching comes first); AWS restarts the builder once for the copy, so the disk is at rest. (2) **EC2 Image Builder** (Goal 33, M4; the lab only; its own role, no inbound rule): `lab/lab.sh imagebuilder up` makes one small pipeline, `run` patches a fresh build server, restarts it, **tests** it (agent runs, no update left, marker there) and only then makes the image. A failed test makes no image. The image has the same name prefix and tags (purpose=monthly-image), so the page lists it and can replace or roll back a server with it. `imagebuilder down` deletes the pipeline, recipe, image and snapshots.
- The image and its snapshot carry this project's tags and a name that starts with `defense-factory-image-`. The page shows names only.
- **Approve** covers the newest ready image. The servers are replaced **one at a time**, the builder last. For each one the lab stack starts a new server from the image and removes the old one. Then the new server is checked: online in Systems Manager, and its own patch scan shows nothing missing and no restart pending. Only then the next server starts. It stops at the first problem.
- **The bridge may change one thing in the lab stack: the image of one server (a to h, as many as the fleet has).** The value is the base image of the stack, or an available image that this project made. The template and every other setting stay as they are, so `lab/lab.sh down` still deletes every server.
- **Roll-back**: one click puts the servers of the last replace back on the image they had, one at a time, with the same check (an old image may miss patches; that is not a failure of the roll-back).
- **Proof**: for each server the image and the patch state before and after (read back from AWS), who approved, and what did the work. It is in the log and prints as a PDF.
- **The monthly rhythm**: the page shows the newest image and when the next one is due (30 days later). "Delete old images" removes this project's images that no server runs from, and their snapshots. The newest ready image stays. A write is sent once; an unknown result goes to a person.
- Image work, weekly patching and a fix from the Security tab never run at the same time.

In the lab (Goal 9, rule checks, in the Operations tab):

- **The findings come from Prowler** (open source, Apache-2.0), run on this Mac with the lab profile (owner's decision). It only reads. AWS Config and AWS Security Hub are not turned on. Prowler's own "fixer" is never used.
- **One click** checks the whole lab account in this one Region (about five minutes). The page groups the failed rules in plain words, worst first.
- **This project's resources are marked**: a resource is ours when it carries the tag `project=defense-factory`. The rest of the account is **report only**: rule names and counts, no resource names, no button.
- **Three fixed fixes, for our own resources only**: remove the inbound rules that are open to the whole internet from this project's security group; turn on termination protection for this project's stacks; turn on detailed monitoring for this project's servers (not ticked by default: it costs a little). Each is one fixed AWS call. Each checks the tag again right before it writes.
- **Approve** covers the ticked fixes on the named resources, from a check that is less than one hour old. One change at a time. A fix that is refused before anything is sent is skipped and the others go on; a fix with no clear answer stops the run. A write is sent once; an unknown result goes to a person. The count is one number of fixes on resources, the same on the button, the Audit line and the proof.
- **Proof**: Prowler checks again every rule that failed on this project's resources. The proof shows each change, and each finding before and after, and who approved. An approval is proven only when Prowler says pass. A failed finding that the new check does not list stays on the card as FAIL, "not seen in the re-check": an empty or partial re-check is never an all-clear. A resource listed twice takes the stricter row (FAIL, then MANUAL, then PASS). A row Prowler lists as MANUAL is "a person looks", not proof.
- **The rhythm**: the page shows the last check and when the next one is due (7 days later). The findings stay on this Mac, next to the log, as a reduced list; the raw Prowler file is deleted after it is read.
- A failed rule on our resources that has no fix here goes to a person.
- A rule check or a rule fix does not run at the same time as other work on the lab.

In the lab (Goal Y, #619, the shield). A shield is a stop-gap for a package that has a flaw and no installed fix. It is **not a fix**: the page, the proof and the Audit line say "Shielded, not fixed", and the flaw stays in the package.

- **Two new fixed changes, for our own resources only**: the fixed command `shield-service` stops and disables ONE service from a short list (the same list is in the lab template and in the bridge; never the remote shell, the Systems Manager agent or this project's own agent); and one AWS call removes ONE inbound rule of a security group that carries this project's tag. A third command, `shield-read`, only reads one service.
- **Order, always**: a look first (the dry run: it reads the service and the rules and changes nothing); then Approve of exactly that look (the approver reads the change in words, and the bridge refuses words that are not the look's own); then the bridge reads again and refuses if the server or the rule changed since the look; the decision is written to the log before anything is sent; then the change; then a read-back of the server's own state and of AWS's own rule list.
- **The undo is recorded**: the service's state before (running or not, started at boot or not) and the rule exactly as it was written (protocol, ports, address, description, group). The undo is its own Approve, and it puts both back and reads back.
- A shield proves only what the read-back shows: the service stopped and not set to start, the rule gone, no listener left on its ports. It does not prove that the flaw is blocked or that nothing else needed the service. IPv6 rules are not read.
- A shield does not run at the same time as other work on the servers, and it is never started without Approve. No fix type is promoted to run without Approve by this goal.

In the lab (Goal 10, cost and tidy-up, in the Operations tab):

- **One click reads the lab account** in this one Region (a few seconds). It changes nothing. The page shows what costs money for nothing, each with its cost in dollars a month: a disk that no server uses; a snapshot that no image uses; a stopped server (its disks still cost); a public address that nothing uses; an image older than 90 days, with its snapshots. It also counts the resources with no owner tag or no project tag.
- **The dollars are AWS list prices** for this Region (AWS Price List API, 11 Nov 2026), kept in `app/src/core/costs.ts`. A snapshot costs at most the amount shown: AWS bills only the changed blocks.
- **The report covers the whole lab account. A delete covers only what this project made** (owner's decision): a disk or a snapshot that carries the tag `project=defense-factory`, that nothing uses.
- **Other work is a list for the owner**: on the page with names and dollars, with no button; and as a file on this Mac, next to the log, with the identifiers. This project changes nothing there.
- **Approve** covers exactly the leftovers shown. One delete at a time. The tag and the "nothing uses it" state are checked again right before each delete. It stops at the first problem. A delete is sent once; an unknown result goes to a person. A delete cannot be taken back.
- **Proof**: the account is read again after the deletes. The proof shows each leftover, that AWS says it is gone, the saving a month, and who approved. It is in the log and prints as a PDF.
- **The rhythm**: the page shows the last check and when the next one is due (7 days later).
- A tidy-up does not run at the same time as other work on the lab.

In the lab (Goal 8, the critical path, the clock and names, in the Security tab):

- **What is critical**: a fix is critical when one of its CVE numbers is rated critical by the notice or by the scanner (a score of 9.0 or more), or is on the CISA list of flaws that attackers use (Known Exploited Vulnerabilities). The bridge asks Amazon Inspector's own vulnerability database about each CVE number of a notice; it only reads. The page marks a critical fix and says why.
- **The people list** (owner's decision: a local name pick, no secret, no identity service): a small file on the Mac, outside Git (`DF_PEOPLE_FILE`, default `~/.config/defense-factory/people.json`): names, each with the role ops or manager. Only a sample list is in Git. The page shows who you are; the first ops engineer is picked already.
- **With a people list, every action carries a name.** The bridge refuses a request with no name, or with a name that is not on the list. Every log line holds the name. Every proof and every Audit line of a change shows the approver, the doer (the fixed AWS operation) and the reviewer (the read-back).
- **With a people list, a critical fix needs two approvals.** The first Approve starts nothing: the fix waits, and the log says so. The second approval must come from a manager who is not the first approver; the bridge checks both names. Only then the fix runs. The proof names both, and says why the fix was critical.
- **A name is not a sign-in.** Without a registered passkey the proof says that the names were picked on this Mac.
- **A real sign-in (Goal 27): passkeys on this Mac.** One passkey per person (`passkeys.json`, public keys only, outside Git). With one registered, every change needs a signed-in session and the name comes only from it. The passkey file never fails open: only "no file" means no passkeys; an unreadable, oversized or malformed file, or an unreadable people list while a passkey exists, stops every change (503). A one-time code (made at the keyboard with `node bridge/enrol.ts`, 10 minutes, one use, five wrong tries cancel it) lets a person register. **Registration does not prove that the key is held by a real authenticator** (no attestation); this is accepted because the code is made at the keyboard on this Mac. The page must be opened as `http://localhost:PORT`.
- **Sign-in with an e-mail and a password (Goal 28): Amazon Cognito in the lab account.** A user pool (`lab/signin.yaml`, `lab/lab.sh signin up`); a person may sign up and reset a password with a code that Cognito mails to the e-mail (being in the pool gives no right on the page: only the people list does). The bridge asks Cognito (InitiateAuth, over TLS, no AWS credentials, the password never in a command line, file or log) and reads the verified e-mail; **the people list stays the authority**: the e-mail must be on it (`"email"` per person), and the role comes from the list only. A Cognito user who is not on the list is refused (403). The session is the same as a passkey session, so every rule above applies unchanged, and the Cognito file never fails open (an unreadable file stops every change, 503). A profile shows the person their own name, role, e-mail, how they signed in, and their own log lines. Google is not built: it needs the owner's Google OAuth client (docs/FUTURE.md row 38).
- **Without a people list the page works as before**: one unnamed operator, and one approval for every fix. A critical fix is still marked.
- **The clock** of a critical notice starts when the notice is dropped. **Reply: 72 hours.** It stops when a person clicks "The reply was sent" on the reply page; that writes one log line, and this tool sends nothing. **Fix: 7 days.** It stops when every row of the notice is closed. The Security tab lists the open critical notices with both clocks; the reply page shows the same clock. A clock that is over is red.
- A lab test approval stays a test approval: the name is written as "TEST approval by agent, as (name)".

In the lab (Goal 15, lab trust: the bridge role and AWS's own record):

- **The bridge works as its own AWS role**, `defense-factory-bridge` (owner's decision: a role is allowed and may be wide; no access key). `lab/bridge-role.sh up` makes it, as one stack. Only this account can take the role. It is wide on purpose (the AWS policies PowerUserAccess and SecurityAudit, and "pass a role to a server"); it cannot create users, roles or access keys.
- The bridge takes the role with the lab profile. The keys of the role last one hour, stay in memory, and are taken again when needed. They are never written to a file or a log. When the role is not there, the bridge works as the lab profile, as before; `/api/health` says which.
- **The person on the page is the name of the AWS session.** The work that a request starts runs under a session with the picked name (with a people list), or `ops-engineer`, or `test-agent` in a lab test. The log line holds that name.
- **AWS's own record, on the Audit tab**: one click on a line reads AWS CloudTrail event history for that session and that time. The page shows each change (time, call, what it was about) and counts the read-only calls. It shows names only. Event history is free, AWS keeps it for 90 days, and no trail is created (owner's decision). The bridge only reads it.
- When the action is more than 15 minutes old, its record is kept in the log, so it does not end after 90 days.
- Limits, said plainly: event history is a few minutes behind; two actions of the same person at the same time share their read-only calls; a line from before the role has no session name and no record by name.

In the lab (Goal 11, earned automation: a proven fix type runs with no Approve):

- **Fix types.** A fix from a notice is one of two types: a package update with no restart, or a package update with a restart. Each type has its own record.
- **The record** comes from the log alone. One fix counts when the fixed command ran, the version was read back from the server, and the scanner agrees. Only lab lines of this Mac count: a sample line and a line from a memory file never do.
- **A clean record: 5 fixes in a row, from at least 2 runs.** A fix that did not complete, a roll-back, or a scanner that still reports the finding sets the count back to 0. A fix that waits for the scanner does not count yet.
- **The card "Earned automation"** on the Operations tab shows, for each type: the fixes in a row, the runs, the runs that did not complete, the roll-backs, and how often the scanner agreed.
- **Promote.** Only a type with a clean record can be promoted (the package type with a restart never). With a people list, only a manager can promote; the bridge checks the name. The promotion is one line in the log, with the name, the record at that time and the limit. Under `POLICY.md` ("Manager"), the promotion is the manager's or Amit's decision, and it is also written on the Issue.
- **A promoted type starts with no Approve** when its notice is dropped. It is all or nothing for one notice: when the notice also has a critical fix or a fix that needs a restart, or touches more servers than the limit of the promotion (default 2), or other work runs on the servers, nothing starts by itself and the page says why. Then the notice waits for Approve, as before.
- **The same safety as an approved fix**: the same fixed command, the same batches with a health check, stop at the first problem, the read-back, the scanner check, the proof and the Audit line. The proof says "Nobody. No Approve: promoted fix type", who dropped the notice, and who promoted the type.
- **One fix that does not hold ends the promotion at once.** The bridge writes the "demoted" line by itself. The count starts again at 0.
- **The switch**: any person can stop the automation of a type with one button. The record stays, so a manager can promote it again.
- A critical fix keeps its two approvals. A restart fix always waits for Approve. The tidy-up, the image replace and a patch install with a restart always wait for Approve.
- **Three more types (Goal 32, Issue #170):** `weekly-patch` (a weekly install with no restart; read back from Patch Manager: no patch missing or failed on the servers it installed), `monthly-image` (the image copy only; confirmed when the image is available and the builder is online again; 5 images, so 5 months, under the same 5-fixes rule) and `rule-fix` (read back by Prowler). Each has a record, can be promoted and stopped like the package types, and starts by itself after its own trigger: a weekly scan that ended with no problem, a weekly install when the newest image is a month old, a rule check that ended with no problem. The same limits apply (servers or fixes in one run, no critical fix); outside them the run waits for Approve and says why. An automatic run with no result for 3 hours blocks other automatic runs, then counts as a break.
- A promotion in a lab test is a test promotion by an agent. It is written in the log of that test, not in the owner's log.

In the lab (Goal 17, the loop, more exact: learned timing, batches, and a roll-back that always has a way back):

- **Learned scanner timing.** For each fix type the bridge reads from the log how long the scanner took to agree: the newest 10 confirmed fixes, lab lines of this Mac only. With 3 or more, the wait follows them: the first look at 60 % of the fastest time, then a look every 10 seconds until 1.5 times the slowest time, then the slow steps as before (the limit of 45 minutes stays). With fewer than 3, the fixed rhythm is used. The card "Earned automation" shows the learned timing of each type; each proof shows the measured time next to what is usual.
- **Batches.** A fix runs on the first server alone, then on two servers at a time. On one server, one fix runs after the other, as before.
- **A health check after each batch.** One fixed, read-only command (`defense-factory-health`) asks each server of the batch what systemd says about the whole system, and which services are in a failed state. A server is healthy when it answers, is not still starting, and no service failed that was fine before the fix. A failed job that a timer starts is not counted, because it runs again by itself (the scanner's own job can fail once right after a restart, before the network is up; the first full lab run showed this). After a restart the check asks again for up to two minutes. A fix that is not confirmed, or a server that is not healthy, stops the run: the batches after it are not touched. The proof lists each batch with its result. An unhealthy server also ends a promotion (Goal 11).
- **A snapshot before each fix.** Right before the fix of a server, the bridge takes one snapshot of its disk (tags: this project, `purpose=before-fix`, the run, the server). The fix does not wait for the snapshot to complete. With no snapshot the fix still runs; then only a package change can be undone.
- **A restart fix can be undone.** When a server broke or is not healthy after a fix that restarted it, the page offers one roll-back: the whole server back to the snapshot (AWS replaces the root disk; the server restarts once). After it the bridge reads the versions back from the server, and puts this project's tags on the new disk.
- **An undo when the earlier version is gone.** The package roll-back is tried first, as before. When it fails or its result is not known, the page offers the snapshot as the second way, for that server.
- **Each roll-back is one decision**: asked once, sent once, read back, one Audit line. A snapshot roll-back takes the whole server back, so anything written on it after the snapshot is lost; the page names what goes back before the click.
- **Snapshots do not stay.** They are deleted when the fix completed with no roll-back offer, and when the roll-back is done. `lab/lab.sh down` deletes any that are left. A run that stopped with an open offer keeps its snapshots until then.
- Lab only. The health check knows systemd services, not an application's own health. Batches are proven on four servers; the lab can hold up to eight (Goal 33).

In the lab (Goal 18, more ways in: mail files, scanned PDFs, other product kinds):

- **A mail file (`.eml`)** is read in the page, by a small bounded reader (`app/src/core/eml.ts`): the subject, the sender, the words, and the attachments. Plain text wins over the HTML copy of the same words; HTML is turned into plain words and nothing in it runs. A forwarded mail inside a mail counts too. Limits: 8 MB for a mail, 5 MB and 10 files for attachments.
- **Each attachment goes the same way as a dropped file**: a table (CSV, Excel, JSON), a PDF, or text. Its name on the page is "mail › attachment". Other kinds (pictures, signatures, archives) are not read, and the page names them. The words of the mail go on when they name a CVE, or when no attachment could be used.
- **The mail folder.** A person saves a mail as a file into one folder on this Mac (`~/.config/defense-factory/inbox`, or the folder that `DF_INBOX_DIR` names). The page shows how many mail files wait there; one click reads up to five of them like a drop. A mail that was read moves to the folder "read" inside it; nothing is deleted. There is no mailbox login, no password and no token.
- **The test mailbox (Goal 36).** When the key file `~/.config/defense-factory/agentmail.env` exists (`AGENTMAIL_API_KEY`, mode 600, never in Git), the mail-folder card has a button "Fetch from the test mailbox". It asks the AgentMail test inbox (`df-analyst-2@agentmail.to`, or `AGENTMAIL_INTAKE_INBOX` in the file) for its newest 20 messages and copies each new one into the mail folder as `agentmail-<hash>.eml`; after that it is a mail file like any other. Receive only: nothing is sent, deleted or marked in the mailbox. A mail already in the folder, or already read, is not copied again; the sign-in code mails of Cognito (`verificationemail.com`) are skipped. The key is read when needed and never printed, logged, or put in an answer. All mail in it is fake test mail.
- **A scanned PDF.** When a PDF has no text in it, the page sends it to the local bridge, and the bridge reads the pages with the text recognition that is built into macOS (`bridge/ocr.swift`). Nothing leaves the Mac. Limits: 5 MB, 30 pages, 2 minutes. The page says that the file was a scan, and asks the person to check the numbers against the original. On sample data, with no bridge, a scan is "could not be read", as before.
- **Other product kinds** (GitLab, MongoDB, Docker, an npm package inside our own tool). The product register can hold the version that we run, also for a part (`"version"`, and `"parts": [{ "name", "version" }]`). A vendor fixes several release lines at once; the bridge takes the fixed version of each line from the sentence of the notice that names them. The answer for the row:
  - our release line has a fixed version, and we are below it: **needs a person**, with both versions;
  - we are at or above it, or above every fixed version: **no action**, shown as "already safe", with the reason and "the version comes from the product register";
  - our release line has no fixed version, and we are between two lines: **needs a person**, with the next fixed version;
  - we are older than every fixed version of several lines, or a version is missing: **needs a person**, who checks.
- The register's version is what a person wrote; this tool does not log in to GitLab, MongoDB or Docker to read it. There is still no fixed command for these products: the outcome is an answer and a record, not a fix.
- The same loop after that: the scanner match, Approve, the fixed command, the read-back, the proof. The proof names the file as "mail › attachment".

Your own package list (Goal AD, #625). `./affected.sh` reads one package list for each server (`rpm -qa`, `dpkg-query`, or Systems Manager inventory) with no cloud call and no account; only the public Amazon Linux 2023 advisory file is downloaded.

- Each server gets "affected", "not affected" or "a person decides" for a CVE number, with the version compared and the advisory. The answers are saved as one file.
- A line that cannot be read is listed. A server whose list has such a line is never called "not affected". A CVE that Amazon names no fix for, and a list that is not Amazon Linux 2023, are a person's.
- "Not affected" follows the version order of rpm. A newer major version than the fix names, a lower epoch (the kernel tools), and a list without `bash`, `glibc` and `system-release` are a person's.
- The package lists, the report and the inventory file stay on the computer and never enter Git: inside the repository the tool refuses a file that Git would take.

In the lab (Goal AE, #626), watch only. The page "Watched servers" lists the servers that do not carry this project's tag, with the patches Patch Manager says are missing, and the day of the scan.

- They are read with their own role, `defense-factory-watch` (`lab/watch.yaml`): four read actions and nothing else. The product never takes a wider role for this read, and sends no command to these servers: it does not scan them.
- Every change asked for one of them is refused in plain words, by the page's server and again by the bridge. Every change path of the bridge acts only on its own stack.
- A server that cannot be read (stopped, not managed by Systems Manager, no scan, a scan over 14 days old) is listed with the reason and is never counted as having nothing missing.
- Lab only. Using it on any other account stays the owner's word (`POLICY.md`).

## Your own servers, read-only (Goal AF, #630)

`./watch-my-servers.sh` shows one page about the servers of the account a person configured. It needs no lab stack, no sign-in pool and no installed packages.

- Configuration (profile, Region, expected account) is a file outside Git. The profile is used for two calls: who am I, and take the role. A different account stops the start.
- Every other call is made as the role of `lab/watch-role.yaml`, which can only read. The server listens on this computer only and has no change route; any method but a read is refused, and so is another host name.
- For a CVE number each server is "affected", "not affected" or "a person decides", from its Systems Manager inventory and the Amazon Linux 2023 advisories. A server that was not read (stopped, not managed, agent off, no inventory, inventory older than 14 days, a half-read list) is never "not affected".
- Nothing is sent to a server and no AI is called.

Proven only in the personal lab. Using it on any other account is the owner's word (`POLICY.md`).

## Out of scope

- Containers, Docker images, S3 buckets and Lambda functions.
- Mailbox intake, old Excel files (`.xls`), Excel files with macros (`.xlsm`), and PDFs that are scans (no text). (A notice as plain text, pasted text or a text PDF is read by the AI agent; an `.xlsx` file is read as a table.)
- A knowledge base or AgentCore Memory for the memory. (The memory is the log, shared through one DynamoDB table since Goal 31; the knowledge base found no look-alike apart.)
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
