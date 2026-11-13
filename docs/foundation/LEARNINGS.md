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

## R2 prototypes (13 Nov 2026)

| What happened | Learning |
|---|---|
| One mock estate, one server contract and one list of `data-testid` marks were written **before** A and B. One script (`proto-kit/measure.mjs`) then ran the same 14 checks on both (11 read-only, plus 3 write checks with `--write`) | **Write the shared contract and its test marks first.** Options become comparable, and a third builder (Codex Sol) can work at the same time. |
| The script found three real faults in B that `tsc` and 13 server tests did not: a stale role after a person switch, a crash in ⌘K, a doubled error toast | **Type checks are not proof. Drive the real page** through the whole flow (ask → approve → timeline) before any screenshot. |
| Refine caches each `useCan` answer. After "act as Ben Tan" the old person's answer came back, because the provider took the role from a closure | **A permission question must read "who" at the time it is asked**, not when the provider was made. |
| shadcn/ui 4.23 generated a `CommandDialog` without its `Command` root, and wanted a preset name (`-p nova`), unlike older versions | **Read a generated part before you use it.** The generator is newer than the agent's memory. |
| TanStack Table is on 9.x (new API); Refine's adapter pins 8.x. A typed column list (about 40 lines) plus TanStack Virtual did the job | **When a library's major is newer than the adapter, own the small part** and keep only the piece with real value (the virtualizer). |
| One `useList` per visible page of 100, started 80 ms after the page comes into view: 12,000 rows, 30–35 row elements in the page, first row in 0.2–0.35 s | **Windowed loading beats "load all" and beats page buttons.** A fast scroll must not ask for every page it passes. |
| The grid's address text is also the API query and the saved view's state | **One string, three uses.** Saved views cost about 40 lines, and every view is a link. |
| A (evolve) needed 1,073 new lines and touched 9 Goal 39 files. B (clean slate) needed 2,349 written lines plus 1,665 generated ones | **A is cheaper for three screens; B buys a kernel.** A was built second, with B's logic already worked out, so build time is not comparable. |
| A's old kit had 6 parts. The console needed 10 more by hand (menu, filter menu, dialog, toast, router, palette, theme switch, skeleton, text field, badges) | **Count the missing parts, not only the lines.** Hand-made `<details>` and `<dialog>` parts work, but have no arrow keys and no icons. |
| At 1440 × 900 A shows 11 grid rows, B shows 17. The grid code is almost the same | **Density comes from the design tokens** (18 px base, pill shapes, a big tab bar), not from the grid. A calm one-column design and an ops console want different tokens. |
| A's flat `findings` table counted 3,941 resources, not 4,000: a resource with no finding had no row. A test caught it | **A flat table answers only the question it was shaped for.** B's spine (accounts → resources → findings) gave the right number with no extra table. |
| A clean-slate branch cannot be a pull request against `main` (no common history) | **Use an empty base branch** (`proto/base`) and `git merge --allow-unrelated-histories`. Bonus: such a pull request can never reach `main`. |
| `preview up` gives the server only the named origin (`http://proto-b.localhost`), but that host is not in the local proxy yet | **The server also allows `127.0.0.1:<page port>`.** Report the address that was tested, not the one that should work. |
| `rm` and `cp` ask for confirmation on this Mac; each blocked a command for minutes. zsh read `$commit:refs/…` as `$commit` with a modifier | **`command rm -f` and `command cp -f` for own scratch files; `${var}:text` in zsh.** |
| `node:sqlite` refuses a transaction inside a transaction; a shared `.ts` file outside a package is read as CommonJS by `tsc` | **Make `tx()` re-entrant (`db.isTransaction`); give the repo root `"type": "module"`.** |
| A's page opens on a new first tab, and its new server paths start with `/api`. Of the old browser tests, 21 failed and 18 passed when the run was stopped at 67 of 86; the base passes 57 | **"Evolve" is not free: a new first screen and a shared path prefix break tests far from the change.** Give a new server its own prefix, and run the old browser tests before calling an option cheap. |
| The old page asks its bridge for `/api/health` on every load. My test page for A forwarded 20 such calls to the default bridge port. Nothing listened; all were refused. The rule against this was in my memory notes, and I started the page without reading them | **Before starting any page from this repo, block or re-point `/api`.** The measure script now has `DF_BLOCK_PAGE_API=1`. Read the memory notes before the first run, not after. |
| The architect recommended B in R1, then built A and B | **The builder is not a neutral judge.** The numbers come from one script that anyone can run again; the "looks" score is left to Amit's eyes. |

## R3 comparison (13 Nov 2026)

| What happened | Learning |
|---|---|
| The R2 times came from dev servers (first row 140 and 344 ms). On production builds, 5 interleaved rounds, the same options gave 94 and 127 ms | **Compare on production builds, in interleaved rounds, with medians.** One dev-server run is not a comparison. |
| My first jump test used round positions (10%, 50%, 90%). They all fell just before a multiple of 200 rows, so C failed 6 of 8; with seeded random rows it failed 10 of 100 | **Check the sample before you trust a bad result for another builder's work.** Keep the random test and the named edge test apart, and say which is which. |
| C marks only loaded rows with `grid-row`, so "12 row elements" was not comparable with A and B (30 and 35) | **A shared test mark needs an exact meaning** ("every row slot, loaded or not"). The fair number was the count of all page elements. |
| C loads only the page of the top row. Near every 200th row the lower rows stay empty until the next scroll | **A windowed grid must load every page that the viewport touches**, not one "current page". This is a loader bug in the prototype, not a limit of Ant Design (see the independent check below). |
| The small feature (one column, one filter) needed 4 to 6 lines in every option and worked at the first try in all three | **A small feature test measures the "list of columns, list of filters" pattern, which all three share.** The options differ at module size, not at column size. |
| Codex Sol reused B's server (kernel + modules) for C and added to it without changing its structure | **The server foundation and the page kit are two separate decisions.** Reuse by a second builder shows that a part is usable. It does not prove that the part is complete. |
| C's page is formatted, with no line over 160 characters. A and B have 128 and 135 such lines | **Format the code in the real foundation.** Dense lines look short in a line count and cost every later reader and every diff. |
| B lists the shadcn command-line tool under `dependencies`: 385 installed runtime packages, 161 without it | **A generator belongs in `devDependencies`.** Count installed packages, not only the direct list. |
| Sol built C in about 15 minutes after the first commit, with B's server and the shared spec | **A kit that an agent knows from memory is fast to build with.** The cost comes later: 576 KB against 343 KB, and an adapter that is one major behind. |

## R3 independent check (Codex Astra, 13 Nov 2026)

Astra ran the shared scripts again, read-only, and agreed with the structure (B, in this repository). These are its corrections to my comparison. The decision is on [#214](https://github.com/amitkarpe/defense-factory/issues/214#issuecomment-6836385063).

| What the check found | Learning |
|---|---|
| The three previews are development servers. My production numbers came from separate builds, so the reviewer could not repeat them and measured other values (cold open 286 / 395 / 467 ms) | **Give the reviewer the thing you measured.** Serve the production build in the preview, or put the build command in the report. Rank speed only from production builds. |
| `measure.mjs` did not start from the research checkout: it could not find `playwright-core` | **A shared script must start from a clean checkout.** Its header says what it needs and where to run it. |
| The reviewer ran without `--write` and got 11 of 11. My report said 14 of 14 | **Say "11 read-only + 3 write".** A count without its mode cannot be checked. |
| The totals 28 / 25 / 22 are a sum of seven rows with no weights and no pass marks | **A score sum is judgement, not a measured winner.** Set the weights and the pass marks before the measuring, or give no total. |
| C's one loader bug lowered its speed score and its risk score | **Count one fault once.** Keep "loads correctly" apart from "is fast". |
| The cause in C: one `useTable` page of 200 used as the window. Fix: load every page between the first and the last visible row, check again after each answer, drop stale answers after a filter change. Half a day to a day | **Blame the code, not the kit, until the kit is shown to be the cause.** |
| A's bundle also holds the old app. C shows 9 rows because its grid is 360 px high | **Compare only the same scope.** A size or a density number needs its reason beside it. |
| The scorecard had no row for keyboard and screen-reader use, error and stale-data recovery, bulk selection across pages and filters, server-side permission checks, audit integrity, restart and repeat safety, schema changes, or "does the operator finish the task" | **These rows come first in the next scorecard**, with more weight than bundle bytes or a score sum. |
| One column plus one filter is too small a test | **The real ease test is "add a new module with one action", safely.** |
| B's compliance, cost and monitoring modules mostly filter one shared findings table | **A module that only filters a shared table does not prove the module system.** Milestone 1 moves one real feature, with old and new results compared. |
| "13 tabs and about 50 routes" was loose: the old app has 3 top-level tabs in 13 files | **Use the route list from the R0 discovery**, not a round number. |
| Append-only triggers stop an ordinary UPDATE or DELETE, not a person with the file. The mock people header is not sign-in | **Write down what a control does not do**, next to what it does. |

## Foundation M1 build (from 13 Nov 2026)

One line for each slice, or more when the work teaches more: what was harder or easier than [M1.md](M1.md) said.

| Slice | What happened | Learning |
|---|---|---|
| 1. Contracts | The R0 route list missed four routes that the code has (`GET` and `POST /api/fleet`, `POST /api/inbox/pull`, `POST /api/signin/password`). The list in Git was made from the code: 69 routes | **Make an inventory from the code, and let a test keep it true.** A list that a person or an agent copied is stale on the day it is written. |
| 1. Contracts | A "must fail" check of the new test changed a file that was not yet in Git. `git checkout` restored nothing, and the changed list stayed until a `grep` showed it | **Commit before you break something on purpose.** Then undo with Git, and `grep` to confirm. |
| 2a. Authority | The spec said two things that do not fit: "roles appear in one file" and "a module gives its rows of the policy table". Kept both in spirit: a role is named in `kernel/auth.ts` and in each module's `actions.ts`, which is a table with no code. A test reads the source for it | **When two rules of a spec collide, say so in the pull request and choose the one that keeps the goal** (here: a new module is never a kernel change). |
| 2a. Authority | A deliberate break ("accept `live` in lower case") made a test wait without end: the server that had to stop at start stayed up. And a body over 1 MB on a real socket can end as a closed connection, not as a readable 413 | **A "must be refused" test needs its own time limit, and must be tried against the real listener**, not only in-process. |
| 2a. Authority | The two new packages had security fixes this month for the exact parts the kernel uses: the body limit, and a wildcard guard that was skipped for some paths. An "older is safer" pin would have been the unsafe choice | **Read the advisories of a package before you pin it**, and add a test for the class of bug (here: odd forms of a path on a real listener). |
| 2b. Durable state | The spec's two triggers (no UPDATE, no DELETE) did not stop `INSERT OR REPLACE`: it took the place of an audit line, and neither trigger fired. A test that tried five ways to change a line found it | **"Append-only" needs a rule on INSERT too:** a new line must have the next number. Test a control by every way in, not only by the ways the spec names. |
| 2b. Durable state | A module's migration step could drop a kernel trigger. The name check used a word boundary, and `events_no_delete` is one word | **Allow only what is yours** (names that start with the module's id), not "everything but the kernel's names". |
| 2b. Durable state | A test that started the real server wrote two empty database files in the real home folder. Later, one deliberate break left a database folder in the checkout, and the 20 breaks after it "failed" for that reason, not for their own | **A test process gets a temporary `HOME`, and a test cleans up in `finally`.** A run of deliberate breaks must check that the tree is clean after each break, or its results prove nothing. |
| 2b. Durable state | The review (Codex) found what the path tests missed: they checked the folder for symbolic links, and not the file in it. A linked database file put the database inside the checkout, and gave two folders two locks for one database. The same gap was in the backup's destination | **Check the last part of a path as hard as the folder:** the file, the lock and the sidecar files. A lock is only as good as the names it stands for. |
| 2b. Durable state | A command whose end state could not be stored (the module's write broke after the provider answered) stayed `started` until the next start. Recovery ran only at start | **Every way out of a step needs an end state.** Ask "what if the last write fails" for each write, not only "what if the process dies". |
| 3a. List contract | The spec asked for a counter that the kernel moves with every change of a table. None was needed: the kernel already writes an audit line in the same transaction as every command, so the number of the last line is the revision | **Before you add state, look for a number that already moves with every change.** |
| 3a. List contract | The list keeps the rows of one revision in memory. Kept by the list's definition alone, one database would have got the rows of another with the same revision name. A test with two databases showed it before it shipped | **Key a cache by everything its answer depends on, and test it with two instances**, not one. |
| 3b. Page and grid | The first grid kept one cache and a flag that closed it when the filter changed. One cache for each question needed no flag: a late page of the old filter has no way to the screen | **Make the wrong state impossible before you guard against it.** The guard is the part that a later change forgets. |
| 3b. Page and grid | 47 deliberate breaks, one at a time: 44 failed a test. Three passed: a late failure after the list changed, a late answer to "which revision", and the grid's own look for changes every five seconds (the test clicked the button for it) | **A run of deliberate breaks finds the test that was not written.** Break each control once before the review, and add the test, not an excuse. |
| 3b. Page and grid | The test helper "the grid is loaded" said yes for a grid that did not know its list yet (0 of 0 rows). Fast key presses in a menu fell on one item, because the kit moves the focus a moment later. The accessibility check passed until it ran with the menu open | **A "ready" helper says what ready means** (the total is known, nothing is busy, the rows fill the view). **Check the keyboard and the screen reader with every layer open:** menu, detail, empty page. |
| 3b. Page and grid | Refine is used for two seams (list reads, the permission question). Measured with a stand-in of 20 lines: it costs 43 KB of the 189 KB page (gzip) and 32 of the 119 runtime packages. Its usage report is off, and a test fails when the page asks anything outside this Mac | **Measure what a fixed choice costs when you use little of it, and write the number beside the choice.** Then the next decision has a fact, not a feeling. |
