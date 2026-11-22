# v0.10.0: complete scanner evidence: the real total, every row read, findings with no fix are named (Goal H)

**Goal H ([#551](https://github.com/amitkarpe/defense-factory/issues/551)): the Notice page shows the scanner's own total, reads the scan page by page, and tells a person how many findings it did not read. A finding with no fixed version is no longer lost.**

Private release. The pictures are MOCK stills (invented servers). The real-lab pictures are kept out of Git.

**A person can now**
- See the **scanner's own count** (all, by rating, with a fix, with no fix) on the Notice page, next to what the answer holds: "The scanner found 6,584 findings ... This answer holds 2,000 of them; 4,584 are not in it." *M1.*
- Have the scan **read page by page** (200 rows a page, by `Offset`) up to a ceiling of 2,000 rows. A page of another scan, a dropped page or a cut page is refused, never read as "no more findings". *M2.*
- See a finding **with no fixed version** as **No fix yet: watch**, with the rating the scanner gave and, if the CVE is on the CISA list, a hint to look for the vendor's other protection now. It stays open; check again for a fix. *M3.*
- See **Medium, Low and unknown ratings** in the calls, not only High and Critical. The first page is sorted most severe first (unknown with High, no-fix last in a rating), so a short read still shows every rating. *M3.*

**The rule**: call rule v1 is **unchanged for every row that has a fix**. The only new branch is the no-fix call. An unknown rating is treated as High (never Defer).

**What the real run showed (M4, 22 Nov 2026, personal lab, 2 servers, real Trivy scan)**
- Scanner total **6,584 findings** (3 critical, 5,852 high, 701 medium, 28 low, 0 unknown; all 6,584 have a fix; 2,709 CVE numbers). The page total equals the scanner's own count.
- **2,000 rows read** (the ceiling) and **4,584 left out, stated on the page**. One extra real page at offset 6,400 read the last 184 rows (156 medium, 28 low) with the same digest.
- Real Medium and Low rows reach the calls: "Defer for now: Not on the CISA list, EPSS 0.2%, rated moderate ...".
- **Zero AWS-changing commands** while the pages were read (counter 80 to 80). Torn down and read back: no stack, no images, no snapshots.

**Limits (on the page too)**
- **No real no-fix finding exists on this server's image** (0 of 6,584), so **No fix yet: watch** is shown by MOCK evidence only.
- The ceiling is **2,000 rows or 200,000 bytes**. The rest is stated as left out, not resolved.
- In LIVE, reading a 2,000-row answer matches it to the servers with one **read-only** Trivy run per 60 CVE numbers per server: about 26 runs, about 1 minute for 2 servers. They change no package, but the command counter counts them.
- Only **installed here** is known. Network exposure is not assessed.

**Blast radius**
- **Touched:** the `scan-oss` document (`lab/servers.yaml`, `lab/scan-all.sh`, `lab/scan-fix.sh`), the scanner reader and pager (`app/src/core/oss.ts`), the call rule's no-fix branch (`app/src/core/call.ts`), the Notice page and its Explain text.
- **Not touched:** `POLICY.md`, the call rule for rows with a fix, any other repo. **No IAM change.**
- **Cost:** a few cents of lab time. Monthly budget USD 50; nothing near it.
- **Proof:** `./ci.sh` green on each merged head; Codex answered on each pull request; the real run above (`STEPS.txt`, outside Git).

| Light | Dark |
|---|---|
| ![Notice page: scanner total, left-out number and No fix yet rows (MOCK)](scan-evidence-light.png) | ![The same, dark](scan-evidence-dark.png) |

**Links:** [Goal H #551](https://github.com/amitkarpe/defense-factory/issues/551) · PRs [#552](https://github.com/amitkarpe/defense-factory/pull/552) (M1), [#553](https://github.com/amitkarpe/defense-factory/pull/553) (M2), [#554](https://github.com/amitkarpe/defense-factory/pull/554) (M3).

**Not in this release:**
- A deferral that expires and reopens (Goal I).
- Network exposure of a flaw (Goal J), a consolidated change window (Goal K), a proof receipt (Goal L).
- Reading more than 2,000 rows of one scan.
