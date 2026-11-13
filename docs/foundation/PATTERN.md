# How to add a module to the console

One page. Copy the Audit module (`console/server/modules/audit`, `console/web/src/modules/audit`), which only reads, and the test module "lines" (`console/server/test/lines.ts`, `console/web/src/test/lines.ts`), which has a command. The spec is [M1.md](M1.md). This file grants no authority; `POLICY.md` does.

## The steps

| # | Where | What you write |
|---|---|---|
| 1 | `console/server/modules/<id>/actions.ts` | The module's rows of the policy table: `'<id>.read': ['reader', 'ops', 'manager']`. A role is named here and nowhere else in the module |
| 2 | `console/server/modules/<id>/index.ts` | A `ServerModule`: `id`, `actions`, `routes(kit)`, and when it stores something `migrations` and `commands` |
| 3 | `console/server/modules/index.ts` | One line: the module in the list |
| 4 | `console/contract/routes.json` | Every route of the module, owner `console`. A test names a route that is missing. A new store goes in `stores.json` |
| 5 | `console/web/src/modules/<id>/index.ts` | A `PageModule`: its pages as data (`kernel/module.ts`). No colour, no size, no class |
| 6 | `console/web/src/modules/index.ts` | One line: the page module in the list |
| 7 | `console/server/modules/<id>/*.test.ts`, `console/web/e2e/<id>.spec.ts` | Tests of what the module does: its list, its refusals, its page |

Then: `cd console && npm run ci`, `cd console/web && npm run ci && npm run e2e`, and `./ci.sh` before the pull request.

## Reading

```ts
routes: (kit) => {
  listRoutes(kit, '/v1/<id>/entries', '<id>.read', list); // pages, facets, one revision
  kit.query('/v1/<id>/entries/export', '<id>.export', async (c) => {
    const { rows } = await selected(c, list); // the server decides the selection again
    return c.json(rows);
  });
};
```

- A list is a `ListDef`: `rev`, `rows`, `id`, `sorts`, `defaultSort`, `filters`, `search` (`kernel/list.ts`).
- A handler learns who acts from `c.var.actor`, and reads the database through `c.var.read`. It never reads a header.
- `kit.mode` says MOCK or LIVE. A module picks its source by it once, at start.

## Changing

A module changes data only through a **command** that it declares. The kernel makes the route (`POST /v1/<id>/commands/<name>`), checks the role, the idempotency key and the revision, and writes the journal line and the audit line in the same transaction.

```ts
const save: ChangeCommand<View> = {
  kind: 'change',
  action: 'views.save', // the route is /v1/views/commands/save
  modes: ['MOCK'], // M1: every command is MOCK only
  input: (raw) => check(raw), // throws Refusal(400); returns only what the command uses
  target: (input) => `view:${input.name}`,
  change: (tx, input, actor) => tx.run('INSERT INTO views_saved …', input.name, actor.name),
};
```

- Tables are the module's own, named `<id>_…`, made by `migrations` (SQL steps; the list only grows).
- The page sends a command with `kit.post(path, { input, rev })`. The kernel adds the key.
- In LIVE every command is refused in M1. A module does not work around that.

## The page

A page is a `ListPage`: `path`, `title`, `icon`, `source`, `columns`, `filters`, `search`, `detail`, `actions`, `empty`. The kernel draws it: the grid, the keys, the selection, the error and empty states. An action is a button of the selection bar; it shows only for a role that has its `action`.

## The parts (`console/web/src/kernel/ui`)

A module imports parts and icons from `kernel/ui/index.ts` only. **Add a part only when a module needs it, and add it to this list in the same pull request.**

| Part | For |
|---|---|
| `Button` (`primary`, `plain`, `quiet`) | An action |
| `Badge`, `Skeleton` | A short state with a tone (`plain`, `info`, `ok`, `warn`, `danger`; red is a real problem only); a row that is loading |
| `Checkbox` | A tick box (native) |
| `SearchField` | The search of a list |
| `Menu`, `MenuCheck`, `MenuChoice`, `MenuNote` | A filter menu, the person menu |
| `Drawer`, `Fields` | The read-only detail |
| `Banner`, `EmptyState`, `ErrorState` | "The server does not answer"; nothing here; could not load |
| `Notes`, `say` | A short note after an action |
| `count`, `countOf`, `time`, `clock`, `cx` | One way to write a number and a time |
| Icons | `BrandIcon`, `ListIcon`, `LogIcon`, `DownloadIcon`, `FilterIcon`, `SearchIcon`, `RefreshIcon`, `EmptyIcon`, `AlertIcon`, `PersonIcon`, `CloseIcon`, `CheckIcon`, the sort icons, `LightIcon`, `DarkIcon`, `NoContactIcon` |

The look is in `kernel/theme/tokens.css` (Amit's blue look). A module never names a colour or a size.

## The rules that a test checks (`console/contract/rules.test.ts`)

- A module imports the kernel, the contract, `app/src/core`, itself, and another module's `api.ts`. From Node: `fs`, `os` and `path` only.
- A module writes no file, starts no process, and makes no AWS call.
- A role is named only in `actions.ts`. A handler reads no header that says who acts.
- A page module imports only React, itself, `kernel/module.ts`, `kernel/ui/index.ts`, the contract and `app/src/core`, and it writes no look.

## What the kernel does not have yet

The Audit module only reads, so these were not built. The first module that needs one adds it to the kernel in its own pull request, and names it there:

- an action that is not on a selection (for example "Save this view"), and a text field for its name;
- a page that is not a list;
- the page's own read of something that is not a list (for example the saved views of a list).
