# v0.11.0: a deferral that expires and reopens (Goal I)

**Goal I ([#556](https://github.com/amitkarpe/defense-factory/issues/556)): a person can record "I wait on this row until a day", and the row opens again when the day passes or the evidence changes.**

Private release. The pictures are MOCK stills (invented servers and people). The real-lab pictures are kept out of Git.

**What a deferral is, and is not**
- It is a **person's recorded wait** on a row whose call is "Defer for now". It is **not "safe"**. The finding stays open. It does **not** satisfy the 72-hour or 7-day clock. The AI path never records one. Call rule v1 is **unchanged**.

**A person can now**
- **Record** a deferral (a reason up to 300 characters, 1 to 30 days) on a "Defer for now" row. One line goes to the audit trail. Only roles ops and manager may. A row that is not "Defer for now" is refused (HTTP 409). *M1, M3.*
- See it on the row: "Deferred until 2026-11-29 by Ben Tan: ...", with the call word and the totals unchanged, and the chips "Deferred N" and "Reopened N" (shown only when a row has one). *M3.*
- See the row **reopen** by itself, as a reading (no write): when the day passes, or when the evidence changes (affected, rating, whether a fix exists, CVE numbers, CISA-listed numbers; the EPSS number alone does not reopen, and neither does a different fixed version number alone). *M2.*
- **End** a deferral before its day with one button. *M1, M3.*

**What the real run showed (M4, 22 Nov 2026, personal lab, 2 servers)**
- All 99 real missing patches are rated Important, so **Defer for now is 0** on the real Patching page. Recording on a real Important row is refused (409).
- A deferral on a **real Medium scanner row** (not on the CISA list, EPSS 0.1%): recorded, **read back after a console restart** (same id, same day), then ended and read back. **Zero AWS-changing commands** (counter 4 to 4). Lab torn down: stack NONE, no images, no snapshots.

**Limits (stated plainly)**
- The real run could **not use the page's button on a real row**: the Patching page lists Patch Manager rows only, and none of the real rows can be deferred. It used the console's own record command (the one the button calls). The button, the "Deferred until" text and "Reopened" are shown by MOCK pictures and fake-clock tests.
- The page is a reading from the time it was read: a deferral that ends while the page stays open shows as standing until the next read. A new patch version is a new row and needs its own decision (Codex P2s on #559, answered there).
- A console restart signs everyone out (sessions are in memory); deferrals survive.
- Deferrals on scanner (Notice) rows are not built.

**Blast radius**
- **Touched:** the deferral rules (`app/src/core/deferral.ts`), two bridge ledger kinds (`deferred`, `deferral-ended`), the console's deferrals module and routes, the Patching page and its Explain drawer.
- **Not touched:** `POLICY.md`, the call rule, any other repo. **No IAM change.**
- **Cost:** a few cents of lab time; monthly budget USD 50.
- **Proof:** `./ci.sh` green on each merged head; Codex answered on each pull request; the real run above (`STEPS.txt`, outside Git).

| Light | Dark |
|---|---|
| ![Patching: a standing deferral on a Defer for now row (MOCK)](deferral-light.png) | ![The same, dark](deferral-dark.png) |

**Links:** [Goal I #556](https://github.com/amitkarpe/defense-factory/issues/556) · PRs [#557](https://github.com/amitkarpe/defense-factory/pull/557) (M1), [#558](https://github.com/amitkarpe/defense-factory/pull/558) (M2), [#559](https://github.com/amitkarpe/defense-factory/pull/559) (M3).

**Not in this release:**
- Network exposure of a flaw (Goal J), a consolidated change window (Goal K), a proof receipt (Goal L).
- A deferral on a scanner row; a live refresh when a deferral ends.
