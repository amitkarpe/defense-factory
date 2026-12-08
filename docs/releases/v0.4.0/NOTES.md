# v0.4.0: one advisory in, one real lab server fixed and checked (Goal B)

**Goal B ([#443](https://github.com/amitkarpe/defense-factory/issues/443)): a person drops an advisory, reads the plan the AI prepared (it wrote nothing), approves once, and real servers in the personal lab are fixed and checked. A fix that stops can be rolled back.**

Tagged 19 Nov 2026 on Amit's word, "Yes, tag v0.4.0" (manager chat, 08:36 SGT), after he reviewed the 12 pictures of two hands-free lab runs ([#469](https://github.com/amitkarpe/defense-factory/issues/469)).

![The whole flow in the lab, 12 steps: sign in, read a notice, ask, approve, the run stops, roll back, a clean run, the proof](flow-lab.gif)

*9 Dec 2026: a test name in four pictures on this page was replaced with the made-up name Maya after capture. Nothing else in the pictures was changed.*

**A person can now** (each proven in the personal lab on main `73797ce`, the code of this tag)
- Drop an advisory and read the plan the AI prepared: what a fix would run, on which servers, and the check that reads each one back. The page says nothing has been written. *try-proof runs 3 and 4, step 02.*
- Ask, have a different manager approve once (a critical fix needs a second manager), and have real lab servers fixed and checked. The Audit line says who asked, who approved, what ran and what was read back: "2 of 2 servers fixed and checked". *Steps 09 to 11.*
- See a fix stop on a planted fault ("Stopped. 0 of 2"; the next server is not touched) and roll it back ("Rolled back and checked on 1 server"). A fix that finished offers no Roll back. *Steps 03 to 07 and 12.*
- Run the whole try with no hands: `lab/try-proof.sh --lab <name> --run` makes the lab, runs both parts in Chrome with six test people, deletes the lab, reads it back, and leaves one picture per step plus `STEPS.txt` ([#486](https://github.com/amitkarpe/defense-factory/pull/486)). By hand: `lab/hand-trial.sh` and [`docs/foundation/B-try.md`](../../foundation/B-try.md) ([#473](https://github.com/amitkarpe/defense-factory/issues/473)).

**Blast radius**
- **Touched:** the Notice page (the read says what a fix would run and that nothing has been written); the bridge (a before-fix snapshot is deleted only after AWS completes it, [#488](https://github.com/amitkarpe/defense-factory/pull/488); an optional direct AI provider, [#482](https://github.com/amitkarpe/defense-factory/pull/482)); the lab checks and scripts (AI-path counter, critical spec, teardown readback by state, `hand-trial.sh`, `try-proof.sh`); lab 2 code ([#478](https://github.com/amitkarpe/defense-factory/pull/478)); and **one new IAM policy**: a conditional inline deny, `deny-bedrock-and-agentcore`, in `bridge-role.yaml`, only on a role made with `DenyAi=yes` (the AI-off lab 2), which only narrows it.
- **Not touched:** the console makes 0 AWS calls; the bridge stays the only writer of the log and the only door to AWS; no new IAM role; the lab account only; the default AI provider stays `agentcore` (the direct provider runs only when `DF_AI_PROVIDER` is set).
- **Risk and proof:**
  - **The AI path writes nothing:** the full lab run on `73797ce` (19 Nov, 03:44 to 05:46 SGT, `E2E_EXIT=0`). Step 4p: 0 changing AWS calls before and after. Step 6t (CloudTrail): 0 counted calls, and its control sees the lab's real fix ([#449](https://github.com/amitkarpe/defense-factory/issues/449#issuecomment-6992575971)).
  - **The try:** two PASS runs of `try-proof.sh` on `73797ce`, 12 of 12 steps each, teardown 0 servers and 0 disks ([run 3](https://github.com/amitkarpe/defense-factory/issues/469#issuecomment-6989269451), [run 4](https://github.com/amitkarpe/defense-factory/issues/469#issuecomment-6989581700)).
  - **Not proven:** the direct provider in the lab (step 4p per provider was not run: no key in the builder's environment); a real person's sign-in (every approval says "Test approval by agent").

**Visual.** The release stills: the real console in MOCK (sample data only), the notice read with its plan, taken on this tag's commit with the shot kit (`DF_CONSOLE_SHOTS`).

| Light | Dark |
|---|---|
| ![Notice: the read and the plan, light](plan-light.png) | ![Notice: the read and the plan, dark](plan-dark.png) |

The same flow in the lab: the real console, LIVE, test people Amit and Maya; try-proof run 4 on `73797ce` (the same code; this close-out changes docs only).

| Read a notice | Stopped on the fault |
|---|---|
| ![Read a notice: 2 servers need a fix, nothing written](lab-notice-read.png) | ![Audit: Stopped. 0 of 2 servers fixed](lab-stopped.png) |
| **Rolled back** | **Fixed and checked** |
| ![Audit: the roll-back line](lab-rolled-back.png) | ![Audit: 2 of 2 servers fixed and checked](lab-fixed.png) |

**Links:** [Goal B #443](https://github.com/amitkarpe/defense-factory/issues/443) · proof: [#449](https://github.com/amitkarpe/defense-factory/issues/449), [#469](https://github.com/amitkarpe/defense-factory/issues/469), [#418](https://github.com/amitkarpe/defense-factory/issues/418) · the hand trial: [#473](https://github.com/amitkarpe/defense-factory/issues/473) · lab 2: [#475](https://github.com/amitkarpe/defense-factory/issues/475) · direct provider: [#474](https://github.com/amitkarpe/defense-factory/issues/474)

**Not in this release:** Goal F ([#467](https://github.com/amitkarpe/defense-factory/issues/467)); a real person's sign-in on the lab console; the release film (added to this page later; a film never blocks a tag).

---
