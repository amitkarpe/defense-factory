# Option C — Refine + Ant Design

Goal 40, [#214](https://github.com/amitkarpe/defense-factory/issues/214). **Throw-away comparison. Never merge.** Mock only; no AWS, lab, credentials or token.

Preview: **http://127.0.0.1:4480/**, API on loopback port 4481. Started through the manager's `preview up proto-c origin/proto/c-antd 4480` command. The preview remains at the pristine seed; all test writes use a separate disposable database.

The current brief overrides SPEC-C's defaults: this branch starts at `origin/main`, PR base is `main`, title is “Goal 40 option C (Refine + Ant Design)”, port is 4480. The new page entry is `app/proto/main.tsx`; inherited app/bridge files are not imported, built or served. The prototype CI runs this prototype's checks, not the old application's tests. Nothing on main or the Goal 39 branches was changed.

## Three screens · light · 1440 × 900

| Overview | Findings grid | Detail and approval |
|---|---|---|
| ![Overview](shots/c-overview-light.png) | ![Findings grid](shots/c-grid-light.png) | ![Finding detail](shots/c-detail-light.png) |

Screenshots are from preview source `9a5ff6f`, visually inspected. Later commits add only CI, these reports and images; application/server code is unchanged. The page accepts the named `.localhost` host and the API allows that origin; the verified entry is the IP URL above. The launcher does not configure the separate named-host proxy.

## Measured checks

Measured 13 Nov 2026, 02:49–02:51 SGT, Chrome at 1440 × 900. Timing is one development-server run, not an averaged benchmark.

| Check | Result |
|---|---|
| Shared A/B/C checks, unchanged script | **14 / 14 pass**; 11 read-only on the managed preview, all 14 including the 3 write checks on a disposable copy |
| Additional SPEC-C browser checks | **9 / 9 pass** |
| Server contract tests | **16 pass**; 13 inherited from B, 3 added for C |
| `DF_CI_PORT=4700 ./ci.sh` | Passed at 02:51 SGT; type checks, build, server tests, shared score and extra browser checks |
| Overview ready | 377 ms |
| First grid row | 283 ms |
| Saved view changes rows | 199 ms |
| Native virtual table DOM rows while scrolling | **12 at most** (limit 80), loaded final row reached |
| Fully visible grid rows at 1440 × 900 | 9 (native table plus filters and actions) |
| All 12,000 findings | Unfiltered total checked; final row is F-12000; virtual row bound checked |
| Overview needs a scroll | No |
| Browser errors / external browser requests | 0 / 0 |
| 390 px smoke check | No horizontal overflow |
| Preview SQLite / parent directory | 0600 / 0700, outside Git; aliases and dangling links tested |

The extra checks cover saved-view persistence and owner deletion, column persistence, header sort, density, all 12,000 rows, server refusal above 500, no-match/error/retry, command palette/person/theme/role changes, overdue-within-today wording and the narrow viewport. Some are combined in one check. Results: [preview](results/c-preview.json), [shared write run](results/c-shared-write.json), [extra checks](results/c-extra.json).

## Size and code

| Measure | C |
|---|---|
| Bundle JS, raw / gzip (`vite build`) | **1,886.19 KB / 576.19 KB** |
| CSS, raw / gzip | **11.98 KB / 3.55 KB** |
| Combined, raw / gzip | **1,898.17 KB / 579.74 KB** |
| Page TypeScript/TSX | 1,763 lines; 54,289 characters; 5 files |
| Styling | 634 lines; 11,187 characters; 1 file |
| Server | 630 lines; 39,500 characters; 18 files |
| Custom UI compositions | 8: Console, Frame, ErrorState, Overview, BadgeCount, Findings, RequestDialog, Detail |
| First commit → working managed preview | About 15 minutes (02:27:45 → verified 02:42 SGT) |

Worktree/build work began at 02:18 SGT. Source counts exclude lock files, shared mock data, tests and inherited unused legacy files. Formatting uses Prettier; character counts are included to avoid rewarding dense lines. B reports 343 KB JS gzip plus 13 KB CSS gzip in [PR #217](https://github.com/amitkarpe/defense-factory/pull/217); C's complete bundle is larger. This prototype has one unsplit JS bundle.

## What Ant Design did

Refine core owns the data provider and query cache. The Ant Design adapter's `useTable` supplies server paging and native Table props. Ant Design supplies the virtual Table, row selection, sort headers, filter Selects, column popover/checkboxes, Layout/Menu, Dropdown, Modal, inputs, alerts, skeletons, empty states, notifications, cards, statistics, lists, descriptions, timeline, theme switch and density control. No copied or custom primitive component library.

**Recharts 3.10.1** is the spec's permitted lighter chart option: it keeps the chart library aligned with B and avoids adding AntV. Versions: React 19.3.1, Vite 8.2.4, Refine core 5.0.12, Refine Ant Design adapter 6.0.3, Ant Design **5.29.3**. Ant Design's official React 19 patch is installed. A compatible `path-to-regexp` 8.4.0 override fixes the adapter's vulnerable transitive dependency; npm audit reports zero vulnerabilities.

## Kit gaps and learning

| Gap | Code still needed |
|---|---|
| Virtual is not infinite server scrolling | A 200-row window cache, placeholder slots and scroll-to-page mapping. Native row estimates and CSS heights must agree; keep the end anchored as rows arrive |
| Saved views / shareable URL | Own persisted view state, filter chips and URL handling |
| Select all matching | Server expansion of the exact filter; frozen revisions and a 500-item limit |
| Command palette | Compose Ant Design Modal, Input and List; no new command library |
| Domain approval rules | Server role checks, different approver, transaction, append-only audit and readback; a UI kit cannot supply this policy |

The server is reused from option B at `15c124f`, with attribution here. C adds due facets, fixed-seven/request drill-throughs, own-key query validation, safe exact-filter expansion, a 409 stale-selection response, and stronger private-path/sidecar checks. The shared mock file is byte-identical to `origin/proto/research` (blob `2bebdcc7430bda3e26e3cb9053af621be990f8f0`).

The kit provides much of the interaction work, but the native table still needs careful integration for arbitrary scrolling. The bundle and visible-row density are the main comparison costs. This is evidence for the architect's R3 decision, not a production-ready foundation or a winner selection.

## Repeat

Install with `npm --prefix app ci` and `npm --prefix server ci`. Run `DF_CI_PORT=4700 ./ci.sh`. It builds/checks the prototype and runs the unchanged shared script with `--write` against a fresh private database, then the 9 extra checks. It stops only its own test services. Evidence goes under `~/.AGENTS-temp/defense-factory/g40-c/`.

No live implementation, AWS calls, CSV, real sign-in or CopilotKit was added. The managed preview is intentionally kept for the comparison.
