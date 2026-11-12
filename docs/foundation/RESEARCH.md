# Goal 40 — R1 research: the final foundation

Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214) · architect (Claude Fable) · 13 Nov 2026, 00:48 SGT · mock only, no AWS call.

**Fixed, not re-opened:** React + Vite + TypeScript · Refine v5 · Hono on Node · SQLite · mock plus live · CopilotKit later.
**This page decides nothing.** It gives the chief of staff the facts, 4 options and a draft scorecard. The prototypes (R2) fill in the scores.

## TL;DR

| # | Finding | Why it matters |
|---|---|---|
| 1 | **Refine's UI-kit adapters are far behind their kits.** Ant Design adapter needs antd 5 (current: 6.7). Mantine adapter needs Mantine 5 (current: 9.8). MUI adapter needs MUI 6 (current: 9.5). | A kit option starts one to four majors behind on day one. **Headless has no such lag.** |
| 2 | **Refine itself has slowed down.** Last npm release: 2 Apr 2026 (7 months). Commits since: June and September only. | Keep Refine **thin**: data hooks, resources, access control. No Refine UI package in the base. |
| 3 | **Refine's own shadcn path is copy-in code**, not a package (`ui.refine.dev/r/*.json`). | The code is ours after the copy. An AI agent can read and change it. No adapter to wait for. |
| 4 | **Size, measured:** headless 173 KB gzip · Mantine 5: 234 · MUI 6: 395 · antd 5: 474 (895 with its charts). | Headless is 2.7× smaller than antd before charts. |
| 5 | **One finding model carries every feature.** Compliance, patching, cost and monitoring all produce "a finding on a resource". | One grid, one detail screen, one approval flow, one audit trail for all future modules. |
| 6 | **MOCK and LIVE should be two database files**, not a `mode` column. | "Never mixed" becomes a physical fact. Goal 39 relies on every query remembering `WHERE mode = ?`. |
| 7 | **CopilotKit has a Hono entry point** (`@copilotkit/runtime/v2/hono`) and AG-UI supports Strands and Bedrock AgentCore. | The later path is open. Build a command registry now; it becomes the agent's tools later. |

**Draft recommendation (before prototypes): option B** — clean slate, Refine headless + shadcn/ui, with the proven domain code moved over module by module. The R2 prototypes must confirm or reject this.

## 1. How this was checked

| Mark | Meaning |
|---|---|
| ✅ | Checked today against the primary source (npm registry, GitHub API, official docs, or a local run) |
| 📏 | Measured on this Mac today |
| ⚠️ | Could not check, or only partly. Do not rely on it |

Local runtime: Node v26.12.1, npm 11.20.0, SQLite 3.54.1 inside `node:sqlite` (✅ local run).

## 2. Versions (npm registry, 13 Nov 2026) ✅

| Package | Latest | Notes |
|---|---|---|
| `@refinedev/core` | **5.0.12** (2 Apr 2026) | Peers: React 18 or 19, `@tanstack/react-query` ^5.81.5. MIT. This repo already pins 5.0.12 |
| `@refinedev/antd` | 6.0.3 (23 Oct 2025) | Peer **`antd ^5.23.0`**. antd latest is **6.7.0** (6.0.0: 21 Nov 2025) |
| `@refinedev/mantine` | 3.0.2 (23 Oct 2025) | Peer **`@mantine/core ^5.10.4`** + Emotion. Mantine latest is **9.8.0** (7.0: Sep 2023; 9.0: 31 Mar 2026) |
| `@refinedev/mui` | 8.0.2 (23 Mar 2026) | Peers **`@mui/material ^6.1.7`**, `@mui/x-data-grid ^8.24.0`. MUI latest is **9.5.0**; X Data Grid 9.17.0 |
| `@refinedev/react-table` | 6.0.1 | Peer **`@tanstack/react-table ^8.2.6`**. TanStack Table latest is **9.3.1** (9.0: 4 Aug 2026) |
| `@refinedev/react-router` | 2.0.4 | Peer **`react-router ^7.0.2`**. React Router latest is **8.5.1** (8.0: 17 Jun 2026) |
| `@refinedev/kbar` | 2.0.1 | Refine's command palette package |
| `@tanstack/react-virtual` | 3.14.26 | Headless row virtualiser. MIT |
| `shadcn` (CLI) | 4.23.0 | Its data-table guide now uses TanStack Table **v9** |
| `tailwindcss` | 4.3.5 | Repo uses ^4.1 |
| `recharts` | 3.10.1 | What shadcn charts use |
| `cmdk` | 1.1.1 | Command palette primitive (shadcn `Command`) |
| `ag-grid-community` | 36.3.0 | MIT. Enterprise features are paid (see section 3) |
| `hono` / `@hono/node-server` | 4.13.18 / 2.1.8 | Repo pins exactly these |
| `zod` / `@hono/zod-validator` | 4.6.7 / 0.9.1 | Typed request checks |
| `better-sqlite3` / `drizzle-orm` | 13.1.1 / 0.45.4 | Not needed: `node:sqlite` is enough (section 6) |
| `@copilotkit/react-core`, `@copilotkit/runtime` | 1.87.0 | Released 12 Nov 2026. Very active |
| `@ag-ui/client`, `@ag-ui/core` | 1.0.4 | CopilotKit 1.87.0 pins 1.0.2 |
| `@playwright/test` | 1.65.0 | Repo pins 1.63.0 |
| `react` / `vite` / `typescript` | 19.3.1 / 8.3.8 / 7.0.2 | Repo: ^19.2, 8.2.4, ^5.9.3. **TypeScript 7 is a new major: do not jump in the base** ⚠️ (not tested) |

**Refine project health** ✅ (GitHub API): 36,031 stars, MIT, not archived. Last GitHub release `@refinedev/core@5.0.12`, 2 Apr 2026. Last push 10 Sep 2026 (a "version packages" merge that has **not** reached npm). Earlier commits: 5 Jun 2026. Compare: CopilotKit, Hono, shadcn/ui and Ant Design were all pushed in the last 48 hours.

## 3. How strong ops consoles work

Reference: AWS's own console design system, [Cloudscape](https://cloudscape.design/patterns/resource-management/view/table-view/) ✅, plus the library docs linked below.

| Pattern | What good looks like | Building block | Source |
|---|---|---|---|
| **Grid, 10,000+ rows** | The server filters, sorts and counts. The page draws only the ~30 rows in view. Scroll never stalls; the count is always shown | Hono + SQLite query builder · TanStack Table (columns, sort, visibility, resize) · TanStack Virtual (windowed rows) | [TanStack Virtual](https://tanstack.com/virtual/latest/docs/introduction) ✅ "headless… does not render any markup" |
| **Filters** | Facets come from the data, not from a list in the page. Free-text search. Filter chips that can be cleared one by one | `GET /facets` (Goal 39 already does this) | [ESTATE_PATTERN](../ESTATE_PATTERN.md) |
| **Saved views** | A named set of filters + sort + columns. Built-in views per role; "save current view"; a view is also a URL that can be shared | `views` table in SQLite + Refine `syncWithLocation` | [Refine useTable](https://refine.dev/core/docs/data/hooks/use-table/) ✅ sort, filters, page go into the URL · Cloudscape "preferences" ✅ |
| **Bulk action** | Tick rows, or "select all N that match". The action is a **request**, with a frozen list (id + revision). Nothing changes until another person approves | `requests` + `request_items` tables; Goal 39's `propose`/`approve` is the model | Cloudscape ✅: "actions triggered after selection only affects the selected visible rows" — we go further on purpose, with a visible "all N matching" banner |
| **Command palette** | ⌘K: go to a screen, open a saved view, run a command on the selection | `cmdk`; commands come from each module's manifest | [shadcn Command](https://ui.shadcn.com/docs/components/command) ⚠️ page not re-read today |
| **Audit trail** | Append-only, written by the **server** in the same transaction as the change: who, role, what, target, revision, result. Shown on the detail screen and as its own grid | `events` table | [Refine audit log](https://refine.dev/core/docs/audit-logs/audit-log-provider/) (Astra R3): the Refine provider is client-side, so it is **not** proof |
| **Charts** | Few, large, labelled; a number first, the chart second | Recharts (shadcn chart) | measured in section 5 |
| **Empty / loading / error / no match** | Four different states with four different words. Never a blank table. Old rows stay on screen while new ones load | One `<GridState>` part used by every grid | Cloudscape ✅: empty state and "zero results" state are separate |
| **Dark and light** | CSS variables as tokens; follow the system, with a switch | Already in `app/src/styles.css` | repo |
| **Density** | Ops want compact rows (32 px); management wants air. One switch | A `data-density` token | design choice |

**AG Grid, considered and set aside.** Community is MIT with row and column virtualisation. But multi-column sort, the server-side row model, tool panels, row grouping, Excel export and range selection are **Enterprise (paid)** ✅ ([source](https://www.ag-grid.com/react-data-grid/community-vs-enterprise/)). The free-tools rule makes that a dead end for a console that will want exactly those features.

**Ant Design Table.** `virtual` exists since 5.9.0 ✅ ([source](https://ant.design/components/table)); needs numeric `scroll.x` and `scroll.y`; filters, sorters, row selection (`preserveSelectedRowKeys`), sticky header and fixed columns are built in. **Not built in:** column resize, and a show/hide column menu ✅ (same page).

## 4. What management wants

Cloudscape's [service dashboard](https://cloudscape.design/patterns/general/service-dashboard/) ✅: a dashboard gives "at-a-glance information about service and resource status"; a **static** layout is right when "the order and importance of dashboard items… is critical"; do not mix static and configurable.

| Rule for our overview | In practice |
|---|---|
| One screen, no scroll on a laptop | 5 number tiles, 2 charts, 2 short lists |
| A number first, then its direction | "37 critical open · ▼ 6 this week" |
| Say what needs a person | "4 approvals wait for you" with one button |
| One accent colour; red only for real risk | Severity colours are tokens, used nowhere else |
| Every tile opens the grid, already filtered | A tile is a saved view |
| The mode is always visible | "MOCK · sample data" or "LIVE · lab, 14:02 SGT" in the header |
| Print well | Management forwards a PDF (the repo already has print styles) |

## 5. Refine headless compared with Refine plus a UI kit

| | **Headless + shadcn/ui** | **+ Ant Design** | **+ Mantine** | **+ MUI** |
|---|---|---|---|---|
| Refine package | none (core only); optional copy-in registry | `@refinedev/antd` 6.0.3 | `@refinedev/mantine` 3.0.2 | `@refinedev/mui` 8.0.2 |
| Kit version the adapter needs ✅ | any | **antd 5** (kit is on 6) | **Mantine 5** (kit is on 9) | **MUI 6** (kit is on 9) |
| Majors behind today | 0 | 1 | **4** | 3 |
| Size, gzip 📏 | **173 KB** (+111 KB Recharts) | 474 KB (+421 KB its charts) | 234 KB, no grid | 395 KB |
| Grid out of the box | none: build once from TanStack Table + Virtual | Table: filters, sort, selection, `virtual`; no column resize or column menu | none in the adapter; a table part only | Data Grid: strong. Some features are Pro/Premium (paid) ⚠️ not re-read today |
| Look | ours; token-based; easiest to make beautiful | "admin panel" look; theming by tokens | n/a | Material look |
| Styling system | Tailwind 4 (already in the repo) | CSS-in-JS (second styling system next to Tailwind) | Emotion (dropped by Mantine 7+) | Emotion |
| An AI agent adding a feature | Reads and edits plain files in the repo. Must follow our pattern doc | Knows antd 5 very well; many props; easy to get a working table fast | Must write 2023-era Mantine 5; current docs describe v9 | Knows MUI well; version gap is a trap |
| Upgrade risk | ours to manage, file by file | blocked on the adapter for antd 6 | **blocked: Mantine 5 is 4 majors old** | blocked on the adapter for MUI 7–9 |

📏 Method: five minimal Vite 8.2.4 builds of one list screen (table, modal, select, drawer, tabs, menu, checkbox), single chunk, `gzip -9`. Raw sizes: headless 568 KB (966 KB with Recharts) · antd 5.29.3: 1,538 KB (3,006 KB with `@ant-design/charts`) · MUI 6.5.0 + Data Grid 8.29.5: 1,312 KB · Mantine 5.10.5: 775 KB. The apps are in the architect's scratch folder, not in Git.

**Conclusions.** (1) **Drop option D (Mantine):** the adapter targets a kit version from 2023. (2) Option C (Ant Design) is real, but it means antd **5**, a second styling system, and the heaviest bundle. Its strength is speed to a working ops table. (3) Headless costs one well-built grid, once. After that every feature reuses it.

## 6. SQLite: schema and module layout

**Engine:** `node:sqlite` ✅ ([docs](https://nodejs.org/api/sqlite.html), rendered for v26.13.1): stability 1.2, release candidate; in Node since 22.5.0. `DatabaseSync` is now a **deprecated alias of `Database`** — new code uses `Database`. Local run ✅: SQLite 3.54.1, JSON functions, FTS5, `STRICT` tables ([since 3.37](https://www.sqlite.org/stricttables.html) ✅) and generated columns all work. So: **no ORM, no native add-on.** Plain SQL files, one small query builder.

**The spine: four shared tables.** Every module writes into them; every screen reads from them.

```
accounts ──< resources ──< findings ──< request_items >── requests
                               │                             │
                               └──────────── events ─────────┘   (append-only audit)
```

| Table | One row is | Key columns |
|---|---|---|
| `accounts` | an AWS account, by alias (never a number) | `id, alias, env` |
| `resources` | a thing we own | `id, account_id, type, name, region, owner, tags JSON, attrs JSON, first_seen, last_seen` |
| `findings` | **one problem on one resource, from one module** | `id, module, rule, resource_id, severity, status, title, detail JSON, first_seen, due_at, revision` |
| `requests` | a change request | `id, module, action, state, requester, approver, reason, created_at, decided_at, result JSON` |
| `request_items` | one frozen finding in a request | `request_id, finding_id, revision` |
| `events` | one audit line | `seq, at, actor, role, action, target_kind, target_id, request_id, detail JSON` |
| `views` | a saved view | `id, owner, resource, name, state JSON, shared` |
| `jobs` | a long-running task | `id, kind, state, idempotency_key, started_at, result JSON` (state includes `unknown`) |
| `schema_migrations` | an applied migration | `module, version, applied_at` |

Why one `findings` table: a missed patch, a failed rule, an idle volume and a firing alarm are all "something on a resource that a person must decide on". AWS models it the same way ([Security Hub finding format](https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-findings-format.html) ✅ page read; OCSF mapping ⚠️ not checked). Module-only data (daily cost, metric points, patch runs) lives in tables with the module's prefix: `cost_daily`, `patch_runs`.

**Module layout** (the same shape on both sides):

```
server/kernel/      db.ts · migrate.ts · query.ts (safe list/facets) · http.ts · auth.ts · audit.ts
server/modules/<m>/ module.ts (manifest) · schema.sql · mock.ts · live.ts · routes.ts · *.test.ts
app/src/kernel/     shell · ui/ (shadcn parts) · grid/ · charts/ · palette · providers
app/src/modules/<m>/ index.ts (manifest: nav, routes, resources, commands, overview tiles) · pages
```

Add a feature = add one folder on each side and one line in the module list. The shell builds the menu, the routes, the Refine resources, the command palette and the overview tiles from the manifests.

Rules that keep it safe (from Goal 39 and Astra's inventory): `STRICT` tables; migrations with a version, never "delete the cache file"; WAL with a busy timeout; short transactions, never one held across an AWS call; files `0600` in a `0700` folder outside Git, symlinks resolved first (the two Goal 39 slips).

## 7. Auth and roles on the existing Cognito sign-in

Today (`bridge/cognito.ts`, `bridge/signin.ts`): Cognito proves the e-mail; the local **people list** gives the role (`ops` or `manager`); passkeys also work; the session token lives in `sessionStorage`.

| Layer | Foundation design |
|---|---|
| Who | One `AuthPort` on the server: `actor(request) → { name, role } or refuse`. Adapters: `mock` (sample people, labelled) and `bridge` (today's sign-in). Later: Cognito managed login with a verified JWT |
| Roles | `viewer` (management, read only) · `ops` (requests a change) · `manager` (approves). The server refuses a manager who approves their own request |
| Where the rule lives | **One policy table** (`role × action × resource`). The server enforces it in one middleware; the page reads the same table through Refine's `accessControlProvider` only to hide buttons |
| Later | Cognito groups arrive in the ID token as `cognito:groups` (always an array) ✅ ([docs](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html)). Verify signature, `iss`, `aud`, `exp` and `token_use = id` |

Refine's access control only hides and disables UI ([docs](https://refine.dev/core/docs/guides-concepts/authorization/) ✅). The server check is the real one. Lesson already in `docs/LESSONS.md`: put the role check first, so a test can tell two roles apart.

## 8. The mock/live adapter

| | Goal 39 today | Foundation design |
|---|---|---|
| Separation | a `mode` column + a `lockLive` middleware | **two database files** (`mock.sqlite`, `live.sqlite`), chosen once per request |
| A mixing bug needs | one query that forgets `mode = ?` | opening the wrong file in the one place that opens files |
| Where mock and live differ | in routes and in the page | **only in the collector**: each module has `mock.ts` (seeded, repeatable) and `live.ts` (read-only AWS). Both fill the same tables |
| The page | has its own mode state | asks `/api/meta`; shows the label; the same screens for both |
| The gate | a token | the same token, plus the role check; LIVE is refused unless both pass |

The read path (API, grid, detail, charts) has **no** `if (mode)` at all. That is what lets Codex add a module without touching safety code.

## 9. CopilotKit and AG-UI, later

| Fact | Source |
|---|---|
| Install: `@copilotkit/react-core` + `@copilotkit/runtime`; provider `<CopilotKitProvider runtimeUrl=…>` from `@copilotkit/react-core/v2` | [quickstart](https://docs.copilotkit.ai/quickstart) ✅ |
| The runtime ships a Hono entry: `@copilotkit/runtime/v2/hono` (also `/v2/node`, `/v2/express`) | npm `exports` ✅ · the docs page for it ⚠️ not found |
| Frontend tools: `useFrontendTool`; approval in the chat: `useHumanInTheLoop` (both from `/v2`, zod parameters) | [frontend tools](https://docs.copilotkit.ai/frontend-tools) ✅ · [human in the loop](https://docs.copilotkit.ai/human-in-the-loop) ✅ |
| AG-UI lists AWS Strands Agents and AWS Bedrock AgentCore as supported | [AG-UI](https://docs.ag-ui.com/introduction) ✅ |
| Weight: `@copilotkit/react-core` is 11 MB unpacked and has a `maplibre-gl` peer | npm ✅ → load it in its own lazy chunk |
| Conflict: the runtime depends on `@hono/node-server ^1.13.5`; we pin 2.1.8 | npm ✅ → test before adopting ⚠️ |
| Hook for sharing page state with the agent | ⚠️ name not confirmed today |

**What to build now so "later" is cheap:** each module's manifest lists its **commands** (name, description, zod parameters, handler). Today they feed the ⌘K palette. Later the same list is registered with `useFrontendTool`. The rule "the agent only reads and prepares; a person approves" maps directly onto `useHumanInTheLoop` + our `requests` table.

## 10. Tests

| Layer | Tool | Proves |
|---|---|---|
| Query, filter, refusal | `node:test` + `app.request()` on an in-memory database | each module passes one shared **module contract** (paging, facets, role refusals, mock/live apart) |
| What a person sees | Playwright against the real server | the three core flows, light and dark, desktop and phone |
| Looks | Playwright `toHaveScreenshot()` ✅ ([docs](https://playwright.dev/docs/test-snapshots)) | a changed pixel fails the run |

Screenshot rules, from the docs: baselines are per browser and platform (`…-chromium-darwin.png`) and "run tests in the same environment where the baseline screenshots were generated". Our lane 1 CI is this Mac only, so one platform is enough. To keep them stable: seeded mock data, a fixed clock, bundled fonts (already Fontsource), animations off, and a small `maxDiffPixels`. Update on purpose with `--update-snapshots`, and show the diff in the PR.

## 11. Options

| | A. Evolve this repo | B. Clean slate, headless | C. Clean slate, Ant Design | D. Mantine |
|---|---|---|---|---|
| Stack | Refine core + the repo's Tailwind/Radix parts, on the Goal 39 base | Refine core + shadcn/ui + TanStack Table/Virtual, kernel + modules | Refine + `@refinedev/antd` + antd **5** | Refine + Mantine **5** |
| Keeps | all 13 tab files, bridge, tests, CI | domain logic and executors, moved module by module (Astra's order) | same as B | — |
| Main risk | the new base sits beside 16,800 lines and three storage styles (localStorage, JSONL, SQLite); the shell is tabs with no router | the grid is ours to build; a move takes weeks of small steps | adapter lag (antd 6), a second styling system, generic look | **4 majors behind: do not build** |
| Builder | architect (R2) | architect (R2) | Codex Sol, from `SPEC-C.md` | dropped |

### Draft scorecard (1–5, before prototypes; R2 replaces the guesses)

| Criterion | A | B | C |
|---|---|---|---|
| Looks (management) | 3 | 5 | 3 |
| Ops features | 3 | 4 | 4 |
| Speed with 10,000 rows | 4 | 5 | 4 |
| Code clarity | 2 | 5 | 4 |
| Easy for Codex to add a feature | 3 | 4 | 4 |
| Size | 4 | 5 | 2 |
| Risk and cost of the move | 5 | 3 | 2 |
| **Draft total (35)** | **24** | **31** | **23** |

### R2 scorecard (after prototypes A and B; C is not built yet)

Measured with one script on the two previews, 13 Nov 2026 📏. Pull requests: A [#218](https://github.com/amitkarpe/defense-factory/pull/218), B [#217](https://github.com/amitkarpe/defense-factory/pull/217).

| Measure | A. Evolve | B. Clean slate |
|---|---|---|
| Shared checks (14) | 14 pass | 14 pass |
| Overview ready · first grid row · view change | 389 · 140 · 97 ms | 361 · 344 · 127 ms |
| Row elements in the page, 6,889 rows | 30 | 35 |
| Grid rows in view at 1440 × 900 | 11 | 17 |
| Hand-written lines for the 3 screens | 1,073 | 2,349 (+ 1,665 generated shadcn/ui) |
| To add a feature module | edit 3 shared files | 2 new files + 2 lines |
| Audit trail | Goal 39 `events`, no guard | append-only |
| Old browser tests | 21 failed of 39 run (base: 57 pass) | none to break; 13 tabs still to move |
| Bundle, gzip | 364 KB (old tabs included) | 343 KB |

| Criterion | A | B | Why (R2 evidence) |
|---|---|---|---|
| Looks (management) | 4 | 4 | Both overviews fit one screen with the same tiles and charts. A is calm; B looks like a console. **Amit's eyes decide this row** |
| Ops features | 3 | 4 | Same checks pass. B has 17 rows in view (A: 11), arrow-key menus, real icons, a Requests screen |
| Speed with 10,000 rows | 5 | 5 | Both far below one second |
| Code clarity | 2 | 5 | B: kernel + module list. A: three shared files grow with every feature |
| Easy for Codex to add a feature | 3 | 4 | B: 2 files + 2 lines. Minus one: shadcn/ui 4 is newer than an agent's memory (one fault found) |
| Size | 4 | 4 | Almost equal. The R1 guess (B much smaller) was wrong: router, Radix, cmdk and icons add about 60 KB gzip |
| Risk and cost of the move | 4 | 3 | A moves nothing, but breaks old browser tests. B must move 13 tabs and about 50 bridge routes in steps |
| **Total (35)** | **25** | **29** | C (Ant Design, Codex Sol) is still to come |

**Recommendation after R2: B's structure, built inside this repository, with the old app running until each part has moved** (Codex Astra's 8-step order). A showed that the grid idea is cheap everywhere, and that "evolve" keeps the two weak points that Goal 40 wants to end: no module system and a weak audit trail.

### R3 comparison (A, B and C measured the same way, 13 Nov 2026) 📏

Production builds, one throw-away mock database each, 12,000 rows, 5 interleaved rounds, medians. Scripts: `proto-kit/measure.mjs`, `r3.mjs`, `ease.mjs`. Raw results and screenshot sheets: branch [`proto/r3-evidence`](https://github.com/amitkarpe/defense-factory/tree/proto/r3-evidence/docs/foundation/r3). C is pull request [#220](https://github.com/amitkarpe/defense-factory/pull/220) by Codex Sol. **These numbers replace the R2 dev-server numbers above.**

| Measure | A. Evolve | B. Clean slate, shadcn/ui | C. Clean slate, Ant Design 5 |
|---|---|---|---|
| Shared checks (14) | 14 | 14 | 14 |
| Cold open of the grid address | 171 ms | 157 ms | 235 ms |
| First row after a menu click | 94 ms | 127 ms | 162 ms |
| Filter (a saved view) | 54 ms | 71 ms | 145 ms |
| Jump to a random row, until loaded (median) | 110 ms | 113 ms | 84 ms |
| Jumps that never finished loading (of 100) | 0 | 0 | **10** |
| Page-border positions that loaded (of 20) | 20 | 20 | **0** |
| Fast scroll: frame time median · worst | 16.6 · 19.4 ms | 16.6 · 19.8 ms | 16.6 · 35.4 ms |
| Empty rows during the fast scroll | 2.4% | 3.7% | 9.0% |
| Grid rows in view at 1440 × 900 | 11 | 17 | 9 |
| JS, gzip (first load) | 364 KB | 343 KB | **576 KB** |
| Runtime packages installed | 116 | 161 (385 with the shadcn command-line tool) | 240 |
| Page code to own | 65 KB | 105 KB + 51 KB generated | 66 KB |
| Ease test: a Region column and filter | 2 files, 6 lines | 3 files, 6 lines | 2 files, 4 lines |

| Criterion | A | B | C | Why (R3 evidence) |
|---|---|---|---|---|
| Looks (management) | 4 | 4 | 4 | All three overviews fit one screen. To my eye C's overview is the most polished. **Amit's eyes decide this row** |
| Ops features | 3 | 4 | 3 | C: 9 rows in view, one value per filter, empty rows at page borders. A: hand-made parts. B: 17 rows, multi-value filters, a Requests screen |
| Speed with 10,000 rows | 5 | 5 | 4 | All far below one second. C is the slowest on three of four times and has the page-border fault |
| Code clarity | 2 | 4 | 3 | B was 5 in R2. Minus one: my lines are long and dense, and B is the most code to own |
| Easy for Codex to add a feature | 3 | 4 | 4 | The small feature needs 4 to 6 lines everywhere. B has the module list; C has parts that an agent knows from memory |
| Size | 4 | 4 | 2 | C is 68% larger than B |
| Risk and cost of the move | 4 | 3 | 2 | C is B's move plus Ant Design 5 (6 is current), a React 19 patch package and one pinned transitive package |
| **Total (35)** | **25** | **28** | **22** | |

**Code clarity, for a new agent**

- **A.** Easy: 8 small files in `app/src/console/` and one server file; the grid's columns and filters are short lists. Confusing: the console sits inside a 16,800-line app with three storage styles; `App.tsx` picks the tab from the address; one server file holds schema, seed, queries, rules and routes; the audit lines share Goal 39's `events` table. The code does not say where a new feature goes.
- **B.** Easy: the folders answer "where does it go" (`kernel/` and `modules/<name>/`, on the page and on the server); a module is 2 files and 2 list lines; one policy table on the server feeds every permission check. Confusing: 1,665 generated shadcn/ui lines are ours to own and are newer than an agent's memory; the grid loader is our own code; 135 lines are longer than 160 characters.
- **C.** Easy: 5 flat, formatted files (no long lines); every part is a well-known Ant Design part; the server is B's kernel and modules with small additions. Confusing: the role names are checked in 7 places in the page, not in one policy; 24 `any` types; the grid depends on an inner Ant Design class name and on the adapter's one-page `useTable` (the cause of the page-border fault); 634 lines of own CSS beside the kit's theme tokens; the menu and routes are fixed in `main.tsx`.

**Recommendation after R3: unchanged. B's structure, built inside this repository, with the old app running until each part has moved.** New in R3: Codex Sol reused B's server for C without changing its structure, so the server choice does not depend on the page kit. Take from C: formatted code, the filter bar built from one list, and its server additions.

## 12. Not checked (do not rely on these)

- The Hono adapter page in the CopilotKit docs, and the hook that shares page state with the agent.
- MUI X Data Grid: which features are Pro/Premium today.
- OCSF as the successor of the Security Hub finding format.
- TypeScript 7 and React Router 8 with Refine 5.0.12 (the Refine router package asks for React Router 7).
- Whether the unreleased September Refine commits will ship, and when.
- `shadcn/ui` Command and Chart pages (used from memory; the packages `cmdk` and `recharts` were checked).
- The move itself (13 tabs, about 50 bridge routes): no prototype measured it.
- Ant Design 6 with Refine: C uses Ant Design 5.29 because the Refine adapter asks for it.
- Keyboard and screen-reader use of the three grids: not compared.
- A's old browser tests: the run was stopped at 67 of 86. The last 19 were not run.
- Build time of A against B: not comparable. A was built second, with B's logic already worked out.
