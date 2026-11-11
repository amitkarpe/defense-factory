# Future register

Direction only. Authority is in `POLICY.md`. The active goal is in `GOALS.md`.

Every item Amit asked for is listed here, so nothing is lost. An item moves to an Issue when its goal starts. Source: `intent/0001-project-bootstrap/interview.md`.

## Now

Phase 1: EC2 servers only. Advisory → affected servers → Approve once → patch → re-check → proof page. See `GOALS.md`.

## The register

| # | Item | Phase | State |
|---|---|---|---|
| 1 | Vendor and agency patch notices as input (MongoDB, GitLab, Docker, npm, own tools) | 2 | First step built in Goal 3 (Issue #14): a notice as text, pasted text or PDF, for Linux packages on EC2. Open: other product kinds |
| 2 | Record for hosted products: received, hosted, no action needed (Databricks, Tableau) | 2 | Built in Goal 4 (Issue #19): a product register, the "Hosted, no action" outcome, one click to confirm, one log line, a reply page. Open: the real product list (it stays outside Git) |
| 3 | Memory of what was already handled, so a repeat is not a new task; Amazon Bedrock Knowledge Bases is a candidate | 2 | First step built in Goal 3 (Issue #14): read from the local log of approved fixes. Goal 5 (Issue #20): the same notice in other words, no-action outcomes remembered, a search, export and import. Open: memory shared by a team; a knowledge base |
| 4 | Email, Excel, PDF and free-text intake | 2 | Free text since Goal 2; pasted text and text PDFs since Goal 3; Excel (`.xlsx`) since Goal 4. Open: a mailbox, scanned PDFs |
| 5 | Routine patching: weekly Patch Manager, monthly image refresh | 3 | Weekly patching built in Goal 6 (Issue #21): scan, Approve, install one server at a time, proof, a weekly scan. The monthly image built in Goal 7 (Issue #22): a plain image copy of the patched builder, Approve, replace one server at a time with a check, roll-back, old images deleted. Open: a restart window; a fleet larger than two servers; EC2 Image Builder (needs its own role); an image that is tested before any server uses it |
| 6 | Critical vulnerability path with management approval | 3 | Built in Goal 8 (Issue #23): a fix is critical when a CVE number is rated critical or is on the CISA list of flaws that attackers use; with a people list it needs a second approval by a manager, by name, before anything runs. Open: a critical item with no fix on a server (it goes to a person, with the clock); a second approval from another computer |
| 7 | 72-hour reply and 7-day fix clock on the page | 3 | Built in Goal 8 (Issue #23): the Security tab lists the open critical notices with both clocks, red when the time is over; the reply page shows the same clock; a person marks the reply as sent. Open: the clock from the date in the notice itself, not the drop; a reminder before the time is over; working hours and holidays |
| 8 | Compliance and config: AWS Config, Security Hub, GovTech Cloudscape gaps | 3 | Rule checks built in Goal 9 (Issue #24): Prowler, read-only, from the Mac; three fixed fixes for this project's own resources; Prowler checks again; proof. Open: more fixes (S3, logging); a named rule set (for example CIS); AWS Config and Security Hub (not turned on: Amit's decision); GovTech Cloudscape gaps |
| 9 | Cost and hygiene: idle servers, old snapshots, tags | 3 | Cost and tidy-up built in Goal 10 (Issue #25): a read-only cost check of the lab account in dollars a month (unused disks, snapshots, stopped servers, addresses, old images, missing tags); one Approve deletes this project's own disk and snapshot leftovers; AWS read back; proof. Other work is a list for the owner. Open: "idle" by CPU use for a running server; the real bill (AWS Cost Explorer); Lightsail, NAT gateways, load balancers and S3; a fix that adds missing tags |
| 10 | Governance roles on every action: approver, doer, reviewer | 3 | Built in Goal 8 (Issue #23): with a people list every log line carries the picked name; every proof and every Audit line of a change shows approver, doer and reviewer. The doer and the reviewer are the fixed AWS operation and the read-back. Open: a person as reviewer who signs the proof |
| 11 | Earned automation: a fix type runs with no Approve after Amit promotes it; first candidate: patches that need no restart | 4 | Built in Goal 11 (Issue #26): each fix type has a record from the log; the no-restart package fix can be promoted after 5 fixes in a row (with a people list, by a manager); a promoted fix starts when its notice is dropped; one fix that does not hold ends the promotion at once; any person can stop it. Open: hours of the day as a limit; weekly patches, the monthly image and rule fixes as fix types with a record; a part of a notice that starts by itself while the rest waits |
| 12 | Reuse AWS built-in fixes before building our own | 4 | First use in Goal 6 (Issue #21): the AWS document `AWS-RunPatchBaseline` and the AWS default patch list, as they are |
| 13 | Containers and Docker images | Later surface | Recorded |
| 14 | S3 buckets | Later surface | Recorded. Planned as [Issue #46](https://github.com/amitkarpe/defense-factory/issues/46) |
| 15 | Lambda functions on an older base | Later surface | Recorded |
| 16 | Live agent sidebar (CopilotKit with AG-UI) | Page | Recorded. Planned as [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) |
| 17 | Always-on switch for the "why" sentence | Page | Recorded. Planned as [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) |
| 18 | Refine for lists, logins and roles when the Audit tab grows | Page | Recorded. Planned as [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) |
| 19 | Smarter re-check timing, learned from real scans | 1, ongoing | Goal 3: the wait for the scanner starts at 30 seconds, grows to 3 minutes, and stops after 45 minutes. Open: learn the timing per fix type |
| 20 | CloudTrail trail for the audit story | Lab | Built in Goal 15 (Issue #45) with no trail: the Audit tab reads AWS CloudTrail event history (free, 90 days) for each line, by the session name of the bridge role, and keeps the record in the log. Open: a real trail to S3 for more than 90 days and for data events (Amit's decision: not now) |
| 21 | Clean-up of old lab leftovers from earlier projects | Lab | Open question; needs Amit's word |
| 22 | Work environment | After the demo | Needs its own decision |
| 23 | Rename and archive `awsops` | After harvest | Needs Amit's word |
| 24 | A narrow AWS role for the bridge (today it uses the lab profile) | Lab | Built in Goal 15 (Issue #45): the bridge works as the role `defense-factory-bridge`, with short-lived keys in memory. The role is wide on purpose (Amit, 11 Nov 2026); it cannot create users, roles or access keys. Open: a narrow list of the exact calls |
| 25 | Ask the scanner to look again at once, instead of waiting up to 30 minutes | 1, ongoing | Built in Goal 3 (Issue #14). Measured on 10 Nov 2026: the scanner on a server runs at start-up and then every three hours; started once after a fix it agreed in 98 seconds (before: no agreement in 31 minutes). A fresh software inventory did not help |
| 26 | Show the AI agent's cost in dollars, not only tokens | Page | Recorded. Planned as [Issue #44](https://github.com/amitkarpe/defense-factory/issues/44) |
| 27 | A fix that fails half-way: show what changed, offer a roll-back | 1, ongoing | Built in Goal 3 (Issue #14). Open: roll-back of a restart fix; roll-back when the earlier version is no longer in the repository |
| 28 | Restart fixes one server at a time, with a health check in between | 3 | Built in Goal 3 (Issue #14): every fix runs one server at a time. Open: batches for large fleets |
| 29 | Human sign-in for Approve, so "who approved" is a real person, not "you" | Before any shared use | A first step in Goal 8 (Issue #23): a local people list and a name pick, with no secret; the proof says that a name is not proof of who it was. In Goal 15 (Issue #45) the picked name became the name of the AWS session, so AWS's own record carries it. A real sign-in stays open |
