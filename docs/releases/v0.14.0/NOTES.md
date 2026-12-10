**Findings keep a person's answer and an owner; a fix keeps its proof and can be checked again; and a read-only page shows your own servers.**

**A person can now**
- Answer a row once. The same product and CVE number show the answer again with a one-click confirm; an answer closes nothing. Each finding shows a verdict, a five-question score card ("not known" when unknown), an owner and what was decided before.
- Check again whether a fix still holds: one proof, or "Check all" on the Overview (server proofs of the last 90 days, only when you press it). Answers are Holds, No longer holds, Not checked or Never checked. "Holds" means the fixed package version is still installed.
- See where a flawed service listens and what the server's inbound AWS rules show for that port; look for an old library in four folders (`/opt`, `/srv`, `/var/www`, `/usr/local/lib/node_modules`) with Trivy, proven for npm and Python; and see a critical clock that counts from the mail's Date line when it is believable (at most 30 days back).
- On a server that the product's lab set up, shield one service from a short list (httpd, nginx, tomcat, vsftpd, smb, cups, rpcbind) when its package has a flaw and no fix. A manager who did not ask approves; the service is stopped and its one inbound rule removed. The record says "Shielded, not fixed". An undo, with its own Approve, puts both back.
- Run `./try.sh` from a fresh clone to try it with sample data (it installs what it needs). Run `./affected.sh` on your own package lists. Run `./watch-my-servers.sh` with your own AWS sign-in and the read-only role in `lab/watch-role.yaml`, for one page of your servers with an answer per server for a CVE.

**Blast radius**
- **Touched:** the console and its server; the bridge (the part that talks to AWS): new read-only network describe calls, two fixed Systems Manager documents for the shield and its undo, and one call that removes or restores a security group rule; the lab scripts; three start scripts; a new read-only role for watching.
- **New behaviour to know:** the console database gains tables, so an older console refuses to start on it. **Copy your database folder before you upgrade.** Going back to v0.13.0 was not tried. A lab server downloads the public CISA list when the bridge orders a full scan on it.
- **Not touched:** `POLICY.md` and the bridge's permission file (its lab role was already wide). The product's AI sends no command; its notes are saved and marked as AI.
- **Risk and proof:** `./ci.sh` passed on the release commit, on one Mac, with no AWS call: 178 browser tests passed and 41 skipped, plus unit and walk tests. Most goals had a lab run on their own commit, with test sign-ins; the first-try script was proven with sample data only. The release commit as a whole was not run in the lab. The lab is deleted now.

**Visual** (sample data, light and dark)

| Your own servers, read-only | The same, dark |
|---|---|
| ![Your servers page, sample data](servers-light.png) | ![Dark](servers-dark.png) |

| A notice: verdict, score card and owner | The same, dark |
|---|---|
| ![A notice with verdict, score card and owner](review-notice-light.png) | ![Dark](review-notice-dark.png) |

More pictures (answers, the patching review) are attached to this release.

**Links:** Release Issue #635 · Goal Issues #577, #592 to #594, #605 to #607, #612, #613, #616 to #619, #624 to #626, #630 · pull requests in the range #575 to #634

**Not in this release (not proven)**
- **Your own servers page:** proven on three stand-in servers in one personal lab account and one Region. Not proven: servers the lab did not make, another account, more than 50 servers, other Regions, Windows. A server that is not Amazon Linux 2023, or whose inventory is off or older than 2 days, gets "a person decides" (unit tests). `./affected.sh` agreed with Patch Manager on 4519 of 4520 answers on two lab servers, for the CVEs Patch Manager lists; that is agreement with one tool, not a measure of accuracy.
- **Shield:** proven with a test service only. Not proven: that stopping a service blocks the flaw; what else needs the service; IPv6 rules; services started by a socket unit. If other servers share the security group, removing the rule affects them too.
- **Network rules:** a firewall on the server, a load balancer, a web firewall, IPv6 and outbound rules are not read, so "blocked" does not mean "cannot be reached".
- **Library search:** Java jars, other folders and libraries built into a program. "None found" covers the four folders only.
- A real person's sign-in and Approve (test sign-ins only); that an answer or an earlier decision is right; that a version number means a flaw is gone; long scanner lists are cut (2,000 of 6,663 rows were read on one server); adopting an existing server and patching it (#631, #632).
