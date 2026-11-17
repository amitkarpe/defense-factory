# Testing rule

Source rule: [`~/.agents/TESTING.md`](https://github.com/amitkarpe/agents/blob/main/TESTING.md) (canonical: `amitkarpe/agents`). This page is how it applies here.

**Smallest proof that works. Default for a change: zero new unit tests.**

| | |
|---|---|
| **The proof** | End to end on the local Mac: browser specs in `console/web/e2e`, and the lab run `lab/e2e.sh` for real servers |
| **A new unit test** | Only for small, pure safety logic (below) |
| **No** | Coverage tests, many small tests to show numbers, new mocks of AWS (the fake-aws shell tests and the emulator tests stay) |

## Safety logic that may have a unit test

- Never an all-clear for what cannot be read.
- The AI path writes nothing.
- The asker never approves.
- The parser refuses what it cannot read.
- No account numbers, resource identifiers or secrets in output (public CVE numbers are part of the output and stay).
- Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command.

## Rules

- A change to a screen is proven by a browser step in the spec of that screen, not by a unit test of its timing or layout.
- Existing tests stay until Amit decides (after v0.3.0). Do not delete them in a feature PR.
- Each Issue names the E2E step that proves it done, before the code.
- Once the check that proves the change passes, stop. Do not add tests to show effort.
- **Gatekeeper:** a PR that adds a unit test names the safety rule it guards (one line in the PR). If it names none, the verdict is **STOP**. A test that the owning Issue, goal or specification requires is allowed: the PR names that line instead.
