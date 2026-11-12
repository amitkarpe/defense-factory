# AWS Emulator: a local fake AWS for the bridge's tests (Goal 21, Issue #127)

**TL;DR.** The AWS Emulator runs on this Mac in one Docker container. The bridge's own S3, EC2 and CloudFormation code runs against it
in `./ci.sh` step 6, with no real AWS call and no real credentials. It skips with one line when there is no emulator.
It **finds bugs in our code early. It proves nothing about real AWS.**

```
 ./ci.sh step 6 ──▶ emulator.sh up ──▶ docker: df-aws-emulator (127.0.0.1:<free port>, fake account 000000000000)
        │                                      ▲
        └─ node --test lab/tools/emulator-*.test.ts
              bridge/aws.ts (real, unedited) ──▶ shim "aws" (drops --profile and --region, clean env, emulator keys only)
```

## The rules (hard)

| Rule | Why |
|---|---|
| An emulator answer is **never** a source for "safe", "no action" or "not ours", and **never** Prowler or read-back proof. Lab proof stays real AWS | The emulator is a model of AWS, not AWS |
| **No IAM tests.** The emulator does not check IAM | A green IAM test there would mean nothing |
| The emulator never gets real credentials: `emulator.sh` refuses to start while `AWS_PROFILE` or real keys are set (the one value allowed is the `df-ci-no-aws` sentinel of `./ci.sh`); it runs in a private folder, never the real `~/.aws` | A fake AWS must not be able to reach a real account |
| The shim refuses to run when no emulator is up | A missing setting can never mean "go to real AWS" |
| No lab, no ports 4400/4401, no real AWS call | Lane 1 stays free of AWS |
| Telemetry off | See "Telemetry" below |
| The state folder is deleted only if it carries the `.df-emulator` marker this script writes (or is empty or missing) | A wrong `DF_EMULATOR_DIR` must never delete a real folder |

## Route chosen: Docker with the AWS package (not a source build)

| | Native source build (tried) | Docker image (chosen) |
|---|---|---|
| Needs | Rust 1.99.1, 436 service crates, a patch | Docker only |
| Time | debug build 10 min 20 s (after a first 4 min try that failed) | **image build 32 s**, start about 3 s |
| Size | `target/` **77 GB**; debug binary **4.0 GB** | image 1.62 GB |
| macOS | Source build is supported on Linux only. One crate (Lambda, `RUSAGE_THREAD`) needed a one-line patch. The 4 GB debug binary **cannot start**: macOS refuses to map it ("cache not loaded … syscall to map cache into shared region failed") | The same Linux package that AWS publishes |
| Result | abandoned (Amit: stop compiling, use Docker) | **works** |

Amit's rule (12 Nov 2026): KISS, fast, plain `docker` commands (nothing OrbStack-only: OrbStack is a personal-lab licence, so no CI step may need it).
The release build was killed on his instruction. Cleaned up (12 Nov 2026, manager's order): the 77 GB `target/`, the source clone (95 GB in all) and the cargo cache were deleted, and `brew uninstall rust` was run (brew also removed llvm, pkgconf and z3 as unused). About 90 GB freed. Only the Docker image remains.

### What is pinned (facts, 12 Nov 2026)

| Item | Value |
|---|---|
| Emulator version | **1.0.322**, commit `7753983c6e495ec3612695b1336bf4936fc7b7fd` (the tag `v1.0.322` of `aws/aws-emulator`; the image reports the same) |
| Package | `aws-emulator-aarch64.rpm` (LTS channel, `downloads.aws.com`, as in the AWS docs' Dockerfile), **sha256 `32ff11c5fe88527e6f647cb99c1011ff594f73d75dad7e7e576ea99bf09e1e55`**, 147,435,405 bytes |
| Base image | `public.ecr.aws/amazonlinux/amazonlinux@sha256:61cf86a8168c2e0b8fc6b6badaac64968044c947718508d88fac06e61a596e6d` (AL2023 minimal, arm64), pinned by digest in `lab/tools/emulator/Dockerfile` |
| Image `df-aws-emulator` | `sha256:ce1c814533a364b86c98a915480b089394a1f51b6b5e705789e0e3d56e331091`, **1,623,849,967 bytes** (1.62 GB), built 12 Nov 2026 |
| Build time | about **32 s** for `docker build` with the package already downloaded; the 147 MB download itself depends on the network (one run took minutes) |
| Start time | about **3 s** to a healthy emulator (`emulator.sh up`) |
| Native build (for the record) | `Cargo.lock` sha256 `0407a75577a3bab0979c3bb15d63b76cb190f9d6bea6781314dd8fb47d9deecb` (the build did not change it; `--locked`); debug binary sha256 `a10b908937df810888082e64c909fe63a919fd88eec1eeb9d2e630c6ecc4d112`, 4,003,297,792 bytes |

`emulator.sh build` downloads the package into its own empty folder, prints its sha256 and size, and only then `docker build`s. `build` **refuses** any package whose hash is not the pinned one above (`PINNED_RPM_SHA256_AARCH64` in `emulator.sh`; none is pinned for x86_64 yet), so a newer package is never taken silently. After a review, `DF_EMULATOR_ACCEPT_PACKAGE=<sha256> emulator.sh build` builds it; then update the pin and this table.
The download host `downloads.aws.com` is the one in the AWS docs' Dockerfile; it is outside the sources named in the issue, and the manager accepted this fallback.

## Telemetry is off (how this was checked)

The emulator collects usage telemetry by default. It is off in three places (`--telemetry off` in the image entrypoint, `EMULATOR_TELEMETRY=off` in the image and in `docker run`). Checked on a running container:

1. `docker inspect`: entrypoint `["aws-emulator","-b","0.0.0.0","--telemetry","off"]`, env `EMULATOR_TELEMETRY=off`.
2. The process inside the container: `aws-emulator -b 0.0.0.0 --telemetry off -p <port> --idle-timeout 3600`.
3. The emulator's own first log line: **"This emulator collects usage and error telemetry: disabled (via EMULATOR_TELEMETRY=off)"**.

`--help` says `off` always wins over the environment and the config file.

## Container settings

Port published to `127.0.0.1` only (the emulator listens on `0.0.0.0` *inside* the container, which it warns about; that is needed for the publish), same port on both sides (the emulator writes its port into its files), `--memory=2g`, `--idle-timeout 3600` (a leaked emulator stops itself), `--rm`, and one private folder per run for its keys and CA (`~/.AGENTS-temp/defense-factory/emulator/<lab>`, or `$DF_EMULATOR_DIR`). HTTPS with the emulator's own CA (`AWS_CA_BUNDLE`), SigV4 with the run's own keys, in the one fake account `000000000000`, region `us-east-1`.

Known limit: the container runs as user 1000 and writes into the mounted folder. On a Linux host whose user is not 1000 the mount may be unwritable; not tested (this was built and run on macOS only).

## Fidelity: each bridge call, once, on the emulator (`lab/tools/emulator-probe.sh`)

**ok** = worked as the bridge needs. **501** = the emulator says `NotImplemented`. **differs** = a different answer from AWS as far as we know (AWS behaviour here is from the AWS docs and earlier lab runs; **not re-checked against the lab in this goal**).

### S3 (all calls the bridge uses)

| Call | Result |
|---|---|
| `create-bucket`, `list-buckets`, `delete-bucket` | ok |
| `put-bucket-tagging`, `get-bucket-tagging` | ok |
| `get-public-access-block` on a new bucket | ok: all four settings **on** (same as AWS since 2023) |
| `delete-public-access-block`, then `get-public-access-block` | ok: `NoSuchPublicAccessBlockConfiguration` (same as AWS) |
| `put-public-access-block` | ok |
| `get-bucket-versioning` off / `put-bucket-versioning` / on | ok (`null`, then `Enabled`) |
| `get-bucket-policy` with none | ok: `NoSuchBucketPolicy` (same as AWS) |
| `put-bucket-policy`, the Deny-for-everyone HTTPS-only rule, with Block Public Access on (default or set) | ok, in both orders. **Correction:** an earlier note in this branch said the emulator refused this policy with `AccessDenied`; that could not be reproduced (12 Nov 2026, three set-ups and both orders through the bridge all succeed), so no difference is claimed and the test keeps the bridge's own order |
| `put-bucket-policy` with Block Public Access off, then `get-bucket-policy` | ok |

### EC2, security groups, CloudFormation, SSM

| Call | Result |
|---|---|
| `sts get-caller-identity` | ok (account `000000000000`) |
| `ec2 describe-volumes / -snapshots / -instances / -addresses / -images` | ok |
| `ec2 create-volume`, `create-tags`, `create-snapshot`, `delete-snapshot`, `delete-volume` | ok |
| `ec2 create-security-group`, `authorize-security-group-ingress`, `describe-security-group-rules`, `revoke-security-group-ingress`, `describe-security-groups` | ok |
| `ec2 run-instances`, `terminate-instances` | ok |
| `ec2 monitor-instances` then `describe-instances` (Monitoring.State) | ok: `pending`, then `enabled` after about 6 s (as in AWS) |
| `ec2 create-image` | **501** `NotImplemented` ("scaffolded but not implemented"). Image bake, `deregister-image` of a real image and the image-snapshot cleanup cannot be tested |
| `ec2 deregister-image` and `describe-images --image-ids` with an id of the right shape that does not exist | **differs: `InvalidAMIID.Malformed`** (AWS: `InvalidAMIID.NotFound`). The bridge's `refusedByAws` matches both |
| `ec2 monitor-instances` with an unknown id | **differs: `InvalidParameterValue`** (AWS: `InvalidInstanceID.NotFound`). Matched by `refusedByAws` too |
| `ec2 revoke-security-group-ingress` on an unknown group | ok: `InvalidGroup.NotFound` |
| `cloudformation create-stack`, `describe-stacks`, `describe-stack-resource` | ok. A stack is `CREATE_IN_PROGRESS` first |
| `cloudformation update-termination-protection`, then `describe-stacks` | ok: shows `true`; `delete-stack` of a protected stack is refused with `ValidationError` |
| `cloudformation update-stack --use-previous-template` with no change | ok: `ValidationError` "No updates are to be performed" (as AWS) |
| `cloudformation delete-stack` | ok, but **asynchronous** (about 1 s `DELETE_IN_PROGRESS`; the name is free only afterwards) |
| `ssm describe-instance-information` | ok: an empty list. `send-command` and the rest of Systems Manager were **not exercised** (no real instance agent exists) |

### Other differences that matter for tests

- **Regions are kept apart.** All the tests run in `us-east-1`. The bridge passes `--region ap-southeast-1`; the shim drops `--profile` **and** `--region`, or the bridge would look in a region where nothing was created.
- Ids are sequential and zero-padded (`vol-00000000000000085`); they pass the bridge's `^vol-[0-9a-f]{8,17}$` checks.
- Every state is **in memory** and is gone when the container stops; there is no cost and nothing to clean up in AWS.
- There is **no IAM** check: a call that real IAM would refuse succeeds here.

## What `./ci.sh` step 6 runs (11 tests, about 40 s)

| Test file | What it proves (about our code only) |
|---|---|
| `emulator-s3.test.ts` | The bucket guard refuses a bucket without our name prefix, and one with the prefix but without our tags, and sends nothing. A fix is sent once and **read again**: Block Public Access, versioning, HTTPS-only policy. A bucket that already has a policy is **never overwritten** (byte for byte). Plant and clear leaves zero buckets |
| `emulator-ec2.test.ts` | A disk, a snapshot and a security group without our tags are refused and stay; ours are deleted or cleaned and the emulator shows the result. `closeInbound` removes only the rules open to `0.0.0.0/0` and leaves a private one. Termination protection only on this lab's own stack and only with our tag. Nothing is left behind |

Not tested: image calls (501), Systems Manager, IAM, and the real timing of AWS.

## How to use it

```bash
lab/tools/emulator.sh build            # once: the package, its sha256 checked against the pin, docker build (about 30 s)
lab/tools/emulator.sh up               # a free port; prints only the AWS_* lines for this run
lab/tools/emulator.sh status | check   # check exits 3 with one SKIP line when there is no image/binary or no aws CLI
lab/tools/emulator.sh down
lab/tools/emulator-probe.sh            # the fidelity probe above, one line per call
./ci.sh                                # step 6 starts and stops its own emulator; skips with one line when there is none
```

A native binary can stand in for the image with `DF_EMULATOR_BIN=/path/to/aws-emulator` (used only when the image is not there).

## Follow-up (in `docs/FUTURE.md`)

The bridge's `aws()` has no seam: the tests start the real `aws` through a PATH shim. After Goal 16 PR2 settles in `bridge/aws.ts`, an injectable `aws` command (one environment value) would remove the shim.
