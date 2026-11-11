# Context

Status: INITIALIZED

> `CONTEXT.md` is current-only recovery state. Do not keep milestone history, old resource IDs, completed plans, or chat transcripts here. Use Git history, closed Issues/PRs, or `docs/history/` for history.

## Project Identity

- Project: Defense Factory
- Primary Repository: `amitkarpe/defense-factory` (private)
- Primary Directory: `~/git/defense-factory`
- Read-only references: `amitkarpe/awsops`, `mytestlab123/agentcore2` (harvest proven parts only; no writes there)
- Not related: `amitkarpe/aws-factory` (separate project; do not touch)

## Current Truth

- First intent is ACCEPTED (10 Nov 2026): `INTENT.md`.
- Authority: `POLICY.md` (ACTIVE). 1000X Single-Agent Autonomy applies in the personal lab only. `SPEC.md` holds requirements only.
- Goal 1 is done: the page on sample data (`app/`), self-deleting lab servers from code (`lab/`).
- Goal 2 (Issue #8) is built: a local bridge (`bridge/`) connects the page to the lab. Drop, real match from Amazon Inspector, Approve, real fix through fixed Systems Manager commands, read-back, proof, and a log on disk. An AI agent on Amazon Bedrock AgentCore reads free-text notices.
- Goal 3 (Issue #14) is done: the scanner agrees in about two minutes (fixed command `defense-factory-scan-now`); fixes run one server at a time and stop at the first problem; a roll-back is offered (`defense-factory-undo-update`); an advisory handled before starts no new task (the memory reads the log); a notice can be pasted or dropped as a PDF.
- Run it: `lab/lab.sh up`, then `npm run lab` in `app/`, then open http://127.0.0.1:4400 (the lab `worker1`; another `DF_LAB_NAME` has its own ports, `lab/labs.json`). Checks with no AWS: `./ci.sh`. Whole loop with nobody clicking: `lab/e2e.sh`.
- The lab log is on the Mac, outside Git: `~/.local/share/defense-factory/ledger.jsonl`.
- In the lab account this project owns: one stack per worker, `defense-factory-lab-<name>` (Goal 19; only while servers are up; `DF_LAB_NAME`, default `worker1`) and stack `defense-factory-agent` with the agent `defense_factory_advisory_reader`. Nothing else was created or changed.

## Active Work

- Goal 4 ([Issue #19](https://github.com/amitkarpe/defense-factory/issues/19)) is done: every notice ends in fix, hosted (no action), not ours, or needs a person; the product register is read from `DF_REGISTER_FILE` (default `~/.config/defense-factory/product-register.json`; only the sample one is in Git); `.xlsx` files are read in the browser with `read-excel-file` 9.3.14 (MIT, pinned, approved by the manager); every notice has a reply page.
- Goal 5 ([Issue #20](https://github.com/amitkarpe/defense-factory/issues/20)) is done. The memory is the log: a notice is compared by its facts; a notice with no CVE number is compared by the AI agent with up to 5 earlier notices (only a clear "same" is used, and the items are checked again); Audit has a search box, an export and an import. The knowledge-base spike (run by the manager, 11 Nov 2026) said no: it finds every repeat but cannot keep look-alikes apart. The kit stays in `lab/kb.sh` for a later look; nothing of it is in the lab account.
- The AI reader is offered no tool: `allowedTools` is `no_tools_allowed` on the harness and in every call (`lab/agent.sh status` checks it). AgentCore offers a `shell` and a file tool by default; keep this setting.
- Roadmap (`GOALS.md`): the order is Goals 6, 7, 9, 10, 8, 15, 11, 17, 18, 14, 16, 12, 13, back to back (Amit, 11 Nov 2026, recorded by the manager on each Issue). When a goal closes, the next one starts. Stop at: another account, a secret, public output, a resource this project did not make, USD 5 for one goal, a failed check that cannot be fixed.
- Goal 2 (Issue #8): built and proven. Open: Amit's own five-minute try, twice. It blocks nothing.
- Open follow-up: Codex review was unavailable for pull requests 30 to 36 and 38 to 41 (weekly limit until about 11 Nov 2026 14:43 SGT). Ask Codex once after the reset; fix any real P0/P1 in a follow-up.
- Goal 6 ([Issue #21](https://github.com/amitkarpe/defense-factory/issues/21)) is done: weekly patching in the Operations tab (`bridge/patching.ts`, `app/src/tabs/Operations.tsx`): a scan by one click, Approve for the exact shown list, the AWS document `AWS-RunPatchBaseline` one server at a time with no restart, a proof, and a weekly scan that the lab stack owns. The lab servers are `t3.small` (2 GiB): with 1 GiB the full patch set ran a server out of memory.
- Goal 7 ([Issue #22](https://github.com/amitkarpe/defense-factory/issues/22)) is done: the monthly image in the Operations tab (`bridge/images.ts`, `app/src/tabs/Images.tsx`). One click copies the patched builder (lab server a) to an image; Approve replaces the servers from the newest image one at a time, with a check of each new server; roll-back; "Delete old images". The bridge changes one setting of the lab stack per server (`ImageA`, `ImageB`). `lab/lab.sh down` also deletes this project's images and snapshots.
- Goal 9 ([Issue #24](https://github.com/amitkarpe/defense-factory/issues/24)) is done: rule checks in the Operations tab (`bridge/rules.ts`, `app/src/tabs/Rules.tsx`). The bridge runs Prowler on the Mac (`~/.local/bin/prowler`, installed with `uv tool install --python 3.12 prowler`; read-only), keeps a reduced list next to the log, and after Approve runs three fixed fixes on resources with this project's tag, then Prowler again. The stack `defense-factory-agent` now has termination protection on (a rule fix of the lab run); `lab/agent.sh down` and `lab/lab.sh down` turn it off first.
- Goal 10 ([Issue #25](https://github.com/amitkarpe/defense-factory/issues/25)) is done: cost and tidy-up in the Operations tab (`bridge/costs.ts`, `app/src/tabs/Costs.tsx`). One click reads the lab account and prices what looks unused (AWS list prices, kept in `app/src/core/costs.ts`); Approve deletes only a disk or a snapshot with this project's tag; other work is a list for Amit, on the page and in a file next to the log. Test leftovers: `lab/lab.sh leftovers plant`.
- Goal 8 ([Issue #23](https://github.com/amitkarpe/defense-factory/issues/23)) is done: the critical path, the clock and names (`app/src/core/critical.ts`, `app/src/core/people.ts`, `bridge/people.ts`). A fix is critical when a CVE number is rated critical or is on the CISA list of flaws that attackers use (asked of Amazon Inspector's vulnerability database, read-only). **The people list is the switch**: with `~/.config/defense-factory/people.json` (sample: `lab/scenarios/people.json`) every action carries the picked name and a critical fix needs a second approval by a manager; with no list the page works as before. Amit has no people list yet: he adds the real names when he wants names on the page.
- Goal 15 ([Issue #45](https://github.com/amitkarpe/defense-factory/issues/45)) is done: lab trust (`bridge/identity.ts`, `bridge/trail.ts`, `app/src/core/trail.ts`). The bridge works as the role `defense-factory-bridge` (stack `defense-factory-bridge`, made by `lab/bridge-role.sh up`; it stays in the lab account; wide on purpose, Amit, 11 Nov 2026; only this account can take it; no access key). The keys last one hour and stay in memory. The person on the page (or `ops-engineer`, or `test-agent`) is the name of the AWS session, and each log line holds it. The Audit tab shows AWS's own record for a line (CloudTrail event history, read-only, no trail; a few minutes behind). Without the role the bridge works as the lab profile; `DF_BRIDGE_ROLE=off` turns the role off.
- Goal 11 ([Issue #26](https://github.com/amitkarpe/defense-factory/issues/26)) is done: earned automation (`app/src/core/earned.ts`, `app/src/tabs/Earned.tsx`, the section "earned automation" in `bridge/server.ts`). Two fix types: a package update with no restart, and one with a restart. A clean record is 5 fixes in a row from at least 2 runs, each confirmed by the scanner. Only the no-restart type can be promoted; with a people list only a manager can do it. A promoted fix starts when its notice is dropped (all fixes of the notice, or none). One fix that does not hold ends the promotion at once. **On Amit's page no fix type is promoted**: the manager or Amit presses Promote there, and writes it on the Issue (`POLICY.md`, "Manager").
- Goal 17 ([Issue #48](https://github.com/amitkarpe/defense-factory/issues/48)) is done: the loop, more exact (`app/src/core/timing.ts`, `app/src/core/batches.ts`, the snapshot section in `bridge/aws.ts`, `finishRun` and `finishRollback` in `bridge/server.ts`). The scanner's timing is learned per fix type from the newest 10 confirmed fixes. A fix runs in batches with the read-only health command `defense-factory-health` after each one. Each server gets a snapshot before its fix (`purpose=before-fix`); a restart fix or an undo whose earlier version is gone goes back to it; the snapshots are deleted when no roll-back can use them, and `lab/lab.sh down` deletes any that are left. `lab/lab.sh servers 4` adds servers c and d; `lab/lab.sh fault <server> unhealthy` and `gone <package>` plant the faults for the test.
- Goal 18 ([Issue #49](https://github.com/amitkarpe/defense-factory/issues/49)) is done: more ways in. `app/src/core/eml.ts` reads a mail (MIME parts, base64 and quoted-printable, encoded names, a forwarded mail; limits: 8 MB mail, 5 MB attachment, 10 attachments, 60 parts, depth 5). `bridge/inbox.ts` lists and moves mails in the mail folder (`DF_INBOX_DIR`, default under `~/.AGENTS-temp/defense-factory/`; plain files only; a read mail moves to `read`). `bridge/ocr.swift` and `bridge/ocr.ts` read a scanned PDF with Apple Vision on this Mac (compiled once with `swiftc`; 30 pages at most). `app/src/core/release.ts` answers by release line (`fixedIn`, `verdictFor`; a prerelease is never "current"). The register has `version` and `parts` columns.
- Blocker: none.

## Next Action

- Goal 14 ([Issue #44](https://github.com/amitkarpe/defense-factory/issues/44)), the page, a little smarter, milestone 1: research and discovery (library licences, the AG-UI fit), then the plan in the Issue. Then Goals 16, 12, 13. Times for people are in SGT.
- A validator and a fixer session also work in this repository (Issues #56 and #57, pull request 59). Pull request 59 is merged: a page started with plain `npx vite` opens on sample data; `npm run lab` and `lab/e2e.sh` choose the lab.

## Restart

A fresh session should begin with `AGENTS.md` and the active Issue/PR when one exists.

Load `CONTEXT.md` only when current-state/recovery context is missing, stale, or needed to restore repository bindings. Then load any other conditional file required by the `AGENTS.md` read contract and continue.
