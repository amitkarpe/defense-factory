# Console (Foundation M1)

The new foundation, built beside the old app. The spec and the plan are in
[docs/foundation/M1.md](../docs/foundation/M1.md). The old page (`app/`), the bridge (`bridge/`) and the
Estate server (`server/`) are not changed by it.

| Part                  | What                                                                                                                                                             | Since         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `contract/`           | `routes.json`: every route and its one owner. `stores.json`: every store and its one writer. Tests read the source and fail when the lists and the code disagree | Slice 1       |
| `server/kernel/db.ts` | The only file that names `node:sqlite`. Now: the runtime check                                                                                                   | Slice 1       |
| `package.json`        | Development tools only (Prettier, TypeScript). No runtime package yet                                                                                            | Slice 1       |
| `server/`, `web/`     | The kernel, the modules and the page                                                                                                                             | Slices 2 to 5 |

Run the checks (no AWS): format, types and tests.

```sh
cd console && npm ci && npm run ci
```

The code is formatted with Prettier at 110 columns: `npm run format`.

Ports: the console page is the lab's page port + 7, the console server is + 8 (`lab/labs.json`).

**When you add or remove a route in the bridge, the pilot plugin or the Estate server,** change
`contract/routes.json` in the same pull request. The test names the route that is missing.
