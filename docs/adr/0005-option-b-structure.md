# 0005. Option B: a kernel and modules, built inside this repository

- **Status:** Accepted
- **Date:** 13 Nov 2026, 05:3x SGT (decision); 13 Nov 2026, 07:28 SGT (spec accepted)
- **Decided by:** **Chief of staff** (the delegated manager) made the call; **Codex Astra** reviewed it separately and agreed; **Amit** trusts the call and later gave full approval (13 Nov 2026, about 16:10 SGT).
- **Sources:** [R3 decision](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6836385063) · [R3 scorecards](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6834220537) · [`docs/foundation/M1.md`](../foundation/M1.md) · [pull request #224](https://github.com/amitkarpe/defense-factory/pull/224)

## Context

Three prototypes of the new base were measured the same way (R3). Scores: **B 28 · A 25 · C 22**. Both builders arrived at the same server design (Sol built C on B's kernel). Totals are judgement; the speed figures came from production builds.

## Decision

Take **B's structure**: a **kernel** (sign-in, authority, list, journal, fixed commands, the page shell) plus **modules** (audit, automation, estate, notice, operations, overview, people). **One `findings` table** for every kind of finding. Build it **inside this repository** (`console/`), beside the old app. Nothing is archived and nothing is deleted until each part has moved.

## Consequences

- Each route moved with its own rollback, in the 8-step order from R0.
- A new repository would have needed the same data, sign-in and audit work, and would split fixes and evidence. A real ownership or deployment boundary is the only reason to split later.
- A new module needs two files and a registry line, so Codex can add routine features from the pattern.
