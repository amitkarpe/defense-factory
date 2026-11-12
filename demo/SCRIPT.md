# Defense Factory: the 10-minute demo for the Ops department

**Private.** This stays in the repository. It uses **sample data only**: invented servers and functions, nothing real runs, no AWS, no login, nothing leaves the Mac. No video is made (a video is public output and needs Amit's word).

## Before you start (1 minute)

| Step | Command |
|---|---|
| Start it (one command) | `demo/start.sh`  → opens http://127.0.0.1:4410, fresh |
| Begin again at any time | `demo/reset.sh`  → forgets the sample log and starts the cards over |
| Stop | Ctrl-C in the terminal that runs `start.sh` |

Needs Node 22+ and a browser. The first start installs the page's packages (about a minute). Check the header says **Sample** (not Lab).

## The story in one sentence

> A security notice arrives. The page says which of **our** servers it touches, asks for **one Approve**, fixes one server at a time, reads AWS back, and writes who approved, who did it and who checked. The same loop covers patching, images, rules, containers, functions and cost.

## Script (about 10 minutes)

| Min | Where | Say | Do |
|---|---|---|---|
| 0:00 | Security | "A notice from a vendor is a file. We drop it. The page reads it." | Click **Use the sample file**. 7 servers need a fix, grouped Urgent, Soon, Routine. One needs a person (restart window). One is not ours. |
| 1:30 | Security | "A fix is never started by a notice. A person approves. curl is rated critical, so it needs two people." | Click **Approve fix on 7 servers: first of two approvals** (you are the L1 ops engineer). The page waits for the Team leader: pick the name, click **Team leader approval: fix 7 servers**. Watch the fix, one server at a time, then **Open the proof page**: approver, second approval, doer, reviewer. |
| 3:00 | Audit | "Every action has a line. Who, when, what AWS said." | Open **Audit**. Show the lines of the fix. |
| 3:30 | Operations, **Weekly patching** | "Same loop for the weekly routine." | **Scan now**, then **Approve**. |
| 4:30 | Operations, **Rule checks** | "Configuration rules. Only fixes for our own resources." | **Check now**, tick fixes, **Approve**. After: "Fail" turns "Pass". Other findings are a list for their owner. |
| 5:30 | Operations, **Container images** | "An image on an old base. Two sources must agree." | **Check now** (Trivy finds 34 in `sample-a-old`), **Approve**: rebuilt on the newest base as a new tag; the old tag stays. |
| 7:00 | Operations, **Functions** | "A Lambda function on an old runtime, and one with an old library inside." | **Check now**: `sample-fn-old-runtime` (python3.8, support ended 14 Oct 2024) and `sample-fn-old-library` (urllib3 1.26.4). Note "3 other functions are not touched here". **Approve: fix 2 functions**. The proof shows: AWS says python3.13, the function says 3.13 itself; the library is fixed in Trivy **and** in OSV, and the function reports the new version. |
| 8:30 | Operations, **Cost and tidy-up** | "What we left behind costs money." | **Check now**, **Approve** the deletion of our own leftovers. |
| 9:15 | Audit | "One page for the auditor." | Show the new lines: function check, function fixes approved. |
| 9:45 | Close | "Nothing runs without an Approve. Nothing is called fixed without two sources. A thing we cannot read is never an all-clear." | Done. |

## If someone asks

- **Is this real?** The demo is sample data. The same page runs against our personal lab account (`npm run lab` in `app/`), proven by `lab/e2e.sh` (live steps, AWS read back, torn down to zero).
- **Can it touch other teams' resources?** No. Every write checks the project tag and the lab tag on the resource itself. Other functions, repos and servers are counted, never touched.
- **What if a source is down?** The answer is "not an all-clear", never "fixed".
- **Where is the data?** On this Mac. The sample log is in the browser; the lab log is a file on the Mac.

## Reset between two demos

`demo/reset.sh` (or open http://127.0.0.1:4410/?reset). The log, the name and the card state go back to the first screen.
