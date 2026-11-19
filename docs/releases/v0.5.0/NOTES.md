# v0.5.0: click a row, the AI explains it with sources and writes nothing (Goal F)

**Goal F ([#467](https://github.com/amitkarpe/defense-factory/issues/467)): a person clicks a notice row, a missing patch or a server, and the panel says What, Why and Next step. Every line names its source, and the AI wrote nothing.**

Tag candidate: the merge of this close-out. The tag waits for Amit's look at the pictures (release protocol, step 3).

**A person can now** (each step proven in the personal lab, `worker1`)
- Click **Explain** on a notice row, a **missing patch** or a **server** (Notice and Patching pages) and read the plain reading from the row's own fields. It says "Not the AI". *M5 and M6 lab runs.*
- Ask **Explain with AI** in LIVE. The AgentCore reader answers with a **trace id**, and the same id is on the Audit line. *M2 and M3.*
- See a **source under every line**. "What" and "Next step" are built from the row's fields (`row field: packages`). "Why" is a quote from the documents, which the reader found word for word (`document: <file>, "<quote>"`). A line with no source is not shown. *M3 ([#498](https://github.com/amitkarpe/defense-factory/pull/498)).*
- Keep working when the AI cannot answer. The page says "Not the AI" and keeps the plain reading. *M4 ([#501](https://github.com/amitkarpe/defense-factory/pull/501)).*

**Blast radius**
- **Touched:** the console (an Explain drawer on Notice and Patching rows); the bridge (one route, `/api/explain`, sends only a fixed, checked set of the row's fields, with 3 kinds of row); dfg38 `reader_api` redeployed once in the lab so that it returns its own trace id (M3, on the approval recorded on #467); one sample advice file in the lab knowledge base.
- **Not touched:** the console makes 0 AWS calls; the reader has only 2 read-only tools (ADR 0008); no new IAM; the lab account only; the existing managed knowledge base stays up (Amit's choice on #467).
- **Risk and proof:**
  - **The AI writes nothing:** M5 lab run (19 Nov, 18:32 to 18:56 SGT, exit 0) and M6 lab run (20 Nov, 02:54 to 03:31 SGT, exit 0). Step 4p: the same ledger hash and 0 changing AWS calls before and after. CloudTrail in each AI window: 0 changing calls by the 2 reader roles or the bridge role, with the lab's real fix seen as the control. Teardown read back: stack NONE, 0 servers, 0 disks, 0 snapshots ([M5](https://github.com/amitkarpe/defense-factory/issues/467#issuecomment-7007086959), [M6](https://github.com/amitkarpe/defense-factory/issues/467#issuecomment-7019990248)).
  - **Mac `./ci.sh` green** at each merged head (M2 to M6).
  - **Not proven:** a Why line on the M5 and M6 lab rows (the knowledge base has no advice for those packages, so the reader honestly gave none; the live Why was proven once in M3 with a sample file); the direct AI provider (#474) in the lab.

**Visual.** Release stills: the real console in MOCK with sample data. The AI's answer in these stills is given by the test, so no model ran. In every picture the trace id is hidden by a grey box (an identifier stays out of Git); "AI · Trace" stays visible.

| Light | Dark |
|---|---|
| ![A missing patch explained: What, Why, Next step, a source under each line, light](explain-light.png) | ![The same, dark](explain-dark.png) |

The lab, LIVE, real AI reader (test person Ben Tan):

| A notice row (M5) | A server (M6) | A missing patch (M6) |
|---|---|---|
| ![Notice: the plain reading, then the AI with a trace id and sources](lab-notice.png) | ![Patching: a server explained by the AI](lab-server.png) | ![Patching: a missing patch explained by the AI](lab-finding.png) |

**Links:** [Goal F #467](https://github.com/amitkarpe/defense-factory/issues/467) · PRs [#495](https://github.com/amitkarpe/defense-factory/pull/495), [#497](https://github.com/amitkarpe/defense-factory/pull/497), [#498](https://github.com/amitkarpe/defense-factory/pull/498), [#501](https://github.com/amitkarpe/defense-factory/pull/501), [#508](https://github.com/amitkarpe/defense-factory/pull/508), [#509](https://github.com/amitkarpe/defense-factory/pull/509), [#512](https://github.com/amitkarpe/defense-factory/pull/512)

**Not in this release:**
- The AI's own wording in "What": the line is built from the row's fields (decision on #498).
- Explain on Approvals, Estate rule findings, People or Fleet settings.
- Scanner findings from Trivy or Inspector as rows (Goal C, [#444](https://github.com/amitkarpe/defense-factory/issues/444)).
- A GIF: the headline is one panel, not a flow.
- **Known Low:** a long CVE list in a "What" line is cut mid-word at 80 characters ("…, C)" in the missing-patch picture). `sources.ts` clips it; a follow-up fixes the cut.
