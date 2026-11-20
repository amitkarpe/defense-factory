# v0.6.0: a scanner finding reads as a notice, one real fix closes it, a re-scan shows it (Goal C)

**Goal C ([#444](https://github.com/amitkarpe/defense-factory/issues/444)): the Trivy scan of a server is read on the console like a notice. One approved fix closes one finding on the real lab servers. A second scan, read on the same page, shows that finding gone and the others the same.**

Tag candidate: the merge of this close-out. No tag is made here; the tag waits for Amit's look at the pictures (release protocol, step 3).

**A person can now** (each step proven in the personal lab, `main`)
- Drop a **scan answer** on the Notice page. It reads as a notice: fix groups, "N servers need a fix", and the source named as "Trivy (open source) scan, not a notice file". *M3, M4.*
- Ask for **one package group**, approve once, and see the **real fix** run on the lab servers. The Audit line names the package. *M4.*
- **Scan again and read it**: the group of the fixed package (libtasn1) is gone from the page, and the 12 other groups are the same. A finding that was not fixed (amazon-ssm-agent) stays. *M5, this release.*
- Read the count right: a scan says "118 rows read (one per CVE)". A cut-short scan answer says "Run the scan again." and not "Drop it again as CSV". *M5.*

**Blast radius**
- **Touched:** the console's Notice reading (a scan row names its source in LIVE too; wording of the row count and of one next step); the lab scripts and the lab browser test (`lab/scan-fix.sh`, `scan-fix.spec.ts`, switch `DF_SCANFIX`).
- **Not touched:** the bridge, the fixed commands, IAM, `POLICY.md`. The lab account only; two lab servers made and deleted by each run.
- **Proof:** M5 lab run 20 Nov 2026, 20:35 to 20:45 SGT, PASS. Teardown read back: `stack: NONE`, 0 servers left, 0 disks left. Two earlier M5 runs stopped on faults in the new test (the "before" groups were read after the fix; the LIVE row had no source). Each ended with the same NONE readback.
- **Not proven:** groups are compared inside the first 200 rows of a scan answer (its cap; 5,654 more findings stay behind it). A CRITICAL package is refused by the script (it needs a second approval).

**Visual.** The real console in LIVE, the lab's own scan, light and dark. Before the fix, then after the fix:

| | Light | Dark |
|---|---|---|
| Before | ![The scan read as a notice: 13 groups, libtasn1 among them](rescan-before-light.png) | ![The same, dark](rescan-before-dark.png) |
| After | ![The scan after the fix: 12 groups, libtasn1 gone](rescan-after-light.png) | ![The same, dark](rescan-after-dark.png) |

**Links:** [Goal C #444](https://github.com/amitkarpe/defense-factory/issues/444) · PRs [#522](https://github.com/amitkarpe/defense-factory/pull/522), [#523](https://github.com/amitkarpe/defense-factory/pull/523), and the M5 PR.

**Not in this release:**
- Scanner findings from Inspector as rows.
- The findings beyond the first 200 of a scan answer.
