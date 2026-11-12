# Goal 40 — prototype B: clean slate (never merge)

Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214) · spec: `docs/foundation/SPEC-C.md` on `proto/research` · **mock data only, this Mac only**.

| | |
|---|---|
| Idea | A new foundation: a small **kernel** and **modules** on both sides |
| Page | React 19 · Vite 8 · Refine 5 **headless** (data, access, notifications) · shadcn/ui parts copied in · TanStack Virtual · Recharts |
| Server | Hono on Node · `node:sqlite` (no ORM, no native add-on) · loopback only |
| Data | 12,000 seeded findings from `docs/foundation/proto-kit/mockdata.ts` (the same for A, B and C) |

## Run

```bash
cd server && npm ci && node index.ts        # 127.0.0.1:4471, SQLite file outside Git
cd app && npm ci && npx vite                # http://127.0.0.1:4470
cd server && node --test                    # 13 contract tests
```

Or `~/git/manager/scripts/preview up proto-b origin/proto/b-clean 4462`.

## Layout

```
server/kernel/     db · module (migrations) · query (safe list, facets) · auth (one policy table) · audit (append-only) · http
server/modules/    estate · requests · views · compliance · patching · cost · monitoring
app/src/kernel/    Shell · Palette (⌘K) · session · Refine providers · grid/ (VirtualGrid, filters, selection, URL state)
app/src/modules/   overview · findings · requests · compliance · patching · cost · monitoring
app/src/components/ui/   shadcn/ui parts (generated; ours to edit)
```

## Add a feature module

1. `server/modules/<name>/module.ts`: its migrations, routes and mock collector. Add it to `server/modules/index.ts`.
2. `app/src/modules/<name>/index.tsx`: its menu entry, pages, resources and commands. Add it to `app/src/modules/index.ts`.

The kernel does not change. The menu, the routes, the Refine resources and the ⌘K palette read the module list.

## Rules kept from Goal 39

The server decides (role, two-person rule, frozen revisions, 500 at most); the page only hides buttons. Findings change only through an approved request. Every change writes an audit line that cannot be edited. The fix is a fixed, named command; here it is a mock.
