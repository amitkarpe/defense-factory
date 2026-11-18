# v0.4.0: one advisory in, one real lab server fixed and checked (Goal B)

**Prepared 18 Nov 2026. Not tagged. Not published.** The tag commit is left empty in the [index](../INDEX.md) until the open gate below is closed.

**Open gate: no tag before Amit says his own 5-click try passed ([#469](https://github.com/amitkarpe/defense-factory/issues/469)).** The page for it is [`docs/foundation/B-try.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/B-try.md); its status there is "not yet proven by a person".

**Goal B ([#443](https://github.com/amitkarpe/defense-factory/issues/443)) adds: a person drops an advisory, reads the plan the AI prepared (it wrote nothing), approves once, and one real server in the personal lab is fixed and checked.**

![The notice is dropped, read with its plan, and recorded](flow.gif)

**A person can now** (where each is proven; a result line that is not posted yet is a TODO with its issue, not a result)
- drop an advisory file and read the plan the AI reader prepared: what a fix would run, on which servers, then read back with which check. The reader only reads, and the page says that nothing has been written. *Sample `/notice` (the pictures); the wording is [#470](https://github.com/amitkarpe/defense-factory/pull/470) (from [#468](https://github.com/amitkarpe/defense-factory/issues/468)). In the lab: TODO, the validator's full run on [#418](https://github.com/amitkarpe/defense-factory/issues/418) and [#449](https://github.com/amitkarpe/defense-factory/issues/449).*
- approve once and have one real lab server fixed, then see the fix checked. A critical fix needs a second, different manager. *Lab run steps 4 and 4a. Last full green run: run 10 (18 Nov 2026, 07:04 to 08:59 SGT, exit 0, before the changes below). TODO: the green full run that closes #418 and #449.*
- read the Audit line of that fix: who asked, who approved, what ran, what was read back. *Lab run, same steps. TODO: the same run.*
- roll back a fix that stopped. *Lab run step 4a (a fault is planted on one server; the fix stops there, then the roll-back is asked and approved).*
- run a batch of three fixes that stops on the first failure and leaves the rest alone. *Lab run step 6b (`loop.spec.ts`: a bind fix in three batches on four servers; when a server is not healthy after its fix the run stops, the servers after it are not touched, and the stopped server goes back to its snapshot). Run 10 passed it; TODO: the green full run on #418 and #449.*
- try all this by hand with three test people on the lab console. *[#473](https://github.com/amitkarpe/defense-factory/issues/473): `lab/hand-trial.sh`, in review as [PR #476](https://github.com/amitkarpe/defense-factory/pull/476). Not merged when these notes were written.*

**Blast radius**
- **Touched:** the Notice page (the read now says what a fix would run and that nothing has been written); the lab e2e checks (the AI-path counter reads a Systems Manager send by its document name; the critical spec follows the rule that the first approver is refused by the console; the teardown readback counts servers and disks by state; the intake spec counts each fix in the Fix field only); `docs/foundation/B-try.md`; the lab 2 code ([#475](https://github.com/amitkarpe/defense-factory/issues/475), PR #478: the nightly down job, the reaper bound to lab 2's account by hash, and one AI mode for the account); the hand trial script ([#473](https://github.com/amitkarpe/defense-factory/issues/473)).
- **Not touched:** the console makes **0 AWS calls**; the bridge stays the only writer of the log and the only door to AWS; the AI reader only reads (its write attempt is refused, proven in the lab run: [#449](https://github.com/amitkarpe/defense-factory/issues/449) step 4p, run 11, 0 changing calls before and after, write refused with 401); **no new IAM**; the lab account only (never an office, company or production account); the default AI provider stays `agentcore`; nothing of anyone else was changed or deleted.
- **Risk and proof:** a real fix writes to the personal lab, and only after an Approve Once. A full run ends with the lab torn down, read back by state. TODO: the final run's teardown line and the `./ci.sh` result on the tag commit, to be filled in when the tag is made. No result is claimed here that is not posted on [#418](https://github.com/amitkarpe/defense-factory/issues/418) or [#449](https://github.com/amitkarpe/defense-factory/issues/449).

**Visual** (the real console in Sample mode, sample data only; `/notice`, signed in as the sample person Ben Tan, taken on main `57945a2`. The GIF has three stills: the example loaded, the read with its plan, recorded)

| Light | Dark |
|---|---|
| ![Notice page: the read and the plan, light](plan-light.png) | ![Notice page: the read and the plan, dark](plan-dark.png) |

**Links:** [Goal B #443](https://github.com/amitkarpe/defense-factory/issues/443) · proof: [#449](https://github.com/amitkarpe/defense-factory/issues/449) and [#418](https://github.com/amitkarpe/defense-factory/issues/418) (the run), PRs [#463](https://github.com/amitkarpe/defense-factory/pull/463), [#466](https://github.com/amitkarpe/defense-factory/pull/466), [#470](https://github.com/amitkarpe/defense-factory/pull/470), [#471](https://github.com/amitkarpe/defense-factory/pull/471), [#472](https://github.com/amitkarpe/defense-factory/pull/472) · the try: [#469](https://github.com/amitkarpe/defense-factory/issues/469) · the hand trial: [#473](https://github.com/amitkarpe/defense-factory/issues/473) · lab 2: [#475](https://github.com/amitkarpe/defense-factory/issues/475)

**Not in this release:** the direct AI provider ([#474](https://github.com/amitkarpe/defense-factory/issues/474), PR #482, not merged when these notes were written). Goal F ([#467](https://github.com/amitkarpe/defense-factory/issues/467)). Anything that needs a real person's sign-in on the lab console beyond the five clicks in #469.

---
