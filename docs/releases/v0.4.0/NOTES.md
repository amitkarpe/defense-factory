# v0.4.0: one advisory in, one real lab server fixed and checked (Goal B)

**Prepared 18 Nov 2026. Not tagged. Not published.** The row in [`docs/releases/INDEX.md`](../INDEX.md) is added in a later commit, after the tag, as `docs/RELEASES.md` says ("Before a tag", step 3).

**Open gate: no tag before Amit says his own 5-click try passed ([#469](https://github.com/amitkarpe/defense-factory/issues/469)).** The page for it is [`docs/foundation/B-try.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/B-try.md); its status there is "not yet proven by a person".

**Goal B ([#443](https://github.com/amitkarpe/defense-factory/issues/443)) adds: a person drops an advisory, reads the plan the AI prepared (it wrote nothing), approves once, and one real server in the personal lab is fixed and checked.**

![The read only: the example loaded, read with its plan, recorded (not the whole flow)](flow.gif)

**A person can now** (each with where it is proven; a line that is not posted yet is a TODO with its issue, not a result)
- Drop an advisory and read the plan the AI prepared: what a fix would run, on which servers, and the check that reads each one back. The page says nothing has been written. *Sample `/notice` (the pictures; wording [#470](https://github.com/amitkarpe/defense-factory/pull/470) from [#468](https://github.com/amitkarpe/defense-factory/issues/468)). In the lab: TODO, the green full run on [#418](https://github.com/amitkarpe/defense-factory/issues/418) and [#449](https://github.com/amitkarpe/defense-factory/issues/449).*
- Approve once and have one real lab server fixed and checked (a critical fix needs a second, different manager), then read its Audit line: who asked, who approved, what ran, what was read back. *Lab run steps 4 and 4a. TODO: the same green full run.*
- Roll back a fix that stopped, after a fault is planted on one server. *Lab run step 4a. TODO: the same run.*
- Run a batch of three fixes that stops on the first failure, leaves the servers after it alone and puts the stopped server back to its snapshot. *Lab run step 6b (`loop.spec.ts`); run 10 passed it. TODO: the same run.*
- Try all of this by hand on the lab console with three test people, from one script. *[#473](https://github.com/amitkarpe/defense-factory/issues/473) (`lab/hand-trial.sh`, PR #476): the trial itself is the 5-click try that the gate above waits for.*

**Blast radius**
- **Touched:** the Notice page (the read says what a fix would run and that nothing has been written); the lab checks (the AI-path counter, the critical spec, the teardown readback by state, the intake spec); `docs/foundation/B-try.md`; the hand trial script (#473, PR #476); the lab 2 code (#475, PR #478: nightly down, a reaper bound to lab 2's account by hash, one AI mode per account); and **one new IAM policy**: a conditional inline deny, `deny-bedrock-and-agentcore`, in `bridge-role.yaml` that exists only on a role made with `DenyAi=yes` (the AI-off lab 2) and only narrows it.
- **Not touched:** the console makes 0 AWS calls; the bridge stays the only writer of the log and the only door to AWS; the AI reader only reads (its write is refused with 401: run 11 step 4p, 0 changing calls before and after); no new IAM role or resource; the lab account only; the default AI provider stays `agentcore`.
- **Risk and proof:** TODO, one line from the green full run on #418 and #449 and from `./ci.sh` on the tag commit. Posted so far: run 10 (18 Nov 2026, 07:04 to 08:59 SGT) exit 0, before the changes in this release; run 11 passed step 4p and stopped at 4x on a stale spec that [#481](https://github.com/amitkarpe/defense-factory/pull/481) fixed.

**Visual** (the real console in Sample mode, sample data only; `/notice`, signed in as the sample person Ben Tan, taken on main `57945a2`. **TODO: retake the stills and the GIF on the tag commit before the tag**, as `docs/RELEASES.md` "Before a tag" asks. **The GIF shows the read only** (three stills: the example loaded, the read with its plan, recorded). It does not show the approval, the real-server fix or the check. **TODO: the GIF of the whole flow, recorded on the tag commit with ffmpeg from the real console in the lab.** This GIF is not the headline flow)

| Light | Dark |
|---|---|
| ![Notice page: the read and the plan, light](plan-light.png) | ![Notice page: the read and the plan, dark](plan-dark.png) |

**Links:** [Goal B #443](https://github.com/amitkarpe/defense-factory/issues/443) · proof: [#449](https://github.com/amitkarpe/defense-factory/issues/449) and [#418](https://github.com/amitkarpe/defense-factory/issues/418) (the run), PRs [#463](https://github.com/amitkarpe/defense-factory/pull/463), [#466](https://github.com/amitkarpe/defense-factory/pull/466), [#470](https://github.com/amitkarpe/defense-factory/pull/470), [#471](https://github.com/amitkarpe/defense-factory/pull/471), [#472](https://github.com/amitkarpe/defense-factory/pull/472), [#476](https://github.com/amitkarpe/defense-factory/pull/476), [#478](https://github.com/amitkarpe/defense-factory/pull/478), [#481](https://github.com/amitkarpe/defense-factory/pull/481) · the try: [#469](https://github.com/amitkarpe/defense-factory/issues/469) · the hand trial: [#473](https://github.com/amitkarpe/defense-factory/issues/473) · lab 2: [#475](https://github.com/amitkarpe/defense-factory/issues/475)

**Not in this release:** the direct AI provider ([#474](https://github.com/amitkarpe/defense-factory/issues/474), PR #482, not merged when these notes were written; if it merges before the tag, it is added here first). Goal F ([#467](https://github.com/amitkarpe/defense-factory/issues/467)). Anything that needs a real person's sign-in on the lab console beyond the five clicks in #469.

---
