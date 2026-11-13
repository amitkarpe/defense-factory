# How to add a console module

**M1 pattern · 13 Nov 2026.** Start with the Audit module. Keep the old app and bridge unchanged.

| Step | Do this |
|---|---|
| Contract | Put shared types in `console/contract/`; no packages. A saved view is `{id, owner, list, name, state, revision}`; state is `{q, filters, sort, order, columns}`. Store filter values as arrays, including commas in names. Never save a selection, person, mode, header or full URL. |
| Server | Add `console/server/modules/<id>/index.ts`, exporting `ServerModule`; register it in `server/modules/index.ts`. Give it a stable lower-case id. List its HTTP routes in `contract/routes.json`; update integration expectations for module metadata and migration count. |
| Actions | Name actions, never roles. `namedActions({read: [...], write: [...]})` gets their policy rows from `kernel/auth.ts`: reads are open to this Mac; personal writes require a named person. Do not inspect a role or identity header in a module. |
| Reads | `routes(kit)` uses `kit.get('/v1/<id>/…', action, handler)`. The kernel checks HTTP, mode, identity and action first. Use `c.var.actor` and `c.var.read`; a GET changes nothing. |
| Changes | Declare a MOCK-only `kind: 'change'` command with `action`, `input`, `target`, optional `revision`, and `change(tx,input,actor)`. Add SQL migrations only at the end; tables start `<id>_`. Use the supplied transaction, never open a store. The journal commits the change and audit line together. |
| Command call | POST `/v1/<id>/commands/<action-suffix>` with `{input, rev?}` through the handed page kit. It supplies the idempotency key. Read `{command: {state, result}}`; reuse the same key/body to retry the same HTTP request. A changed target is 409. |
| Ownership | Saved-view reads and deletion scope by `actor.name`; never trust an input owner. Save inserts a new view; duplicate owner/list/name is 409. Delete needs the displayed revision and can delete only that person's row. |
| Input | Validate bounded names and the state shape; parameterize every SQL value. State is inert JSON, not SQL. The page normalizes a saved state against its own current filter, sort and column lists before applying it. |
| Page | Add `web/src/modules/<id>/`. Import React, contract types, `kernel/module.ts` and parts from `kernel/ui/index.ts` only. Other modules expose only `api.ts`. No direct network/storage/identity access, no kit imports, classes, colours, sizes or spacing. |
| Attach to a list | A module's `api.ts` can decorate the handed `PageModule` with an optional `Tools` component; compose it in `web/src/modules/index.ts`. No Audit internals are imported. |
| Tools kit | The kernel hands `source`, `mode`, `state`, column names, `apply(state)`, `get`, `post`, and `may(action)`. It owns the URL, column visibility, permissions and selection reset on a changed filter. A tools component owns only its form/list state. |
| UI | Save/use/delete controls use the parts below. In LIVE, hide saved-view controls; every write is refused independently by the server. A person switch reloads the page, dropping the earlier person's state. |
| Finish | Prettier at 110 columns; source-boundary checks; A/D/G plus a save/use/reload/delete browser flow; `./ci.sh`; compare old test results with the base. Screenshots in light/dark. Name every kernel addition in the PR. |

## `kernel/ui` catalogue

| Parts / exports | Use |
|---|---|
| `Button` (`ButtonProps`, `ButtonLook`) | Primary, plain or quiet action; icon and accessible label |
| `Badge`, `Skeleton`, `Tone` | A named state/tone, loading placeholder |
| `Checkbox` | Selection |
| `Menu`, `MenuCheck`, `MenuChoice`, `MenuNote` | Accessible menus, multiple or single choices, empty/loading words |
| `Drawer`, `Fields` | Focus-managed panel and read-only labelled values |
| `SearchField` | Labelled search input |
| `TextField`, `Form` | Labelled name input and a form's shared layout; introduced when saved views need them |
| `Banner`, `EmptyState`, `ErrorState` | Clear warning, empty and failed states |
| `Notes`, `say` | The console's one note area and a short result/refusal |
| `clock`, `time`, `count`, `countOf`, `cx` | SGT/time and number text; kernel class composition (modules add no classes) |
| `SortDownIcon`, `SortUpIcon`, `CheckIcon`, `DownIcon`, `SortIcon`, `AlertIcon`, `PersonIcon`, `DownloadIcon`, `EmptyIcon`, `ListIcon`, `FilterIcon`, `DarkIcon`, `RefreshIcon`, `LogIcon`, `SearchIcon`, `BrandIcon`, `LightIcon`, `NoContactIcon`, `CloseIcon`, `Icon` | Icons through the seam only; use existing icons before adding one |

## Gaps found before slice 5

The original interfaces require role arrays and expose neither list tools nor columns in the query. Small named additions are needed: `namedActions` in auth; optional `ListPage.Tools` and its handed kit; optional validated columns in the existing URL query; `TextField`/`Form` in UI. Keep rendering/spacing in the kernel. These are extensions of existing seams, not a second shell or permission system. Keep this page corrected when a signature differs from the code.
