# Defense Factory page

Step 1 of `GOALS.md`: the calm page on **sample data**. Nothing here talks to AWS.

```
drop advisory -> affected servers -> Approve once -> fix runs -> re-check -> proof page
```

## Run it

```bash
cd app
npm install
npm run dev
```

Then open http://127.0.0.1:4400. The page listens on this Mac only.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the page |
| `npm test` | Checks the reading, matching and re-check logic |
| `npm run build` | Type-checks and builds |

## What is real and what is sample

| Part | State |
|---|---|
| Reading CSV and JSON advisories | Real code |
| Matching, grouping, "needs a person" | Real code, on invented servers (`src/data/sample.ts`) |
| Approve, Decline, plan fingerprint | Real code |
| Running the fix and checking again | **Mock provider**. Changes nothing anywhere |
| Audit log | Kept in this browser only |

Advisory columns: `cve, package, fixed_version, severity, title`. Common other names are accepted.

## Where things are

| Path | Job |
|---|---|
| `src/core/advisory.ts` | Reads advisory files |
| `src/core/match.ts` | Finds affected servers and builds the fix groups |
| `src/core/run.ts` | Runs an approved plan through a provider; holds the re-check rule |
| `src/core/ledger.ts` | The log behind the Audit tab |
| `src/tabs/` | The three tabs and the proof page |
| `src/ui.tsx` | Small local components in the shadcn/ui style |

The lab steps replace the mock provider and the sample servers. The page itself should not need to change.
