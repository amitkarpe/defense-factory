# v0.9.0: the Patching page makes a call on each missing patch, with the evidence and a proposed restart plan (Goal G)

**Goal G ([#545](https://github.com/amitkarpe/defense-factory/issues/545)): the Patching page prioritises patches using exploit evidence: the CISA list of flaws that attackers use (KEV) and FIRST's EPSS score. It does not prove a flaw can be exploited.**

Private release. The pictures are MOCK stills (invented servers). The real-lab pictures are kept out of Git.

**A person can now**
- See a **call on each missing patch**: **Patch now**, **Plan**, **Plan: check missing evidence** or **Defer for now**, with one plain reason. *M1, M2.*
- Read the **evidence and how old it is**: on the CISA list or not, EPSS and its date, and when each source was read. A source that was not read is "not read", never "not listed" and never 0. *M1.*
- **Filter by call** and see the totals. **Explain** a row, or a server, in plain words: the call, its reason and the limits, written from the row's own fields, not the AI. *M2.*
- Read a **proposed restart plan** for the Patch-now rows: servers grouped by account, region and restart need, with the earliest deadline recorded. It is a plan, **not measured downtime saved**. *M3.*

**The rule (version 1)**: the first line that fits decides, and a patch with several CVE numbers is judged on its worst one. A patch that is not installed here has no call. Unknown presence means investigate. Any CVE on the CISA list means **Patch now**; so does any CVE with EPSS 10% or more, even when another CVE of the row was not read. Next, no CVE number, or any CVE whose CISA list or EPSS source was not read (or is too old), means **Plan: check missing evidence**. Next, EPSS 1% or more, or a rating of High, Critical or Important, means **Plan**, even when another CVE has no score yet. Next, a CVE with no score yet, or an unknown rating, means **Plan: check missing evidence**. The rest is **Defer for now**: a recommendation, not an approved exception; the row stays open and is reviewed in 7 days. The two EPSS numbers (10% and 1%) are initial lab policy choices; FIRST names no universal threshold.

**What the real run showed (M4, 22 Nov 2026, personal lab, 2 servers, real Patch Manager scan, real feeds)**
- 99 missing patches per server, 2433 CVE numbers, 8 of them on the CISA list. CISA list catalog 2026.11.20, EPSS from FIRST, both read 22 Nov 2026 03:14 UTC.
- **10 Patch now, 88 Plan, 1 Plan: check missing evidence, 0 Defer.** Defer is 0 because every real row is rated Important and Important never defers.
- The real run found a defect: only the first 200 CVE numbers were asked for EPSS, so 65 of 99 rows read "EPSS not read". Fixed (cap 3000; over it the page says "partly not read"; a dead feed is asked once, not 60 times).
- **Zero AWS-changing commands** while the pages were read (the bridge's command counter did not move). The scan itself was setup. Torn down and read back: no stack.
- Proposed restart groups on real rows: 1 group, restart need **not known** (Patch Manager does not say which patch needs a restart), no deadline recorded.

**Limits (on the page too)**
- Only **installed here** is known. **Network exposure is not assessed.** "Affected version not confirmed."
- Calls cover only what was read: up to 300 Patch Manager rows, up to 200 scanner findings rated High or Critical with a fixed version, and notice rows that match a server. The rest is not deferred or resolved.
- A restart need and a deadline are known only where a source says so. The plan never starts anything; each fix keeps its own Approve.
- Defer for now does not satisfy any deadline clock.

**Blast radius**
- **Touched:** the exploit intel reader (`bridge/intel.ts`, `app/src/core/intel.ts`), the call rule and restart groups (`app/src/core/call.ts`, `restartgroups.ts`), the Patching and Notice pages and their Explain text.
- **Not touched:** `POLICY.md`, the fixed commands, any other repo. **No IAM change.** The console makes no AWS call. Reads of two public feeds only (CISA, FIRST); cached on the Mac.
- **Cost:** a few cents of lab time. Monthly budget USD 50; nothing near it.
- **Proof:** `./ci.sh` green on each merged head; Codex clean on each pull request; the real run above.

| Light | Dark |
|---|---|
| ![Patching with a call on each row and the filter (MOCK)](patching-calls-light.png) | ![The same, dark](patching-calls-dark.png) |
| ![Proposed restart groups (MOCK)](patching-groups-light.png) | ![The same, dark](patching-groups-dark.png) |

**Links:** [Goal G #545](https://github.com/amitkarpe/defense-factory/issues/545) · PRs [#546](https://github.com/amitkarpe/defense-factory/pull/546) (M1), [#547](https://github.com/amitkarpe/defense-factory/pull/547) (M2), [#548](https://github.com/amitkarpe/defense-factory/pull/548) (M3), [#549](https://github.com/amitkarpe/defense-factory/pull/549) (M4).

**Not in this release:**
- Network exposure and reachability of a flaw (planned: Goal J, one lab service).
- A deferral that expires and reopens (Goal I) and a complete scanner evidence list (Goal H).
- A measured, consolidated change window (Goal K). A restart plan here is a proposal only.
