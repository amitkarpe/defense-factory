# Releases

## Release rule

1. **One release for each finished goal**, not for each pull request.
2. The **architect** writes the notes (about 10 lines: what a person can now do, with links to the Issue and PRs, and one or two screenshots).
3. The **gatekeeper** tags and publishes, **after the goal's close-out PR merges**. Tag the close-out commit.
4. Version `v0.N.0`: N counts finished goals that changed the product. A fix of a release is `v0.N.1`.
5. Notes carry no account numbers, resource identifiers or secrets. Use names.

## v0.1.0: Goal 40, the console (14 Nov 2026)

Tag target: `bf68d316993304983ad2776e14a6ddee79e10307` (the close-out merge, PR #275, 14 Nov 2026, 16:19 SGT).
Title: **v0.1.0: the new console (Goal 40)**. Notes to paste:

> **Goal 40 is done: the one console replaces the old page's jobs.** Five milestones, all merged and proven; the console made **0 AWS calls** in the live look.
>
> **A person can now**
> - sign in with a passkey, and see only what their role allows;
> - read the audit log with filters, saved views, a hash chain and an export;
> - see the fleet, people, estate (with CSV compare) and the Operations pages: Patching, Images, Rules, Costs, Containers, Functions;
> - paste a vendor notice and have the AI reader (Bedrock AgentCore) say what it means;
> - run a fix through the bridge's fixed commands, with a second look: the asker never decides.
>
> ![Console, light](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/screenshots/m1-s5/use-light.png?raw=true)
> ![Console, dark](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/screenshots/m1-s5/use-dark.png?raw=true)
>
> **Links:** [Issue #214](https://github.com/amitkarpe/defense-factory/issues/214) · M1 [#224](https://github.com/amitkarpe/defense-factory/pull/224)–[#233](https://github.com/amitkarpe/defense-factory/pull/233) · M2 [#236](https://github.com/amitkarpe/defense-factory/pull/236)–[#244](https://github.com/amitkarpe/defense-factory/pull/244) · M3 [#246](https://github.com/amitkarpe/defense-factory/pull/246)–[#252](https://github.com/amitkarpe/defense-factory/pull/252) · M4 [#256](https://github.com/amitkarpe/defense-factory/pull/256)–[#262](https://github.com/amitkarpe/defense-factory/pull/262) · M5 [#264](https://github.com/amitkarpe/defense-factory/pull/264)–[#275](https://github.com/amitkarpe/defense-factory/pull/275).
> **Why it is built this way:** [`ARCHITECTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/ARCHITECTURE.md) and [`docs/adr/`](https://github.com/amitkarpe/defense-factory/tree/main/docs/adr).
> **Not in this release:** the old page still exists as a test harness until Goal 41 ([#271](https://github.com/amitkarpe/defense-factory/issues/271)) ends.

Command for the gatekeeper (after this PR merges):

```bash
gh release create v0.1.0 --target bf68d316993304983ad2776e14a6ddee79e10307 --title "v0.1.0: the new console (Goal 40)" --notes-file <the notes above, without the "> " marks>
```
