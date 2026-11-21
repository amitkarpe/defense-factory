# v0.8.0: container images, found by two scanners, one proposed fix each, a candidate with a new tag (Goal E)

**Goal E ([#533](https://github.com/amitkarpe/defense-factory/issues/533)): the console finds the known vulnerabilities in the images of a lab repo with Trivy and, as a second source, Amazon Inspector. It proposes one fix per image from a fixed table, builds a candidate under a NEW tag, and judges the candidate by one fixed rule. The result is a proposed Dockerfile change as a FILE. Defense Factory never pushes and never opens a pull request in another repo.**

**Not tagged yet.** The DF manager tags after this close-out merges and the two pictures below are shown to Amit (release protocol: a notice, the manager does not wait). Private. Draft of 21 Nov 2026.

**A person can now** (milestones 1 to 4 in MOCK and in tests; milestone 5 in the real personal lab account `amit`)
- Read each image from **two sources**: Trivy and **Amazon Inspector**. The tiles and rows count both. A Trivy-clean image is never green over an Inspector finding, and never over an Inspector read that failed. *M1, M4.*
- Get **one proposed fix per image** from a fixed table (rebuild on the newest Amazon Linux base, or upgrade the named packages). It is text only: nothing is built. *M2.*
- Approve **one file per image** in a Defense Factory folder, with the words "did NOT push this". *M3.*
- Approve **one candidate** under a **new tag**. The old tag stays (the repo's tags are immutable). *M5.*
- See the **before and after** of a candidate, judged by one rule: **better** only with fewer critical and high findings AND no finding the source did not have. Anything not read is **unread**, never "better". *M2, M4.*

**What the real run showed (M5, 21 Nov 2026, 02:52 to 03:15 SGT, personal lab account `amit`, repo `defense-factory-amit-images`)**
- Found: `a-old` has **397** findings by Inspector (115 high, 222 medium, 60 low; none critical) and 590 by Trivy. `b-current` came back from Inspector with no findings list: **could not be scanned, not proven, not clean**.
- Candidate `a-old-on-2023.12.20261120.0` was built with a new tag. Trivy and the Amazon Linux advisories agree: all 48 libraries that had a finding are at the fixed version.
- **Verdict: NOT PROVEN.** Inspector gave no readable list for the candidate in 20 reads, so the "not better" rule was not applied. The product says so on the page ("Could not be scanned") and does not call it clean. Outside the product, `inspector2 list-findings` showed 0 for the candidate, which is only a hint.

**What we learned (kept in the code, not hidden)**
- **Inspector grows after the registry says "complete".** `a-old` went from 58 to 397 findings with the same completion time. A read of an image that finished **less than 60 minutes ago** (or has no completion time) is now "could not be scanned yet": it is never counted and never clean. The lab trial waits up to 90 minutes for that reason.
- **A clean image comes back as an empty basic-scan answer**, which the reader (on purpose) never takes for "no vulnerabilities". A later goal can read Inspector's own coverage and `list-findings` to tell "clean" from "not scanned".

**Blast radius**
- **Touched:** the Containers page and its bridge reader (`bridge/containers.ts`, `app/src/core/inspector-images.ts`, `image-fix.ts`, `image-proposal.ts`), the lab trial (`console/web/e2e/lab/goal-e.spec.ts`, `lab/tools/inspector-read.ts`).
- **Not touched:** `POLICY.md`, the fixed commands, any other repo. **No IAM change.** Writes, all in the lab's own account and read back: the candidate image in the lab's own repo, and a temporary change of the registry scanning rule (enhanced scanning on, put back at teardown; the saved copy equals the restored rule).
- **Account:** the profile `lab` cannot enable Inspector (`SubscriptionRequiredException`), so the real run used `amit`. A registry scanning rule was changed for the run and put back; read back equal to the saved copy.
- **Teardown read back:** lab repo count **0**; registry rule restored; own console processes stopped (ports free); no `df-*` containers. Left on purpose: Inspector keeps the findings of deleted images until it closes them (its own housekeeping), the old `amit` stacks and snapshots (not ours), cached `amazonlinux` images on the Mac.
- **Cost:** a few cents of lab time and Inspector scanning.
- **Not proven:** a real "after" count from Inspector for the candidate (see above). Lab 2 ([#475](https://github.com/amitkarpe/defense-factory/issues/475)) and a standing approval are not part of this goal.

**Visual.** The Containers page in MOCK, with invented images (no AWS, no image digests of the lab), light and dark: two sources, one proposed fix per image, and two candidates judged by the fixed rule (one better, one not better). The real run is proven in the lab and in its evidence on the Issue, not in these stills; its real-lab pictures are kept out of Git.

| Light | Dark |
|---|---|
| ![Containers in MOCK: images read by Trivy and Inspector, one proposed fix, a better and a not-better candidate](goal-e-m2-candidates-light.png) | ![The same, dark](goal-e-m2-candidates-dark.png) |

**Links:** [Goal E #533](https://github.com/amitkarpe/defense-factory/issues/533) · PRs [#535](https://github.com/amitkarpe/defense-factory/pull/535) (M1, M2), [#537](https://github.com/amitkarpe/defense-factory/pull/537) (M3), [#538](https://github.com/amitkarpe/defense-factory/pull/538) (M4) and the close-out PR.

**Not in this release:**
- A real before and after from Inspector for a candidate (needs the settle time, or a read of Inspector's coverage).
- Pushing a change to another repo, or opening a pull request there.
- A standing approval for container fixes (a `POLICY.md` change).
