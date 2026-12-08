# Releases

## Release rule

1. **One release for a finished goal that a person can see**, not for each pull request, and not for a goal with no visible change.
2. The **architect** writes the notes in the fixed shape below. A person reads the page, not the Issues or PRs. **One screen. High level, not every line.**
3. The **manager** (the DF manager session) makes one tag and GitHub Release (tag, title, "Latest" badge), **after the goal's close-out PR merges**, and **only when that goal has a visible change**. Tag the candidate named under "Before a tag". The gatekeeper does not tag. The repository is **public** since 2 Dec 2026, so a tag, a release and every file on it are public at once: **ask Amit before a tag**, and never put an account number, resource identifier, host name, home path or a person's name (other than the owner's) in a release, its pictures or its films.
4. **Two layers on the release page.** The top is the one-screen shape below. Under a `---` line comes **What's changed**: the auto-generated PR list and the "Full Changelog" compare link to the previous tag (`--generate-notes`).
5. Version `v0.N.0`: N counts finished goals that changed the product. A **patch** `v0.N.1` only when a fix that matters to a user lands between goals (a bug that changes what a person sees, or the safety proof). Never one for each PR. Same shape, three lines.
6. No pre-release or alpha tags, and no binaries (we ship none). Screenshots are linked from `docs/releases/<version>/`, are release assets (the files in that folder), and are shown in the notes. When the headline is a flow, a GIF of that flow is required and is a release asset too. The shot kit writes a PNG still and does not write a GIF. Record the flow with ffmpeg (free; no licence and no paid plan) and save the GIF beside the stills. GitHub always adds "Source code (zip)" and "(tar.gz)"; they cannot be removed; ignore them. The newest release is "Latest" (`gh` does this by default).
7. Notes carry no account numbers, resource identifiers or secrets. Use names.

## The release protocol (Amit, 19 Nov 2026)

Amit's words: **"five milestones, prove in the lab, show me the picture, and then you go ahead and release it."** This is the standard for every release (Goal B and Goal F ran it):

1. **Five milestones.** The goal is cut into exactly five milestones, each a small PR set that the normal loop merges (Ready at a full sha, Mac `./ci.sh` green at the same head, Codex clean; the DF manager merges every PR: with `gate.sh merge`, or by hand after an independent review where `POLICY.md` says STOP, a POLICY.md change included).
2. **Prove in the lab.** The goal's visible behaviour is run once in a personal lab, with no hands where it can be (`lab/try-proof.sh` for Goal B), and the lab is deleted and read back after it.
3. **Show Amit the picture.** One picture per step, in `~/Downloads/defense-factory/<goal>/<run>/` (`lab/try-proof.sh` writes `try-proof/<run>/`) (never the Desktop, and nothing else of his is touched). Amit may look at them; the manager does not wait for him.
4. **Then release.** Amit's rule: "show me the picture, and then you go ahead and release it." He gave it while the repository was private. The repository is public since 2 Dec 2026, so a tag and a GitHub Release are public output: show him the pictures and **wait for his yes** before the manager tags and publishes (rules 3 and 4 above).

Files for Amit go to `~/Downloads/<repo-name>/`; work files go to a worktree or `~/.AGENTS-temp/<repo>/`.

## The shape (Amit, 14 Nov 2026)

| Part | What goes in |
|---|---|
| **Headline** | One line: what the goal finished |
| **A person can now** | At most 5 bullets. Each starts with a user-visible verb (Added, Fixed, Changed, or what the person does) and says what the person sees, not the file changed |
| **Blast radius** | 3 lines: parts **touched**; parts **NOT touched**; **risk and proof**: one line naming what was run and its result, taken from the actual run, not memory (for example "`./ci.sh` green; console browser tests 87/87; live look: 0 AWS calls"). If only `./ci.sh` ran, say only that |
| **Visual** | Screenshots, light and dark (before and after when a screen changed). When the headline is a flow, a short GIF of that flow is required. The shot kit writes PNG stills only; record the GIF with ffmpeg (free). A small diagram when a backend or architecture piece is new. Images live in `docs/releases/<version>/` |
| **Links** | The Issue and the PRs, one line |
| **Not in this release** | What a reader might expect and does not get |

Template (copy into the release page and the GitHub release):

```markdown
**<Goal N is done: one line>**

**A person can now**
- ...

**Blast radius**
- Touched: ...
- Not touched: ...
- Risk and proof: <what was run: result>

![before / after or light / dark](docs/releases/<version>/<name>.png)   <!-- a GIF when the headline is a flow, recorded with ffmpeg when the shot kit writes only stills; a mermaid diagram for a backend piece -->

**Links:** Issue #N · PRs #a to #b
**Not in this release:** ...
```

## v0.1.0: Goal 40, the console (14 Nov 2026)

Tag target: `bf68d316993304983ad2776e14a6ddee79e10307` (the close-out merge, PR #275, 14 Nov 2026, 16:19 SGT).
Title: **v0.1.0: the new console (Goal 40)**. Notes to paste (the images are in `docs/releases/v0.1.0/`):

> **Goal 40 is done: one console now does the jobs of the old page.**
>
> **A person can now**
> - sign in with a passkey and see only what their role allows;
> - read the audit log with filters, saved views, a hash chain and an export;
> - see the fleet, people, estate (with CSV compare) and the Operations pages (Patching, Images, Rules, Costs, Containers, Functions);
> - paste a vendor notice and have the AI reader say what it means;
> - run a fix through the bridge's fixed commands, with a second look: the asker never decides.
>
> **Blast radius**
> - **Touched:** a new `console/` (page and server, own SQLite file); small seams in `bridge/` for sign-in and fixed commands.
> - **Not touched:** the lab's log writer (still only the bridge), AWS resources, the old page (still a test harness).
> - **Risk and proof:** `./ci.sh` green; live look: the console makes **0 AWS calls**. The live look posted 28 routes, a fake `aws` refused every call, and the lab's files were unchanged.
>
> ![Console, light](https://github.com/amitkarpe/defense-factory/blob/main/docs/releases/v0.1.0/console-light.png?raw=true)
> ![Console, dark](https://github.com/amitkarpe/defense-factory/blob/main/docs/releases/v0.1.0/console-dark.png?raw=true)
>
> Architecture: [`ARCHITECTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/ARCHITECTURE.md) · Why: [`docs/adr/`](https://github.com/amitkarpe/defense-factory/tree/main/docs/adr)
>
> **Links:** [Issue #214](https://github.com/amitkarpe/defense-factory/issues/214) · PRs #224 to #275 (M1 #224–#233, M2 #236–#244, M3 #246–#252, M4 #256–#262, M5 #264–#275)
> **Not in this release:** the old page still exists as a test harness until Goal 41 ([#271](https://github.com/amitkarpe/defense-factory/issues/271)) ends.

The first release has no previous tag, so its body keeps the one-screen top only: no `---` layer and no `--generate-notes`.

Command for this release (the manager runs it; rule 3):

```bash
gh release create v0.1.0 --target bf68d316993304983ad2776e14a6ddee79e10307 --title "v0.1.0: the new console (Goal 40)" --notes-file <the notes above, without the "> " marks>
```

Later releases add the second layer: put the one-screen top in a file, end it with a line `---`, and run

```bash
gh release create v0.N.0 --target <close-out merge> --title "v0.N.0: <headline>" --notes-file <top.md> --generate-notes --notes-start-tag <previous tag>
```

(`--generate-notes` appends "What's changed" and the "Full Changelog" link to the notes file.)

## v0.2.0: Goal 41, the old page is gone (16 Nov 2026)

Tag target: the close-out merge of Goal 41 (the PR that adds these notes; the manager tags that commit, rule 3).
Title: **v0.2.0: one page, the console (Goal 41)**. Top of the notes (a file that ends with a `---` line):

> **Goal 41 is done: the whole lab loop and pilot mode run on the console, and the old page `app/` is deleted.**
>
> **A person can now**
> - run `npm run pilot` in `console/` and read the four pilot answers on their own inventory in the console (no bridge, no AWS call);
> - run `lab/e2e.sh` and have it test the console only: 28 browser tests, from sign-in to the weekly patch, with AWS read back at the end;
> - find one page only: the console. The old page's tabs, start paths and tests are gone.
>
> **Blast radius**
> - **Touched:** `lab/e2e.sh` and its helpers (now console only, with `DF_E2E_FROM` to resume on kept servers); a new `console/web/e2e/lab/` (28 specs); the old page `app/` (71 files, about 7,900 lines deleted). Small console fixes that the real lab found (roll-back log ids, Audit's Import memory, asking the AI reader again, a refused fix started now with a reason).
> - **Not touched:** the bridge's rules (still the only writer of the log and the only door to AWS), the fixed commands, `app/src/core/`, the console's own rule of no AWS calls. No AWS resource, log, people file or branch was deleted.
> - **Risk and proof:** `./ci.sh` green on every slice. One full real-lab run from the start (run 11, 16 Nov 2026, 02:50 to 04:33 SGT, main at e44e170, console only, no `DF_E2E_FROM`, no seed, no KEEP): exit 0, 0 failed, scanner agreed, AWS's CloudTrail read back 220 SendCommand calls under the manager's session. Torn down and read back from AWS: 0 instances, 0 volumes, 0 snapshots, stack NONE.
>
> **How we got there:** 11 real-lab runs. The early full runs failed on slips that the ported specs carried from the old page (data an account does not have, text that matched four elements, read-backs of what other services rewrite). After two failures of one kind we stopped rerunning, added `DF_E2E_FROM` to resume only the untested steps, and made the read-backs compare only what our fixes change. The final proof is still one full run from the start.
>
> **Links:** [Issue #271](https://github.com/amitkarpe/defense-factory/issues/271) · PRs #279 to #354 · [Plan](https://github.com/amitkarpe/defense-factory/blob/main/docs/foundation/G41.md) · [ADR 0009](https://github.com/amitkarpe/defense-factory/blob/main/docs/adr/0009-old-page-retires.md)
> **Not in this release:** no screen changed, so there are no new screenshots. What the old page showed and the console does not yet (the reply page and PDF, tick boxes for single fixes, per-fix result rows, install progress and others) is listed in [`docs/FUTURE.md`](https://github.com/amitkarpe/defense-factory/blob/main/docs/FUTURE.md), rows 44 to 66.
>
> ---

Command for this release (the manager runs it; rule 3). It adds the "What's changed" layer and the compare link:

```bash
gh release create v0.2.0 --target <close-out merge commit> --title "v0.2.0: one page, the console (Goal 41)" --notes-file <the notes above, without the "> " marks> --generate-notes --notes-start-tag v0.1.0
```

**No goal adds its own approval gate; only the core stop gates stop work.**

## Before a tag (17 Nov 2026)

A tag is public, because the repository is public (see rule 3 above: ask Amit first). The manager makes it (Amit, 20 Nov 2026: Grok Bot is no longer chief), and only for a finished goal with a visible change. The gatekeeper does not tag. Anything public needs Amit.

1. Capture the exact tag candidate: the commit that will be tagged. Take light and dark stills from MOCK, with fake data, on that commit. When the headline is a flow, a GIF of that flow is required. The shot kit writes PNG stills and does not write a GIF. Record the GIF with ffmpeg (free; no licence and no paid plan) on that same commit.
2. Tag that commit. The stills, and the GIF when the headline is a flow, must be the pictures taken on it. If they do not match, retake them. Do not tag that commit.
3. Record the tag SHA in `docs/releases/INDEX.md` in a **later** commit. One row per release (version, date, goal, headline, thumbnail, link). An index row cannot hold the SHA of the commit that contains the row, so the row is not part of the tagged commit. The other way is to point the row at the tag link and not write the SHA.

A film is for a major (`v0.N.0`) only. It never blocks a tag.

## Maybe later

- Immutable releases (a repository setting; Amit decides). Claude Code marks its releases immutable.
