# Goals

Local goal record for this repository. It follows the shared
[Goal Execution and Delegation](https://github.com/amitkarpe/agents/blob/main/GOALS.md) guide.
`POLICY.md` and Amit's words define authority; this file only tracks the goal.

## Goal 1 — Phase 1: EC2 advisory to proof

Status: IN PROGRESS (step 1 merged 10 Nov 2026; step 2 code ready, creation waits for Amit's word)

| | |
|---|---|
| **GOAL** | One calm page: drop an advisory, see affected EC2 servers, Approve once, see the fix checked and a proof page |
| **REAL BLOCKER** | No lab servers exist to patch; creating them needs Amit's OK |
| **MINIMUM USEFUL ACTION** | Build the page on sample data first; then two or three throwaway lab servers |
| **STOP CONDITION** | Amit completes the loop alone in about five minutes, twice in a row |

### Outcome

A working lab demo of the Security drop-in flow on EC2 servers, with evidence.

### Scope

In: the Phase 1 list in the intent. Out: the future surfaces listed there.

### Authority

What may happen with no approval, and what needs Amit's word, is in `POLICY.md`. It is not repeated here.

### Steps

| Step | What | Needs AWS |
|---|---|---|
| 0 | Intent, this file, repository contracts | No |
| 1 | The page on sample data: drop, select, approve, proof, three tabs | No |
| 2 | Two or three throwaway lab servers with an old package | Yes, Amit's OK |
| 3 | Agent on AgentCore matches the advisory to those servers | Read only |
| 4 | Approve runs the patch, re-checks, writes the proof page | Yes, Approve |
| 5 | Audit tab from real runs; servers deleted (`lab down`) | Yes, Amit's OK |

### Success proof

The success evidence in the intent, recorded as PASS, FAIL or UNVERIFIED in the owning PR.

### Stop gates

See `POLICY.md`.
