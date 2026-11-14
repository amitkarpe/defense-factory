# 0009. The old page `app/` retires after Goal 41

- **Status:** Accepted; in progress (Goal 41, [#271](https://github.com/amitkarpe/defense-factory/issues/271))
- **Date:** 13 Nov 2026 (the switch, M5); 14 Nov 2026 (the plan)
- **Decided by:** **Chief of staff** ordered it after Goal 40 ("no plan approval needed"), under Amit's full approval of 13 Nov 2026, about 16:10 SGT. The **architect** wrote the plan.
- **Sources:** [`docs/foundation/G41.md`](../foundation/G41.md) · [`docs/foundation/M5.md`](../foundation/M5.md) (decisions 6 to 8) · [Issue #271](https://github.com/amitkarpe/defense-factory/issues/271)

## Context

The console now does every job the old page did (Goal 40, M1 to M5, done 14 Nov 2026). The old page is a **test harness** only. It still serves two jobs: `lab/e2e.sh`, the only whole real-lab proof loop, and `npm run pilot`, sample mode on a person's inventory.

## Decision

Move both jobs to the console, in browser tests of the console. Then **delete the old page's code** in the last slice: `app/src/App.tsx`, `main.tsx`, `ui.tsx`, `SignIn.tsx`, `tabs/`, `index.html`, `app/e2e/`, the Vite configs and the pilot plugin's page part. `app/src/core/` and `app/src/backend.ts` stay: the bridge and the console use them.

## Consequences

- One app, one set of tests, no second look to keep in step.
- Nothing is deleted until its replacement passes in the lab. The sign-in check moves first.
- This ADR becomes "Done" when Goal 41's last milestone merges.
