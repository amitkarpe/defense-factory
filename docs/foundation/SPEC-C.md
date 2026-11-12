# Goal 40 — prototype spec: three screens, one mock estate

Issue [#214](https://github.com/amitkarpe/defense-factory/issues/214) · phase R2 · written by the architect for **option C** (Codex Sol). Options A and B are built by the architect from this same spec.

**This is a throw-away prototype.** It never merges. Its job is to let Amit and the chief of staff compare options with their own eyes. Build what is here; do not add more.

## 1. Option C in one table

| | Option C |
|---|---|
| Idea | Clean slate, **feature-rich UI kit**: Refine + Ant Design, ops tables and forms out of the box |
| Page | React 19 · Vite 8.2.4 · TypeScript ^5.9 · `@refinedev/core` 5.0.12 · `@refinedev/antd` 6.0.3 · **`antd` ^5.29** (the adapter's peer range is `^5.23.0`; **do not install antd 6**) |
| Charts | `@ant-design/charts` ^2.6, or Recharts ^3.10 if the first is too heavy. Say which and why |
| Server | Hono 4.13.18 · `@hono/node-server` 2.1.8 · `node:sqlite` (no ORM, no native add-on) |
| Branch | `proto/c-antd`, made from **`origin/proto/base`** (an empty branch: one note file, no old code): `git switch -c proto/c-antd origin/proto/base` |
| Pull request | Draft, **base `proto/base`** (not `main`: a clean slate has no history in common with `main`), title `proto(c): Refine + Ant Design (never merge, #214)`, screenshots in the body |
| Preview | `~/git/manager/scripts/preview up proto-c origin/proto/c-antd 4464` |

Use the kit as it is meant to be used. The point of option C is to learn how far Ant Design gets **with little custom code**. Do not rebuild its parts by hand.

## 2. Layout the preview script needs

`scripts/preview` runs these commands, so the branch must have this shape:

```
app/      package.json + package-lock.json   →  npm ci ; npx vite --port <P> --strictPort
server/   package.json + package-lock.json   →  npm ci ; node index.ts
docs/foundation/proto-kit/mockdata.ts         (copied as it is from origin/proto/research)
```

| Variable | Given to | Meaning |
|---|---|---|
| `DF_ESTATE_PORT` | server | port to listen on (page port + 1), on `127.0.0.1` only |
| `DF_ESTATE_ORIGIN` | server | the page origin to allow, for example `http://proto-c.localhost` |
| `DF_ESTATE_DB` | server | the SQLite file. It is outside Git. Create it `0600` |
| `VITE_DF_ESTATE_URL` | page | the server address, for example `http://127.0.0.1:4465` |

The page is opened in two ways: `http://127.0.0.1:<P>/` and `http://proto-c.localhost/` (the named host works only after the local proxy gets an entry; `127.0.0.1` always works). The server must allow **both** origins. Vite must accept the host `proto-c.localhost` (`server.allowedHosts: ['.localhost']`) and bind to `127.0.0.1`.

## 3. The mock estate (the same for A, B and C)

Copy [`docs/foundation/proto-kit/mockdata.ts`](proto-kit/mockdata.ts) from `origin/proto/research`. **Do not change it.** `mockData()` is seeded and gives the same data each time:

| | |
|---|---|
| Accounts | 10, by alias (`payments-prod`, `web-staging`, …). No account numbers |
| Resources | 4,000 (EC2, S3, RDS, Lambda, IAM, SG, EBS, ECR) |
| Findings | **12,000**, from 23 rules in 4 modules: compliance, patching, cost, monitoring |
| Status at start | 6,872 open · 17 requested · 3,710 fixed · 1,401 accepted |
| Requests at start | 3 pending, from `seedRequests(data)` in the same file (12, 4 and 1 findings). Load them after the findings |
| Severity | 1,736 critical · 3,064 high · 3,105 medium · 4,095 low |
| People | Asha Rao and Ben Tan (ops) · Mei Lin and Dev Kumar (manager) · Vera Ong (viewer) |
| Now | fixed at `2026-11-13T00:00:00+08:00`, so charts and screenshots do not change |

On start the server loads `mockData()` into SQLite when the file is empty. All "today", "due" and "last 7 days" numbers use `NOW` from the file, not the clock.

## 4. Server contract

Loopback only. JSON. Every answer for a list has `{ data, total }`. The page sends the acting sample person in the header `x-df-person: <name>`; the server looks up the role in `PEOPLE`. A missing or unknown name is `401`. A role that may not do the action is `403`. **The server decides; the page only hides buttons.**

| Method and path | Who | Does |
|---|---|---|
| `GET /api/meta` | all | `{ mode: "MOCK", now, people }` |
| `GET /api/overview` | all | the numbers of screen 1 (section 5) |
| `GET /api/findings` | all | query: `offset`, `limit` (1–200), `sort`, `order`, `module`, `severity`, `status`, `account`, `type`, `due` (`overdue` or `7d`), `q` (text in title, resource name or id). The **server** filters, sorts and counts |
| `GET /api/findings/facets` | all | for each filter: the values and their counts, with the other filters applied |
| `GET /api/findings/:id` | all | the finding, its resource, account and rule, its request (if any) and its audit lines |
| `GET /api/views` · `POST /api/views` · `DELETE /api/views/:id` | all · ops, manager · owner | saved views: `{ id, name, owner, builtin, state }`; `state` holds filters, sort and visible columns |
| `GET /api/requests` | all | change requests, newest first; `?state=pending` |
| `POST /api/requests` | **ops** | body `{ reason, ids: [{ id, revision }] }` **or** `{ reason, filter: {…} }` for "all that match". 1 to 500 open findings. Freezes the list; sets them to `requested`; writes audit lines |
| `POST /api/requests/:id/approve` | **manager, not the requester** | re-checks every frozen revision. Then the mock fix: findings become `fixed`, revision + 1, and a "re-checked" line is written. One transaction |
| `POST /api/requests/:id/reject` | **manager, not the requester** | body `{ reason }`; findings go back to `open` |

Refuse, with clear words and the right code: more than 500 findings; a finding that is not `open`; a changed revision ("Selection changed. Refresh first."); a requester approving their own request; a viewer writing anything. Unknown sort or filter names are `400`, never passed into SQL.

Tables (minimum): `accounts`, `resources`, `findings`, `requests`, `request_items`, `events` (append-only: `seq, at, actor, role, action, target_kind, target_id, request_id, detail`), `views`. Use `STRICT` tables. Add the indexes the grid needs.

## 5. Screen 1 — Overview (for management)

One screen on a 1440 × 900 laptop, with no scroll. Beautiful first: this is the screen a director sees.

| Part | Content |
|---|---|
| Header (all screens) | Product name · the pill **`MOCK · sample data`** · acting person (a menu of the 5 people, with the role) · light/dark switch · `⌘K` hint |
| 5 number tiles | Open findings · Critical open · Overdue · Due in 7 days · Fixed in the last 7 days. Each has the number, and a small line of change against the 7 days before |
| Chart 1 | Opened and fixed per day, last 30 days |
| Chart 2 | Open findings by module, stacked by severity |
| List 1 | Top 5 accounts by open critical + high |
| List 2 | Approvals waiting: requester, count, age; a manager sees **Review** |

Every tile, bar and row is a link: it opens screen 2 with that filter already set.

## 6. Screen 2 — Findings grid (for ops engineers)

| Need | Must do |
|---|---|
| 12,000 rows | Scroll from the first row to the last with **no page buttons**. Rows are virtual: at most 80 row elements in the page at any time. The total is always shown ("6,872 of 12,000") |
| Columns | Severity · Finding · Resource · Type · Account · Module · Status · Due (with "3 days late" in words) · First seen. Show/hide columns. Click a header to sort (server side) |
| Filters | Module, severity, status, account, type, due; plus text search. Values **and counts** come from `/facets`. Active filters show as chips with ✕. "Clear all" |
| Saved views | 4 built in: **All open** · **Critical and high, open** · **Overdue** · **Waiting for approval**. "Save view" keeps the current filters, sort and columns under a name (in SQLite). Delete your own |
| URL | The filters and sort are in the URL, so a view can be sent as a link |
| Selection | Tick a row · tick all loaded · **"Select all N that match"** (the server expands it) · the count is always shown |
| Bulk action | **Request fix** for the selection: a dialog with the count, the first few names and a reason field. Only for an ops person. More than 500: refuse with clear words |
| States | Loading (skeleton, old rows stay) · no findings at all · no match for these filters ("Clear filters") · server error ("Retry") — four different looks |
| Density | Compact and comfortable |
| Command palette | `⌘K`: go to Overview, Findings, Requests; open a saved view; switch theme; switch person |
| Row click | Opens screen 3 |

## 7. Screen 3 — Finding detail, with requester and approver

Address: `/findings/<id>` (a link that can be shared; reload works).

| Part | Content |
|---|---|
| Header | Title · severity · status · module · "Due in 2 days" or "5 days late" |
| Resource | Name, type, account alias, region, owner |
| Why it matters | The rule's `why` · Expected · Found · the fixed command that would run (`fix`). The page never runs free commands |
| Request box | The state machine below, with the buttons only the right role sees |
| Timeline | The audit lines for this finding, oldest first: who, role, action, time in SGT |

```
open ──(ops: Request fix + reason)──▶ requested ──(manager, another person: Approve)──▶ fixed  (re-checked, in the timeline)
                                          └───────(manager: Reject + reason)────────▶ open
```

The box must show, in words, **who asked, who may approve, and why this person cannot** (viewer; the requester themself; an ops person). Switching the acting person in the header changes the buttons at once.

## 8. Marks the shared scripts need (`data-testid`)

The architect runs one measure-and-screenshot script against A, B and C: [`proto-kit/measure.mjs`](proto-kit/measure.mjs). Run it yourself before the pull request (`node measure.mjs http://127.0.0.1:4464 <out-dir>`; add `--write` only against a throw-away database). Put these on the page:

| `data-testid` | On |
|---|---|
| `mode-pill` | the MOCK pill |
| `person-menu` | the acting-person control: a **click** on it shows the choices, and each choice has `person-<Name with dashes>` (for example `person-Mei-Lin`) and takes a click. A native `<select>` does not work with the script |
| `theme-toggle` | the light/dark switch |
| `nav-overview`, `nav-findings` | the two menu links |
| `tile-open`, `tile-critical`, `tile-overdue`, `tile-due7`, `tile-fixed7` | the 5 tiles |
| `grid` | the scrolling element of the grid |
| `grid-row` | every row element that is in the page |
| `grid-total` | the "N of 12,000" text |
| `grid-search` | the search field |
| `filter-severity` | the severity filter control |
| `view-all-open`, `view-critical-high`, `view-overdue`, `view-waiting` | the 4 built-in saved views |
| `view-save` | the Save view button |
| `select-all-matching` | the "select all N that match" control |
| row checkbox | in each `grid-row`: an element with `role="checkbox"` or an `input[type=checkbox]` |
| `bulk-request` | the Request fix button |
| `request-reason`, `request-submit` | the dialog's reason field and its confirm button |
| `detail` | the detail screen root |
| `approve`, `reject` | the approver's buttons |
| `timeline` | the audit list |

## 9. Report these numbers in the pull request

| Number | How |
|---|---|
| Bundle size | `npx vite build`; total JS and CSS, raw and gzip |
| Lines of code | page and server apart; without lock files and without `mockdata.ts` |
| Custom parts | how many components you wrote yourself, and which Ant Design parts did the work |
| What the kit could not do | each gap, in one line (for example column show/hide, select all that match) |
| Time | from the first commit to the working preview |

Also add 3 screenshots (overview, grid, detail), light theme, 1440 × 900.

## 10. Rules

- **Mock only.** No AWS call, no lab, no secret, no token. Nothing leaves this Mac.
- Loopback only: the server and Vite bind to `127.0.0.1`.
- No account numbers, ARNs or real identifiers anywhere. The sample names in `mockdata.ts` are enough.
- The SQLite file is outside Git, `0600`, in a `0700` folder. Resolve symlinks before you check the path (the Goal 39 lesson).
- Do not touch `main`, Goal 39 branches, or the other `proto/*` branches.
- Free tools only. No paid component (no Ant Design Pro licence is needed; do not add AG Grid Enterprise or MUI X Pro).
- Short, plain words on the page (ASD-STE100 style). Times in SGT.
- One brief = these three screens. When they work under `scripts/preview`, open the draft pull request, post one line on #214, and stop.

## 11. Not in this prototype

Live mode · real sign-in (Cognito, passkeys) · CopilotKit · CSV import · more modules · mobile polish beyond "does not break at 390 px".
