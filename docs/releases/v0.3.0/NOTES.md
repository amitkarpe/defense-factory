# v0.3.0: the console does what the old page did (Goal 42)

Draft for the gatekeeper. Title for the release: **v0.3.0: the console does what a person needs (Goal 42)**.
The real-lab run of [#418](https://github.com/amitkarpe/defense-factory/issues/418) is **green: run 10**, a full run on main `364e250` (every step 1 to 7 passed, including 6k and 6t; 07:04 to 08:59 SGT). Evidence: `e2e-20261117T230410Z-38212` (in the lab's evidence folder on the build Mac).

**Goal 42 is done: the console gives a person what they needed from the old page, in five steps. Drop three files, record them as one notice, ask to fix, and read the reply with its 72-hour clock.**

![One drop of three files: read, recorded as one notice, then asked to fix](flow.gif)

**A person can now** (each line says where it is proven; the pictures show only what the Sample console shows)
- drop several files (or a mail folder) as one notice, record it once, and ask to fix every group of all of them in one go. *Proven: Sample console, `/notice`, as Ben Tan (the pictures); in a real lab run: run 10 (step 4x, an Excel file and three files at once), also runs 2 to 4 and 9.*
- tick the fixes to ask for. *Proven: Sample console, `/notice`, the ticks in the same drawer; in a real lab run: run 10 (step 6r, the ticked fixes and the readback of #453), also run 9.*
- pick 1 to 10 servers for a promotion, and see whether the maintenance window is open (with the reason asked for a restart outside it). *Proven: in a real lab run: run 10 (step 6f: six servers, batch size 4, a gawk fix in 3 batches, and a kernel fix refused by the closed window, then started with a manager's reason; the lab used 6 servers, not 1 to 10), also runs 7 and 9; the restart step 4r passed in run 10 too. Not shown in Sample.*
- read a reply page for the sender of a notice: its status, one block per row, and the 72-hour reply clock and 7-day fix clock of a critical notice. *Proven: in a real lab run: run 10 (step 4c, `critical.spec.ts`: the reply page says status "Open" and both clocks run), also run 4. Not shown in Sample.*
- open the proof of a fix in rows (what was checked, per server and per finding), save it as a PDF, and press Roll back after a fix that stopped. *Proven: in a real lab run: run 10 (step 4c: the proof's rows; the "Print or save as PDF" button asks the browser to print once, and no PDF file is saved or read; step 4a: the stopped fix and its roll-back), also runs 3 and 4. Not shown in Sample.*
- see their own e-mail, how they signed in and their own actions, and nothing of other people. *Proven: the three test people sign in with the lab's own sign-in and see their own role: run 10 (step 2c). The profile (own e-mail, how they signed in, own actions, nothing of another person): in Sample (`profile.spec.ts`). The lab sign-in check (step 2d, `DF_E2E_SIGNIN=1`) also checks it, but it was not part of run 10.*

**Blast radius**
- **Touched:** the console pages Notice, Reply, Audit, Fleet, Approvals and the new Profile; the notice drawer (several files, ticks); the bridge got no new rule.
- **Not touched:** the bridge's rules (still the only writer of the log and the only door to AWS), the fixed commands, the console's own rule of no AWS calls. Nothing of anyone else was deleted.
- **Risk and proof:** run 10 (table below): one full run from the start on main `364e250` with `DF_E2E_SOURCE=alas`, torn down to nothing (stack NONE, monthly images 0, their snapshots 0; the teardown readback is in the evidence folder `e2e-20261117T230410Z-38212`). Still to do before the tag: `./ci.sh` green on the tag commit.

**The lab runs of #418** (real AWS lab, each on fresh lab servers; run 8 started at step 6r (`DF_E2E_FROM=rules`); no stop was a safety fault; each teardown was read back as "stack NONE and no running resources"; run 10 is the first green full run). Runs 1 and 2 (the Excel intake and the stopped-fix wording) were fixed by #430 and #432.

| Run | Head | Furthest step | Result | Cause | Fix |
|---|---|---|---|---|---|
| 3 | `9f13690` | 4c (critical path) | stopped | the reply page read the log once, before its 5-second sync | #433 |
| 4 | `afecb5e` | 6f (fleet plan) | stopped | the example plan stayed on batch size 2 after the setting said 4 | #437 |
| 5 | `fda7599` | 5p | aborted | not the product: a stray `pkill` on this Mac killed the run's console server | process rule: stop by exact process id |
| 6 | `fda7599` | 3 (servers online) | stopped | cause not found (server a never reached SSM in 30 min; the console stops after kernel boot) | #451: a server not online after 10 minutes stops the run with a clear line (mitigation; no retry) |
| 7 | `fda7599` | 6r (rules) | stopped | the test counted fixes where the page counts findings; 6f and 6m passed | #452 |
| 8 | `b90cad7` | 6r readback | stopped | the readback still said monitoring must stay off after the person ticked it; run from step 6r on | #453 |
| 9 | `951dcc8` | 6k (container images); steps 1 to 6s passed, 6r included | stopped | launched without the Amazon advisory feed, so 6k had one source: "48 of 48 libraries not proven (only one source names a fixed version)" | launch with `DF_E2E_SOURCE=alas`; script fix in the next PR |
| 10 | `364e250` | 7 (all steps 1 to 7, 6k and 6t included) | **passed** (exit 0) | 07:04 to 08:59 SGT, `DF_E2E_SOURCE=alas`; evidence `e2e-20261117T230410Z-38212`; torn down to stack NONE | |

**Visual** (the real console in Sample mode, sample data only; page `/notice`, signed in as the sample person Ben Tan, main fda7599. The GIF has four stills: files chosen, read, recorded, asked)

| Light | Dark |
|---|---|
| ![Notice page: three files read and recorded, light](notice-light.png) | ![Notice page: three files read and recorded, dark](notice-dark.png) |

**Links:** [Issue #356](https://github.com/amitkarpe/defense-factory/issues/356) · PRs #364 to #437 · [Plan](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/G42.md) · [ADR 0010](https://github.com/amitkarpe/defense-factory/blob/main/docs/adr/0010-restart-outside-window-reason.md)

**Not in this release:** rows 44, 46, 48, 52, 53 and 54 of the old page's gap list are not done on purpose, and row 62 (a fix that starts with no Approve) is not now. Each has its reason in [`docs/FUTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/FUTURE.md).

---
