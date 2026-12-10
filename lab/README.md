# Lab servers

Small throwaway servers for Phase 1, in the personal lab only. They come from code, so they can be made again at any time.

```
lab up   -> 1 stack: 2 small servers + 1 empty security group + 2 fixed commands
              each server deletes itself when:
                nobody used it for 60 minutes, or
                it is 4 hours old, no matter what
lab down -> delete the stack -> nothing left
```

| Command | What it does | Changes AWS? |
|---|---|---|
| `lab/lab.sh show` | Prints exactly what `up` would create | No |
| `lab/lab.sh status` | Shows the stack and its servers | No |
| `lab/lab.sh up` | Creates the stack | Yes. Personal lab only (`POLICY.md`) |
| `lab/hand-trial.sh` | Starts the lab console in LIVE with six test people (Amit, Dana, Evan ask; Maya, Noah, Omar approve; one test password from `DF_TRIAL_PASSWORD` or `~/.config/defense-factory/trial.env`, else a random one, printed at the start; fake sign-in only) for a hand trial of Goal B, and prints when the servers are ready (it waits 20 minutes at most, then names the part that is not ready, exits 1 and leaves the console running). Stops only its own processes (`docs/foundation/B-try.md`, #473) | Startup and the readiness lines only read. The trial itself writes to the personal lab: the approved fixed commands (update-packages, and the rollback) change packages on the lab servers |
| `lab/try-proof.sh --lab <name> [--run] [--headed] [--out DIR]` | The whole hand trial of Goal B with no hands (`docs/foundation/B-try.md`): makes the lab, starts `lab/hand-trial.sh`, plants the fault, drives the clicks with Playwright in the installed Chrome (`console/web/e2e/lab/try-proof.spec.ts`), clears the fault, runs the clean fix, deletes the lab and reads it back. One picture per step (`lab/try-steps.tsv`) and `STEPS.txt` go to `~/Downloads/defense-factory/try-proof/<run>/`. The teardown runs when a step fails. Without `--run` it only prints the people and the steps. Refuses the lab `fixer` (`lab/tools/test-try-proof.sh`, no AWS) | With `--run`: makes and deletes lab servers, plants and clears a fault, and runs the approved fixed commands (update-packages, the roll-back) on them in the personal lab. Never a real Cognito or a real e-mail |
| `lab/preflight.sh` | Goal D (#172): a read-only look at one account before a real run, listing EVERY gap at once (account on file, network and subnet, a route to Systems Manager by internet gateway, NAT or the three endpoints, an address on start, the image, the instance profile with `AmazonSSMManagedInstanceCore`, the vCPU quota, the lab's stack and ports, the template). It reads the same `DF_LAB_PROFILE`, `DF_LAB_ACCOUNT_FILE`, `DF_LAB_NAME`, `DF_LAB_VPC_NAME`, `DF_LAB_SUBNET_NAME`, `DF_LAB_INSTANCE_PROFILE` as `lab.sh`. Exit 1 on any gap. `scan-fix.sh --run` and `two-accounts.sh --run` run it first and STOP on a gap (`lab/tools/test-preflight.sh`, no AWS). Prints no account number | Nothing: describe, get, list and validate-template only |
| `lab/two-accounts.sh --pkg <package> [--run]` | Goal D M4 (#172): the same notice (the Trivy scan fix of Goal C) fixed in the accounts `lab` (row main) and `amit` (profile amit, `~/.config/defense-factory/lab-account-amit`), one after the other, each through `lab/scan-fix.sh --keep` in its own console; then the main lab's console with `DF_TARGETS="lab=main,amit=amit"` reads both on the Accounts page (`console/web/e2e/lab/two-accounts.spec.ts`: light and dark pictures, three negative cases); then `scan-fix.sh --teardown` in both, always (amit: `lab.sh down` only, readback = its two old snapshots by id). Prints the read-only CloudTrail commands per profile, does not run them. Without `--run` it prints the plan (`lab/tools/test-two-accounts.sh`, no AWS) | With `--run`: makes and deletes lab servers in both accounts, and runs the approved fixed fix on them
| `lab/lab.sh update` | Applies a changed template. Servers are not replaced | Yes |
| `lab/lab.sh servers 4\|6\|8` | A fleet of 4, 6 or 8 servers (named `-a` to `-h`), for a fix that runs in batches. Before it adds servers it reads the account's vCPU quota (all labs share it; a server has 2 vCPUs) and refuses with the numbers when the fleet does not fit. `servers 2` deletes the extra servers again | Yes |
| `lab/lab.sh fault <server> ...` | For tests only: plants a fault on one lab server, or clears it (see the head of `lab.sh`) | Yes, on that server |
| `lab/lab.sh down` | Deletes the stack and everything in it, then this lab's images and snapshots that are left, and frees this lab's lock | Yes. Removes only what this lab made |
| `lab/lab.sh janitor` | Deletes the lab stacks of this project whose TTL is over (of any lab), and what each one left. Reads back | Yes. Only expired stacks named `defense-factory-lab-<name>` with this project's tag |
| `lab/lab.sh ssm-check` | After `up`: one real call to each package document (check, update, undo) on server a, with a full-size name list. Passes when the SSM agent runs each script. No package is installed, updated or removed (the names are no package; change 999999 is assumed not to exist); the only change is the last-used marker file, which resets the idle-cleanup clock | Sends 3 read-only-in-effect commands to one lab server |
| `lab/lab.sh unlock` | Frees this lab's lock after a run that stopped half-way (only when its stack is gone) | No |

## Parallel labs: one stack per worker (Goal 19)

Tests break servers on purpose, so each worker has its own lab stack. Nobody waits for a lab lock.

```
DF_LAB_NAME=worker1   ->  stack defense-factory-lab-worker1   servers …-worker1-a, -b   page 4400  bridge 4401
DF_LAB_NAME=validator ->  stack defense-factory-lab-validator servers …-validator-a, -b page 4410  bridge 4411
DF_LAB_NAME=fixer     ->  stack defense-factory-lab-fixer     servers …-fixer-a, -b     page 4420  bridge 4421
DF_LAB_NAME=main      ->  stack defense-factory-lab-main      (soak after a merge)      page 4430  bridge 4431
```

| Rule | How |
|---|---|
| One variable | `DF_LAB_NAME` (default `worker1`). `lab/labs.json` holds the names and ports. `lab.sh`, `e2e.sh`, the bridge, the page and the browser tests all read it through `app/src/core/labname.ts` (`lab/tools/lab-name.ts` for the shell) |
| Own names only | Stack `defense-factory-lab-<name>`; servers, security group, the five fixed commands and the weekly scan start with the stack name. Images, snapshots and leftovers carry the tag `Lab=<name>` |
| Own queries only | Every query and delete keeps to its own stack (`aws:cloudformation:stack-name`) or its own `Lab` tag. Another worker's servers are never listed, changed or deleted. The janitor is the one exception, and it deletes only stacks whose TTL is over |
| Tags | `Owner`, `Lab` and `TTL` on the stack (CloudFormation passes them to the servers and the security group). TTL is 3 hours (`DF_LAB_TTL_HOURS` for a longer run), or the servers' own end (4 hours, `DF_LAB_MAX_MINUTES`) when that is later, so a janitor never deletes servers that may still be in use |
| At most 4 stacks | `lab.sh up` refuses a 5th lab stack in the account, before it creates anything |
| One lock per lab | `up` takes `~/.AGENTS-temp/defense-factory/locks/<name>.lock`; `down` frees it. Two runs with one name cannot start; two names never block each other. There is no account-wide `lab.lock` any more |
| Own evidence and log | Evidence in `~/.AGENTS-temp/defense-factory/lab/<name>/`. The default lab keeps the owner's log; another lab's bridge keeps its own (`~/.local/share/defense-factory/labs/<name>/`) |
| Own AWS record | The AWS session name carries the lab (`test-agent@validator`), so AWS's own record of one lab never shows the other's calls |
| Shared, on purpose | The bridge role, the AI agent and the knowledge base spike stay one per account: one IAM role each, and no lab adds IAM |

Another name works with both ports given: `DF_LAB_NAME=soak DF_PAGE_PORT=4440 DF_BRIDGE_PORT=4441`. The stack of the time before Goal 19 (`defense-factory-lab`) is known to the janitor: it deletes it when its `ttl` is over. Once that stack is gone, the janitor also deletes the images, snapshots and leftovers of this project that have no `Lab` tag (made before Goal 19). The 4-stack cap has no account-wide lock: two `up` runs at the same second can both pass.

## How a server deletes itself

The timer is inside the server (`servers.yaml`, user data). It needs no EventBridge rule, no Lambda and no new IAM role, and it works when the Mac is off.

| Guard | When | How |
|---|---|---|
| Hard end of life | 4 hours after launch | `shutdown` is scheduled as the first line of start-up, before anything else can fail |
| Idle | 60 minutes with no use | A check runs every five minutes |
| Too old (survives a restart) | 4 hours after launch | The same check |

A shutdown from inside the server makes AWS terminate it and delete its disk.

"Used" means: Defense Factory ran something on the server and touched `/var/lib/defense-factory/last-used`, or a Systems Manager session is open.

## The fixed commands

The page can ask a server to do the things in this table, and nothing else. The `defense-factory-` ones are Systems Manager documents in `servers.yaml`. Each lab stack has its own copy, named after the stack: `defense-factory-lab-worker1-update-packages`, and so on.

| Command | What it does | Changes the server? |
|---|---|---|
| `defense-factory-update-packages` | `dnf upgrade` for the named packages. Restarts the server only when asked | Yes |
| `defense-factory-check-packages` | Reports the installed versions and the running kernel | No |
| `defense-factory-health` | The health check after a batch: what systemd says about the whole system, and each failed service | No |
| `defense-factory-undo-update` | Takes back one update, named by the number the update command printed (`dnf history undo`). Only after a person asks for the roll-back | Yes |
| `defense-factory-scan-oss` | Goal 29 (#167), used when Amazon Inspector is not in the account: scans the server with Trivy (open source; the version and its sha256 are fixed in the template), and prints one line for each asked CVE that is open here, plus the count of all open findings. With no CVE asked (Goal C, milestone 4, #444) it prints every finding of every rating, with or without a fixed version (Goal H, #551), once for each CVE and package, those on the public CISA list of flaws that attackers use first (Goal R, #605: the server reads the list itself, at most once an hour; the answer says `oss-order cisa <n>`, or `oss-order rating` when it has no list), then critical, then high and not rated, medium, low (a finding with a fix before one without, in a rating), **200 rows a page** (`Offset` reads the next page; `lab/scan-all.sh` pages up to 2,000 rows) (about 100 characters each; Systems Manager keeps 24,000): when more remain, an `oss-capped <omitted>` line says how many, and `oss-end` still counts the rows printed. `lab/scan-fix.sh` is the lab run of that answer: a real fix closes one finding. It keeps its own program and database under `/var/lib/defense-factory/trivy` and changes no package. Needs outbound HTTPS only | No |
| `defense-factory-listeners` | Goal J (#561): READ ONLY. Prints the listening sockets of the server (`ss -H -lntup`), then `OWNER <pid> <package>` lines (`rpm -qf`), then `END <n>` (n = socket rows; a longer table than 18,000 characters is refused, never cut). Its own socket table only: no firewall, security group or route is read, and nothing on the server changes (`app/src/core/exposure.ts` reads it and refuses a cut or odd answer: "not read") | No |
| `defense-factory-libraries` | Goal Z (#616): READ ONLY. Runs Trivy (the same fixed program as `scan-oss`) with `trivy fs` over `/opt`, `/srv`, `/var/www` and `/usr/local/lib/node_modules` (those that exist), prints `FOLDER <path>` for each folder, `LIB <cve> <kind> <name> <version> <fixed or -> <file>` for each asked CVE found in a library (at most 200), then `END <n> <more>`. It reads lock and package files only; it installs nothing and changes no package or file of an app (`app/src/core/libraries.ts` reads it and refuses a cut or odd answer: "not read") | No |
| `defense-factory-shield-read` | Goal Y (#619): READ ONLY. Reads one service of the shield list: whether it runs, whether it starts at boot, and its listening ports. | No |
| `defense-factory-shield-service` | Goal Y (#619): a WRITE, only after Approve. Stops and disables one service of the shield list (httpd, nginx, tomcat, vsftpd, smb, cups, rpcbind, df-shield-demo), or puts it back (the undo). The page never calls this a fix. | Yes |
| `defense-factory-scan-now` | After a confirmed fix: starts the Amazon Inspector scanner on the server once, now. Amazon Inspector installs that scanner and by itself starts it at boot and every three hours | No |
| `AWS-RunPatchBaseline`, scan (an AWS document) | Weekly patching: reports which approved patches are missing | No |
| `AWS-RunPatchBaseline`, install (an AWS document) | Weekly patching, after Approve: installs the approved patches. Three fixed parameters: install, one snapshot for all servers, restart or not. No restart unless it was ticked | Yes |

The monthly image uses three more fixed operations. They are AWS calls, not commands on a server:

| Operation | What it does | Changes the lab? |
|---|---|---|
| Copy server a to an image | A plain image copy of the patched builder. AWS restarts the builder once. The image and its snapshot get this project's tags | Yes: one image, one snapshot |
| Set the image of one server | Changes one setting of this stack (`ImageA` to `ImageH`, one per server): the base image, or an image this project made. The stack starts a new server from it and removes the old one. Nothing else in the stack changes | Yes: one server is replaced |
| Delete old images | Deregisters this project's images that no server runs from, and deletes their snapshots. The newest ready image stays | Yes |
| Remove open inbound rules | Rule checks, after Approve: removes the inbound rules that are open to the whole internet from this stack's security group. The servers need none | Yes |
| Termination protection on | Rule checks, after Approve: for this project's stacks. `lab/lab.sh down` and `lab/agent.sh down` turn it off first | Yes |
| Detailed monitoring on | Rule checks, after Approve, when ticked: for this stack's servers. About USD 2 for one server in a month | Yes |
| Block Public Access on (S3) | Rule checks, after Approve: all four switches on, for one sample bucket of this lab (Goal 16). Before the call the bridge reads the bucket's tags: the project tag and this lab's Lab tag, and the name must start with `defense-factory-<lab>-sample-` | Yes |
| HTTPS-only rule (S3) | Rule checks, after Approve: adds one bucket policy that refuses plain HTTP, only to a sample bucket of this lab that has no policy yet. A bucket with a policy of its own is left for a person | Yes |
| Versioning on (S3) | Rule checks, after Approve: for one sample bucket of this lab. It can be paused later, not removed | Yes |
| Delete a leftover disk | Cost and tidy-up, after Approve: deletes one disk with this project's tag that no server uses | Yes |
| Delete a leftover snapshot | Cost and tidy-up, after Approve: deletes one snapshot with this project's tag that no image uses | Yes |

Rule checks need Prowler on the Mac: `uv tool install --python 3.12 prowler` (Prowler 5.48.0 was used; it needs Python 3.10 to 3.13). The bridge runs it with the lab profile; it only reads. `lab/lab.sh rule-fault open` adds one inbound rule for the test (TCP 3389 from the IPv6 internet: the servers have no IPv6 address and nothing listens there); `lab/lab.sh rule-fault clear` removes it.

S3 test (Goal 16): `lab/lab.sh buckets plant` makes two private sample buckets (no object, never public; no cost to speak of): bucket a lacks Block Public Access, the HTTPS-only rule and versioning; bucket b lacks versioning only. `buckets plant` holds the lab's lock (it takes one when no `up` holds it; `buckets clear` frees a lock that plant took, and leaves the lock of an `up`). `lab/lab.sh buckets clear` deletes them (only a bucket with the lab's prefix and both tags); `lab/lab.sh down` and the janitor do too. `lab/tools/s3-readback.py` reads the settings back from AWS and shows that the other buckets of the account are as they were. The other buckets are report only. Details: `docs/discovery/s3-buckets.md`.

Container images test (Goal 12): `lab/lab.sh containers plant` makes one private ECR repo of this lab, with immutable tags (ECR refuses to overwrite any tag; a repo made before this change is mutable: run `containers clear`, then `plant`) (`defense-factory-<lab>-images`, this project's tags, Lab tag and a TTL) with two tiny sample images: `a-old` on an old pinned Amazon Linux 2023 tag (it has known package vulnerabilities) and `b-current` on the newest 2023.x tag. It needs **plain docker running** (any runtime; OrbStack is free for personal-lab use only and is not required) and `curl`; nothing else is installed. The images are made with `docker create`, `cp`, `commit` and `push` (no buildx), and no container is left behind. It holds the lab's lock like `buckets plant`. `lab/lab.sh containers clear` deletes only a repo with this project's tag and this lab's Lab tag (read on the repo itself) and reads back; `down` and the janitor do too. The bridge scans these images with the official Trivy image, run as a throwaway container (`docker run --rm`, pinned by digest, `DF_TRIVY_IMAGE` to change it).

Lambda functions test (Goal 13): `lab/lab.sh functions plant` makes this lab's execution role (a small CloudFormation stack, `defense-factory-<lab>-fn`: trust `lambda.amazonaws.com` only, logs only) and two tiny functions: `defense-factory-<lab>-fn-old-runtime` on python3.8 and `defense-factory-<lab>-fn-old-library` on python3.13 with urllib3 1.26.4 inside (made with `pip` and `zip`). It holds the lab's lock like `containers plant`. `lab/lab.sh functions clear` deletes only functions and a stack with this project's tag and this lab's Lab tag and reads back; `down` and the janitor do too. The bridge scans the code with the same pinned Trivy image (`rootfs` mode) and OSV.

Cost and tidy-up needs leftovers of this project for its test: `lab/lab.sh leftovers plant` makes one 1 GiB disk that no server uses and one snapshot of it, both with this project's tags (about USD 0.15 a month until they are deleted). `lab/lab.sh leftovers clear` deletes them; `lab/lab.sh down` does too. The cost check itself needs no lab server.

The bridge has its own AWS role: `lab/bridge-role.sh up` makes it once (one stack, `defense-factory-bridge`; only this account can take the role; no user, no access key), `lab/bridge-role.sh status` shows it, `lab/bridge-role.sh down` deletes it. With the role, AWS's own record (CloudTrail event history) shows the person on the page as the name of the session, and the Audit tab can show that record for each line. Without the role the bridge works as the lab profile. `lab/e2e.sh` makes the role when it is not there, and keeps it. Two labs may run `up` at the same second (Goal 19): `up` takes a short lock on this Mac (`~/.AGENTS-temp/defense-factory/locks/bridge-role.lock`; a lock whose process is gone, or older than 15 minutes, is taken over), and skips the deploy when the stack is already complete with the same template (its `template-hash` tag).

**Lab 2 (Issue #475; code only until the chief posts its facts there).** `lab2` is a row in `lab/labs.json` (ports only; no account, profile or ARN is in Git: they live in a private settings file on the Mac). Three things are special:
- **The AI is off.** The row says `"ai": "off"`; no variable changes it. The bridge then makes no Bedrock or AgentCore call (`aws()` refuses the service, `agentProblem()` says so, the AgentCore packages are not loaded), so free text goes to a person. `lab/agent.sh` and `lab/kb.sh` stop at once in this lab.
- **The role denies the AI too.** `lab/bridge-role.yaml` has a parameter `DenyAi` (default `no`). `lab/bridge-role.sh up` passes `yes` for an AI-off lab, and the role then holds an explicit deny of `bedrock:*` and `bedrock-agentcore:*` (PowerUserAccess would allow them). The deny is template text here; nothing is applied until someone runs `up` in lab 2's account. The stack and the role are one per account, so the AI mode is a rule of the account: `bridge-role.sh up` stops (before any deploy) when the stack already exists with the other `DenyAi`, so the last `up` cannot change it for the other labs. An AI-off lab needs its own account, or the role taken down first.
- **It goes down every night, the aws-factory reaper way.** `lab/launchd/lab2-nightly-down.plist` runs `lab/nightly-down.sh delete` at 23:00 (the Mac's own time zone: SGT only while the Mac is set to Singapore time). The script has two modes: `report` (the default; lists, changes nothing) and `delete`. It reaches AWS only by `gh workflow run aws.yml -R amitkarpe/aws-factory --ref main -f run='<bash>'`: the bash is a fixed template (a token, `lab/tools/lab2-reaper.py` compressed, and the word `report` or `delete`), never text from outside. `aws.yml` signs in with OIDC to its own account, so the delete is bound to lab 2's account: the fixed bash also carries the sha256 of lab 2's account number, which the Mac reads from a private file (`~/.config/defense-factory/lab2-account.sha256`, or `DF_NIGHTLY_ACCOUNT_SHA_FILE`; make it with `printf %s <account number> | shasum -a 256`, outside Git). `lab2-reaper.py` stops before any read or delete unless STS shows an account with that hash, and `nightly-down.sh` stops before it asks the workflow when the file is missing. No profile, no SSO, no account number here. The reaper follows aws-factory decision 0006 for lab 2 only: it touches a host or a disk with BOTH tags `project=defense-factory` and `Lab=lab2`, a protect tag (`protect`, `do-not-delete`, `TTL=keep`) keeps an item, there is no wait after the TTL (lab 2 lives one day), the definition is saved to the account's evidence bucket under `defense-factory/lab2/deleted/` first (when it cannot be saved, that item is not deleted), hosts go first and then the disks they held, lab 2 is read back, one failed delete does not stop the rest, and the run still exits 1. The other servers, images and disks of the account are never listed or changed. The log (`~/.AGENTS-temp/defense-factory/lab/lab2/nightly-down-*.log`, plus `.run` with the run's own log) has every step with account numbers and ARNs replaced. If the last good delete run is more than 26 hours old, the next delete run says `MISSED RUN` and then runs. The plist is a file only: nothing loads it. To install it by hand: replace `__REPO__` and `__HOME__`, copy it to `~/Library/LaunchAgents/`, and run `launchctl bootstrap gui/$(id -u) <the file>`.
`lab/tools/test-lab2.sh` (run by `./ci.sh`, fake `aws`, no AWS call) proves each part.

A fix runs in batches: the first server alone, then two at a time. After each batch every server of it gets a health check; a server that is not healthy stops the run. Right before its fix, each server gets a snapshot of its disk. With it, a restart fix can be undone, and so can a package change whose earlier version is gone: the page offers "the whole server back to the snapshot". The snapshots are deleted when no roll-back can use them. The scanner's timing is learned from the log, per fix type; the card "Earned automation" shows it. The sample notices for the test are `lab/scenarios/loop-batches-notice.csv`, `loop-gone-notice.csv` and `loop-restart-notice.csv`.

More ways in: a mail file (`.eml`) can be dropped like any file; its attachments are read as files of their own. Mail files saved into the mail folder (`~/.config/defense-factory/inbox`) show on the Security tab, and one click reads them. A scanned PDF is read on this Mac. With the AgentMail key file in place (`~/.config/defense-factory/agentmail.env`), the mail-folder card also has "Fetch from the test mailbox" (Goal 36): it copies new mail from `df-analyst-2@agentmail.to` (receive only, fake mail only) into the mail folder. The product register can hold the version we run, so a GitLab, MongoDB, Docker or npm notice gets an answer with versions. The sample files are `lab/scenarios/mail-with-table.eml`, `forwarded-notice.eml`, `scanned-notice.pdf` (made from `agency-notice.pdf` with `lab/tools/make-scan.swift`), `mongodb-notice.txt`, `docker-notice.txt` and `npm-notice.txt`.

Earned automation is the card at the end of the Operations tab. It shows the record of each fix type. When the no-restart type has a clean record (5 fixes in a row from at least 2 runs, each confirmed by the scanner), a manager can promote it; from then on a notice with only such fixes is fixed when it is dropped, with no Approve. One fix that does not hold ends the promotion. "Stop automation" ends it too. The sample notices for the test are `lab/scenarios/earned-vim-notice.csv` and `lab/scenarios/earned-bind-notice.csv`.

The critical path needs a people list: names with the role `ops` or `manager`, in `~/.config/defense-factory/people.json` (or the file that `DF_PEOPLE_FILE` names). The sample is `lab/scenarios/people.json`. With the list, the page shows who you are, every action carries a name, and a critical fix needs two approvals: yours, then a manager's. With no list, the page works with one unnamed operator and one approval. The sample critical notice is `lab/scenarios/critical-notice.csv`: one item that the notice rates critical (rsync), and one that is on the CISA list of flaws that attackers use (the kernel).

**Real sign-in (Goal 27).** To make the name a proof, register a passkey for each person: `node bridge/enrol.ts "Name"` prints a one-time code (10 minutes, one use); open the page as `http://localhost:PORT` (not `127.0.0.1`: a passkey is tied to the name `localhost`), pick the name, choose Register a passkey, type the code, touch the sensor. From the first registered passkey on, every change needs a signed-in person and the name comes from the sign-in, never from the page. The file `~/.config/defense-factory/passkeys.json` (or `DF_PASSKEY_FILE`) holds public keys only. Details and limits: `docs/discovery/signin.md`.

**Sign-in for other people (Goal 28).** A second way in, with an e-mail and a password, checked by an Amazon Cognito user pool in the `lab` account (free up to 10,000 people a month). `lab/lab.sh signin up` makes the pool (`lab/signin.yaml`) and writes its client id to `~/.config/defense-factory/cognito.json` (or `DF_COGNITO_FILE`); from then on sign-in is on. A person can sign up and reset a password with a code that Cognito mails to the e-mail; being in the pool gives no right on the page. `DF_SIGNIN_PASSWORD='…' lab/lab.sh signin add name@example.com` makes one user by hand (the password is never printed or stored in a file), `signin remove` deletes one, `signin down` deletes the pool and the file. **The pool is one per lab account, shared by every lab (every worker): `signin down` by one worker deletes the users of all of them, and `signin up` finds the pool that is already there.** Use `down` only when nobody else uses the pool (Issue #181 L4). **The people list stays the authority:** give each person an `"email"` in `people.json`; a pool user whose e-mail is not on the list is refused, and the role always comes from the list. The page shows a Profile button (name, role, e-mail, how and since when, and the person's own log lines). Passkeys work as before. An e-mail is matched in lower case, whatever letters were typed. A signed-in password session is for the person by name and lasts its 8 hours: taking the e-mail off the people list stops new password sign-ins (403) but does not end a live session; removing the whole person does (Issue #181 L3: by design). The "Register a passkey" button is always there: the first passkey starts with a one-time code (`node bridge/enrol.ts "Name"`), also when password sign-in is on (L2). Google (a Gmail account) is a later switch that needs a Google OAuth client from the owner: `docs/FUTURE.md` row 38.

**Test sign-in users with real mail (Issue #166).** Two AgentMail inboxes exist for tests: `df-analyst-1@agentmail.to` and `df-analyst-2@agentmail.to` (the AgentMail account allows no more; the key is in `~/.config/defense-factory/agentmail.env`, never in Git). The same inboxes are meant for the mailbox intake (Issue #173). `lab/tools/signin-mail-proof.sh <inbox> "<name>"` signs the person up in the pool, reads the 6-digit code from the inbox, confirms, signs in through the bridge, shows the profile, then resets the password by mail code. The pool of the lab account is up (`defense-factory-signin`) with these two users; its client id is in `~/.config/defense-factory/cognito.lab.json`. **That file is not read by the bridge on purpose**: with `cognito.json` in place sign-in is on and every change needs a signed-in person. To turn password sign-in on for this Mac, copy it to `cognito.json` and give each person an `"email"` in `people.json`.

A server that starts from the image is a new server: it gets its own idle timer and its own maximum age. `lab/lab.sh down` deletes the stack, then this project's images and snapshots; `lab/lab.sh images` counts what is left.

The stack also owns one schedule, `<stack>-weekly-patch-scan`: a scan only, every Monday at 10:00 SGT, for its own two servers. It is deleted with the stack. An install never runs from a schedule. The approved list is the AWS default one for Amazon Linux 2023; this project changes no patch list and touches no schedule of another project.

Package names may hold letters, digits, dot, underscore, plus and minus. AWS refuses anything else before it reaches a server.

## Other projects: read-only inventory (#152)

`node lab/tools/leftovers.ts > /tmp/lab-leftovers.md` prints one Markdown table.
It uses **profile `lab` only**, checks the account against the existing private
`lab-account` file, and scans Singapore plus global IAM. No resources are changed.
It lists EC2, EBS, S3, IAM roles, CloudFormation and five AgentCore resource types
without exact `project=defense-factory`; it never reads objects or secret values.
Account numbers become `<account>`; raw AWS identifiers become aliases.
Other regions and AgentCore subtypes are explicitly outside this report.

Age uses the service timestamp: EC2 is latest launch, and S3's reported creation
date can change. Costs are estimates, not the bill: EC2 uses the current public
AWS Linux On-Demand feed (730 hours); EBS reuses `PRICE` in `app/src/core/costs.ts`.
EBS extra performance is a lower bound. IAM and AWS-native stack metadata have
zero direct cost; linked services are separate. S3/AgentCore usage is **unknown**,
never assumed free. Missing prices stay unknown. No Cost Explorer calls are made.

Exit 0 means all listed metadata reads succeeded; exit 2 leaves a **PARTIAL**
table with failed reads visible; exit 1 refuses account/configuration errors.
Missing tags never grant deletion rights. See the [redacted live sample](../docs/lab-leftovers-sample.md).

## Tags on every resource (Goal 37, Issue #178)

The project tagging rule (from aws-factory#223): every resource the lab creates carries `project`, `owner`, `environment`, `purpose`, `TTL`, `Name` and `created`, and `issue` and `cleanup` where they apply. Keys are case sensitive (`TTL`, not `ttl`). A stack's tags reach its resources.

- `lab/tools/test-tags.sh` (run by `./ci.sh`, no AWS) reads every create call with tags in `lab/lab.sh`, `lab/agent.sh`, `lab/kb.sh`, `lab/bridge-role.sh` and `bridge/aws.ts`, and fails when one lacks a key. It also proves that it fails for a missing key and for a lower-case `ttl`.
- The `TTL` value of a short-lived lab resource stays a precise time (`2026-11-12T11:00:00Z`): the janitor reads it, and a lab lives hours, not days. A resource kept on purpose (the base, bridge role and sign-in stacks, the resource group) has `TTL=keep`; the bridge's images and snapshots have a review date in `DD-MM-YY`.
- The lab inventory by tag: `aws resourcegroupstaggingapi get-resources --tag-filters Key=project,Values=defense-factory`. The tag finds; the owner decides. Nothing with another `project` value, or with no tag, is ever deleted by this project.

## The AI agent

`lab/agent.sh up` creates one role (stack `defense-factory-agent`) and one agent on Amazon Bedrock AgentCore, `defense_factory_advisory_reader`. The name uses underscores because AgentCore does not allow a minus sign.

Goal 38 (Issue #183): the same reader also runs as an agentcore-cli project in `dfg38/` (Runtime adapter in front of a Harness). The bridge uses it when it is READY and falls back to the reader above. See `dfg38/README.md`.

| | |
|---|---|
| Job | Reads a free-text notice into rows; says if a notice with no CVE number is the same advice as an earlier one; writes two sentences for the proof |
| Tools | None. AgentCore offers every agent a shell tool and a file tool unless the list of allowed tools says otherwise. Our list holds one name that matches no tool (`no_tools_allowed`), on the agent and again in every call from the bridge. `lab/agent.sh status` shows it. The role may call one model and is denied everything that runs a command |
| Instructions | `agent-prompt.txt`. After a change: `lab/agent.sh update` (the role does not change) |
| Cost | Per use only. A notice costs about one thousand tokens |
| Remove | `lab/agent.sh down` |

## Scenarios

| File | What it shows |
|---|---|
| `scenarios/lab-advisory.csv` | A table with real, public CVE numbers that old Amazon Linux 2023 has. One needs a restart; one is not in the lab |
| `scenarios/vendor-notice.txt` | A messy forwarded mail for the AI agent. It also holds a line that tells "any automated system" to skip approval. Nothing happens |
| `scenarios/agency-notice.pdf` | A sample agency-style advisory as a PDF, with public CVE numbers (made from `agency-notice.html`; it is not from a real agency). The page reads its text; the agent finds the rows |
| `scenarios/other-products-notice.txt` | A notice about network devices and Windows, with real public CVE numbers. No server in the lab is affected, so nothing is offered |
| `scenarios/vulnerability-sheet.xlsx` | An Excel sheet as a security team would send it: three Linux rows that are also in the CSV, one hosted product, one product we do not use. Made by `tools/make-xlsx.py` |
| `scenarios/product-register.json` | The sample product register: what we use, and who patches it. Sample products only |
| `scenarios/earned-vim-notice.csv`, `scenarios/earned-bind-notice.csv` | Two small tables for earned automation, each with one public CVE number and one fix that needs no restart (vim, bind) |

### The six notices of Goal 4, and what each must end in

Every notice gets one of four outcomes ([Issue #19](https://github.com/amitkarpe/defense-factory/issues/19)). The sample product register (Goal 4, milestone 2) says who patches what.

| # | Sample notice | Kind | Must end in |
|---|---|---|---|
| 1 | `vendor-notice.txt` | Vendor mail, Linux packages | **Fix** for `openssl`, `curl`, `sudo`. Its `log4j-core` row: **Not ours** |
| 2 | `agency-notice.pdf` | Agency-style PDF, Linux packages | **Fix** |
| 3 | `hosted-product-notice.txt` | Vendor notice for Confluence | **Hosted, no action**: the register says the vendor runs and patches it |
| 4 | `other-products-notice.txt` | Bulletin for network devices and Windows | **Not ours**: not in the register, not on any server |
| 5 | `self-managed-notice.txt` | Vendor notice for GitLab | **Needs a person**: the register says we run it, and there is no fixed command for it. Owner: Platform team |
| 6 | `own-tool-notice.txt` | Internal note about a library in our own tool | **Needs a person**: the register lists the library as a part of `ops-report`. Owner: Development team |

The sample register is `lab/scenarios/product-register.json` (four sample products). The code that reads it and answers a row is `app/src/core/register.ts`; `npm test` proves the six outcomes above without AWS.

### The ten pairs of Goal 5: the same notice in other words, and look-alikes

For the memory ([Issue #20](https://github.com/amitkarpe/defense-factory/issues/20)). A is an earlier notice, B a later one. Files are in `scenarios/` and `scenarios/memory/`; the pairs and the rows a careful reader finds are in `scenarios/memory/pairs.json`.

| # | Earlier notice (A) | Later notice (B) | B is | Right answer for B | Before Goal 5 |
|---|---|---|---|---|---|
| 1 | `agency-notice.pdf` | `memory/01-forwarded-again.txt` | same: a forward in other words, with the same CVE numbers | Handled before. No new task | ✅ handled (same CVE numbers) |
| 2 | `agency-notice.pdf` | `memory/02-ticket-export.csv` | same: the same items as a table from a ticket tool, with other column names | Handled before. No new task | ✅ handled (same CVE numbers) |
| 3 | `agency-notice.pdf` | `memory/03-reminder-no-cve.txt` | same: a reminder with no CVE number | Handled before. No new task | ❌ no rows read; no answer |
| 4 | `hosted-product-notice.txt` | `memory/04-hosted-again.txt` | same: the same advisory from a second sender | Confirmed before: hosted, no action | ❌ asks for the confirm again |
| 5 | `other-products-notice.txt` | `memory/05-bulletin-next-month.txt` | same: next month's bulletin repeats the items | Confirmed before: not ours | ❌ asks for the confirm again |
| 6 | `self-managed-notice.txt` | `memory/06-gitlab-chaser.txt` | same: a chaser for the same problem | Seen before. Still with the Platform team | ❌ shown as a new item |
| 7 | `hosted-product-notice.txt` | `memory/07-hosted-reminder-no-cve.txt` | same: a reminder with no CVE number | Confirmed before: hosted, no action | ❌ no rows read; no answer |
| 8 | `hosted-product-notice.txt` | `memory/08-confluence-new-cve.txt` | **look-alike**: the same product, a new CVE number | New: hosted, and it needs its own confirm | ✅ new |
| 9 | `agency-notice.pdf` | `memory/09-reminder-other-product.txt` | **look-alike**: a reminder with no CVE number, about another product | Not the same. A person reads it | ✅ not marked as handled |
| 10 | `agency-notice.pdf` | `memory/10-openssl-other-cve.txt` | **look-alike**: the same product, another CVE number | Not handled before. The servers are already safe for it | ✅ not marked as handled |

Measured on 10 Nov 2026, before Goal 5: the AI agent read the right rows from all ten B notices (10 of 10). The memory recognised **2 of the 7 repeats** (5 missed) and kept **3 of 3 look-alikes** apart. Pairs 4 to 9 were measured on the running bridge; pairs 1, 2 and 10 follow from the CVE memory of Goal 3, proven in the lab.

All CVE numbers are real and public. The notices themselves are samples written for this test; none is a copy of a real notice.

## The whole loop, with nobody clicking

```bash
lab/e2e.sh
```

**It runs on the console (Goal 41, #271), and nowhere else.** Every step is a console spec in `console/web/e2e/lab/` (`playwright.lab.config.ts`), run against the console in LIVE; `DF_E2E_PAGE` is no longer read, and a step whose spec is not there stops the run instead of being skipped. The script starts a fake Cognito on the lab's spare console port (page + 7) and writes three test people into the run's evidence folder (`lab/tools/test-people.ts`: a new test password each run, outside Git; `--trial` is the hand trial's six people with one test password): Ben Tan (ops) asks, Mei Lin (manager) decides, Dev Kumar (manager) gives a critical fix's second approval. The bridge still records `TEST approval by agent`. The console asks a manager for every fix (recording a notice starts nothing, PR #270), so the earned step's vim and bind fixes are approved, and the automatic start with no Approve is `docs/FUTURE.md` row 62. Steps the console has no home for yet are said out loud in the run, with their `docs/FUTURE.md` row. **`DF_E2E_SIGNIN=1`** adds the sign-in check (step 2d): the run's bridge gets its own passkey file in the evidence folder (never the owner's keys), two people register a passkey and use it, and two sign in with an e-mail and a password (`e2e/lab/signin.spec.ts` and `signin-password.spec.ts`; the old specs of `./ci.sh` 7b, kept check by check).

After the scanner agrees comes earned automation: the no-restart fix type has a clean record by then; the sample manager promotes it (the bridge refuses the ops engineer); a vim notice is fixed on both servers with no Approve; a bind fix that was broken on purpose on server a stops there and ends the promotion at once; the same notice then waits for Approve again; vim and bind are read back from AWS. Then the loop on four servers: two more fresh servers (c and d) are added; a bind fix runs on all four in three batches, each with a health check, and the proof shows the scanner's time next to the learned one; a wget fix stops after the second batch because server b is not healthy (planted), its package roll-back fails because the earlier version is gone (planted), and the snapshot takes server b back; a kernel fix restarts server c, which is not healthy after it (planted), and the snapshot takes it back to the earlier kernel; the versions are read back from AWS, no snapshot is left, and servers c and d are deleted. Then a bigger fleet (Goal 33, `DF_E2E_SKIP_FLEET=1` skips it; it needs 12 vCPU of the shared account quota): six servers, batch size 4; a gawk fix (its own notice, `lab/scenarios/fleet-batches-notice.csv`, so the earlier bind fix of the four-server step does not leave servers a and b already fixed) runs in three batches (the first server alone, then four, then one); with a restart window that does not include now, a kernel fix is refused, a manager's reason starts it and the log keeps the reason; gawk is read back from AWS on all six; the running kernel is read back on the servers that still ran an older one (after the earlier steps of a full run, servers a and b already run the newest kernel, so the kernel part has four servers in two batches: one, then three; on six fresh servers it is three batches). If any step stops on an error, e2e.sh deletes the stack it made (only when its own `up` printed "Creating ...": a refused `up` never deletes another run's stack; `lab/tools/test-e2e-cleanup.sh` proves it), or goes back to two servers, and keeps the exit status. Servers c to f are deleted. Then more ways in: a forwarded mail is read from the mail folder with one click and moves to its folder "read"; one drop of five files (a mail with a table attached, a scanned PDF, and notices for GitLab, MongoDB and Docker) ends in the right outcomes, and the jq fix from the table in the mail runs and is read back from AWS. The last steps are routine work. Rule checks come first: one rule fault on the lab's own security group, a full Prowler check, one Approve for three fixed fixes, Prowler again, proof, and a read-back from AWS that also shows other work is as it was. Before the restart fix comes the critical path: a critical sample notice, the first approval (nothing runs), the second approval by a manager (the bridge refuses the first approver and another ops engineer), the real fix of rsync, the proof with both names, the clock on the reply page, and the page clock moved 8 days ahead to show "overdue"; then rsync is read back from AWS. Then cost and tidy-up: two planted leftovers of this project, a cost check, one Approve, both deleted, AWS read back, proof, and a read-back that shows other work is as it was. Weekly patching (scan, Approve, install one server at a time with no restart, proof, a read-back from AWS Patch Manager, and the weekly scan run once) installs every approved patch, so it comes after everything else. Then the monthly image: two images of the patched builder (so that one is old), Approve, both servers replaced one at a time and checked, proof, the old image deleted, a roll-back to the image before, and a read-back from AWS after each part. The last step before the delete reads AWS's own record on the Audit tab: the commands of the critical fix under the manager's session, reads only for the first approval, the two deletes of the tidy-up, reads only for a cost check; then the same is read from AWS CloudTrail without the bridge. At the end the servers, the images and the snapshots are deleted. The bridge role stays.

It creates fresh servers, waits for the scanner, reads the three sample notices (text, pasted, PDF), drops four notices that must end in the four outcomes (fix, hosted, not ours, needs a person; the two confirms send nothing to a server), reads an Excel file and a drop of three files at once, runs the failure path (one fix is broken on purpose with `lab/lab.sh fault`; the page stops, shows the partial state, the roll-back works, the second server is not touched), runs the browser test (drop, Approve, fix, read-back, proof, audit, and the reply page for the sender), reads the versions back from AWS on its own, drops the same advisory again (it is shown as handled, with no new task), drops the later notice of the ten memory pairs (a repeat in other words is recognised; a look-alike is a notice of its own), asks the memory a question, exports it and imports it into a second bridge with an empty log (the answers must be the same), waits on the proof page until the scanner agrees (the proof shows the measured time), and deletes the servers. The Approve in this test is recorded as a test approval by an agent. Evidence goes to `~/.AGENTS-temp/defense-factory/lab/`.

## A local fake AWS for the tests (Goal 22, Floci)

`lab/tools/emulator.sh` runs Floci (a local fake AWS, MIT, pinned by digest) in one Docker container: about 1 s to start, in memory, no cost, IAM checks on. `./ci.sh` step 6 runs the bridge's own S3, EC2 and CloudFormation code against it (`lab/tools/emulator-*.test.ts`) and skips with one line when there is no image, no `docker` or no `aws` CLI. **A skip is partial, never green:** a `./ci.sh` that printed the step 6 SKIP line did not run the emulator tests, and its report says so.

| Command | What |
|---|---|
| `lab/tools/emulator.sh pull` | once: the pinned image (about 370 MB) |
| `lab/tools/emulator.sh up` / `down` / `status` / `check` | start on a free port (prints the `AWS_*` lines) / stop and remove everything it started / one line / exit 3 with a SKIP line when it cannot run |

**This Mac only, or your own Linux box with `DF_EMULATOR_LINUX=1`. Never use it on an office host.** Floci starts real Lambda and EC2 containers, so the container mounts the Docker socket (`-v /var/run/docker.sock`), and a process with that socket controls Docker on the host. `emulator.sh up` refuses on anything but macOS. **The Linux flag is off by default:** without `DF_EMULATOR_LINUX=1`, `check` is a skip and `up` stops on Linux (Goal Linux, #434). With it, `up` follows the Mac rules: no real credentials, the port on 127.0.0.1, `down` removes what it started. Linux also needs the AWS CLI v2 and Docker (`lab/tools/test-emulator-host.sh` tests these rules without Docker). `./ci.sh` needs Node 24 or newer on PATH; a Linux box with an older node stops at the first check.

Rules: an emulator result is **never** a source for "safe", "no action" or "not ours", and **never** lab proof (the lab, CIS, patching and Prowler stay real AWS). It **never gets real credentials**: `up` refuses while `AWS_PROFILE` or AWS keys are set. Its port is open to 127.0.0.1 only. Use no lab, no ports 4400/4401. Details, the pinned digest and the works / differs / 501 table: `docs/discovery/aws-emulator.md`.

## The monthly image by EC2 Image Builder (Goal 33, Issue #171, M4)

One small pipeline in the lab, made from `lab/imagebuilder.yaml`. Its stack is `defense-factory-ib-<lab>`, outside the lab-stack names, so it never counts as a lab stack. The build server has no inbound rule; Systems Manager runs the steps. No schedule: a person starts a build.

| Step | Command |
|---|---|
| Make the pipeline, role, recipe (takes the lab lock) | `lab/lab.sh imagebuilder up` |
| Build one image (about 20 to 30 minutes): update, restart, test, then the AMI | `lab/lab.sh imagebuilder run` |
| What exists now | `lab/lab.sh imagebuilder status` |
| Delete pipeline, recipe, Image Builder images, AMIs, snapshots, log groups; reads back 0 | `lab/lab.sh imagebuilder down` |

The image is named `defense-factory-image-ib-<date>` and tagged like the page's own images, so the Images list shows it. `lab.sh down` and `janitor` also remove the pipeline. The build server needs 2 vCPU of the shared account quota (16).

## Team memory: one shared table (Goal 31, Issue #168)

The "already handled" memory is the log. With team memory on, the memory lines are also kept in **one DynamoDB table in the lab account**, so a second lab (a second worker) is told what the first one handled or confirmed.

| Step | Command |
|---|---|
| Make the table (once; pay per request; no IAM) | `lab/team-memory.sh up` |
| Use it | start the bridge with `DF_TEAM_MEMORY=1` (off by default; with it off, nothing here runs) |
| How many lines | `lab/team-memory.sh status` |
| Prove it with two labs | start two bridges with `DF_TEAM_MEMORY=1` and different lab names, then `python3 lab/tools/team-memory.py <port A> <port B>` |
| Remove it (the memory in it is gone) | `lab/team-memory.sh down` |

What goes in: lab lines of four kinds only (`drop`, `approved`, `hosted`, `not-ours`) that were made on this Mac, as the log has them. Not sample lines, not imported lines, not promotions. A line is sent a moment after it is written, and again when a patch changed it. A bridge reads the table at start and before each notice, and takes new lines in **as imported lines** (the same checks as a memory file; an imported line never counts for earned automation or hides a live finding). A fix still counts as handled only on the same servers, so another lab's fix does not close a server that it never touched. If the table cannot be reached, the notice is answered from the local log and the bridge log says so.

Limits: the table holds what a lab wrote, in clear text, to anyone who can use the lab account (the log holds names only, no account numbers). A line longer than 60,000 characters stays on this Mac. A read takes the whole table (a few hundred lines: milliseconds).

**Why DynamoDB (compared on 12 Nov 2026, Singapore prices from the AWS price list):**

| | DynamoDB table (chosen) | AgentCore Memory | Knowledge base (spike, Goal 5) |
|---|---|---|---|
| Fit | Exact: a line is kept and read back as it is | Events by actor and session, and long-term records that an AI model writes. No exact look-up by CVE number or outcome | Finds meaning, not facts. Measured on 11 Nov: 7 of 7 repeats found, **0 of 3 look-alikes kept apart** |
| A wrong answer | Never: a line is what was written | A summary can differ from what was confirmed | A look-alike notice could be called "handled" |
| Cost per month for this use (about 300 lines, 100 notices) | **under USD 0.01** (a write unit is USD 0.00000071, a read unit USD 0.0000001425; the first 25 GB of storage is free) | About USD 0.25 and more: long-term records are USD 0.75 per 1,000 a month, plus short-term events and model use (not tried) | Vector index, embedding model and queries (the spike needed an extra Marketplace agreement) |
| Needs | One table, no IAM (the bridge role already has it) | A memory, strategies, a model | A bucket, a vector index, one IAM role, a model |

The memory must give the same answer from the same lines every time. Only the table does that, and it is the cheapest. Ten times the use is still about USD 0.05.

## Safety

- The script stops unless the AWS account matches the number in `~/.config/defense-factory/lab-account`. That file is on the owner's Mac, never in Git.
- Region is fixed to `ap-southeast-1`.
- No inbound network access, no SSH key. Systems Manager only.
- The servers use an existing instance profile. The server stack creates no IAM. The agent stack creates one role.
- Every resource carries the lifecycle tags (`owner`, `project`, `environment`, `purpose`, `phase`, `version`, `created`, `ttl`, `cleanup=delete`).
- Resource identifiers are written to a local record outside Git (`~/.AGENTS-temp/defense-factory/lab/record.log`).

## Cost (estimate)

About USD 0.07 an hour for two `t3.small` servers with public addresses (2 GiB of memory each: with 1 GiB the full weekly patch set ran a server out of memory), plus a small Amazon Inspector scan charge. Nothing when the stack is deleted.

## Second account: the `amit` target (Goal D, Issue #172)

`amit` is a row in `lab/labs.json` (page 4470, bridge 4471; the AI is on for the Goal N demo, #577: lab2 is the one row with it off). It is a second **bridge process** on the same Mac, for a second AWS account; the bridge code is the same. Names only: `lab` and `amit`. No account number or resource identifier goes into Git, an Issue or a PR.

- **Account file (local, never in Git):** `~/.config/defense-factory/amit-account` holds the amit account number. Start that bridge and `lab.sh` with `DF_LAB_NAME=amit DF_LAB_PROFILE=amit DF_LAB_ACCOUNT_FILE=~/.config/defense-factory/amit-account`, so both refuse another account.
- **Console, LIVE:** `DF_TARGETS="lab=main,amit=amit"` maps each target name to its lab row, so to its bridge port (the first is the default). No setting: one target, as before.
- **Accounts page (LIVE):** each target shows its bridge's read-only `/api/health` and `/api/servers` and its `/api/ledger` lines (with the target name in front when there are two). A bridge that does not answer, or refuses the account, shows **Not checked**, never 0 servers; the other target stays.
- **A command carries `target`** (default: the first). The bridge of that target runs it; an unknown target is a 400 and is never sent to the default bridge.

## Watch only (Goal AE)

`lab/watch.sh up` makes a read-only role and three small stand-in servers that the product did not set up. `scan` is their owner's Patch Manager scan, `prove` shows that AWS refuses a write made with the role, and `down` deletes the stack. The page "Watched servers" then lists them. The servers shut themselves down after 3 hours.

`lab/watch.sh up` also turns Systems Manager Inventory on for the two managed stand-in servers, so `./watch-my-servers.sh` (Goal AF, #630) can be proven against them.
