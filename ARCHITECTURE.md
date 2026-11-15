# Architecture

One page, one picture. The reasons are in [`docs/adr/`](docs/adr/README.md). The rules for each part are in [`POLICY.md`](POLICY.md) (authority) and [`docs/foundation/M1.md`](docs/foundation/M1.md) (the console's structure).

```mermaid
flowchart LR
  P["Person<br/>browser, this Mac"] --> W["Console page<br/>React · Vite · TypeScript<br/>Tailwind + Radix · Refine core"]
  W -->|"/v1/*  (the only calls the page makes)"| S["Console server<br/>Hono on Node"]
  S --> DB[("console.sqlite<br/>one file per mode<br/>a copy that follows the lab log")]
  S -->|"asks, fixed names only"| B["Bridge<br/>the only writer of the log<br/>the only door to AWS"]
  B --> L[("ledger.jsonl<br/>the lab's audit log")]
  B -->|"fixed commands"| AWS["AWS lab<br/>profile lab"]
  B -->|"reads only"| AI["AI reader<br/>Bedrock AgentCore Runtime"]
  L -.->|"read-only import"| DB
```

| Part | What it is | Code |
|---|---|---|
| **Console page** | One page per job: Overview, Audit, Automation (with Fleet), People, Estate, Notice, Operations. Parts come from one folder (`kernel/ui`) and one token file, so the look can change in one place | [`console/web/`](console/web/) |
| **Console server** | Hono on Node. Routes live under `/v1/*`. A kernel (sign-in, authority, list, journal, fixed commands) plus modules. One `findings` table for every kind of finding | [`console/server/`](console/server/), [`console/contract/`](console/contract/) |
| **SQLite** | `console.sqlite` through `node:sqlite`. A copy of the lab's log that follows it. The console server is its only writer | [`console/server/kernel/db.ts`](console/server/kernel/db.ts) |
| **Bridge** | A local server on this Mac. It is the only writer of `ledger.jsonl` and the only way to AWS. It runs fixed commands and refuses everything else | [`bridge/`](bridge/) |
| **AI reader** | Reads a notice and says what it means: EXTRACT, COMPARE and SUMMARIZE tasks. It only reads. The bridge calls it; the console does not | [`bridge/agent.ts`](bridge/agent.ts), [`dfg38/`](dfg38/) |
| **Lab** | The personal AWS lab from code: servers, stacks, the `lab/e2e.sh` loop, one stack per worker | [`lab/`](lab/) |
| **Old page** | Gone (Goal 41, Issue #325): the console replaced it. `app/` keeps only the **shared core** (`src/core/`, `backend.ts`, `sampleOps.ts`) that the console and the bridge import | [`app/`](app/) |

## Two modes, never mixed

| | MOCK | LIVE |
|---|---|---|
| Data | Sample people, a made-up log, a mock provider | The lab's real log and the bridge |
| Database file | Its own file in a cache folder | Its own file |
| How it starts | The default (`DF_CONSOLE_MODE` unset) | `DF_CONSOLE_MODE=LIVE`, token-gated |
| Label | Always shown | Always shown |
| Path to a live file or the bridge | **None** | Yes |

The mode is read once at start. A request cannot change it.

## Five rules that hold the picture

1. **The console makes 0 AWS calls.** Only the bridge talks to AWS. A test searches `console/` for an AWS call or a child process ([ADR 0007](docs/adr/0007-console-never-calls-aws.md)).
2. **One writer for each store.** The bridge writes the log; the console server writes `console.sqlite`.
3. **A change runs only as a fixed command** that a module declared: a name, an input check, an action, the modes it may run in. The AI reader never writes.
4. **A signed-out reader sees no path, account number or error text.** The server masks these; the page never decides.
5. **Everything stays on 127.0.0.1.** Free tools only.

## Where to go next

| I want to | Read |
|---|---|
| Know why a part was chosen | [`docs/adr/README.md`](docs/adr/README.md) |
| Add a module or a page | [`docs/foundation/MODULE.md`](docs/foundation/MODULE.md) |
| Run or test the console | [`console/README.md`](console/README.md) |
| Run the lab | [`lab/README.md`](lab/README.md) |
| See the live goal | [`GOALS.md`](GOALS.md) |
