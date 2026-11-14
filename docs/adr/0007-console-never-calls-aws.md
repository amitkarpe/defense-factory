# 0007. The console never calls AWS; the bridge is the only door

- **Status:** Accepted
- **Date:** 10 Nov 2026 (the AI reads only); 13 Nov 2026 (rule A10 in the Foundation spec)
- **Decided by:** **Amit** (the product only reads and runs fixed commands; Lab only: `AGENTS.md`, `POLICY.md`). The **architect** turned it into rule A10 and tests; accepted 13 Nov 2026, 07:28 SGT.
- **Sources:** [`POLICY.md`](../../POLICY.md) · [`docs/foundation/M1.md`](../foundation/M1.md) (rule A10) · [`docs/foundation/M5.md`](../foundation/M5.md) (the closed list of 28 routes)

## Context

The page can show many things and run fixes. If every part could call AWS, then every part would need its own account checks, secrets and proof.

## Decision

- The **console makes 0 AWS calls**. Its server calls only the **bridge**, with fixed names.
- The **bridge** is the only writer of the lab's log and the only way to AWS. It runs fixed commands from `lab/servers.yaml` and refuses everything else.
- The **AI reader only reads**.
- A test searches `console/` for an AWS call or a child process, and browser tests run with a fake `aws` first on the path.

## Consequences

- One place to check the account, Region and cost: the bridge.
- A console bug cannot change AWS. The Goal 40 close-out proved it: 28 posted routes, a fake `aws` refused every call, 0 calls counted, and the lab's files were unchanged.
- Every new kind of fix needs a bridge command first; the console adds a screen after it.
