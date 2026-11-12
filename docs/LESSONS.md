# Lessons

Read before each goal. One line per lesson, at most 25 lines. Format: `date — lesson — the mistake it prevents`. Merge or replace an old line when a new one covers it; do not only add. Seeded by the validator from validation cycles 9 and 10. Builder and fixer: add yours in your next PR.

2026-11-12 — A scan that did not run, or did not cover the target (layers, no-result, unknown runtime), is never an all-clear; show "not checked" — a green card for something nobody looked at.
2026-11-12 — A vulnerability with no fixed version stays a finding; do not drop it — a false "nothing to fix".
2026-11-12 — Compare versions with a real order (PEP 440, zero padding: `1.0` equals `1.0.0`; pre-, post- and dev releases), cap the digits of each part (15) before you make a number, and refuse what you cannot read — a wrong "newer", a downgrade, a silent precision loss.
2026-11-12 — Lambda fix tool: AWS changes a Lambda RevisionId by itself when an update becomes Active; re-read it after the wait and adopt it only when the settings and code still match — a false "someone else changed it", or a write over a real change.
2026-11-12 — Lambda fix tool: guard every write with a hash of the settings taken at check time (handler, role, CPU, layers, env); refuse when it changed — Approve acting on a stale check.
2026-11-12 — Lambda fix tool: build for the target's own runtime and CPU (pip `--python-version`, platform) — a package that installs here and fails in the function.
2026-11-12 — Lambda fix tool: offer a library fix only where it can be proved (python runtimes only); say so on the card — a fix button that cannot work.
2026-11-12 — A fix is done only when a proof ran after it (new code hash, invoke, rescan from two sources) — "update accepted" taken as "fixed".
2026-11-12 — Fake `aws` tests cannot show real AWS behaviour; run one live lab check per goal before you close — bugs that only the real service shows (the RevisionId bump); one read-only call settles a data shape. Read a value (server type, tags) from its one source, never retype it.
2026-11-12 — Close an Issue only after a live re-test on the merged commit, with the commit named in the comment — closing on a PR description.
2026-11-12 — Test every gate with the case that must be refused: each route, and each state of the file it reads (missing, empty, wrong shape, huge, no permission, a directory); the answer must fail closed with the right code and words — a guard that never fires, or a "closed" that is only an accident.
2026-11-12 — A map keyed by a person's or a user's name needs own keys only (`Map` or `Object.hasOwn`): names like `constructor` or `toString` read the prototype — a 502 for one person, found only by trying odd names.
2026-11-12 — Keep every lab run inside the worker's own lab lock and stack, then read back count = 0 for functions, roles and stacks — leftover cost and clashes with other workers.
2026-11-12 — Keep account numbers, ARNs, config or environment hashes, values and secrets out of Issues, comments and messages; use names — a leak into Git history.
2026-11-12 — Run `date` before you write a time; write it in SGT — a guessed or UTC time in a report.
2026-11-12 — Run `./ci.sh` on the merged commit before you re-test, not only on the PR branch — a merge that changed the result. Stop a `ci.sh` only by its own PID or port, never `pkill -f ci.sh`: other workers run it on the same Mac — a killed run of someone else.
2026-11-12 — The product's agent only reads; a fix runs from an Approve on a fixed command, except a fix type the manager promoted in the lab and recorded on the Issue (POLICY.md) — an agent that writes by itself.
2026-11-12 — Cost and tag tools in a management account see the member accounts too: filter every cost view and budget to the verified lab account — another account's cost in the lab totals.
2026-11-12 — Under `set -e`, `cmd && echo ok` and `cmd || echo fine` hide a failure: use `|| die`, accept only the one known benign error, and read the result back as JSON (stderr kept apart), checking every part you set (account and tag), not tab text — "Setup done" after a failed step, a warning that breaks the JSON.
2026-11-12 — Before you move the lab to another account, check which services it offers (Inspector says "subscription required" in the free lab account) and name what cannot run — a "moved" lab that cannot do the main loop. A long wait on a service checks once first and fails fast with its own exit code — a 30-minute wait for what cannot come.
2026-11-12 — AWS tag keys are case-sensitive and cost-by-tag data lags up to 24 hours: check which key the resources carry, and mark the readback "pending" until it shows — an inactive tag, or a proof claimed too early.
2026-11-12 — Passkeys: open the page as `http://localhost:PORT`, not `127.0.0.1` (an IP cannot be a passkey host); check the signature before the counter — a dead sign-in button, or a forged answer reported as only "old".
2026-11-13 — Browser tests use the real local server and fake only external boundaries; virtual tables must reach a loaded final row with the kit's measured row height, not only a small DOM count — a passing mock or a blank end of the grid.
2026-11-12 — Show roles where the role check is the first check; a gate after a data lookup returns the lookup's error — a test that cannot tell two roles apart.
2026-11-12 — Undo a mutation test with `git checkout` or `/bin/cp -f`, then grep to confirm — `cp` waits on an overwrite prompt and leaves the mutation in the code.
