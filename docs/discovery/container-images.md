# Container images: what we can check and fix (Goal 12, Issue #27)

Read 12 Nov 2026 in the personal lab account, with a small spike (one lab ECR repo, two images, torn down and read back zero). Updated the same day: **docker replaces crane and Homebrew Trivy** (manager order).

## TL;DR

Goal 12 adds a **Container images** card. It lists the images in **this lab's own ECR repo**, says which hold a vulnerable library (from Trivy), and after **one Approve** rebuilds an old sample image on the newest Amazon Linux base, as a **new tag**. The old tag stays for rollback. Proof needs two sources. Other repos in the account are **report only**.

## What the spike found

| Question | Answer |
|---|---|
| Can the bridge role use ECR? | Yes. It has `PowerUserAccess`. **No new IAM.** |
| Can we use Amazon Inspector for the image scan? | **No.** The account's registry scan configuration has one rule, for another project's repo. Changing it is a stop gate. Inspector is not used. |
| Scanner | **Trivy as a throwaway container**: `docker run --rm` of the official image `ghcr.io/aquasecurity/trivy`, **pinned by digest** (0.76.2). Nothing is installed on the Mac. It reads the image in ECR with a short-lived login passed as an environment variable (never in a command line) and lists each package with its installed and fixed version. Read-only. |
| Build and push | **Plain docker**: `docker create` the base (`--platform linux/amd64`), `docker cp` the one app file, `docker commit`, `docker push`, `docker rm`. The same recipe makes the sample image (old pinned Amazon Linux 2023 tag) and the rebuild (the **newest 2023.x tag**, as a new image tag). No container is left behind. |
| Why not `docker build` | On this runtime (OrbStack, docker 29, no buildx plugin) the old builder fails at "failed to export image: content digest not found" for an amd64 image on an arm64 Mac. `create` + `cp` + `commit` works, needs no plugin, and runs on any docker runtime. |
| Newest base tag | Read from the public registry's tag list with `curl` (one page; a full page of 1000 is refused, not guessed). |
| Result of the earlier spike (crane) | Old tag: 573 vulnerabilities. Rebuilt tag: 0. Same app layer. The docker spike is in the live run below. |
| Runtime | OrbStack is free for personal-lab use **only**. The office-DEV path is plain docker (`DOCKER_HOST` or the current context is used as it is) and needs no OrbStack feature. |
| Cost | A few cents. The repo and its images are deleted in teardown. |
| Teardown | Repo gone, 0 `defense-factory-` repos left, the ECR login removed from the Docker config, lock freed. |

## Own resources

- Repo name starts with `defense-factory-<lab>-`. Tags: `project=defense-factory`, `Lab=<lab>`, `Owner`, `TTL`, `environment`.
- The bridge reads the tags of the repo itself before each write (not only a list). No tag match, no write.
- `lab/lab.sh containers plant` makes the repo and two sample images (with the lab lock). `containers clear` and `down` delete them and read back.

## How the loop works (same as Goal 9 and 16)

1. **Check.** Trivy scans each image of the repo. A repo of other work is listed **report only**: never rebuilt.
2. **Show.** The card lists each image of this lab: base, library, installed version, fixed version when known. Plain words for ops.
3. **Approve once** for the exact set (a fingerprint of the set; a changed set is refused).
4. **Rebuild** (docker, newest 2023.x base, new tag), one image at a time, stop at the first problem. Before the write the bridge reads the repo's own tags again. After it, ECR read-back: the new tag exists, its digest differs from the old one, and its base is the newer one.
5. **Check again.** A fix is proven only when **both** say so: Trivy no longer lists the library as vulnerable **and** the installed version is at or above the fixed version in the Amazon Linux advisory feed (ALAS, which the repo already reads). "Not listed any more" is not proof. A notice is never the second source.

## How the proof is decided (PR 2)

- The newest base is read from the public Amazon Linux repo at each check (one page of tags; a full page is refused). No readable base: nothing is offered.
- The Approve covers the exact images (tag + digest) and the base. The bridge records the decision before any write, re-reads the old tag's digest and the repo's tags, and refuses if the new tag exists.
- The rebuild copies the sample app file out of the old image and puts it onto a container made from the newest base, commits it as `<tag>-on-<base>` and pushes. The old tag stays. Local images and containers of the rebuild are removed.
- Read-back: ECR lists the new tag with a different digest and the old tag is unchanged. Then Trivy scans the new image (`--list-all-pkgs`) and the new image's OS must be the base.
- Per library that had a finding: **fixed** only when it is present, no longer listed by Trivy, and its version is at or above the higher of Trivy's and the Amazon Linux advisory's fixed version. **Gone** (not in the new image), **one source**, **not fixed** and **not read** are never a pass. An old feed (over 7 days) or no feed means no second source.
- Remaining other vulnerabilities in the new image are stated in the outcome; the proof is not an all-clear.

## What this does not do

- It does not touch an image or repo it did not make.
- It does not change the registry scan rule or push to other repos. The only containers it starts are throwaway ones (`--rm`): the Trivy scan, and `create` for a rebuild. A run ends with 0 containers.
- It does not rebuild from source. A real app with its own Dockerfile stays with its owner (FUTURE).

## Milestones

| # | Done when | PR |
|---|---|---|
| 1 | This page; `lab.sh images plant/clear` with lock and guard | 1 |
| 2 | Read-only Container images card (own repo; others report only), sample mode too | 1 |
| 3 | Rebuild after one Approve: docker create/cp/commit/push, new tag, guard and ECR read-back | 2 |
| 4 | Proof: Trivy re-scan **and** ALAS, both required; audit line; ops wording | 2 |
| 5 | End to end in the lab with a browser test and AWS read-back; teardown reads zero; docs | 3 |
