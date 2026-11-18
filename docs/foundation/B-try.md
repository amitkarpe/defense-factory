# Goal B: try it yourself (the `fixer` lab, five clicks)

**For Amit · [#443](https://github.com/amitkarpe/defense-factory/issues/443) · [#469](https://github.com/amitkarpe/defense-factory/issues/469).** One screen. You drop an advisory, read the plan, approve once, see one real server fixed, roll it back, and watch a batch stop on the first failure. All of it is in the **personal lab** only (profile `lab`, lab name `fixer`). The console makes no AWS call; the fixed commands run on the bridge.

**Status: not yet proven by a person.** The run id and date go in the last section when you have tried it and said so in #469. If a step below is unclear, the page is wrong, not you: say which one and it gets fixed.

```mermaid
flowchart LR
  A[1 Drop an advisory] --> B[2 Read the plan<br/>Nothing has been written]
  B --> C[3 Ben asks, Mei approves once]
  C --> D[4 Read the Audit line<br/>version before and after]
  D --> E[5 Roll back<br/>Ben asks, Mei approves]
  E --> F[6 A batch of three<br/>stops on the first failure]
```

## The clicks, and what you should see

| # | You do | You should see | Picture |
|---|---|---|---|
| 1 | Open **Notice**, press **Read a notice**, drop the advisory (or **Use the example**), press **Read** | "What the reader found": the fixes, the servers that need one, and for a text the AI reader's line with its trace id | _after the final lab run_ |
| 2 | Read the plan under it | "A fix would run the fixed command update-packages on N servers, then read each server back with check-packages." and **"Nothing has been written."** | _after the final lab run_ |
| 3 | As **Ben Tan** press **Record it to fix it**, then **Ask to fix**. Sign in as **Mei Lin** (a different manager), open **Approvals**, tick the request, press **Approve** | "Approved. The fix runs…". A critical fix waits for a second manager; Ben or the same manager is refused with a clear sentence | _after the final lab run_ |
| 4 | Open **Audit**, open the newest line "servers fixed and checked" | Proof: "N of N servers fixed and checked again", the version before and after read from the server, approver and doer named | _after the final lab run_ |
| 5 | On that Audit line, as Ben press **Roll back**; as Mei approve it in **Approvals** | A rollback line, and the old version read back as before | _after the final lab run_ |
| 6 | Ask for a batch of three servers, batch size 1; the second is made to fail on purpose | The second server says "Did not complete"; the third says **"Not touched"** and no command was sent to it | _after the final lab run_ |

Two rules you will meet on the way: a fix that needs a restart outside the window stays refused, and a refused fix stays final.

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
