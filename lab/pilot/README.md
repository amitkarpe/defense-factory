# Pilot inventory

For the read-only pilot in [`docs/discovery/pilot-plan.md`](../../docs/discovery/pilot-plan.md), option A. **No AWS, no bridge, no AI reader.**

```
 your table (outside Git) ──▶ npm run pilot ──▶ console, MOCK ──▶ the four answers
 servers, packages,            (in console/)         Notice page    Fix / Hosted /
 versions, register                                  Not ours / Needs a person
```

| Step | What |
|---|---|
| 1 | Copy [`pilot-inventory.example.json`](pilot-inventory.example.json) to a folder **outside every Git repository** (for example `~/.AGENTS-temp/defense-factory/pilot/inventory.json`). Fill it with your servers, packages, versions and register entries. Roles and product names only: no account numbers. |
| 2 | Optional, for a second source: `lab/tools/alas-refresh.sh` (Amazon Linux) and `node lab/tools/osv-refresh.ts <notice.csv>` (npm, pip, maven). The console never asks the internet itself: only these caches count. |
| 3 | `cd console && DF_PILOT_INVENTORY=<path to your file> npm run pilot` |
| 4 | Open the Notice page and **Read a notice**. The drawer says `Pilot inventory: N servers, M register entries`. Paste or drop a table notice (CSV, JSON). [`advisory-pilot-example.csv`](advisory-pilot-example.csv) is an invented one that gives all four answers. The Sources page shows the age of the two caches. |

**Format.** `servers`: `name`, `os`, `packages` (`name`, `version`, optional `via`: `npm`, `pip` or `maven`). `register`: the same `products` list as the product register (`name`, `also`, `parts`, `patchedBy`: `vendor` or `us`, `owner`, `note`, `version`). Limits: 256 KB, 200 servers, 400 packages a server, 500 products.

**Rules the page keeps**

- The file is read from the path in `DF_PILOT_INVENTORY` at each request (a fixed file needs no restart), on this Mac only. Pilot mode is MOCK only: with LIVE the console does not start. It never goes into Git, an Issue, a pull request or chat.
- A file that cannot be read is **said in the drawer** and a notice is refused. An empty inventory is never used: it would call every package "not ours".
- With no `register`, nothing is called "hosted" or "not ours". A package that no server has goes to a person.
- A notice as free text, a PDF or a mail shows "Could not read" and goes to a person: the AI reader is off.
- A line that cannot be used (a bad name, a package listed twice on one server) is dropped, and the drawer lists it. The drawer shows the lines to a named person only (pick your name at the top): a line can hold a value of the file itself, such as a path. Signed out, it says only that a line was not used.
- A row that the notice alone calls fixed is **not** called safe, even when the inventory shows a higher version: it is "Needs a person (one source only)". The notice is the only source of the fixed version here, and a notice can be wrong. The answers are only as current as your table.
- A notice is **only read**: nothing is recorded and nothing is fixed, and no sample notice is listed. Only the Notice page uses the inventory; the other pages still show their invented sample data.
