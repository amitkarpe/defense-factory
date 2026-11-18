# Goal B: try it yourself (the `fixer` lab, five steps)

**For Amit · [#443](https://github.com/amitkarpe/defense-factory/issues/443) · [#469](https://github.com/amitkarpe/defense-factory/issues/469).** One screen. You drop an advisory, read the plan, approve once, watch a fix stop on a planted failure and roll it back, then see one clean fix. All of it is in the **personal lab** only (profile `lab`, lab name `fixer`). The console makes no AWS call; the fixed commands run on the bridge.

**Status: not yet proven by a person.** The run id and date go in the last section when you have tried it and said so in #469. If a step below is unclear, the page is wrong, not you: say which one and it gets fixed.

```mermaid
flowchart LR
  S[Setup<br/>2 lab servers, one planted fault] --> A[1 Drop lab-advisory.csv<br/>read the plan]
  A --> B[2 Ben asks, Mei approves<br/>the run stops on the fault]
  B --> C[3 Roll back the stopped fix<br/>Ben asks, Mei approves]
  C --> D[Clear the fault]
  D --> E[4 The same notice again<br/>one clean fix]
  E --> F[5 Read its Audit line]
```

## Setup (before the clicks)

The lab has **2 servers** (`a` and `b`), which is what `lab/lab.sh up` makes. The page does not use 3 or more servers. `fault a` makes the next update of sudo fail on server `a` (the same one the lab run uses, `lab/e2e.sh` step 4a).

```bash
export DF_LAB_NAME=fixer
lab/lab.sh up
lab/lab.sh fault a 'sudo*'
```

The notice is the file `lab/scenarios/lab-advisory.csv` (use it in both parts). Start the console on the lab as you do for a lab run; the **LIVE** mark shows at the top.

## The clicks, and what you should see

**Part 1: a fix that stops, and its roll-back** (the fault is planted)

| # | You do | You should see | Picture |
|---|---|---|---|
| 1 | Open **Notice**, press **Read a notice**, drop `lab-advisory.csv`, press **Read**. Read the plan under the fixes | "What the reader found": the fixes, **2** servers that need a fix, and for a text the AI reader's line with its trace id. The plan: "A fix would run the fixed command update-packages on N servers, then read each server back with check-packages." and **"Nothing has been written."** | _after the final lab run_ |
| 2 | As **Ben Tan** press **Record it to fix it**. Untick every group, then tick **curl-minimal** and then **sudo** (the working fix must come first), press **Ask to fix 2 groups**. Sign in as **Mei Lin** (a different manager), open **Approvals**, tick the request, press **Approve** | "Approved. The fix runs…", then a note that the run **stopped**. Ben or the same manager approving is refused with a clear sentence. In **Audit** the line says "Stopped. 0 of 2 servers fixed"; its proof says server `a` "Changed and checked" for curl-minimal and "Did not complete" for sudo, and server `b` **"Not touched"** (no command was sent to it) | _after the final lab run_ |
| 3 | On that **Stopped** Audit line, as Ben tick it and press **Roll back**; as Mei approve it in **Approvals** | "Rolled back and checked on 1 server": the curl-minimal change on `a` goes back and its old version is read back. Only a fix that stopped, or a server that was not healthy, offers Roll back; a fix that finished does not | _after the final lab run_ |

Now remove the fault, so the same notice can be fixed cleanly:

```bash
lab/lab.sh fault a clear
```

**Part 2: a clean fix** (no fault)

| # | You do | You should see | Picture |
|---|---|---|---|
| 4 | Drop `lab-advisory.csv` again and read it. As Ben press **Record it to fix it**, then **Ask to fix** (leave the groups as the drawer ticks them). As Mei approve in **Approvals** | "Approved. The fix runs…". A fix that needs a second manager (a critical one) waits for them | _after the final lab run_ |
| 5 | Open **Audit**, open the newest line "servers fixed and checked" | Proof: "N of N servers fixed and checked again", the version before and after read from the server, approver and doer named. This finished fix has **no Roll back** | _after the final lab run_ |

One rule you will meet on the way: a fix that restarts a server (the kernel group starts unticked) starts only inside the restart window set on the Operations tab. Outside it the start is refused with the reason; a manager can start it anyway by giving a reason, which is kept as a "Restart outside the window" line in the log. A roll-back is never held by the window.

## When you are done

The lab is torn down by `lab.sh down`, and the run then reads the lab back from the provider **by state**, with no ids in the text:

```
servers of the stack by state: 0 running, 0 stopped, 0 shutting-down, N terminated
terminated records (listed apart, not counted as left): N
disks of lab fixer by state: 0 in-use, 0 available, 0 deleting
lab fixer: 0 servers left, 0 disks left.
```

A disk that is still "deleting" is waited for a few minutes; the run fails only if a server is not terminated or a disk is left (#450).

## Proven on

| Run id | Date (SGT) | Who tried it | Said in #469 |
|---|---|---|---|
| _not yet_ | _not yet_ | _Amit_ | _not yet_ |
