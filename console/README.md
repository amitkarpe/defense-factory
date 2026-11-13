# Console (Foundation M1)

The new foundation, built beside the old app. The spec and the plan are in
[docs/foundation/M1.md](../docs/foundation/M1.md). The old page (`app/`), the bridge (`bridge/`) and the
Estate server (`server/`) are not changed by it.

| Part                      | What                                                                                                                                                                                                | Since         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `contract/`               | `routes.json`: every route and its one owner. `stores.json`: every store and its one writer. `rules.test.ts`: the layout rules. Tests read the source and fail when the lists and the code disagree | Slices 1, 2a  |
| `server/kernel/db.ts`     | The only file that names `node:sqlite`. Now: the runtime check                                                                                                                                      | Slice 1       |
| `server/kernel/mode.ts`   | MOCK or LIVE, fixed at start (`DF_CONSOLE_MODE`, unset is MOCK)                                                                                                                                     | Slice 2a      |
| `server/kernel/http.ts`   | The guards, in a fixed order: host and origin, method, the page header, JSON, 1 MB, mode, who acts, role                                                                                            | Slice 2a      |
| `server/kernel/auth.ts`   | Who acts (MOCK: a sample person. LIVE: the old bridge answers for the session) and the one policy table                                                                                             | Slice 2a      |
| `server/kernel/module.ts` | What a server module is: an id, its actions, its routes                                                                                                                                             | Slice 2a      |
| `server/modules/`         | One line for each module in `index.ts`. None yet                                                                                                                                                    | Slice 4       |
| `server/test/`            | A test module and helpers. Not part of the server                                                                                                                                                   | Slice 2a      |
| `package.json`            | Two runtime packages: `hono` and `@hono/node-server`, both pinned                                                                                                                                   | Slice 2a      |
| `web/`                    | The page                                                                                                                                                                                            | Slices 3 to 5 |

Run the checks (no AWS): format, types and tests.

```sh
cd console && npm ci && npm run ci
```

The code is formatted with Prettier at 110 columns: `npm run format`.

Start the server (mock mode, this Mac only). It has one route until slice 4: `/v1/meta`.

```sh
node console/server/index.ts
```

| Variable                                    | Meaning                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `DF_CONSOLE_MODE`                           | `MOCK` (default) or `LIVE`, exactly. Any other value stops the start   |
| `DF_LAB_NAME`                               | The lab's row in `lab/labs.json`, as for the old page and bridge       |
| `DF_CONSOLE_SERVER_PORT`, `DF_CONSOLE_PORT` | The two console ports, for a preview. A port of another lab is refused |

In LIVE mode the server asks the old bridge of the same lab who a session is. It makes no other call out.

Ports: the console page is the lab's page port + 7, the console server is + 8 (`lab/labs.json`).

**When you add or remove a route in the bridge, the pilot plugin or the Estate server,** change
`contract/routes.json` in the same pull request. The test names the route that is missing.
