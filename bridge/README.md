# Bridge

A small local server between the page and the personal lab. It starts with `npm run lab` in `app/` (or `console/`), with the console.

```
page (127.0.0.1:4400)  ->  bridge (127.0.0.1:4401)  ->  AWS lab, profile lab, Singapore
```

The ports and names are the lab `worker1` (the default). Another worker sets `DF_LAB_NAME` (for example `validator`): its page, bridge, stack, fixed commands, tags and log come from `lab/labs.json`, and the bridge reads, changes and deletes only what has its own `Lab` tag or stack (Goal 19).

## What it can do

| Kind | What | Where |
|---|---|---|
| Read | Lab servers, Amazon Inspector findings, installed versions | `aws.ts` |
| Write | Update named packages on a lab server, through one fixed command | `aws.ts`, `lab/servers.yaml` |
| Roll back | Take back one confirmed update after a run that stopped half-way, through one fixed command, when a person asks | `aws.ts`, `lab/servers.yaml` |
| Ask | After a confirmed fix: one request per server to let the scanner look again now, so it agrees in minutes and not hours | `aws.ts`, `lab/servers.yaml` |
| Patch | Weekly patching: read what AWS Patch Manager says; a scan on request; after Approve the AWS document `AWS-RunPatchBaseline` with three fixed parameters, one server at a time | `patching.ts`, `aws.ts` |
| Image | The monthly image: copy the patched builder to an image; after Approve set the image of one lab server at a time in this project's own stack, and check each new server; roll back; delete this project's old images and their snapshots | `images.ts`, `aws.ts` |
| Rules | Rule checks: run Prowler on this Mac (a fixed program with fixed arguments, read-only); after Approve three fixed fixes on resources with this project's tag (remove open inbound rules, termination protection on, detailed monitoring on) and, for this lab's sample S3 buckets only, three more (Block Public Access on, an HTTPS-only rule, versioning on; Goal 16); then Prowler again | `rules.ts`, `aws.ts` |
| Containers | Container images: list this lab's own ECR repo and scan each image with Trivy, run as a throwaway docker container (`docker run --rm`, official image pinned by digest; the ECR login is passed by environment variable, never in a command line); another repo is counted and not scanned (read-only). After one Approve (`/api/containers/rebuild`, the digest of the exact set, a check under an hour old): each image is rebuilt on the newest Amazon Linux 2023 base as a NEW tag (plain docker `create`/`cp`/`commit`/`push`, one image at a time), read back from ECR, scanned again, and proven only when Trivy and the Amazon Linux advisories both say fixed (a version with no release, or one that cannot be read, is never "fixed"; a Trivy database older than 7 days is no source at every check; a scan with no package list is "could not be scanned"). **Limit:** `lab.sh containers plant` makes the repo with immutable tags, so ECR refuses to overwrite any tag. A repo made before that is mutable: a new tag that someone makes between the guard and the push would be replaced, and the proof would read our own push. The old tag is read again after the push | `containers.ts` |
| Functions | Lambda functions: list this lab's own functions (name prefix `defense-factory-<lab>-fn-` AND the project and Lab tags read on the function), download each code zip and scan it with Trivy `rootfs` (a throwaway docker container, pinned by digest) and OSV; other functions are counted, never touched (read-only). After one Approve (`/api/functions/fix`, the digest of the exact set, a check under an hour old): the runtime moves to python3.13 and a library with a finding goes to its newest release in a new zip of the same code (`update-function-configuration` / `update-function-code`, one function at a time, no role passed), read back, the function run to say its own versions, scanned again, and proven only when Trivy and OSV both say fixed | `functions.ts` |
| Costs | Cost and tidy-up: read the disks, snapshots, servers, addresses and images of the lab account (read-only) and price what looks unused; after Approve delete this project's own disk and snapshot leftovers, one at a time, each checked again right before the delete; then read the account again | `costs.ts`, `aws.ts` |
| Critical | The critical path: ask Amazon Inspector's vulnerability database if a CVE number is on the CISA list of flaws that attackers use (read-only); read the people list of this Mac; check the names of both approvals of a critical fix; write the "reply was sent" line | `server.ts`, `people.ts`, `aws.ts` |
| Sign-in | Real sign-in with passkeys (Goal 27): register with a one-time code, sign in, keep a session in memory, give every change its person from the session; no secret is stored | `signin.ts`, `webauthn.ts`, `enrol.ts` |
| Earned | Earned automation: the record of each fix type from the log; promote (clean record only; with a people list a manager only); start a promoted fix when its notice is dropped; end the promotion at once when a fix does not hold; Goal 32: weekly patches, the monthly image copy and rule fixes are types too and start by themselves after a scan, a weekly install or a rule check (`autohooks.ts`) | `server.ts`, `app/src/core/earned.ts` |
| Loop | The loop, more exact (Goal 17): the scanner's timing learned per fix type from the log; batches with the read-only health command; one snapshot of a server's disk before its fix; the roll-back of a whole server to that snapshot (a restart fix, or an undo whose earlier version is gone); the snapshots deleted when no roll-back can use them | `server.ts`, `aws.ts`, `app/src/core/timing.ts`, `app/src/core/batches.ts` |
| Ways in | More ways in (Goal 18): the mail folder (`inbox.ts`: list, read one mail file, move it to "read"; only plain `.eml` files directly in the one folder); a scanned PDF read on this Mac (`ocr.ts`, `ocr.swift`: macOS text recognition, compiled once, time limit); the fixed version of each release line from a notice for the product register | `inbox.ts`, `ocr.ts`, `server.ts`, `app/src/core/release.ts` |
| Record | AWS's own record: take the role `defense-factory-bridge` (short-lived keys, in memory) so that the person on the page is the name of the AWS session; read AWS CloudTrail event history for one log line (read-only; no trail is created) | `identity.ts`, `trail.ts` |
| Read with AI | Turn a notice (text, pasted text, or the text of a PDF) into rows; write two sentences for the proof | `agent.ts` |
| Answer | For a row with no finding on any server: what the product register says (hosted, ours to patch by hand, or not ours). A person confirms "hosted" and "not ours" with one click; that writes one log line and sends nothing | `app/src/core/register.ts`, `app/src/core/notice.ts` |
| Ask and move | A search over the log; the memory as one file (`/api/memory/export`), and the way back (`/api/memory/import`) | `app/src/core/transfer.ts` |
| Remember | Every drop and decision, one line each, in a file on this Mac. An advisory handled before is shown as handled, from this log | `ledger.ts`, `app/src/core/memory.ts` |

There is no general "run this command" path. Not for the page, not for the AI agent.

## Safety

| Rule | How |
|---|---|
| This Mac only | Listens on 127.0.0.1. Refuses other hosts and other web sites |
| Personal lab only | Checks the AWS account against a number kept outside Git. Region is fixed |
| The page cannot change the plan | Approve sends only the names of the ticked groups. The bridge builds the plan from its own copy |
| Decide first, then act | The decision is written to the log before anything is sent to a server |
| One write, never repeated | An unknown result goes to a person. Only the check repeats |
| Stop at the first problem | In batches: the first server alone, then two at a time, with a health check after each batch. A fix that is not confirmed, or a server that is not healthy, stops the run; the batches after it are not touched |
| Rule fixes: one refusal | A rule fix that is refused before anything is sent (for example a bucket that is not ours) is skipped and the other fixes go on. A fix with no clear answer stops the run |
| Re-check that misses a finding | After a rule fix, a failed finding that the new Prowler check does not list stays on the card as FAIL, marked "not seen in the re-check". It is never dropped, so an empty or partial re-check is never an all-clear. A resource that Prowler lists twice takes the stricter row |
| HTTPS-only fix: the limit | S3 cannot add a policy only when there is none, so the bridge cannot be fully safe against another person who adds a policy in the same few seconds. It reads the bucket's policy at the check (a bucket with a policy gets no offer: a person looks), reads it again right before the change, and after the change reads AWS back: Success only when the policy is exactly the one the bridge writes. A policy added in that moment can still be replaced. The same words are on the card and in the Audit line |
| A bounded wait for the scanner | It looks often at first, then less often, and stops after 45 minutes. The "scan again now" request is sent once per server and never repeated |
| No identifiers leave | The page sees server names. Account numbers and resource identifiers are removed from every message |
| The AI agent is a reader | It is offered no tool: the list of allowed tools matches none, on the agent and in every call. If a tool call still shows up, the call is stopped. Its rows are checked like any file. A CVE number that is not in the text is dropped |
| The agent's "same advice" is only a reading | For a notice with no CVE number, the agent may say it is the same advice as one of at most five earlier notices. The items of that earlier notice are then checked again like any dropped file, so a live finding is never hidden. Anything but a clear "same" goes to a person |
| An imported memory file is untrusted | Every line is checked; lines are marked as imported; a line that is already there is skipped. Imported lines cannot hide a live finding |
| A confirm is only a record | "Hosted" and "Not ours" write one log line. `/api/health` shows how many commands the bridge has sent to servers; the test reads it before and after the click |
| The mail folder is outside Git | `DF_INBOX_DIR`, default `~/.config/defense-factory/inbox` (the lab `worker1`; another lab: `…/labs/<name>/inbox`). No mailbox login, no secret. Only sample mail files are in Git |
| The register is outside Git | `DF_REGISTER_FILE`, default `~/.config/defense-factory/product-register.json`. Only the sample register is in Git |
| Team memory is off unless asked | `DF_TEAM_MEMORY=1` shares the memory lines through one table in the lab account (`lab/team-memory.sh`, Goal 31). Lines come back as imported lines (a line another lab changed later replaces the copy; a line made here is never touched). Account numbers and resource identifiers are scrubbed before upload. A notice waits 3 seconds at most for the table; a failure or a slow table leaves the local log as it is |
| Test approvals stay test approvals | Started with `DF_APPROVER=test-agent`, every Approve is recorded as a test approval by an agent |

## Files outside Git

| File | Holds |
|---|---|
| `~/.config/defense-factory/lab-account` | The expected lab account number |
| `~/.local/share/defense-factory/ledger.jsonl` | The lab log behind the Audit tab |

The AI agent needs two packages: run `npm install` in this folder once. Without them the bridge still works; free-text notices are refused with a clear message.

## Amazon Linux advisories (second source of a fixed version)

`lab/tools/alas-refresh.sh` downloads the public Amazon Linux 2023 advisories (read-only, no AWS account, no credentials) to `~/.AGENTS-temp/defense-factory/alas/updateinfo.xml.gz`, outside Git. The bridge reads that file (`alas.ts`) and uses it after the scanner as a fixed-version source the notice cannot write. The script checks the download against the checksum in Amazon's own `repomd.xml` and writes a note next to it (`updateinfo.xml.gz.meta.json`: the checksum, the newest advisory date in the feed, the fetch time). The bridge loads the feed only when the file still has that checksum, is a whole feed (`</updates>`), and no date is in the future; the age is the fetch time in the note, never the time the file was last touched (a copy or `touch` cannot make an old feed look new). No file, no note or a changed file: no second source, and the row stays with a person. (The note guards against a copied, cut, edited or touched cache; whoever can write both files can write both.) The OSV cache is checked the same way: a `fetchedAt` in the future, or newer than its file, is no cache. A date in the future is unreadable for every source and counts as no source. Pilot mode on the console (`npm run pilot` in `console/`) reads the same file. A row that ALAS closed says the advisory (`ALAS2023-…`, the one that holds the highest fixed version) and links to Amazon's page for it. A cache older than 7 days is no source (it can miss a later advisory that finishes a fix): the rows say "Amazon feed is N days old: run lab/tools/alas-refresh.sh".

**Threat boundary of the caches.** The ALAS note and the OSV `fetchedAt` stop a copied, cut, edited or touched cache from passing as fresh or whole. They do not stop someone who can already write to `~/.AGENTS-temp/defense-factory/` and forges a feed with a matching checksum and note: that person owns this Mac's agent files, and the answer is still only a hint for a person to check (a safe row names its source and date). A signed or remotely checked note is later work (`docs/FUTURE.md` row 33).
The scanner's own CLOSED findings (`inspector2 list-findings`, read-only, same bridge role) are a source after a live finding (which answers alone; with a closed finding and ALAS the highest version of the two counts, and the row names the source that gave it): `fixedInVersion` of a closed finding for that CVE (highest per package and CVE; a record older than 7 days is no source; `curl` also tries `curl-minimal`). It needs no cache file. The row says "Amazon Inspector's closed finding for this CVE fixed in X, installed Y". `app/e2e/lab-source.spec.ts` is the lab eye check for both source lines (`DF_E2E_SOURCE=inspector|alas`).
OSV.dev (public API, no token, read-only) is the source for npm, pip and maven parts in pilot mode (`bridge/osv.ts`; cache in `~/.AGENTS-temp/defense-factory/osv/`, DF_OSV_DIR overrides it). The console calls the bridge only, so it reads the cache only: `node lab/tools/osv-refresh.ts <notice.csv>` fills it first. The ecosystem comes from the inventory's `via`, never from the notice. A GHSA notice is not confirmed by the GHSA record. Data older than 7 days is no source. `GET /api/feeds` (and the Sources page in pilot mode) tells the cache ages and whether the feeds could be read: no new IAM, no write.
