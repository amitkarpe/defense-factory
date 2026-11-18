# Defense Factory MOCK runtime guide

Reconciled17Nov2026,10:27SGT from Claude's verified local guide844805f. Commands/counts below are historical observations at that checkout, not new executions or universal current counts. Read the current pinned source and GROK_CHIEF_HANDOFF.md for scope/ownership. Explicit MOCK only for this reconciliation; no AWS is authorized.

## 1. The one answer

| Question | Answer |
|---|---|
| What runs | The **console**: a Node server (Hono) plus a Vite page. Mode **MOCK** (sample data, no AWS, no bridge) unless you ask for LIVE |
| Where the code is | `origin/main` of `amitkarpe/defense-factory` (private). Work on a **git worktree of your own**, never in another session's checkout |
| System | This Mac only. Everything binds to loopback `127.0.0.1`. Node `v26.12.1` (runs `.ts` files directly; no build step for the server). npm |
| URL of the page | **http://127.0.0.1:4400/** (MOCK and LIVE use the same page port) |
| URL of the console server (API) | **http://127.0.0.1:4408/** (for example `/v1/meta`) |
| Start command | The explicit isolated launch in section3, from your owned checkout's console directory; no inherited LIVE/shared data or ports |
| Not DF | `http://df.localhost/`, `claude-df.localhost`, `codex-df.localhost`, `proto-a.localhost`, `proto-b.localhost` (section 5) |

## 2. One-time setup in a checkout (four installs; verified)

```sh
git -C ~/git/defense-factory fetch origin
git -C ~/git/defense-factory worktree add ~/git/worktrees/defense-factory/<your-name> -b <your-branch> origin/main
cd ~/git/worktrees/defense-factory/<your-name>
(cd app && npm ci) && (cd bridge && npm ci) && (cd console && npm ci) && (cd console/web && npm ci)
```

Why four: the console server imports `app/src/core`; the bridge test needs `bridge/`. Skipping `app` stops the server at start (`Cannot find package 'read-excel-file'`, seen by me). Each checkout needs **its own** `node_modules`; a link to another checkout is refused by `ci.sh` and can empty the other checkout (`docs/LESSONS.md`, 2026-11-14).

## 3. Run (MOCK)

For each new run, explicitly set DF_CONSOLE_MODE=MOCK and use a fresh task-owned DF_CONSOLE_DIR outside Git. Preserve other workers' ports/data. Historical commands below assume the guide's default MOCK environment.

From the owned checkout's console directory, set the three DF_TASK variables to the existing allocation you own and ports checked free immediately before launch. These required inputs fail closed if unset. The data folder is freshly made outside Git. Then run:

```sh
(
  set -eu
  : "${DF_TASK_LAB:?Set the existing lab allocation owned by this task}"
  : "${DF_TASK_PAGE_PORT:?Set a free page port allowed for that allocation}"
  : "${DF_TASK_API_PORT:?Set a different free API port allowed for it}"
  DF_TASK_DATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/df-mock.XXXXXX")"
  env -u DF_PAGE_PORT -u DF_BRIDGE_PORT -u DF_PILOT_INVENTORY \
    -u DF_CONSOLE_NAME -u DF_CONSOLE_DEMO \
    DF_LAB_NAME="$DF_TASK_LAB" DF_CONSOLE_MODE=MOCK \
    DF_CONSOLE_DIR="$DF_TASK_DATA_DIR" DF_CONSOLE_PORT="$DF_TASK_PAGE_PORT" \
    DF_CONSOLE_SERVER_PORT="$DF_TASK_API_PORT" DF_APPROVER=test-agent \
    npm run dev
)
```

The subshell exits on any failed prerequisite (including mktemp); it cannot fall through to the shared data default and leaves the caller's shell settings unchanged.

The historical4400/4408 examples below are NOT a new worker allocation. Use your DF_TASK_PAGE_PORT and DF_TASK_API_PORT for the actual URLs. Do not borrow another worker's lab/ports; config validation is not an occupancy check.

Expected output (verified): `Database: 7 new steps applied.` (first start only), `Console server ready on 127.0.0.1:4408 (MOCK)`, `VITE ... Local: http://127.0.0.1:4400/`.

| Port | Who | Set by | Default |
|---|---|---|---|
| **4400** | The console page (Vite) | `DF_CONSOLE_PORT` (or `DF_PAGE_PORT`) | the default lab `worker1` row in `lab/labs.json` |
| **4408** | The console server (API) | `DF_CONSOLE_SERVER_PORT` | `worker1` `consoleServer` |
| 4401 | The bridge (LIVE only, not started in MOCK) | the lab row | `worker1` `bridge` |
| 4410, 4420, 4430 (+1, +8) | Other lab names `validator`, `fixer`, `main`: **reserved**; do not use | `DF_LAB_NAME` | — |
| 4490 to 4500 | `./ci.sh` browser tests (4497 console page, 4498 console server; the second shard of the console tests: 4499 page, 4500 server) | `DF_CI_PORT` | 4490 |

The two ports must differ and must not collide with a lab or the bridge: the server refuses to start and says so. Only the default ports (4400 and 4408) were run by me. Run **one** console per port pair: a second server on the same database stops at start.

**Where the data lives (outside the checkout, private):** MOCK `~/.cache/defense-factory/console`; LIVE `~/.local/share/defense-factory/...`. `DF_CONSOLE_DIR=<folder>` overrides it (I used a scratch folder). Do not copy or print its contents.

**Which checkout to run:** the one whose code you are testing. For Goal 42 the product truth is `origin/main` (at writing `e6fbe1b`). A preview of a branch is that branch's checkout.

### Optional extra name `df.localhost` (MOCK only)

Adding `DF_CONSOLE_NAME=df.localhost` to the same fully isolated launch above (after its env cleanup) adds that one name to the allowed hosts, so **http://df.localhost:4400/** (with the port!) and `http://df.localhost:4408/` are accepted. Verified by me: the **server** answers 200 on `df.localhost:4408` with the name set (403 without it); the Vite page answers 200 on `df.localhost:4400`. Not verified: a full browser session that opens the page by that name. The name without a port is **not** this app (section 5). The name must be `<one-label>.localhost`.

## 4. Validate (offline, no AWS)

| Check | Command | Result I saw |
|---|---|---|
| Server is up | `curl -fsS --noproxy "*" "http://127.0.0.1:${DF_TASK_API_PORT}/v1/meta"` | JSON with `"mode":"MOCK"` and `"actor":{"name":"This Mac","role":"reader"}` |
| Page is up | `curl -fsS --noproxy "*" -o /dev/null -w "%{http_code}" "http://127.0.0.1:${DF_TASK_PAGE_PORT}/"` | `200`; title `Defense Factory console` |
| Data answers | `curl -fsS --noproxy "*" "http://127.0.0.1:${DF_TASK_API_PORT}/v1/overview/summary"` | JSON (`lines` 12000 in MOCK) |
| Console checks | `cd console && npm run ci` (format, `tsc`, tests) | **Historical baseline:205 tests,205 pass,0 fail** (after the four installs; without `bridge` `npm ci` one LIVE test fails with "Run npm ci in bridge/ first") |
| Page checks | `cd console/web && npm run ci` (types, tests, build) | passes; build prints a chunk-size warning only |
| Whole lane | `./ci.sh` (shell syntax, lab names, `tsc`, tests, emulator tests when docker, build, browser tests; needs Google Chrome; `DF_CI_SKIP_BROWSER=1` skips the browser) | **Not run by me.** Use the actual exit status, check summaries and explicit skips; a partial/skipped run is not full coverage. It uses ports 4490 to 4500 |

## 5. What is NOT the console (the confusion)

| Name | What it is (observed 16 Nov 2026, about21:00SGT) | Use it? |
|---|---|---|
| `http://df.localhost/`, `http://anything.localhost/` (no port) | Port 80 belongs to **OrbStack**: an unrelated pre-existing Caddy proxy. It answers **200 with an empty body for every `*.localhost` name**, including made-up ones. A 200 there proves nothing | **No** |
| `claude-df.localhost`, `codex-df.localhost`, `proto-a.localhost`, `proto-b.localhost` | Four **old Goal 39 "Estate" prototype servers** (env `DF_ESTATE_*`, ports 4441, 4451, 4461, 4463), started from the old worktrees `preview-claude-df`, `preview-codex-df`, `preview-proto-a`, `preview-proto-b`. Goal 39 is parked; the Estate server was retired in M2 (`console/README.md`). They answer 404 or 401 and are **not** the current console | **No.** Not touched by me; the startup owner decides when to stop them |

## 6. LIVE (needs the lab, AWS) and the lab

Not part of onboarding. Not run by me: `lab/lab.sh up`, then `cd console && npm run lab` (starts the bridge on 4401 and the console server in LIVE on 4408, and the page on 4400). It needs the lab AWS account, so it is behind the stop gates in `POLICY.md`. Stop the MOCK console before it (same ports). The final G42 real-lab run is Issue418 after415-417; Grok coordinates it, but it stays HELD under this task's no-AWS scope until separately approved.

## 7. Stop

For a future owned run, Ctrl+C in its own terminal or use only its recorded task-owned PIDs/process group. Never broad name-pattern kills or other workers' processes. Verify owned listeners only. This reconciliation starts/stops no process.

## 8. What I changed on this Mac for the test

Created `node_modules` in `app`, `bridge`, `console`, `console/web` of my own worktree `~/git/worktrees/defense-factory/grok-handoff` (ignored by Git), and logs in my scratch folder. I started and stopped the console myself. I touched no other process, no other checkout, and made no AWS call.
