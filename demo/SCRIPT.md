# Defense Factory: the 10-minute demo for the Ops department

**Private.** This stays in the repository. It uses **sample data only** (the console in MOCK): invented servers and functions, nothing real runs, no AWS, no login, nothing leaves the Mac. No video is made (a video is public output and needs Amit's word).

## Before you start (1 minute)

| Step | Command |
|---|---|
| Start it (one command) | `demo/start.sh` → opens http://127.0.0.1:4400, fresh |
| Begin again | Ctrl-C, then `demo/start.sh` again: every start is a new sample database |
| Stop | Ctrl-C in the terminal that runs `start.sh` |

Needs Node 22+ and a browser. The first start installs the console's packages (about a minute). Check the header says **MOCK · SAMPLE DATA**. The person menu at the top right switches between the sample people: **Ben Tan** (ops) asks, **Mei Lin** and **Dev Kumar** (managers) decide.

## The story in one sentence

> A security notice arrives. The console says which of **our** servers it touches. A person asks, a manager who did not ask approves, the fix runs one server at a time, and every step has a line: who asked, who approved, what happened. The same loop covers patching, rules, container images, functions and costs.

## Script (about 10 minutes)

| Min | Where | Say | Do |
|---|---|---|---|
| 0:00 | Notice (as Ben Tan) | "A notice from a vendor is a file. The console reads it." | **Read a notice**, **Use the example**, **Read**. The fixes, the servers and what a person must read show. |
| 1:00 | Notice | "A notice never starts a fix. A person asks." | **Record it to fix it**, then **Ask to fix 3 groups**. curl is critical: it will need two managers. |
| 2:00 | Approvals (as Mei Lin) | "A manager who did not ask decides." | Tick the request, **Approve**: "nothing runs until a second manager approves". |
| 2:45 | Approvals (Ben Tan, then Dev Kumar) | "A critical fix needs a second manager, by name." | As Ben Tan: **Ask for the second approval**. As Dev Kumar: tick it, **Approve**. The page follows the run: "The fix ran: 7 of 7 servers fixed." |
| 4:00 | Audit | "Every action has a line. Who, when, what." | Open **Audit**. Show the lines of the fix. |
| 4:30 | Patching (as Ben Tan) | "Same loop for the weekly routine." | **Scan now**. When the yellow "Work is running" line is gone: **Ask to install**. |
| 5:30 | Rules | "Configuration rules. Only fixes for our own resources." | **Check now**, wait for it to end, **Ask to fix 6 findings**. The rest is a list for its owner. |
| 6:30 | Containers | "An image on an old base." | **Check now**, wait, **Ask to rebuild 1 image on the newest base**. The old tag stays. |
| 7:30 | Functions | "A function on an old runtime, and one with an old library inside." | **Check now**, wait, **Ask to fix 2 functions**. |
| 8:30 | Costs | "What we left behind costs money." | **Check now**, **Ask to delete 2 leftovers**. |
| 9:00 | Approvals (as Mei Lin) | "One list of everything that waits for a manager." | Show the asks that wait. Approve one. |
| 9:45 | Close | "Nothing runs without a second person. Nothing is called fixed without two sources. A thing we cannot read is never an all-clear." | Done. |

Wait for one card's work to end before you press **Check now** on the next one: sample work runs one at a time, and a press during another run says so.

## If someone asks

- **Is this real?** The demo is sample data. The same console runs against our personal lab account (`npm run lab`), and `lab/e2e.sh` proves the whole loop there (live steps, AWS read back, torn down to zero).
- **Can it touch other teams' resources?** No. Every write checks the project tag and the lab tag on the resource itself. Other functions, repos and servers are counted, never touched.
- **What if a source is down?** The answer is "not an all-clear", never "fixed".
- **Where is the data?** On this Mac. The demo's sample database is removed when the demo stops; the lab log is a file on the Mac.
