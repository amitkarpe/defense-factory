# Goals

The live page for this repository: what is being done now, what is next, and
what the agent needs from Amit. The agent updates it at each milestone.
It records the goal; it grants no authority (`POLICY.md` does). It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.

## What Defense Factory does today (v0.13.0)

One calm page for cloud security work, on a personal lab (never a company, office or PROD account):

- **Reads** a security notice, a mail file or a scanner finding, finds the affected servers and container images, and says why.
- **Calls** the missing patches it shows (the first 300; the rest get no call and are counted as neither deferred nor resolved) from the CISA list and EPSS (Patch now, Plan, check evidence, Defer). The call is advice; call rule v1.
- **Fixes** with a fixed list of commands, **Approve once** (a critical fix needs a second approval from a manager, when a people list is set), a re-check and a proof page. A stopped fix offers a roll-back, which a person asks for and approves.
- **Explains** a row with sources and writes nothing. It shows where a program listens on a server (local sockets only), and reads one PF proof receipt as context.
- **Reads two accounts**; each change is made in that account's own console.
- **Never** calls a thing "safe", "reachable" or "exploitable" that it did not prove. **NOT PROVEN** limits are in the table below and in each release's notes.

## Order

*How it is built and why: [`ARCHITECTURE.md`](ARCHITECTURE.md) and the [decisions](docs/adr/README.md). Releases: [`docs/releases/INDEX.md`](docs/releases/INDEX.md). Older goals (1 to 42 and the first roadmap) are in Git history and in [`docs/RELEASES.md`](docs/RELEASES.md).*

Amit, 20 Nov 2026: "lets finish all goals first then start video". Goals F to M are done and the code of Goal N is merged. O, P and Q are done (proposed 8 Dec 2026 by the manager).

| Order | Goal | Issue | State |
|---|---|---|---|
| 1 | **F** — AI explains a row | [#467](https://github.com/amitkarpe/defense-factory/issues/467) | **Done**, [v0.5.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.5.0) (20 Nov 2026). The AI writes nothing; the direct AI provider is not proven in the lab ([#474](https://github.com/amitkarpe/defense-factory/issues/474), keys) — NOT PROVEN. |
| 2 | **C** — trust the data, find then fix | [#444](https://github.com/amitkarpe/defense-factory/issues/444) | **Done**, [v0.6.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.6.0) (20 Nov 2026). |
| 3 | **D** — two accounts | [#172](https://github.com/amitkarpe/defense-factory/issues/172) | **Done**, [v0.7.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.7.0) (20 Nov 2026). A real run in `lab` and `amit`; each change is approved in that account's own console. |
| 4 | **Linux** — `./ci.sh` without the Mac | [#434](https://github.com/amitkarpe/defense-factory/issues/434) | **Done** (#525). |
| 5 | **V** — films: introduction and training | [#510](https://github.com/amitkarpe/defense-factory/issues/510) | **Built**, on the [v0.5.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.5.0) release page. **Open question to Amit on #510:** may they also go on the public video-demo page (default: no; blocks nothing). |
| 6 | **E** — container images: find, propose one fix, build a candidate, a person approves | [#533](https://github.com/amitkarpe/defense-factory/issues/533) | **Done**, [v0.8.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.8.0) (21 Nov 2026). **NOT PROVEN:** the real Amazon Inspector after-count of a rebuilt image. [Notes](docs/releases/v0.8.0/NOTES.md). |
| 7 | **G** — patch calls from exploit evidence (KEV, EPSS), proposed restart groups | [#545](https://github.com/amitkarpe/defense-factory/issues/545) | **Done**, [v0.9.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.9.0) (22 Nov 2026). The call is a recommendation; call rule v1. [Notes](docs/releases/v0.9.0/NOTES.md). |
| 8 | **H** — complete scanner evidence: the real total, every row read, no-fix findings | [#551](https://github.com/amitkarpe/defense-factory/issues/551) | **Done**, [v0.10.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.10.0) (22 Nov 2026). **NOT PROVEN:** no real no-fix finding was on the lab image (MOCK only). [Notes](docs/releases/v0.10.0/NOTES.md). |
| 9 | **I** — a deferral that expires and reopens | [#556](https://github.com/amitkarpe/defense-factory/issues/556) | **Done**, [v0.11.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.11.0) (22 Nov 2026). A deferral is a recorded wait, never "safe". **NOT PROVEN:** the page button was not pressed on a real row (none could be deferred). [Notes](docs/releases/v0.11.0/NOTES.md). |
| 10 | **J** — where a flawed service listens (local exposure) | [#561](https://github.com/amitkarpe/defense-factory/issues/561) | **Done**, [v0.12.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.12.0) (22 Nov 2026). Local socket table only, never "reachable". [Notes](docs/releases/v0.12.0/NOTES.md). |
| 11 | **K** — one consolidated change window | [#567](https://github.com/amitkarpe/defense-factory/issues/567) | **Closed without code, not planned** (22 Nov 2026): the premise did not hold (every approved run is already one change for each server). No release. |
| 12 | **L** — import one PF proof receipt (contract only, no PF code) | [#569](https://github.com/amitkarpe/defense-factory/issues/569) | **Done**, [v0.13.0](https://github.com/amitkarpe/defense-factory/releases/tag/v0.13.0) (23 Nov 2026). **NOT PROVEN:** no compatible real PF receipt exists, so the PF-to-DF closure is unproven. [Notes](docs/releases/v0.13.0/NOTES.md). |
| 13 | **M** — delete-first tidy, no new features | [#574](https://github.com/amitkarpe/defense-factory/issues/574) | **Done** (23 Nov 2026): this page made true (#575), dead code and 11 unused pictures removed (#576, no lost behavior: `./ci.sh` green), one private summary page of v0.9.0 to v0.13.0. |
| 14 | **N** — an operations demo: live patch fix with two logins, Executor and Approver words, Ask AI, Start here, nightly clean-up | [#577](https://github.com/amitkarpe/defense-factory/issues/577) | **Code merged** (#578 to #587), the demo date has passed; no release. **NOT PROVEN:** the acceptance boxes on the Issue were not ticked or checked again. |
| 15 | **O** — the record reads true | [#592](https://github.com/amitkarpe/defense-factory/issues/592) | **Done** (#596, #598, #599 and the lab check after them), lab run on 9 Dec 2026 with test approvals: a declined critical fix reads "Declined" and changed nothing; the proof keeps the patch call; a recorded critical scan shows both clocks. No release (a release is public: Amit decides). |
| 16 | **P** — a verdict, a score card and an owner for each finding | [#593](https://github.com/amitkarpe/defense-factory/issues/593) | **Done** (#601, #602), a read-only lab run on 9 Dec 2026 with test sign-ins. An owner is a label, never an approval. **NOT PROVEN:** protection and reachability; the last review fixes were not run again in the lab. No release (public: Amit decides). |
| 17 | **Q** — a row shows what was decided before | [#594](https://github.com/amitkarpe/defense-factory/issues/594) | **Done** (#603 and the notes pull request), a read-only lab run on 9 Dec 2026 with test sign-ins and test approvals: two saved AI notes were found by CVE number and came back, still marked, into an empty record. **NOT PROVEN:** "Seen before" matched no live row in that run (tests only); the last review fixes were not run again in the lab. No release (public: Amit decides). |

*Later, only if Amit asks:* a real consolidated change window (a run that applies several approved fixes and restarts each server once, with its own Approve). It is a new write path, so it is not a goal today (see #567). Optional items 21 to 23 of `docs/FUTURE.md` stay Amit's decisions.

The manager keeps this table true. Each v0.N.0 release gets the pictures, the manager's release, then a short film (`docs/RELEASES.md`). Authority and stop gates: `POLICY.md`.

## Questions for Amit

- **May the introduction video and the training video also go on the public video-demo page?** Asked on [#510](https://github.com/amitkarpe/defense-factory/issues/510), 21 Nov 2026. Default: no. It blocks nothing.

## Progress

Newest first. Older detail stays in Git history and closed pull requests.

- 9 Dec 2026 (SGT): Goals O, P and Q done ([#592](https://github.com/amitkarpe/defense-factory/issues/592), [#593](https://github.com/amitkarpe/defense-factory/issues/593), [#594](https://github.com/amitkarpe/defense-factory/issues/594)). A row shows earlier decisions; a person can save an AI answer as a note, marked "AI answer, not checked"; search finds notes and decisions. A note is not an approval and decides nothing. Lab runs were read-only and the lab was removed after each. No release.
- 8 Dec 2026 (SGT): the repository is public since 2 Dec ([#591](https://github.com/amitkarpe/defense-factory/issues/591)); the "private" wording is corrected, and a tag or release now waits for Amit. Goal N recorded as code merged. Goals O, P and Q proposed. The old PR 536 (a policy sentence with no owner words) is closed without merge.
- 23 Nov 2026 (SGT), **Goal M done** (#574): this page made true (#575); dead code, unused exports and 11 pictures deleted (#576, 245 lines, `./ci.sh` green); a private summary page of v0.9.0 to v0.13.0 for Amit. No new features. On hold.
- 23 Nov 2026, 01:20 SGT — [#569](https://github.com/amitkarpe/defense-factory/issues/569) Goal L done: v0.13.0 (PRs #571 to #573). Real lab run bound a receipt to one real server and not its twin, zero AWS-changing calls; no compatible real PF receipt exists, so the closure is NOT PROVEN.
- 22 Nov 2026, 21:55 SGT — [#561](https://github.com/amitkarpe/defense-factory/issues/561) Goal J milestones 1 to 5 done (PRs #562 to #565 and this release pull request). M4 real lab run in the personal lab: sshd listens on all addresses, systemd-networkd on one address, chronyd on this machine only; 12 SSM commands, all read-only; lab read back clean; it found and fixed a blank live page (`node:net` in the bundle). Limits: local socket table only; a shared library says an empty list is not proof. Notes: [v0.12.0](docs/releases/v0.12.0/NOTES.md). Tagged v0.12.0 after the merge.
- 22 Nov 2026, 17:35 SGT — [#556](https://github.com/amitkarpe/defense-factory/issues/556) Goal I milestones 1 to 5 done (PRs #557 to #559 and this release pull request). M4 real lab run in the personal lab: Defer for now is 0 on the real Patching page (99 rows, all Important; recording on one refused 409); a deferral on a real Medium scanner row recorded, read back after a console restart, ended; zero changing commands (4 to 4); lab read back clean. Limit: the page's own button was not used on a real row (none can be deferred). Notes: [v0.11.0](docs/releases/v0.11.0/NOTES.md). Tagged v0.11.0 after the merge.
- 22 Nov 2026, 15:50 SGT — [#551](https://github.com/amitkarpe/defense-factory/issues/551) Goal H milestones 1 to 5 done (PRs #552 to #554 and this release pull request). M4 real lab run in the personal lab: scanner total 6,584 = page total; 2,000 rows read, 4,584 left out and stated; zero changing commands (80 to 80); lab read back clean. Limits: no real no-fix finding on this image; a 2,000-row answer in LIVE runs about 26 read-only scans. Notes: [v0.10.0](docs/releases/v0.10.0/NOTES.md). Tagged v0.10.0 after the merge.
- 22 Nov 2026, 12:20 SGT — [#545](https://github.com/amitkarpe/defense-factory/issues/545) Goal G milestones 1 to 5 done (PRs #546 to #549 and this release pull request). M4 real lab run in the personal lab: it found that only 200 of 2433 CVE numbers were asked for EPSS (fixed, cap 3000); then 10 Patch now, 88 Plan, 1 check-evidence, 0 Defer; zero changing commands; lab read back clean. Notes: [v0.9.0](docs/releases/v0.9.0/NOTES.md). Tagged v0.9.0 after the merge.
- 21 Nov 2026, 13:50 SGT — [#533](https://github.com/amitkarpe/defense-factory/issues/533) Goal E milestones 1 to 5 done ([#535](https://github.com/amitkarpe/defense-factory/pull/535), [#537](https://github.com/amitkarpe/defense-factory/pull/537), [#538](https://github.com/amitkarpe/defense-factory/pull/538), merge c6bc113; M5 real run in the personal lab account `amit` with the teardown read back to 0). Verdict **NOT PROVEN**: Inspector gave no readable list for the candidate; the product says so and never calls it clean. Inspector adds findings after "complete" (58 then 397), so a read under 60 minutes old is not counted. Notes and pictures: [v0.8.0](docs/releases/v0.8.0/NOTES.md). Tagged v0.8.0.
