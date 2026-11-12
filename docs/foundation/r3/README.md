# Goal 40 R3 — evidence (never merge)

Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214). Measured by the architect on 13 Nov 2026 (SGT), on **production builds** of A, B and C, each with its own throw-away mock database. Mock data only.

| File | What |
|---|---|
| `sheet-light.jpg`, `sheet-dark.jpg` | The 3 screens of A, B and C, side by side |
| `results/grid-times.json` | 5 interleaved rounds per option: cold open, first row, filter, search, 20 jumps, 4 page borders, a 240-frame scroll |
| `results/*-shared-read.json`, `*-shared-write.json` | The 14 shared checks (`proto-kit/measure.mjs`) |
| `ease/*-region.patch`, `ease/*-region.png` | The ease test: a Region column and a Region filter, per option. The change was thrown away after |
| `c-border.png` | Option C after a wheel scroll to row 195: the rows after row 200 stay empty |

The scripts are in `docs/foundation/proto-kit/` on the branch `proto/research` (`measure.mjs`, `r3.mjs`, `ease.mjs`, `sheet.mjs`).
