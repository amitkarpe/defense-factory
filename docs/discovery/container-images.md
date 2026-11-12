# Container images: what we can check and fix (Goal 12, Issue #27)

Read 12 Nov 2026 in the personal lab account, with a small spike (one lab ECR repo, two images, torn down and read back zero).

## TL;DR

Goal 12 adds a **Container images** card. It lists the images in **this lab's own ECR repo**, says which hold a vulnerable library (from Trivy), and after **one Approve** rebuilds an old sample image on the newest Amazon Linux base, as a **new tag**. The old tag stays for rollback. Proof needs two sources. Other repos in the account are **report only**.

## What the spike found

| Question | Answer |
|---|---|
| Can the bridge role use ECR? | Yes. It has `PowerUserAccess`. **No new IAM.** |
| Can we use Amazon Inspector for the image scan? | **No.** The account's registry scan configuration has one rule, for another project's repo. Changing it is a stop gate. Inspector is not used. |
| Scanner | **Trivy on the Mac** (`brew install trivy`). It reads the image in ECR and lists each package with its installed version. Read-only. |
| Build with no Docker | `crane` (`brew install crane`). `crane append` makes the sample image on an **old pinned Amazon Linux 2023 tag**. `crane rebase` puts the same app layer on the **newest 2023.x tag** and pushes it as a new tag. |
| Result of the spike | Old tag: 573 vulnerabilities. Rebuilt tag: 0. Same app layer. |
| Cost | A few cents. The repo and its images are deleted in teardown. |
| Teardown | Repo gone, 0 `defense-factory-` repos left, the ECR login removed from the Docker config, lock freed. |

## Own resources

- Repo name starts with `defense-factory-<lab>-`. Tags: `project=defense-factory`, `Lab=<lab>`, `Owner`, `TTL`, `environment`.
- The bridge reads the tags of the repo itself before each write (not only a list). No tag match, no write.
- `lab/lab.sh images plant` makes the repo and two sample images (with the lab lock). `images clear` and `down` delete them and read back.

## How the loop works (same as Goal 9 and 16)

1. **Check.** Trivy scans each image of the repo. A repo of other work is listed **report only**: never rebuilt.
2. **Show.** The card lists each image of this lab: base, library, installed version, fixed version when known. Plain words for ops.
3. **Approve once** for the exact set (a fingerprint of the set; a changed set is refused).
4. **Rebuild**, one image at a time, stop at the first problem. Before the write the bridge reads the repo's own tags again. After it, ECR read-back: the new tag exists, its digest differs from the old one, and its base is the newer one.
5. **Check again.** A fix is proven only when **both** say so: Trivy no longer lists the library as vulnerable **and** the installed version is at or above the fixed version in the Amazon Linux advisory feed (ALAS, which the repo already reads). "Not listed any more" is not proof. A notice is never the second source.

## What this does not do

- It does not touch an image or repo it did not make.
- It does not change the registry scan rule, push to other repos, or start a container.
- It does not rebuild from source. A real app with its own Dockerfile stays with its owner (FUTURE).

## Milestones

| # | Done when | PR |
|---|---|---|
| 1 | This page; `lab.sh images plant/clear` with lock and guard | 1 |
| 2 | Read-only Container images card (own repo; others report only), sample mode too | 1 |
| 3 | Rebuild after one Approve: `crane rebase`, new tag, guard and ECR read-back | 2 |
| 4 | Proof: Trivy re-scan **and** ALAS, both required; audit line; ops wording | 2 |
| 5 | End to end in the lab with a browser test and AWS read-back; teardown reads zero; docs | 3 |
