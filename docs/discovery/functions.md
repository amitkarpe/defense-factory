# Lambda functions: what we can check and fix (Goal 13, Issue #28)

Read 12 Nov 2026 in the personal lab account, with a small spike (the role, two sample functions, a fix, torn down to zero).

## TL;DR

Goal 13 adds a **Functions** card. It reads **this lab's own Lambda functions**, says which run an **old runtime** or hold an **old library** in their code, and after **one Approve** moves the runtime and puts in a new zip with the newest library. Proof needs two sources. The other functions of the account are counted and **never touched**.

## What the spike found

| Question | Answer |
|---|---|
| Can the bridge role use Lambda? | Yes (`PowerUserAccess`). The bridge **never passes a role**, so the PassRole rule stays as it is. |
| New IAM? | **One role per lab**, `defense-factory-<lab>-fn`: trust is `lambda.amazonaws.com` only, the managed policy `AWSLambdaBasicExecutionRole` (logs only). Made by a small CloudFormation stack (`lab/fn-role.yaml`) in `lab.sh functions plant` and deleted by `clear`, `down` and the janitor. IAM in the personal lab is pre-approved (Amit, 12 Nov 2026). |
| Old runtimes | python3.8 to python3.14 can all be created in the lab today. `update-function-configuration --runtime` works; `lambda wait function-updated-v2` waits for it. |
| Runtime list | A date table in the code (`DEPRECATED`, `SUPPORTED`). A runtime in neither list is **unknown**, never current. The dates for python3.9 and 3.10 are from AWS's published schedule and are not used by the sample (python3.8). |
| Other functions | 7 functions and 7 Lambda-trusted roles of other projects are in the account. Report only. A function is ours only when its name starts with `defense-factory-<lab>-fn-` **and** its tags (read on the function itself) have `project=defense-factory` and `Lab=<lab>`. |
| Code scan | The code zip is downloaded with the presigned link of `get-function`, unpacked under `~/.AGENTS-temp`, and scanned by **Trivy `rootfs`** (pinned digest, same as Goal 12). **`fs` mode ignores installed Python packages** (it reads lock files only); `rootfs` reads each `*.dist-info/METADATA`. Found in the first live run. |
| Second source | **OSV** (`api.osv.dev`, PyPI) for each installed library. A library is listed when **either** source lists it. |
| S3 | Considered for large zips; not needed. The direct zip upload (up to 50 MB) is enough for the sample. |
| Cost | Under a cent: two tiny functions, invoked once each. |

## The fix

For each function ours, one at a time:
1. old runtime: `update-function-configuration --runtime python3.13`, wait;
2. library with a finding: download the old zip, remove the old library folder and its `dist-info`, `pip install --no-deps --upgrade --only-binary=:all:` the newest release for the Lambda platform (`manylinux2014_x86_64`), zip, `update-function-code`, wait. The handler is untouched.

Per function, before any write (Issue #144, validation cycle 10): the function is ours, its code hash and runtime are the ones that were approved; the runtime is Python (a library fix is never offered for another runtime) and its CPU is x86-64 or arm64, so pip is told the Python of the runtime the function will have and the matching platform; every write carries the **revision id** read at the guard, so a deploy by someone else in between is refused by AWS and never overwritten; pip gets `--` before the library names, and a name must start with a letter or digit. A run that fails after a change started stops with "unclear" and is read back.

Codex review of PR 145 (Issue #144): (1) Plain Python releases are compared with zero padding, so `1.0` equals `1.0.0` in an OSV versions list and in a range. (2) The code write uses the revision id that **our own** runtime update returned, never a fresh read. After the runtime move the function is read again only to check it: the same revision, the runtime we moved to, the CPU pip was told, and the approved code. Any other state (even a configuration-only change by someone else) stops the fix before the build, and nothing more is written. Not yet checked live: whether AWS keeps the same revision id from the update response to the Active state; if it does not, the fix stops with "changed by someone else" (a safe refusal, never a wrong write). (3) A function counts as fixed only when it is **proven**: scanned, run, runtime and libraries fixed, and `left` is 0. The headline says "N of M proven fixed (X changed, Y not proven)"; a write that went through is not a proof. Round 2: the row of a written function says "fixed" only when that function's own proof passes (otherwise "changed, not proven"), and the proof carries `osvOk`: when OSV did not answer for every library of the new code, a runtime-only fix reads "runtime proven, libraries not judged" and is not a whole-function success.

Issue #146 (validator re-test on real AWS): AWS changes a function's RevisionId **by itself** when an update becomes Active (measured: the update returned one id, the Active read another, with nobody else involved). So the check after our runtime move no longer compares revisions. It reads the function and takes the post-wait revision for the code write only when the update is `Successful` and the runtime, CPU, layers and approved code are what our update set. Any other difference stops the fix before the build. The window that is left (a writer who changes nothing we compare) is as small as `--revision-id` can make it. The stop is now a clear "failed" row, not "unclear": "The runtime was moved to python3.13; the library was not changed. Check again." (a second check offers the library-only fix), and the later functions still run. Versions in OSV are now compared with the full PEP 440 order (`app/src/core/pep440.ts`): 1.0.post1 is above 1.0 (not listed), 1.0rc1 and 1.0.dev1 are below it (listed). A version that cannot be read, a local version (1.0+x), and any number above 15 digits (not exact in a JS number) still stay findings. The post-wait check also compares the handler, the role and a hash of the environment (the values are never stored, shown or logged).

Issue #148: the check also records a hash of the handler, role, CPU, layers and environment of each function, in memory only (never in the check file, the page, the ledger or a log). The guard before any write compares it with a fresh read and refuses with "The function's settings changed since the check. Check again, then approve. Nothing was changed." No value is ever shown. If the bridge was restarted since the check there is no record, and the approval is refused the same way (check again).

**Reading OSV (F1, F2).** OSV already answered for this library and version, so a vulnerability it lists is a finding unless it is proven not to hold. One with no fixed version (only `introduced`, only `last_affected`, only a `versions` list), a range type that cannot be read, or an installed version that is not a plain release (`2.0.0rc1`, `.post1`, `.dev1`) stays a finding with no fixed version named. It is never an all-clear.

**Limit (F6).** Only the function's own code (`$LATEST`) is read. A function with a layer, or an alias that points to an older published version, is "not an all-clear".

## Proof (two sources)

| Part | Source 1 | Source 2 |
|---|---|---|
| Runtime | `get-function` says the new runtime | The function is **run** and says its own Python version |
| Library | Trivy `rootfs` on the new code | OSV on the new version, and the function says the library version it imports |

**Fixed** needs: the library is in the new code; neither source lists it now; **both** sources named a fixed version before; the new version is at or above the **stricter** of the two; and the version the function reports equals the version in the file. Otherwise the state is `gone`, `one-source`, `not-fixed` or `unread`: never "fixed". A function that could not be scanned, an unknown runtime, or OSV that did not answer is **not an all-clear**.

## Own resources and teardown

`lab.sh functions plant` (role stack, two functions: `…-fn-old-runtime` on python3.8, `…-fn-old-library` on python3.13 with urllib3 1.26.4; lab lock, TTL tag). `clear` deletes only functions and a stack with both tags, then reads back zero. `lab/tools/functions-readback.py` reads Lambda back without the bridge: other functions unchanged, both functions on python3.13, the library function has new code, gone after teardown.
