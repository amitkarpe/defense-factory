# v0.7.0: one page reads two accounts, and a change is fixed in each account's own console (Goal D)

**Goal D ([#172](https://github.com/amitkarpe/defense-factory/issues/172)): the console reads more than one real account on one Accounts page. Each account has its own bridge. A fix is approved and run in that account's own console, and the page shows both.**

Tagged by the manager at the merge of this close-out, private, 20 Nov 2026 (release protocol, step 4).

**A person can now** (each step proven in two real accounts: the personal lab `lab`, and the second account `amit`)
- Open **Accounts** and see **both accounts side by side**: their servers, and the log lines of each bridge (who approved what, and when). *M1, M2, M4.*
- Start the console with **several targets** (`DF_TARGETS="lab=main,amit=amit"`). Each account keeps its own bridge. *M3.*
- Fix a finding **in each account's own console**: scan, approve once, real fix, re-scan. A command for the other account is **refused** with "its own console", and a bad command gets a 400. Nothing crosses accounts (CloudTrail: `SendCommand` only as `@main` in the lab, only as `@amit` in amit). *M4.*
- See a bridge that does not answer as **Not checked**, not as green. *M4.*
- Run **`lab/preflight.sh`**: a read-only check that lists every gap of an account at once (network, route out, image, instance profile, vCPU quota, ports, template) before a real run. *M4.*

**Blast radius**
- **Touched:** the console's Accounts page and its targets (`DF_TARGETS`); the lab scripts (`lab/two-accounts.sh`, `lab/preflight.sh`, `lab/scan-fix.sh`); the lab browser test.
- **Not touched:** the bridge, the fixed commands, `POLICY.md`. **No IAM change in `amit`**: it uses its own VPC and its existing SSM instance profile.
- **Proof:** real run 6, 20 Nov 2026, 23:05 to 23:26 SGT, PASS (package libtasn1). Teardown read back: lab stack NONE, 0 servers and 0 disks; amit stack NONE, 0 instances, 0 volumes, the same 2 older snapshots by id. Runs 4 and 5 cost a few cents of lab time each; total well under USD 1.
- **How it got there:** runs 1 and 2 stopped on missing pieces in `amit` (no default network, no instance profile name), run 3 on a console config bug, run 4 on the wrong package, run 5 on a test assertion. Each ended with a clean teardown. The preflight was added after run 2 so a missing piece shows at once.
- **Not proven:** one page does not send a command to the other account's bridge: each change is approved in that account's own console. A single-page, two-account fix is a later goal. The account numbers are kept out of every picture and note.

**Visual.** The Accounts page in MOCK, with invented accounts (no AWS, no account numbers), light and dark. Two accounts side by side, then one that does not answer (Not checked). The real two-account run is proven in the lab, not in these stills.

| | Light | Dark |
|---|---|---|
| Two accounts | ![Accounts: two invented accounts side by side, each with its servers and log lines](accounts-light.png) | ![The same, dark](accounts-dark.png) |
| One does not answer | ![One account shows Not checked, the other is still read](accounts-not-checked-light.png) | ![The same, dark](accounts-not-checked-dark.png) |

**Links:** [Goal D #172](https://github.com/amitkarpe/defense-factory/issues/172) · PRs [#521](https://github.com/amitkarpe/defense-factory/pull/521), [#528](https://github.com/amitkarpe/defense-factory/pull/528), [#529](https://github.com/amitkarpe/defense-factory/pull/529), and the close-out PR.

**Not in this release:**
- One console that sends a fix to a second account's bridge.
- Accounts beyond `lab` and `amit`.

---
