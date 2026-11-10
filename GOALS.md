# Goals

Local goal record for this repository. It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.
The accepted intent, `SPEC.md` and Amit's approval define authority; this file only tracks the goal.

## Goal 1 — Phase 1: EC2 advisory to proof

Status: DRAFT (waits for acceptance of `intent/0001-project-bootstrap/intent.md`)

| | |
|---|---|
| **GOAL** | One calm page: drop an advisory, see affected EC2 servers, Approve once, see the fix checked and a proof page |
| **REAL BLOCKER** | Intent not yet accepted. After that: no lab servers exist to patch |
| **MINIMUM USEFUL ACTION** | Build the page on sample data first; then two or three throwaway lab servers |
| **STOP CONDITION** | Amit completes the loop alone in about five minutes, twice in a row |

### Outcome

A working lab demo of the Security drop-in flow on EC2 servers, with evidence.

### Scope

In: the Phase 1 list in the intent. Out: the future surfaces listed there.

### Approved actions

| Action | State |
|---|---|
| Repository work in this repo (branch, PR) | Approved |
| Read-only inventory, profile `amit`, Singapore | Approved (Amit, 10 Nov 2026) |
| Create throwaway lab servers | Not yet approved |
| Run a patch on lab servers | Needs Approve on the page, each time |
| IAM, OIDC, network or public exposure changes | Not approved |
| Delete any resource | Not approved |
| Merge | Amit only |

### Steps

| Step | What | Needs AWS |
|---|---|---|
| 0 | Intent, this file, repository contracts | No |
| 1 | The page on sample data: drop, select, approve, proof, three tabs | No |
| 2 | Two or three throwaway lab servers with an old package | Yes, Amit's OK |
| 3 | Agent on AgentCore matches the advisory to those servers | Read only |
| 4 | Approve runs the patch, re-checks, writes the proof page | Yes, Approve |
| 5 | Audit tab from real runs; servers stopped | Yes, Amit's OK |

### Success proof

The success evidence in the intent, recorded as PASS, FAIL or UNVERIFIED in the owning PR.

### Stop gates

Stop and ask before: any AWS write not listed as approved, any spend that could pass USD 100 total, any account other than the personal lab, any deletion, any public exposure, any IAM or OIDC change, any unknown result of a write.
