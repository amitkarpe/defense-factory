# Console (Foundation M1)

The new foundation, built beside the old app. The spec and the plan are in
[docs/foundation/M1.md](../docs/foundation/M1.md). The old page (`app/`), the bridge (`bridge/`) and the
Estate server (`server/`) are not changed by it.

| Part                                       | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Since                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `contract/`                                | `routes.json`: every route and its one owner. `stores.json`: every store and its one writer. `rules.test.ts`: the layout rules. Tests read the source and fail when the lists and the code disagree                                                                                                                                                                                                                                                                                                                                    | Slices 1, 2a                                                         |
| `server/kernel/db.ts`                      | The only file that names `node:sqlite`. The private folder and files, the writer lock, `tx()` for a change, and a read-only connection for every read                                                                                                                                                                                                                                                                                                                                                                                  | Slices 1, 2b                                                         |
| `server/kernel/mode.ts`                    | MOCK or LIVE, fixed at start (`DF_CONSOLE_MODE`, unset is MOCK)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Slice 2a                                                             |
| `server/kernel/http.ts`                    | The guards, in a fixed order: host and origin, method, the page header, JSON, 1 MB, mode, who acts, role. It also makes the routes of each command                                                                                                                                                                                                                                                                                                                                                                                     | Slices 2a, 2b                                                        |
| `server/kernel/auth.ts`                    | Who acts (MOCK: a sample person. LIVE: the old bridge answers for the session) and the one policy table                                                                                                                                                                                                                                                                                                                                                                                                                                | Slice 2a                                                             |
| `server/kernel/module.ts`                  | What a server module is: an id, its actions, its read routes, its migration steps and its commands                                                                                                                                                                                                                                                                                                                                                                                                                                     | Slices 2a, 2b                                                        |
| `server/kernel/migrate.ts`                 | Migration steps with checksums. An edited step or a newer database stops the start. A module's step may make only names that start with its id                                                                                                                                                                                                                                                                                                                                                                                         | Slice 2b                                                             |
| `server/kernel/audit.ts`                   | Table `events`: the audit lines. Append-only by three triggers, and written only inside a transaction                                                                                                                                                                                                                                                                                                                                                                                                                                  | Slice 2b                                                             |
| `server/kernel/journal.ts`                 | Table `commands`: every change is repeat-safe (`asked`, `approved`, `started`, then `done`, `failed` or `unknown`). A change that ran when the server stopped is `unknown`, and is never run again                                                                                                                                                                                                                                                                                                                                     | Slice 2b                                                             |
| `server/kernel/list.ts`                    | The list contract: pages of up to 200 (`offset`, `limit`, `sort`, `order`, `q`, filters), facets, one revision for each state of the source, and "these lines" for an action on a selection                                                                                                                                                                                                                                                                                                                                            | Slice 3a                                                             |
| `server/kernel/backup.ts`, `server/cli.ts` | `check`, `backup` and `restore`, by hand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Slice 2b                                                             |
| `server/main.ts`                           | The fixed start order: runtime, configuration, folder and lock, mode of the file, migrations, recovery, listener                                                                                                                                                                                                                                                                                                                                                                                                                       | Slice 2b                                                             |
| `server/modules/`                          | One line for each module in `index.ts`. `audit/`: the Audit list (its `api.ts` gives the same log to other modules). `automation/`: the fix types with their earned record, and the fleet settings, from the same log. `notice/`: the sample notices read and matched as the old page does on sample data, and a pasted notice (MOCK only; nothing runs). `people/`: who may act, from the owner's people file (read-only; no e-mail shown). LIVE reads the lab's log and never writes it; MOCK has 12,000 generated lines. No command | Slice 4                                                              |
| `server/test/`                             | Two test modules (commands with a mock provider; a list of 12,000 lines) and helpers. `p3.ts` is test P3, run by `./ci.sh` beside the real bridge. Not part of the server                                                                                                                                                                                                                                                                                                                                                              | Slices 2a to 3a                                                      |
| `package.json`                             | Two runtime packages: `hono` and `@hono/node-server`, both pinned                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Slice 2a                                                             |
| `web/src/kernel/data/`                     | The one door to the console server (`door.ts`), the two Refine seams (list reads and the permission question), and who uses the console                                                                                                                                                                                                                                                                                                                                                                                                | Slice 3b                                                             |
| `web/src/kernel/grid/`                     | The grid: a cache that keeps one revision on screen, the selection, the keys, the address. `ListPage.tsx` draws a list page from a module's definition                                                                                                                                                                                                                                                                                                                                                                                 | Slice 3b                                                             |
| `web/src/kernel/ui/`, `theme/`             | The kit: one folder of parts (Radix below, our tokens above) and one token file. A module imports parts only from `ui/index.ts`                                                                                                                                                                                                                                                                                                                                                                                                        | Slice 3b. The colours are the blue look that Amit chose (Issue #214) |
| `web/src/kernel/shell/`, `module.ts`       | The frame (menu, mode, person, "the server does not answer", the ⌘K palette of pages and commands), and what a page module is: data, with no look of its own                                                                                                                                                                                                                                                                                                                                                                           | Slice 3b                                                             |
| `web/src/modules/`                         | One line for each page module in `index.ts`. `audit/`: the Audit page; `automation/`: the Automation and Fleet pages; `notice/`: the Notice page; `people/`: the People page                                                                                                                                                                                                                                                                                                                                                           | Slice 4                                                              |
| `web/src/test/`, `web/e2e/`                | A test page module and the browser tests G1 to G13 on 12,000 lines. Not part of the page                                                                                                                                                                                                                                                                                                                                                                                                                                               | Slice 3b                                                             |

Run the checks (no AWS): format, types and tests.

```sh
cd console && npm ci && npm run ci
```

The code is formatted with Prettier at 110 columns: `npm run format`.

Start the server (mock mode, this Mac only). Its routes: `/v1/meta`, the Audit list (`/v1/audit/entries`,
`/v1/audit/entries/facets`, and `POST /v1/audit/entries/export` for the selected lines as one file), and the
Automation lists (`/v1/automation/types`, `/v1/automation/fleet`), the Notice list (`/v1/notice/samples`; `POST /v1/notice/read` reads a pasted notice) and the People list (`/v1/people/items`), each with
`/facets`.

```sh
node console/server/index.ts
```

The page (`web/`): this Mac only. It has no proxy, and it calls the console server on the server's own port.

```sh
cd console/web && npm ci && npm run ci    # types, unit tests, build
npm run e2e                               # the browser tests: they build a demo page and start a mock server
```

To look at it with the test list (12,000 lines), start a mock server and the page with the test module:

```sh
node console/server/test/server.ts
cd console/web && DF_CONSOLE_DEMO=1 npm run dev
```

A page module is data: its pages, columns, filters and actions (`web/src/kernel/module.ts`). The kernel draws
it. A module imports only React, its own folder, `kernel/module.ts`, `kernel/ui/index.ts`, the contract and
the shared core; `contract/rules.test.ts` fails when it imports more, or when it writes its own look.

The database: one SQLite file for each mode, outside the checkout, private to this user (folder 0700, files
0600). One server writes to it; a second one stops at start with one line.

```sh
node console/server/cli.ts check                    # the audit lines have no gap and an unbroken hash chain; the triggers and steps are there
node console/server/cli.ts backup <new file>        # a snapshot, while the server runs
node console/server/cli.ts restore <backup> <new file>
```

A module adds a list with one call, `listRoutes(kit, path, action, definition)`. The definition names the
sorts, the filters and the search. An unknown filter or sort is refused, not ignored. A filter's values are one
text, `kind=scan,patch`; a comma inside a value is written `\,` (`contract/values.ts`, used by the page too). Every answer carries
`rev`, the name of one state of the source: the page never shows rows of two revisions as one list, and an
"all matching" selection is refused when the source is at another revision.

A module changes data only through a **command** that it declares. The kernel makes the routes
(`POST /v1/<module>/commands/<name>`, and for an operation `approvals/<name>` and `readbacks/<name>`), checks
the role, and writes the journal and the audit line. In M1 every command is MOCK only: a LIVE server refuses
all of them with "Live changes still run in the old page."

| Variable                                    | Meaning                                                                                                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DF_CONSOLE_MODE`                           | `MOCK` (default) or `LIVE`, exactly. Any other value stops the start                                                                                                   |
| `DF_LAB_NAME`                               | The lab's row in `lab/labs.json`, as for the old page and bridge                                                                                                       |
| `DF_CONSOLE_SERVER_PORT`, `DF_CONSOLE_PORT` | The two console ports, for a preview. A port of another lab is refused                                                                                                 |
| `DF_CONSOLE_NAME`                           | One more name for a MOCK preview on this Mac, under `.localhost` only (`df.localhost`): the page at `http://df.localhost:<page port>`. LIVE refuses it                 |
| `DF_CONSOLE_DIR`                            | The folder of the database. Unset: `~/.cache/defense-factory/console` (MOCK), `~/.local/share/defense-factory/console` (LIVE). A folder inside the checkout is refused |
| `DF_PEOPLE_FILE`                            | LIVE: the owner's people file, read by the People module only. Unset: `~/.config/defense-factory/people.json`, as the bridge                                           |
| `DF_CONSOLE_DEMO`                           | `1` builds the page with the test module beside the real modules, for the browser tests and a preview                                                                  |
| `DF_LEDGER_FILE`                            | LIVE only: the log that the Audit module reads. Unset: the lab's log, by the bridge's own rule                                                                         |
| `DF_APPROVER`                               | `test-agent` makes this server label its approvals `TEST`. Anything else: `HUMAN`. A request cannot name the label                                                     |

In LIVE mode the server asks the old bridge of the same lab who a session is. It makes no other call out.
The Audit module reads the lab's log file on this Mac; a source rule fails when a module writes a file.

Ports: the console page is the lab's page port + 7, the console server is + 8 (`lab/labs.json`).

**When you add or remove a route in the bridge, the pilot plugin, the Estate server or the console server,**
change `contract/routes.json` in the same pull request. The test names the route that is missing.
