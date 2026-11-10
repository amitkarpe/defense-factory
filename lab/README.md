# Lab servers

Small throwaway servers for Phase 1, in the personal lab only. They come from code, so they can be made again at any time.

```
lab up   -> 1 stack: 2 small servers + 1 empty security group
              each server deletes itself when:
                nobody used it for 60 minutes, or
                it is 4 hours old, no matter what
lab down -> delete the stack -> nothing left
```

| Command | What it does | Changes AWS? |
|---|---|---|
| `lab/lab.sh show` | Prints exactly what `up` would create | No |
| `lab/lab.sh status` | Shows the stack and its servers | No |
| `lab/lab.sh up` | Creates the stack | **Yes. Needs Amit's word each time** (`POLICY.md`) |
| `lab/lab.sh down` | Deletes the stack and everything in it | Yes. Removes only what `up` made |

## How a server deletes itself

The timer is inside the server (`servers.yaml`, user data). It needs no EventBridge rule, no Lambda and no new IAM role, and it works when the Mac is off.

| Guard | When | How |
|---|---|---|
| Hard end of life | 4 hours after launch | `shutdown` is scheduled as the first line of start-up, before anything else can fail |
| Idle | 60 minutes with no use | A check runs every five minutes |
| Too old (survives a restart) | 4 hours after launch | The same check |

A shutdown from inside the server makes AWS terminate it and delete its disk.

"Used" means: Defense Factory ran something on the server and touched `/var/lib/defense-factory/last-used`, or a Systems Manager session is open.

## Safety

- The script stops unless the AWS account matches the number in `~/.config/defense-factory/lab-account`. That file is on the owner's Mac, never in Git.
- Region is fixed to `ap-southeast-1`.
- No inbound network access, no SSH key. Systems Manager only.
- The servers use an existing instance profile. The stack creates no IAM.
- Every resource carries the lifecycle tags (`owner`, `project`, `environment`, `purpose`, `phase`, `version`, `created`, `ttl`, `cleanup=delete`).
- Resource identifiers are written to a local record outside Git (`~/.AGENTS-temp/defense-factory/lab/record.log`).

## Cost (estimate)

About USD 0.04 an hour for two `t3.micro` servers with public addresses, plus a small Amazon Inspector scan charge. Nothing when the stack is deleted.
