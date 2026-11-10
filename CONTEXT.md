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
- Run it: `lab/lab.sh up`, then `npm run lab` in `app/`, then open http://127.0.0.1:4400. Whole loop with nobody clicking: `lab/e2e.sh`.
- The lab log is on the Mac, outside Git: `~/.local/share/defense-factory/ledger.jsonl`.
- In the lab account this project owns: stack `defense-factory-lab` (only while servers are up) and stack `defense-factory-agent` with the agent `defense_factory_advisory_reader`. Nothing else was created or changed.

## Active Work

- Goal 4 ([Issue #19](https://github.com/amitkarpe/defense-factory/issues/19)) is done: every notice ends in fix, hosted (no action), not ours, or needs a person; the product register is read from `DF_REGISTER_FILE` (default `~/.config/defense-factory/product-register.json`; only the sample one is in Git); `.xlsx` files are read in the browser with `read-excel-file` 9.3.14 (MIT, pinned, approved by the manager); every notice has a reply page.
- Goal 5 ([Issue #20](https://github.com/amitkarpe/defense-factory/issues/20)): milestones 1 to 4 are done. The memory is the log: a notice is compared by its facts; a notice with no CVE number is compared by the AI agent with up to 5 earlier notices (only a clear "same" is used, and the items are checked again); Audit has a search box, an export and an import. Milestone 5 (a knowledge base): the paper comparison is in the Issue ([the comparison](https://github.com/amitkarpe/defense-factory/issues/20#issuecomment-6772842204)), recommendation NO-GO for now. The lab spike: the kit is `lab/kb.sh` and `lab/kb.yaml`; the manager created the stack `defense-factory-kb` (it holds the one new role). The load was refused: the Region has only Cohere embeddings models and the account has no AWS Marketplace agreement for them. The question (stop and delete, or accept the agreement) is with Amit. **If the stack is still up, run `lab/kb.sh down` once the answer is "stop", or after the measurement.**
- The AI reader is offered no tool: `allowedTools` is `no_tools_allowed` on the harness and in every call (`lab/agent.sh status` checks it). AgentCore offers a `shell` and a file tool by default; keep this setting.
- Roadmap (`GOALS.md`): the order is Goals 6, 7, 9, 10, 8, 15, 11, 17, 18, 14, 16, 12, 13, back to back (Amit, 11 Nov 2026, recorded by the manager on each Issue). When a goal closes, the next one starts. Stop at: another account, a secret, public output, a resource this project did not make, USD 5 for one goal, a failed check that cannot be fixed.
- Goal 2 (Issue #8): built and proven. Open: Amit's own five-minute try, twice. It blocks nothing.
- Open follow-up: Codex review was unavailable for pull requests 30 to 36 and 38 to 41 (weekly limit until about 11 Nov 2026 14:43 SGT). Ask Codex once after the reset; fix any real P0/P1 in a follow-up.
- Goal 6 ([Issue #21](https://github.com/amitkarpe/defense-factory/issues/21)) is done: weekly patching in the Operations tab (`bridge/patching.ts`, `app/src/tabs/Operations.tsx`): a scan by one click, Approve for the exact shown list, the AWS document `AWS-RunPatchBaseline` one server at a time with no restart, a proof, and a weekly scan that the lab stack owns. The lab servers are `t3.small` (2 GiB): with 1 GiB the full patch set ran a server out of memory.
- Blocker: none for Goal 7. Open with Amit: the Goal 5 spike (stop and delete, or accept the Cohere model agreement). The stack `defense-factory-kb` is still up.

## Next Action

- Goal 7 ([Issue #22](https://github.com/amitkarpe/defense-factory/issues/22)), a fresh server image every month, milestone 1. Then Goal 9, and the rest of the order. After about 11 Nov 2026 14:43 SGT: ask Codex once for the reviews of the pull requests merged without one. Times for people are in SGT.

## Restart

A fresh session should begin with `AGENTS.md` and the active Issue/PR when one exists.

Load `CONTEXT.md` only when current-state/recovery context is missing, stale, or needed to restore repository bindings. Then load any other conditional file required by the `AGENTS.md` read contract and continue.
