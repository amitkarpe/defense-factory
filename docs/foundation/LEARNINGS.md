# Goal 40 — learnings

Kept by the architect while working on Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214). One line per learning: what happened, then the rule. Times are SGT.

## R1 research (13 Nov 2026)

| What happened | Learning |
|---|---|
| `npm view <pkg> peerDependencies` showed in one minute that the Refine adapters need antd 5, Mantine 5 and MUI 6, while the kits are on 6, 9 and 9 | **Check peer ranges before comparing "framework + kit" options.** The adapter, not the kit, sets the version you get. |
| The GitHub API showed Refine's last npm release was 7 months ago; the other candidates shipped this week | **Check release dates, not stars.** A fixed choice can stay fixed and still be kept thin. |
| Docs landing pages gave no facts (CopilotKit home, Cloudscape dashboard); the package `exports` field did | **For "does X support Y", read the package (`npm view … exports`), then the docs.** |
| Five tiny Vite apps gave real bundle numbers in about two minutes | **Measure size; do not quote it.** Keep the method in the document so it can be repeated. |
| A summary model answered "not covered on this page" several times | **Mark it "not checked" and move on.** A guess in a research file is worse than a gap. |
| `node -e` proved FTS5, JSON, STRICT and generated columns in `node:sqlite` in one line | **A local one-liner beats a docs search** for "does my runtime have it". |
| Goal 39 keeps MOCK and LIVE apart with a `mode` column that each query must remember | **Make "never mixed" physical** (two files), not a convention. |
