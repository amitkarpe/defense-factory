# Grok chief handoff — defense-factory (PRIVATE, stays on this Mac)

Written 16 Nov 2026, about 20:55 SGT; amended 16 Nov 2026, 21:0x SGT (read-only checks at 21:00 SGT) (review `DF-HANDOFF-REVIEW-02`), by Claude Code (chief of staff, Sonnet 5.5). Request: Codex message `DF-HANDOFF-20261116-01`. **Do not upload this file.** Cloud workers get only `GROK_CHIEF_BRIEF.md`. No values of credentials, profiles or ids here: aliases only.

## 1. Amit's words, and what they authorise

| Source | Words | Reading |
|---|---|---|
| Amit to Claude, chat, 16 Nov 2026 (first-hand) | "ultimately, I want you to hand over everything to Grok bot after we have a success or better results." | **Desired role** (end state). Not yet in force. |
| Amit to Claude, chat, 16 Nov 2026 (first-hand) | "Yes, sanitized copy" | Grok gets sanitized copies only. Applies to `cs` and still applies here. |
| Amit to Codex, relayed by Codex in `DF-HANDOFF-20261116-01` (NOT verified by me) | "Yes, ask Claude to prepare the defense-factory handoff in the repo, then give Grok one small goal. Keep private code on the Mac. You stay planner and reviewer; Grok manages the workers." | **One-goal pilot authority**: prepare the handoff locally; Grok gets one small goal. |

| Amit's later steering, relayed by Codex in `DF-HANDOFF-REVIEW-02` (NOT verified by me) | First THREE OR FOUR cycles = reconfirm project understanding, local runtime/ports/proxy, standards, protocols and worker control; **not** solution development. Research local Cursor CLI versus cloud. "Keep private code on the Mac" unchanged until an explicit execution/data choice. | The pilot is **read-only onboarding**. No install, login, new provider access or code transfer. |

Pilot authority is one small goal, nothing more. No global transfer. Lab and IAM authority, other goals, PROD and the stop gates stay as in `POLICY.md`. I do not change `POLICY.md`.

## 2. Current truth (checked 16 Nov 2026, about 20:50 SGT)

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

## 4. LOCAL message routes: capability versus verified route

| Route | Capability | Verified today |
|---|---|---|
| Claude session to session (`SendMessage` / `send_message`, `local_...` id) | Ask `gatekeeper`, `architect`, `builder`, `validator` | Yes, from Claude and Codex |
| Claude peer socket (`CrossSessionMessage`, `uds:`) | Codex and Claude sessions on this Mac | Yes (this review arrived over it) |
| One-shot native Claude CLI courier (ListAgents + SendMessage, no other tools), per Codex | Can reach a local session from this Mac | Yes, from Codex on this Mac. **Grok-origin execution: UNVERIFIED** |
| `amitkarpe/manager` Issue or PR comment | Record, no private code | Yes |
| Grok to Mac via the cs-sandbox carrier (PR 3, FACTORY markers) read by Codex | Code-free messages | Proven for `cs-sandbox` only |

**Gap, stated exactly:** no verified route runs from Grok to a local worker. A relay by Codex, if used, is a **temporary relay**, a labelled gap, and is **not** proof that Grok directly controls workers. Do not assume the relay is permanent. No new broker or protocol.

**Receipt proof (code-free):** Grok writes `FACTORY PING <alias> <token>`; the local alias replies with the token; the reply is recorded. A receipt proves the route only, never that work was done.

## 5. Scope and stop gates (unchanged)

Allowed in the pilot: read and edit docs in a local worktree, run `./ci.sh` offline pieces, local git commits. **Never:** PROD, office accounts, new or wider IAM in PROD, credentials, public output, private-source push or upload, deleting others' data, material cost, AWS calls, installs, new dependencies, `POLICY.md` edits. Weekly Claude quota is 93% (pause Claude workers at 98%; resets Wed 18 Nov 23:00 SGT): keep Claude turns small.

## 6. Blockers now

- PR #391 (slice 3.6) held "changes needed" at 4225f9f; the lane's revise step handles it.
- Review wait on each PR is about 40 minutes (known, `manager#68`).
- Grok has no verified route to local workers (section 4).
- The real-lab run (M5) needs `lab/e2e.sh` gate (`manager#62`) first.

## 6A. Runtime card: see `DF_RUNTIME.md` (the single runtime answer)

`docs/handoffs/DF_RUNTIME.md` is the one place for how to run, which ports, which commands and how to validate. Summary: MOCK console = `cd console && npm run dev`; page **http://127.0.0.1:4400/**, server **http://127.0.0.1:4408/**; four installs first (`app`, `bridge`, `console`, `console/web`); validate with `npm run ci` (205 pass). **Corrections to my earlier card:** `http://df.localhost/` (no port) is OrbStack's Caddy, which answers 200 with an empty body for any `.localhost` name, so it proves nothing; `claude-df.localhost`, `codex-df.localhost`, `proto-a`, `proto-b` are four old Goal 39 Estate prototype servers (`DF_ESTATE_*`, not the current console). No gap is left in the card: startup owner of those four old servers is not identified, and they need no action for the pilot.

## 7. First small goal: FOUR read-only onboarding rounds (replaces the GOALS.md edit)

No feature coding, no AWS, no process restart, no install, no worker launched by me. Codex reviews the evidence; Grok manages the goal; Goal 42 lane ownership is unchanged. Each round ends with a table (step, who, result, "checked" or "not checked") and an accurate repo/text/voice status.

| Round | Read-only task | Evidence |
|---|---|---|
| 1 | Current project, ownership and scope: Goal 42, the lane as writer, who merges, stop gates (sections 2, 3, 5 of this file, read locally by a local worker and summarised without private details) | A local worker's code-free summary; the validator checks it against `origin/main` and the open Issues |
| 2 | Runtime, ports and proxy (`DF_RUNTIME.md`) and local versus cloud differences (the Cursor research below). The local worker repeats the three `curl` checks of `DF_RUNTIME.md` section 4 on a console it starts in its own worktree | The worker's own output of the three checks, and `npm run ci` pass count |
| 3 | Code-free dispatch and receipt proof, and an independent local validation, using existing routes (section 4) | A PING token echoed by the alias; the validator's own words on one fact |
| 4 | A harmless failed-check, recovery and closeout rehearsal: a deliberately wrong fact, caught by the validator; recovery without changing files | Report with `Deleted: ...; Kept: ...` and exact repo, text and voice status |

The old two-line `GOALS.md` correction is **not** the pilot. It stays as a possible later slice (not started, not recommended until a milestone PR is not open on `GOALS.md`).

### Cursor research (cited by Codex; I have not installed or set up anything)

- The `agent` command here is the Grok CLI (`~/.grok/bin/agent`, version 1.0.77); no Cursor CLI is on this PATH. Installing Cursor must not overwrite it.
- Cursor self-hosted "my machines": the agent loop stays in Cursor's cloud; tool calls run on the host. See https://cursor.com/docs/cloud-agent/self-hosted/my-machines.
- Cursor privacy: prompts and code context go to model providers, so a local CLI is no proof that source stays on the Mac. See https://cursor.com/docs/enterprise/privacy-and-data-governance.
- The Cursor forum thread (https://forum.cursor.com/t/official-connector-so-grok-bots-can-send-briefs-directly-to-cursor-agents-and-receive-reports-back/176544/6) says the Bot's main chat may not follow up a worker launched by a routine; more prompting alone is not a fix.
- Consequence for the pilot: no Cursor or cloud execution until Amit makes an explicit execution/data choice.

## 8. Rollback and recovery

Unrelated work is never touched. If this pilot's own local commits mislead anyone, **review and revert only this pilot's own local commits** (`git revert <sha>`), or leave them; no force deletion, no blanket `git checkout` of other files. Keep the local branch `docs/grok-chief-handoff` for continuity. No remote state exists; nothing is pushed. Stop a worker by messaging it; the lane and the gatekeeper continue unchanged.

## 9. Pilot ownership

| Who | Owns |
|---|---|
| Amit | Stop gates; the word for any wider handoff |
| Codex | Planner at start, reviewer at end; relays on the carrier; inspects the brief before sending |
| Grok (chief for the pilot goal only) | Manages the pilot executor and validator through relay; reports sanitized status |
| Claude (me) | Goal 42 execution (lane, gatekeeper, hourly check) continues unchanged; I answer questions about this handoff |

Deleted: none. Kept: this file, the brief, local branch (continuity).
