# v0.3.0: the console does what the old page did (Goal 42)

Draft for the gatekeeper. Title for the release: **v0.3.0: the console does what a person needs (Goal 42)**.
The "Risk and proof" line is filled in only after the real-lab run ([#418](https://github.com/amitkarpe/defense-factory/issues/418)) is green. Until then it says TBD.

**Goal 42 is done: the console gives a person what they needed from the old page, in five steps. Drop three files, record them as one notice, ask to fix, and read the reply with its 72-hour clock.**

![One drop of three files: read, recorded as one notice, then asked to fix](flow.gif)

**A person can now** (each line says where it is proven; the pictures show only what the Sample console shows)
- drop several files (or a mail folder) as one notice, record it once, and ask to fix every group of all of them in one go. *Proven: Sample console, `/notice`, as Ben Tan (the pictures); lab run, #418 run 5.*
- tick the fixes to ask for. *Proven: Sample console, `/notice`, the ticks in the same drawer; lab run, #418 run 5.*
- pick 1 to 10 servers for a promotion, and see whether the maintenance window is open (with the reason asked for a restart outside it). *Proven: lab run, #418 run 5. Not shown in Sample.*
- read a reply page for the sender of a notice: its status, one block per row, and the 72-hour reply clock and 7-day fix clock of a critical notice. *Proven: lab run, #418 run 5. Not shown in Sample.*
- open the proof of a fix in rows (what was checked, per server and per finding), save it as a PDF, and press Roll back after a fix that stopped. *Proven: lab run, #418 run 5. Not shown in Sample.*
- see their own e-mail, how they signed in and their own actions, and nothing of other people. *Proven: lab run, #418 run 5 (sign-in with the lab's own account).*

**Blast radius**
- **Touched:** the console pages Notice, Reply, Audit, Fleet, Approvals and the new Profile; the notice drawer (several files, ticks); the bridge got no new rule.
- **Not touched:** the bridge's rules (still the only writer of the log and the only door to AWS), the fixed commands, the console's own rule of no AWS calls. Nothing of anyone else was deleted.
- **Risk and proof:** TBD until the real-lab run: one full run from the start, torn down to nothing (zero resources of the lab, read back in ap-southeast-1 only), then `./ci.sh` green on the tag commit.

**Visual** (the real console in Sample mode, sample data only; page `/notice`, signed in as the sample person Ben Tan, main fda7599. The GIF has four stills: files chosen, read, recorded, asked)

| Light | Dark |
|---|---|
| ![Notice page: three files read and recorded, light](notice-light.png) | ![Notice page: three files read and recorded, dark](notice-dark.png) |

**Links:** [Issue #356](https://github.com/amitkarpe/defense-factory/issues/356) · PRs #364 to #437 · [Plan](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/G42.md) · [ADR 0010](https://github.com/amitkarpe/defense-factory/blob/main/docs/adr/0010-restart-outside-window-reason.md)

**Not in this release:** rows 44, 46, 48, 52, 53 and 54 of the old page's gap list are not done on purpose, and row 62 (a fix that starts with no Approve) is not now. Each has its reason in [`docs/FUTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/FUTURE.md).

---
