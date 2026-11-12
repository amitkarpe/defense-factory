# Goal 40 — prototype A: evolve this repository (never merge)

Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214) · spec: `docs/foundation/SPEC-C.md` on `proto/research` · base: Goal 39 M5 (`codex/g39-m5`) · **mock data only, this Mac only**.

| | |
|---|---|
| Idea | Keep the app as it is (tab shell, `ui.tsx`, style tokens, the Estate server) and add the console to it |
| Page | Two new tabs, **Overview** and **Findings**, in the old tab bar; the finding detail opens inside Findings. Refine 5 core, as in Goal 39 |
| Server | One new file, `server/console.ts`, mounted under `/api` in the Goal 39 Estate server; the same SQLite store and `events` table |
| Data | 12,000 seeded findings from `docs/foundation/proto-kit/mockdata.ts` (the same for A, B and C) |

## Run

```bash
cd server && npm ci && DF_ESTATE_PORT=4461 DF_ESTATE_ORIGIN=http://proto-a.localhost node index.ts
cd app && npm ci && VITE_DF_ESTATE_URL=http://127.0.0.1:4461 npx vite --port 4460 --strictPort     # http://127.0.0.1:4460
cd server && npm test                                                                              # 17 old tests + 6 new
```

Or `~/git/manager/scripts/preview up proto-a origin/proto/a-evolve 4460`.

## What was added, and what was changed

| New | Lines | What |
|---|---|---|
| `server/console.ts` | 254 | schema, seed, safe list and facets, overview, detail, requests, saved views, routes |
| `server/console.test.ts` | 93 | 6 contract tests |
| `app/src/console/` (8 files) | 726 | API client · a tiny router · menu, dialog and filter parts · virtual grid · the 3 screens · session, header controls, ⌘K |

| Changed (Goal 39 files) | Why |
|---|---|
| `app/src/App.tsx` | two tabs, the tab now comes from the address, a wide layout for the console, header controls |
| `app/src/main.tsx`, `ui.tsx`, `styles.css` | Refine around the app · `Tab` passes props · a theme the person can switch |
| `app/vite.config.mjs`, `server/api.ts`, `server/index.ts` | named preview host · mount `/api`, allow `x-df-person` and `DELETE` · allow the page's port as an origin |
| `app/package.json` | + `@tanstack/react-virtual`, `recharts` |

## What this option did not get (known gaps)

- No module system: a new feature edits `App.tsx`, `api.ts` and `console.ts`.
- The audit lines go to the Goal 39 `events` table. It has no "append-only" triggers.
- MOCK and LIVE stay one file with a `mode` column (the Goal 39 pattern); the new tables are MOCK only.
- The parts are hand-made on `<details>` and `<dialog>`: no arrow-key menus, no icons (emoji), a hand-made toast.
- The page opens on **Overview** now, not Security. The old browser tests were written for the old first tab.
