# Floci: a local fake AWS for the bridge's tests (Goal 22, Issue #138; Goal 21, Issue #127 first used the AWS Emulator)

**TL;DR.** Floci runs on this Mac in one Docker container, with IAM checks on. The bridge's own S3, EC2 and CloudFormation code runs against it in `./ci.sh` step 6: no real AWS call, no real credentials.
Amit's lesson set (SQS, IAM deny, KMS, Lambda, EC2, ECR push) was seen to work on Floci, but its test file was deleted in the test cleanup, so nothing re-checks it now (the table below says which rows).
It skips with one line when there is no image. It **finds bugs in our code early. It proves nothing about real AWS.**

```
 ./ci.sh step 6 ──▶ emulator.sh up ──▶ docker: Floci 2.4.0 (127.0.0.1:<free port>, account 000000000000, IAM enforcement on)
        │                                   │ starts real containers through the Docker socket: Lambda, EC2, the ECR registry
        │                                   └─ all on one private Docker network per run; `down` removes them
        └─ node --test --test-concurrency=1 lab/tools/emulator-*.test.ts
              bridge/aws.ts (real, unedited) ──▶ shim "aws" (drops --profile and --region, clean env, emulator keys only)
```

## Why Floci (one emulator, not two)

Worker2 ran the same small test set on both (raw rows in `~/.AGENTS-temp/emulator-compare/`, outside Git).

| Check | Floci 2.4.0 (chosen) | AWS Emulator 1.0.322 (Goal 21, retired) |
|---|---|---|
| Source, licence | MIT, public image `floci/floci` | AWS package from `downloads.aws.com`, built into an image with a pinned hash |
| Image, start | **367 MB**, no build, about **1 s** | 1.62 GB, about 3 s |
| IAM Deny * on a user | **enforced** by S3, SQS, KMS, EC2, DynamoDB, SSM (with `FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true`) | enforced by KMS and EC2 only |
| S3 bucket policy Deny | **differs**: not enforced | works |
| Lambda | real container, can reach its host filesystem | real Python, but no host filesystem |
| EC2 `run-instances` | a real Linux container starts | no machine starts |
| ECR `docker push` | works | 501 |

LocalStack's open-source image was archived on 23 Mar 2026 and is out. The AWS Emulator is retired: its Dockerfile, rpm pin, `build` command and probe script are gone.

## The rules (hard)

| Rule | Why |
|---|---|
| An emulator answer is **never** a source for "safe", "no action" or "not ours", and **never** Prowler or read-back proof. Lab proof, CIS, patching and scanning stay on real AWS | The emulator is a model of AWS, not AWS |
| **This Mac only. Never an office host.** Floci needs the Docker socket (`-v /var/run/docker.sock`) to start Lambda and EC2 containers. A process with the socket controls Docker on the host. `emulator.sh up` refuses on anything but macOS | The socket is root on the Docker host |
| The emulator never gets real credentials: `emulator.sh` refuses to start while `AWS_PROFILE` or real keys are set (the one value allowed is the `df-ci-no-aws` sentinel of `./ci.sh`). It hands out Floci's public fake keys (`test` / `test`) | A fake AWS must not be able to reach a real account |
| The tests stop unless `sts get-caller-identity` says account `000000000000` | Belt and braces against a wrong endpoint |
| The shim refuses to run when no emulator is up, and `BASH_ENV` / `ENV` are unset in every script | A missing setting can never mean "go to real AWS" |
| The port is published to `127.0.0.1` only; memory 2 GB | Nothing on the network can reach it |
| No lab, no ports 4400/4401, no real AWS call | Lane 1 stays free of AWS |
| The state folder is deleted only if it carries the `.df-emulator` marker this script writes (or is empty or missing) | A wrong `DF_EMULATOR_DIR` must never delete a real folder |

Telemetry: Floci has no telemetry setting in its `application.yml` (checked 12 Nov 2026), so there is nothing to turn off.

## What is pinned (facts, 12 Nov 2026)

| Item | Value |
|---|---|
| Image | `floci/floci@sha256:5ee85db604c4aa74ac76e07ea5cc83086f37bb472bf3dbb97e34019e48efae9c` (Floci **2.4.0**), 367,026,159 bytes. The constant `IMAGE` in `lab/tools/emulator.sh` |
| Change it | only with a reviewed PR that changes `IMAGE` and this table. `emulator.sh pull` fetches exactly that digest |
| Settings we pass | `FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true`, `FLOCI_BASE_URL=http://localhost:<port>` (queue URLs name this run's port), `FLOCI_SERVICES_DOCKER_NETWORK=<run network>`, `FLOCI_SERVICES_ECR_URI_STYLE=path`, `FLOCI_SERVICES_ECR_KEEP_RUNNING_ON_SHUTDOWN=false` |

Three things were found by trying, and `emulator.sh` does them on purpose:

1. **A private Docker network per run.** Without it Floci cannot reach its own ECR registry container (login answers 503, `list-images` is empty). With it, every container Floci starts is on that network, so `down` removes them all.
2. **Path-style ECR names** (`localhost:<port>/000000000000/us-east-1/<repo>`). Docker 29 takes a `*.localhost` registry name as HTTPS, and Floci serves HTTP there.
3. **Fixed names.** Floci keeps EC2 disks in a Docker volume and the default VPC in a Docker network named `floci-aws-...`. `down` removes them when no other emulator of this script is up.

## Fidelity: works / differs / 501

**works** = answered as the lesson or the bridge needs. **differs** = a different answer from real AWS. **501** = Floci says it is not supported. Rows are tested in the file named, except "not tested" and "not tested now" (seen once, no test left).

| Check | Result | What we saw |
|---|---|---|
| S3 object put/get, versioning, tags, Block Public Access, HTTPS-only policy | **works** | `emulator-s3.test.ts`, through the bridge's own code |
| S3 bucket policy `Deny` on `s3:GetObject` | **differs** (not tested) | stored and returned, but **not enforced**: the read still works (worker2's run). The bridge only writes and reads the policy, which works; nothing here may rely on a Deny being enforced |
| SQS send / receive | **works** (not tested now) | seen with the `aws` CLI; the lesson test was deleted. Queue URL host is `localhost:<port>` |
| KMS encrypt / decrypt | **works** (not tested now) | seen with the `aws` CLI; the lesson test was deleted |
| IAM Deny * on a user | **works** (not tested now) | enforced by S3, SQS, KMS, EC2, DynamoDB, SSM. The caller `test`/`test` is the account's root and is never denied; an IAM user with its own key is |
| Lambda (Python) | **works** (not tested now) | a real container ran the code twice with different input. The first run pulls the runtime image (needs the network); later runs are fast |
| EC2 `run-instances` | **works** (not tested now) | a real Linux container starts (needs the Docker socket); `describe-instances` says `running` |
| EC2 volumes, security groups, `closeInbound` | **works** | `emulator-ec2.test.ts` |
| CloudFormation stack, termination protection | **works** | `emulator-ec2.test.ts` |
| ECR `docker push` / `pull`, `list-images` | **works** (not tested now) | seen with `docker`; the lesson test was deleted. Path-style name, private network (above). No `docker login` is needed |
| EC2 `create-snapshot` | **501** | `UnsupportedOperation`. A snapshot cannot be planted, so `deleteLeftoverSnapshot` has **no emulator test now** (the AWS Emulator had one). It is still covered by the lab |
| `create-image`, `monitor-instances`, Systems Manager, the not-found error codes of `deregister-image` | **not checked on Floci** | the AWS Emulator results (501 or differs) are not carried over |

Not covered at all: real IAM policy evaluation beyond a plain Deny, the timing of AWS, quotas, and anything about a real account's state.

## What `./ci.sh` step 6 runs (10 tests)

| Test file | What it proves |
|---|---|
| `emulator-s3.test.ts` (6) | The bucket guard refuses a bucket without our name prefix, and one with the prefix but without our tags, and sends nothing. A fix is sent once and **read again**: Block Public Access, versioning, HTTPS-only policy. A bucket that already has a policy is **never overwritten** (byte for byte). Plant and clear leaves zero buckets |
| `emulator-ec2.test.ts` (4) | A disk and a security group without our tags are refused and stay; ours are deleted or cleaned and the emulator shows the result. `closeInbound` removes only the rules open to `0.0.0.0/0`. Termination protection only on this lab's own stack and only with our tag. Nothing is left behind |

## How to use it

```bash
lab/tools/emulator.sh pull             # once: the pinned image (about 370 MB)
lab/tools/emulator.sh up               # a free port; prints only the AWS_* lines for this run
lab/tools/emulator.sh status | check   # check exits 3 with one SKIP line when there is no image or no aws CLI
lab/tools/emulator.sh down             # stops Floci, removes its containers, network and volume
./ci.sh                                # step 6 starts and stops its own emulator; skips with one line when there is none
```

## Follow-up (in `docs/FUTURE.md`)

The bridge's `aws()` had no seam: the tests started the real `aws` through a PATH shim. Since Issue #165 `DF_AWS_COMMAND` names the program (the emulator tests name `emulator-aws-shim.sh`; PATH is no longer changed).
