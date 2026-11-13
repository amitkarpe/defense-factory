# Estate pattern: add a resource type, a filter, a screen and a test

> **Retired (Goal 40 M2).** The Goal 39 Estate tab and `server/` are gone. Estate is now the console module
> `console/server/modules/estate/` and `console/web/src/modules/estate/`; add a page as `docs/foundation/MODULE.md` says.
> This page is kept as history.

One page. The Estate tab has three layers, and each job touches one place.

```
server/store.ts   TYPES, FILTERS, the SQLite table, list() and facets()
server/api.ts     GET /estate/resources, GET /estate/facets (loopback, MOCK only until M5)
app/src/estate/   provider.ts (Refine data provider) · controls.tsx · Estate.tsx (the screen)
```

Rules that keep it small: the **server pages, filters and sorts**; the page only asks. The page lists
no types, accounts or findings of its own: it reads them from `/estate/facets`. MOCK and LIVE
never share a query: every read carries a `mode`, and LIVE is refused in one middleware (`lockLive`).

## Worked example: add an `RDS` resource type

1. **Type.** In `server/store.ts` add one entry: `TYPES = { S3: 1000, SG: 20, IAM: 20, EC2: 20, RDS: 20 }`
   (the number is mock items per account). Delete the old cache file (`~/.config/defense-factory/estate.sqlite`);
   it is only mock data and is seeded again on start.
2. **Screen.** Nothing to change. The Type drop-down, the summary line and the item counts come from
   `/estate/facets`, so `RDS` appears by itself.
3. **Test.** In `server/estate.test.ts` change the total in the first test (10,600 becomes 10,800); the facets
   test reads `Object.keys(TYPES)` and needs no change. In `app/e2e/estate.spec.ts` the "10,600 items" line
   changes the same way.
4. **Import (M3).** CSV import must read its allowed types from `Object.keys(TYPES)`, not its own list.

Check it: `cd server && npm test`, then `DF_CI_PORT=4700 ./ci.sh`.

## Add a filter

1. Put the column in the table in `openStore` and in the seed rows.
2. Add its name to `FILTERS` in `server/store.ts`. It is now a query parameter and a facet.
3. Add the same name to the `Facets` type and one `<Select …>` line in `Estate.tsx` (copy the Finding one,
   including its entry in the `filter` state).
4. Test: one `list(db, new URLSearchParams('region=…'))` assertion, one browser step that picks it.

## Add a screen

1. Copy `Estate.tsx` and `provider.ts` to a new folder under `app/src/`. Give the Refine resource a new name,
   and point the provider at a new `GET` route in `server/api.ts` (copy `/estate/resources`; keep `lockLive`).
2. Wrap it in its own `<Refine>`, as `Estate()` does, so screens do not share table state.
3. Add one `<Tab>` and one `<TabPanel>` in `app/src/App.tsx`.
4. Use the page's parts (`Card`, `Button`, `Check`, `Pill` from `ui.tsx`); do not add a new style.
   Selection uses one functional `setSelected(prev => …)` update so a whole page of ticks is kept.

## Add a test (smallest that proves it)

| Changing | Prove it with |
|---|---|
| a query, a filter, a limit | a `node:test` case in `server/*.test.ts` on an in-memory store (`openStore()`) |
| a refusal (LIVE, origin, bad input) | `createApi(db).request(url)` in the same file; check the status code |
| something a person sees or clicks | one step in `app/e2e/estate.spec.ts`, through the real API (CI starts the server on page port + 6) |

Do not add a test for a hypothetical case. Keep MOCK and LIVE evidence apart: a LIVE row must never show in a
MOCK list (the facets test shows how).

## Look

![Estate on a desktop](estate/estate-desktop.jpg)
![Filtered, with 50 rows selected over two pages](estate/estate-filter-select.jpg)
![Estate on a phone](estate/estate-phone.jpg)
