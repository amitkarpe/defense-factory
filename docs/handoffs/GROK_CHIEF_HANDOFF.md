# Grok chief handoff — defense-factory (PRIVATE, stays on this Mac)

Written 16 Nov 2026, 21:0x SGT, by Claude Code (chief of staff, Sonnet 5.5). Request: Codex message `DF-HANDOFF-20261116-01`. **Do not upload this file.** Cloud workers get only `GROK_CHIEF_BRIEF.md`. No values of credentials, profiles or ids here: aliases only.

## 1. Amit's words, and what they authorise

| Source | Words | Reading |
|---|---|---|
| Amit to Claude, chat, 16 Nov 2026 (first-hand) | "ultimately, I want you to hand over everything to Grok bot after we have a success or better results." | **Desired role** (end state). Not yet in force. |
| Amit to Claude, chat, 16 Nov 2026 (first-hand) | "Yes, sanitized copy" | Grok gets sanitized copies only. Applies to `cs` and still applies here. |
| Amit to Codex, relayed by Codex in `DF-HANDOFF-20261116-01` (NOT verified by me) | "Yes, ask Claude to prepare the defense-factory handoff in the repo, then give Grok one small goal. Keep private code on the Mac. You stay planner and reviewer; Grok manages the workers." | **One-goal pilot authority**: prepare the handoff locally; Grok gets one small goal. |

Pilot authority is one small goal, nothing more. No global transfer. Lab and IAM authority, other goals, PROD and the stop gates stay as in `POLICY.md`. I do not change `POLICY.md`.

## 2. Current truth (checked 16 Nov 2026, 21:0x SGT)

| Item | State |
|---|---|
| Repo | `amitkarpe/defense-factory`, PRIVATE. Local main checkout: `~/git/defense-factory` (behind `origin/main`; do not trust its `GOALS.md` view of the roadmap; use `origin/main`). |
| Approved goal | **Goal 42** (Issue #356): the console does what a person needs from the old page. Plan `docs/foundation/G42.md`, approved by the chief ("go 42", five conditions). |
| Milestones | M1 Notices, M2 Fix runs: done. **M3 "the proof, in rows"** in progress: slices 3.0 to 3.5 merged (#376 to #381). Left: #382 (draft PR #391, held by the gatekeeper, revise in progress), #383 (3.7), #385 (3.8). Then M4 Choices, M5 own profile + one full real-lab run + v0.3.0. |
| Last release | v0.2.0 (Goal 41), published. v0.3.0 is tagged by the gatekeeper after M5. |
| Head at writing | `origin/main` = `e6fbe1b` (G42 slice 3.5, #390). |
| Dirty work | Main checkout may have local changes owned by others: leave alone. This handoff lives on its own worktree/branch `docs/grok-chief-handoff` (local only, not pushed). |

## 3. Who owns what (existing workers; do not duplicate)

| Role | Who | Owns | Status |
|---|---|---|---|
| Writer for slices | **The lane**: `chain.sh` → `lane.sh` → oo-fix (DeepSeek Flash), Devin fallback; runs in `~/git/manager/factory/lane/` | One draft PR per Issue (#382, #383, #385 left), its own revise step (limit 2) on a "changes needed" comment | Running (PID started 11:36 SGT) |
| Gatekeeper | Claude session alias `gatekeeper` | Review at the exact head, merge, tag v0.3.0. Sole merger | Idle between sweeps (own cron) |
| Architect | Claude session alias `architect` (Opus) | Design, ADRs, plan | Idle; not needed unless a design question |
| Builder | Claude session alias `builder` | Only if a slice fails twice in the lane | Idle |
| Validator | Claude session alias `validator` | Lab proofs after the chain | Idle |
| Chief of staff | Claude (me); hourly check on `manager#41` | Hourly check, usage, repairs in `manager` | Active; stays active for Goal 42 during the pilot |

**One writer at a time:** the lane is the writer for G42 slices. A pilot executor must not touch the lane's branches, `GOALS.md` while a milestone PR is open, or any file in an open slice PR.

## 4. LOCAL message routes (supported today)

| Route | Use | Verified |
|---|---|---|
| Claude session to session: `SendMessage` / session-management `send_message` with the `local_...` session id | Ask `gatekeeper`, `architect`, `builder`, `validator` | Yes, used all day |
| Claude peer socket (`CrossSessionMessage`, a `uds:` socket) | Codex and Claude sessions on this Mac | Yes (this handoff arrived over it) |
| GitHub Issue or PR comment on `amitkarpe/manager` | Public record, no private code | Yes |
| Grok to Mac: only the **cs-sandbox carrier** (PR 3, FACTORY markers) read by Codex | Code-free messages | Proven for `cs-sandbox`. **Not verified for defense-factory workers.** |

**Gap:** nothing lets Grok call a local Claude session directly. Codex (or I) relay. **Tiny receipt proof (no code, no work claim):** Grok writes `FACTORY PING <alias>` with a random token on the carrier; Codex relays it to the alias by `SendMessage`; the alias replies the token; Codex writes the reply back on the carrier. A receipt proves the route only, never that work was done.

## 5. Scope and stop gates (unchanged)

Allowed in the pilot: read and edit docs in a local worktree, run `./ci.sh` offline pieces, local git commits. **Never:** PROD, office accounts, new or wider IAM in PROD, credentials, public output, private-source push or upload, deleting others' data, material cost, AWS calls, installs, new dependencies, `POLICY.md` edits. Weekly Claude quota is 93% (pause Claude workers at 98%; resets Wed 18 Nov 23:00 SGT): keep Claude turns small.

## 6. Blockers now

- PR #391 (slice 3.6) held "changes needed" at 4225f9f; the lane's revise step handles it.
- Review wait on each PR is about 40 minutes (known, `manager#68`).
- Grok has no verified route to local workers (section 4).
- The real-lab run (M5) needs `lab/e2e.sh` gate (`manager#62`) first.

## 7. Recommended pilot (ONE small goal)

**Pilot: correct the stale lines of `GOALS.md` for Goal 42 and v0.2.0** (docs only, 10 to 15 minutes of worker effort).

| | |
|---|---|
| Why honest | `GOALS.md` shows Goal 42 milestones all unticked, and says "v0.2.0: the gatekeeper tags ... after this PR merges", yet v0.2.0 is published and M1, M2 are done. A new reader of the page would be misled. |
| Files | `GOALS.md` only (two lines), on a new local branch from `origin/main`. Not `G42.md`, not code. |
| Executor | A LOCAL worker session (`builder` alias; or a fresh local session) edits the two lines. |
| Validator | `gatekeeper` alias, independently: compares the lines with `git log origin/main` (merged slices), `gh release list` (v0.2.0) and `docs/foundation/G42.md`. |
| Commands | `git log --oneline origin/main`, `gh release list -R amitkarpe/defense-factory`, `npx prettier --check GOALS.md`. No AWS, no egress beyond GitHub reads, no installs. |
| Done when | (1) the v0.2.0 line says published; (2) Goal 42 shows M1 and M2 ticked and M3 "in progress, slices 3.0 to 3.5 merged"; (3) prettier passes; (4) the validator says in its own words that each line matches a command output; (5) one short PR (or local commit) with no other file. |
| Risk | The M3 close-out will touch `GOALS.md` too: if a milestone PR is open on it, wait, do not edit. |
| Exercises | Grok directing a local executor and an independent local validator; the route gap from section 4. |
| Fallback | If anything is unclear, the read-only version: the validator only reports the mismatch, nobody edits. |

I have **not** launched any worker and implemented nothing.

## 8. Rollback and recovery

Delete the local branch `docs/grok-chief-handoff` and its worktree. No remote state exists. The pilot branch (if built) is also local. If Grok's pilot misleads a worker: stop the worker; the lane and gatekeeper continue unchanged; `GOALS.md` is restored with `git checkout origin/main -- GOALS.md`.

## 9. Pilot ownership

| Who | Owns |
|---|---|
| Amit | Stop gates; the word for any wider handoff |
| Codex | Planner at start, reviewer at end; relays on the carrier; inspects the brief before sending |
| Grok (chief for the pilot goal only) | Manages the pilot executor and validator through relay; reports sanitized status |
| Claude (me) | Goal 42 execution (lane, gatekeeper, hourly check) continues unchanged; I answer questions about this handoff |

Deleted: none. Kept: this file, the brief, local branch (continuity).
