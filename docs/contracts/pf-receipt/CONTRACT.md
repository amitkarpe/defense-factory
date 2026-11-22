# PF proof receipt, version 1 (contract only)

Goal L, Issue [#569](https://github.com/amitkarpe/defense-factory/issues/569). A small JSON file that Pentest Factory (PF) can write and DF can read. DF reads it **in the browser**, shows what it says and binds it to **exactly one asset**. It is **context, never a call**: it never changes Patch now / Plan / Defer, the Goal 8 clock, a deferral or an Approve.

**Provenance (a pinned copy of the shape, not PF code).** Read from the PF repository `kcloud1/PenTest` at commit `00e167b` (`apps/wizard-lab-builder/backend/exercises.py`, which writes `outcome.json` with `proof_check`, `fix`, `re_check`, `verified`) and from the independent review on #545 (Goal 5). PF's `outcome.json` has **no CVE and no target identity**, so it is **not** a compatible receipt. **No real receipt exists yet**, so a real PF-to-DF closure is unproven. Every fixture here is MOCK.

| Field | Meaning |
|---|---|
| `version` | `1`. Any other value is refused. |
| `source` | `{ product: "PF", repository, commit }`: who wrote it and at what commit. |
| `cves` | 1 to 50 CVE numbers, no repeats. |
| `target` | A **server** `{ kind: "server", account, region, name, package?, version? }` or an **image** `{ kind: "image", repository, digest }`. An image **must** have a `sha256:` digest. |
| `observedAt` | When the proof was observed: a real RFC 3339 date-time with a zone (a day alone is refused, and a day that does not exist, such as 30 February, is refused). |
| `proof` | `positive` (the flaw was demonstrated), `negative` (it was not), or `inconclusive` (the probe failed or the target was not scanned). |
| `remediation` | `{ state: "fixed" \| "not-fixed" \| "unknown", at? }`. A positive proof observed after a `fixed` time contradicts it: refused. |
| `evidenceRef` | Where PF keeps the transcript. |
| `kev`, `kevRevision` | Optional. `yes` / `no` / `unknown`. A missing value means unknown, never "not listed". |
| `epss`, `epssDay` | Optional. `null` or a number from 0 to 1, with the day of the score (`epssDay`, a real calendar day such as 2026-11-19; a time is refused). A missing value is never 0. |

**Binding** (`bindReceipt`): `this asset` only when the identity is exact (server: account, region, name, and package and version when the receipt names them; image: repository and digest). A different name, account, region, version or digest is `a different target` and the receipt is not shown against this asset. A receipt that names a version when the asset's version is not known is `not enough to tell`. Each optional package or version the receipt names is compared by itself. A `fixed` receipt is labelled **historical**.

The machine-readable shape is [`receipt.schema.json`](receipt.schema.json). The cases that the parser and the binder must get right are in [`fixtures/`](fixtures/).
