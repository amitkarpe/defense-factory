# v0.13.0: read one PF proof receipt (Goal L)

**Goal L ([#569](https://github.com/amitkarpe/defense-factory/issues/569)): on the Audit page a person can read one Pentest Factory (PF) proof receipt, a small JSON file, and see whether it is about one asset. This is a contract and a reader only.**

Private release. The pictures are MOCK stills (invented servers). The real-lab pictures are kept out of Git (they show the real account number).

**What it is, and is not**
- The contract is a versioned JSON receipt: [`docs/contracts/pf-receipt/`](../../contracts/pf-receipt/CONTRACT.md) (22 fixtures). **There is no PF code in DF.**
- The page reads the file **in the browser**. It sends nothing, stores nothing, and forgets the file when the drawer closes.
- A receipt is **context, never a call**. It does not change the call word, the totals, a deferral or any Approve. Call rule v1 is **unchanged**.
- The parser refuses what it cannot read (a cut file, a day without a time, a fix dated before the proof that contradicts it). It never says "all clear" for what it cannot read.
- A receipt binds to one asset only when the identity is exact (server: account, region and name, and also the package and version when the receipt names them; a mismatch is "different target", and a value the asset lacks is "not enough to tell"; image: repository and digest). The same name in another account is **a different target**.

**The closure is NOT proven.** **No compatible real PF receipt exists yet.** The real run below used a receipt that this repository built for a real lab server. It proves the binding on real servers, not that PF can write this file. The PF-to-DF closure stays unproven until PF writes a receipt that DF reads.

**What the real run showed (M3, 23 Nov 2026, personal lab, 2 twin servers)**
- A receipt built for `worker1-a` (name, account and region read from the real fleet) says **"is about this asset"** for `worker1-a`, and **"different target. The receipt is about another server"** for its twin `worker1-b`. The same name in another account is also a different target.
- Requests while reading: a font and the Audit list only. No receipt data left the page. **No POST** after sign-in.
- **Zero AWS-changing calls.** The bridge counter was 2 before and 2 after the page run; the 2 Systems Manager commands in the run window are the scanner's own startup read-only scan. The log of changes stayed empty.
- Torn down and read back: **no stack, no instance, no owned resource left.**

**Limits (on the page too)**
- One receipt at a time. A server or an image, never both.
- No live check: the page does not ask PF or AWS whether the receipt is still true.
- Only the Audit page has the reader.

**Blast radius**
- **Touched:** `app/src/core/proofreceipt.ts` (parser and binder), `console/web/src/modules/audit/` (the reader), the contract folder.
- **Not touched:** `POLICY.md`, the call rule, the bridge, the changing fixed commands. **No IAM change.** No new route.
- **Cost:** a few cents of lab time. Monthly budget USD 50.
- **Proof:** `./ci.sh` green on each merged head; Codex reviewed each pull request (three rounds each, then a hand-merge by the manager); the real run above.

| Light | Dark |
|---|---|
| ![A receipt bound to one server (MOCK)](receipt-bound-light.png) | ![The same, dark](receipt-bound-dark.png) |

A refused receipt, with the reason: ![A refused receipt (MOCK)](receipt-refused-light.png)

**Links:** [Goal L #569](https://github.com/amitkarpe/defense-factory/issues/569) · PRs [#571](https://github.com/amitkarpe/defense-factory/pull/571) (M1), [#572](https://github.com/amitkarpe/defense-factory/pull/572) (M2), [#573](https://github.com/amitkarpe/defense-factory/pull/573) (M3 real lab run and M4 release). Issue #569 has four milestones.

**Not in this release:**
- A real PF receipt, and any PF code. Whether PF can write this contract is not tested.
- Any use of a receipt in a call or an Approve.
