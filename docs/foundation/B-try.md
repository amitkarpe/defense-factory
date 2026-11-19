# Goal B: try it yourself (five steps)

**For Amit · [#443](https://github.com/amitkarpe/defense-factory/issues/443) · [#469](https://github.com/amitkarpe/defense-factory/issues/469).** One screen. You drop an advisory, read the plan, approve once, watch a fix stop on a planted failure and roll it back, then see one clean fix. All of it is in the **personal lab** only (profile `lab`; the lab name is yours to pick from `lab/labs.json`, `worker1` below; use one that nobody else is using). The console makes no AWS call; the fixed commands run on the bridge.

**No hands, if you prefer:** `lab/try-proof.sh --lab <name> --run` does every step below by itself in the installed Chrome (it makes the lab, runs both parts, deletes the lab and reads it back) and leaves one picture per step plus `STEPS.txt` in `~/Downloads/defense-factory/try-proof/<run>/`. `lab/try-proof.sh --lab <name>` with no `--run` only prints the people and the steps. The steps and the button names below are the same as the script's.

**Status: not yet proven by a person.** The run id and date go in the last section when you have tried it and said so in #469. If a step below is unclear, the page is wrong, not you: say which one and it gets fixed.

```mermaid
flowchart LR
  S[Setup<br/>2 lab servers, one planted fault] --> A[1 Drop lab-advisory.csv<br/>read the plan]
  A --> B[2 Amit asks, Kishore approves<br/>the run stops on the fault]
  B --> C[3 Roll back the stopped fix<br/>Amit asks, Kishore approves]
  C --> D[Clear the fault]
  D --> E[4 The same notice again<br/>one clean fix]
  E --> F[5 Read its Audit line]
```

## Setup (before the clicks)

Run every command from the repo root (after `npm ci` in `app`, `bridge`, `console` and `console/web`). The lab has **2 servers** (`a` and `b`), which is what `lab/lab.sh up` makes; the page does not use 3 or more. Two people are needed: one who asks and a **different** manager who approves. `lab/hand-trial.sh` makes six test people and prints each one's role, e-mail and password: **Amit, Deepika and Derek** (ops: they ask) and **Kishore, Jeremy and Sarwanand** (managers: they approve). The password is the same for all of them: the one in `~/.config/defense-factory/trial.env` (or in `DF_TRIAL_PASSWORD`), or a random one if neither is set; the script prints it at the start. They are test people on a fake sign-in on your Mac only (never a real account, no real e-mail), and every approval says "Test approval by agent". In this guide Amit asks and Kishore approves; Jeremy or Sarwanand is the second manager for a critical fix.

```bash
export DF_LAB_NAME=worker1
lab/lab.sh up
lab/hand-trial.sh               # in its own terminal; stop a MOCK console first (same ports); Ctrl+C stops it
```

`lab/hand-trial.sh` prints the page address, `http://localhost:4400/` (open it as `localhost`; the page port is the lab's row in `lab/labs.json`), and the sign-ins. It then prints one line each time the servers change, and `ready: 2 servers online and the scanner has looked` when the fault can be planted; the **LIVE** mark shows at the top of the page. Wait for that line (the lab run waits up to 30 minutes), then plant the fault in the first terminal:

```bash
lab/lab.sh fault a 'sudo*'
```

It must print a line ending in `fault-set`. If it says the server is not running or the command fails, the server is not online in Systems Manager yet: wait a minute and run it again. This is the same fault the lab run uses (`lab/e2e.sh` step 4a), on server `a`: the next update of sudo fails there.

The notice is the file `lab/scenarios/lab-advisory.csv` (use it in both parts).

## The clicks, and what you should see

**Part 1: a fix that stops, and its roll-back** (the fault is planted)

| # | You do | You should see | Picture |
|---|---|---|---|
| 1 | Open **Notice**, press **Read a notice**, drop `lab-advisory.csv`, press **Read**. Read the plan under the fixes | "What the reader found": the fixes and **2** servers that need a fix (a CSV has no AI reader line; a text notice would show one with its trace id). The plan: "A fix would run the fixed command update-packages on N servers, then read each server back with check-packages." and **"Nothing has been written."** | _after the final lab run_ |
| 2 | As the person who asks (Amit) press **Record it to fix it**. Untick every group, then tick **curl-minimal** and **sudo** (the drawer lists curl-minimal before sudo; it must, or nothing would change before the failure), press **Ask to fix 2 groups**. Sign in as a different manager (Kishore), open **Approvals**, tick the request, press **Approve** | "Approved. The fix runs…", then a note that the run **stopped**. In **Audit** the line says "Stopped. 0 of 2 servers fixed"; its proof says server `a` "Changed and checked" for curl-minimal and "Did not complete" for sudo, and server `b` **"Not touched"** (no command was sent to it) | _after the final lab run_ |
| 3 | On that **Stopped** Audit line, as Amit tick it and press **Roll back**; as Kishore approve it in **Approvals** | "Rolled back and checked on 1 server": the curl-minimal change on `a` goes back and its old version is read back. Only a fix that stopped, or a server that was not healthy, offers Roll back; a fix that finished does not | _after the final lab run_ |

Now remove the fault, so the same notice can be fixed cleanly:

```bash
lab/lab.sh fault a clear
```

**Part 2: a clean fix** (no fault)

| # | You do | You should see | Picture |
|---|---|---|---|
| 4 | Drop `lab-advisory.csv` again and read it. As Amit press **Record it to fix it**, then **Ask to fix** (leave the groups as the drawer ticks them). As Kishore approve in **Approvals** | "Approved. The fix runs…"; this notice has no critical group, so one approval starts it | _after the final lab run_ |
| 5 | Open **Audit**, open the newest line "servers fixed and checked" | Proof: "2 of 2 servers fixed and checked again", with Approval and Done by ("AWS Systems Manager, fixed command") named. This finished fix has **no Roll back** | _after the final lab run_ |

One rule you will meet on the way: a fix that restarts a server (the kernel group starts unticked) starts only inside the restart window set on the Operations tab. Outside it the start is refused with the reason; a manager can start it anyway by giving a reason, which is kept as a "Restart outside the window" line in the log. A roll-back is never held by the window.

## When you are done

Stop the console (Ctrl+C in its own terminal), then delete the lab and read it back from the provider **by state**, with no ids in the text:

```bash
lab/lab.sh down
AWS_PROFILE=lab AWS_REGION=ap-southeast-1 python3 lab/tools/teardown-readback.py
```

`lab.sh down` only deletes. The readback is the second command; the full lab run (`lab/e2e.sh`) runs both. It prints:

```
servers of the stack by state: 0 running, 0 stopped, 0 shutting-down, N terminated
terminated records (listed apart, not counted as left): N
disks of lab <name> by state: 0 in-use, 0 available, 0 deleting
lab <name>: 0 servers left, 0 disks left.
```

A disk that is still "deleting" is waited for a few minutes; the readback fails only if a server is not terminated or a disk is left (#450).

## Proven on

| Run id | Date (SGT) | Who tried it | Said in #469 |
|---|---|---|---|
| _not yet_ | _not yet_ | _Amit_ | _not yet_ |
