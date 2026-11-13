# Defense Factory page

One calm page. It runs in two ways:

| Mode | Started with | What is real |
|---|---|---|
| **Sample** | `npm run dev` | The console on sample data (MOCK). Servers are invented. Nothing talks to AWS |
| **Pilot** | `DF_PILOT_INVENTORY=<file> npm run pilot` | Sample mode on a person's inventory (servers, versions, register), so the four answers can be tested. No bridge, no AWS, no AI reader. See [lab/pilot](../lab/pilot/README.md) |
| **Lab** | `npm run lab` | The console in LIVE, with the bridge. Real lab servers, real scanner findings, real fix |

```
drop advisory -> affected servers -> Approve once -> fix runs -> re-check -> proof page
```

## Run it

```bash
cd app
npm install
npm run lab
```

Since M5 slice 7 both commands start the new console (`console/`) where the old page was: open http://127.0.0.1:4400 (the lab `worker1`; `DF_LAB_NAME=validator` uses 4410, see `lab/labs.json`). The page and the bridge listen on this Mac only. For the lab you also need servers (`lab/lab.sh up`). For free-text notices: `lab/agent.sh up` and `npm install` in `bridge/`.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the console on sample data (its server and its page) |
| `npm run lab` | Starts the bridge, the console server in LIVE and the console page |
| `DF_PILOT_INVENTORY=<file> npm run pilot` | Starts the page on sample mode with your inventory file (outside Git). No bridge at all |
| `npm test` | Checks the reading, matching, version and re-check logic |
| `npm run build` | Type-checks and builds |
| `npx playwright test e2e/sample.spec.ts e2e/validation.spec.ts e2e/validation61.spec.ts e2e/validation-lows.spec.ts` | Browser tests of the sample flow and the validation findings |
| `lab/e2e.sh` (from the repository root) | Browser test of the whole lab loop on fresh servers |

The old page below still runs for its own tests (plain `npx vite` in `app/`, on sample data) until it retires. Its header shows the mode. The switch next to it moves between sample data and the lab. A choice made with the switch is kept in this browser across a reload. On sample data the Audit tab shows sample lines only; in the lab, lab lines only.

Browser tests on another port: `DF_E2E_URL=http://127.0.0.1:4420 npx playwright test e2e/sample.spec.ts e2e/validation.spec.ts e2e/validation61.spec.ts e2e/validation-lows.spec.ts`. A lab test (`DF_E2E_LAB=1` and the like) chooses the lab on purpose.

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
| `src/backend.ts` | The two ways the page gets answers: sample or lab |
| `src/tabs/` | The three tabs and the proof page |
| `src/ui.tsx` | Small local components in the shadcn/ui style |
| `e2e/` | Browser tests (they use the Google Chrome on this Mac) |
| `../bridge/` | The local bridge to the lab. See its README |
