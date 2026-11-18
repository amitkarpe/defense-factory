# v0.3.0: the console does what a person needs (Goal 42)

Released 18 Nov 2026 at `0eb5221`. The real-lab run of [#418](https://github.com/amitkarpe/defense-factory/issues/418) is **green: run 10**, a full run on main `364e250` (every step 1 to 7, 07:04 to 08:59 SGT; evidence `e2e-20261117T230410Z-38212` on the build Mac).

**Goal 42 is done: a person can drop files, record one notice, ask to fix, and read the reply, the proof and their profile on the console (the pictures show the first part).**

![One drop of three files: read, recorded as one notice, then asked to fix](flow.gif)

**A person can now** (where each is proven)
- drop several files as one notice, record it once, tick the fixes and ask for them in one go. *Sample `/notice` (the pictures); run 10 steps 4x (three files at once) and 6m (one drop of five files, then the jq fix on both servers, read back from AWS).* A mail saved in the mail folder is read too. *Run 10 step 6m (the mail is read and moved to the folder "read"; it is not recorded on its own).*
- pick servers for a promotion and see whether the maintenance window is open, with a reason asked for a restart outside it. *Run 10 step 6f (six servers, batch size 4, a kernel fix refused by the closed window, then started with a reason).*
- read a reply page for a notice's sender: its status, one block per row, and the 72-hour and 7-day clocks of a critical notice. *Run 10 step 4c (`critical.spec.ts`). Not in Sample.*
- open the proof of a fix in rows, print it, and roll back a fix that stopped. *Run 10 steps 4c and 4a (the Print button asks the browser to print; no PDF file is checked). Not in Sample.*
- see their own e-mail, how they signed in and their own actions, and nothing of other people. *Sample (`profile.spec.ts`); run 10 step 2c proves only the lab sign-in and roles (step 2d did not run).*

**Blast radius**
- **Touched:** the console pages Notice, Reply, Audit, Fleet, Approvals and the new Profile; the notice drawer (several files, ticks); the bridge got one new refusal (#402: an imported proof cannot roll back) and a fix to the advisory cache (#421).
- **Not touched:** the bridge as the only writer of the log and the only door to AWS; the fixed commands; no AWS calls from the console. Nothing of anyone else was deleted.
- **Risk and proof:** run 10, torn down to stack NONE (monthly images 0, snapshots 0). Runs 3 to 9 stopped before it; no stop was a safety fault, and each cause and fix is on [#418](https://github.com/amitkarpe/defense-factory/issues/418). `./ci.sh` green on the tag commit `0eb5221` (18 Nov 2026, 11:03 SGT).

**Visual** (the real console in Sample mode, sample data only; `/notice`, signed in as the sample person Ben Tan. Taken on main `364e250`; the tag commit differs from it in `docs/` and `GOALS.md` only. The GIF has four stills: files chosen, read, recorded, asked)

| Light | Dark |
|---|---|
| ![Notice page: three files read and recorded, light](notice-light.png) | ![Notice page: three files read and recorded, dark](notice-dark.png) |

**Links:** [Issue #356](https://github.com/amitkarpe/defense-factory/issues/356) · PRs #364 to #437, and #451 to #453 · [Plan](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/G42.md) · [ADR 0010](https://github.com/amitkarpe/defense-factory/blob/main/docs/adr/0010-restart-outside-window-reason.md)

**Not in this release:** rows 44, 46, 48, 52, 53 and 54 of the old page's gap list (not done on purpose) and row 62 (a fix that starts with no Approve; not now). Parts of kept rows also stay open, each under "Still open" on its row in [`docs/FUTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/FUTURE.md): for example the old Audit page's link to the reply page, the waiting panel's "why", and the running rows while a job works.

---
