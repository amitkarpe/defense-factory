# 0009. The old page `app/` retires after Goal 41

- **Status:** Done, 16 Nov 2026 (Goal 41, [#271](https://github.com/amitkarpe/defense-factory/issues/271); the deletion is [#325](https://github.com/amitkarpe/defense-factory/issues/325)). The old page is replaced by the console; `app/` keeps only the shared core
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
- Done: the old page is deleted (`App.tsx`, `main.tsx`, `ui.tsx`, `SignIn.tsx`, `tabs/`, `index.html`, `app/e2e/`, `styles.css`, `pdf.ts`, `signin.ts`, `why.ts`, the Vite and Playwright configs). `app/src/core/`, `backend.ts` and `sampleOps.ts` stay in `app/`, in place: moving them would change hundreds of imports for no gain. The pilot plugin's page part had already moved to the console (M1).
