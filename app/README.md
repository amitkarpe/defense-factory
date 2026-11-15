# app/: the shared logic

> **The old page is gone.** The console (`console/`) is the one page. The old page here was replaced by the console in Goal 41
> (Issue #271, PR for #325, [ADR 0009](../docs/adr/0009-old-page-retires.md)). What stays in `app/` is the code the console and the
> bridge import: `src/core/` (the shared logic and its unit tests), `src/backend.ts` and `src/sampleOps.ts`. It stays in place, not moved:
> hundreds of imports in `bridge/`, `console/` and `lab/` name its path.

## Run it

| Command (in `app/` or `console/`) | What it does |
|---|---|
| `npm run dev` | The console on sample data (MOCK). Nothing talks to AWS |
| `npm run lab` | The bridge, the console server in LIVE and the console page. Real lab servers, real scanner findings, real fix |
| `DF_PILOT_INVENTORY=<file> npm run pilot` (in `console/`) | The console in MOCK on a person's inventory (servers, versions, register): the Notice page reads a notice only. No bridge, no AWS, no AI reader. See [lab/pilot](../lab/pilot/README.md) |
| `npm test` | The unit tests of the shared logic |
| `lab/e2e.sh` (from the repository root) | The console's browser tests of the whole lab loop, on fresh servers |

The console opens on the lab's page port: http://127.0.0.1:4400 for the lab `worker1` (`DF_LAB_NAME=validator` uses 4410, see `lab/labs.json`). Pilot mode is the console on the same port, so it runs instead of `npm run dev`, not beside it. For the lab you also need servers (`lab/lab.sh up`). For free-text notices: `lab/agent.sh up` and `npm install` in `bridge/`.

## What is real

| Part | Sample | Lab |
|---|---|---|
| Reading CSV and JSON | Real code | Same code, in the bridge |
| Reading a free-text notice | Not offered | AI agent on Amazon Bedrock AgentCore. It only reads |
| What is affected | Version maths on invented servers | Amazon Inspector findings, then the installed version is read from the server |
| A critical fix | Two approvals: the L1 ops engineer, then the Team leader (sample names) | Two approvals by name with a people list: you, then a manager |
| Running the fix | Mock. Changes nothing | Systems Manager, one fixed command |
| Checking again | Mock | Version read back at once; the scanner's agreement follows |
| Audit log | This browser only | A file on this Mac, kept across restarts |

Advisory columns: `cve, package, fixed_version, severity, title`. Common other names are accepted.

## Where things are

| Path | Job |
|---|---|
| `src/core/advisory.ts` | Reads advisory files |
| `src/core/match.ts` | Sample mode: finds affected servers by version |
| `src/core/lab.ts` | Lab mode: builds the fix groups from scanner findings |
| `src/core/rpm.ts` | Compares package versions the way `rpm` does |
| `src/core/run.ts` | Runs an approved plan through a provider; holds the re-check rule |
| `src/core/ledger.ts` | The log lines and the proof |
| `src/backend.ts`, `src/sampleOps.ts` | The two ways the console gets its operations answers: sample or lab (the console's `operations` contract imports them) |
| `../bridge/` | The local bridge to the lab. See its README |
