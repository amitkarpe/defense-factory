# Lessons from the earlier repositories

Read-only study of two public repositories, as reference for Goal 20 ([#99](https://github.com/amitkarpe/defense-factory/issues/99): discovery and a read-only pilot, then a thin layer over AWS). Nothing was changed in them. No account numbers or resource names are copied here.

**Marked points:** `[inferred]` means the repositories do not say it; it is a reading of the evidence. Everything else has a link.

## TL;DR

- Both repositories built **screens and process faster than proof**. Neither ran a real write, and neither got a real person to use the screens.
- The "earlier attempt" in `INTENT.md` is **both repositories together**, mostly the screens of agentCore2 and the demo dashboards of awsops. The words "cluttered" and "never used" appear in **neither repository** `[inferred: it is the owner's own verdict, first written in INTENT.md on 10 Nov 2026]`.
- Goal 20 already avoids the main error (proof before more building). Six lessons below sharpen it.

## awsops ([amitkarpe/awsops](https://github.com/amitkarpe/awsops))

| | |
|---|---|
| **What it was** | A clean restart of an archived repository, for AWS security operations: read, prepare, freeze, then a human approves. Started 23 Sep 2026 ([#1](https://github.com/amitkarpe/awsops/issues/1)). |
| **What it reached** | Live read, prepare and read-back on four personal-LAB aliases. A read-only Config read through GitHub OIDC ([#83](https://github.com/amitkarpe/awsops/issues/83)). A home demo: a Config dashboard of 4 x 2 cells and a read-only agent with 1 tool and 0 actions ([#60](https://github.com/amitkarpe/awsops/issues/60)). A cost and resource ledger ([#14](https://github.com/amitkarpe/awsops/issues/14)). Source for an approval ledger and a bounded intake. |
| **What it never reached** | "Remediation remains disabled" ([README](https://github.com/amitkarpe/awsops/blob/main/README.md)). The write path never ran live ([#90](https://github.com/amitkarpe/awsops/issues/90)). A real owner Reject stayed "NOT_RUN" ([CONTEXT.md](https://github.com/amitkarpe/awsops/blob/main/CONTEXT.md)). Trusted pause registration for the approval ([#11](https://github.com/amitkarpe/awsops/issues/11)) was closed as "transferred / not planned" with the same note. |
| **Why it stopped** | On 29 Oct 2026 the owner moved the work to a cloud queue. [#90](https://github.com/amitkarpe/awsops/issues/90), [#77](https://github.com/amitkarpe/awsops/issues/77) and [#62](https://github.com/amitkarpe/awsops/issues/62) were closed as "transferred / not planned in the retired Home queue", **not as accepted** (successor: [manager#19](https://github.com/amitkarpe/manager/issues/19)). Last commit: [15c12fb](https://github.com/amitkarpe/awsops/commit/15c12fb), 29 Oct 2026. |
| **What went wrong on the way** | (1) State sat on one host: the application ledger was not found on the guest, the host was stopped, and the backups were Home-owned ([CONTEXT.md](https://github.com/amitkarpe/awsops/blob/main/CONTEXT.md)). The first demo dashboard was a host-local app outside Git and had to be recovered ([#39](https://github.com/amitkarpe/awsops/issues/39)). (2) A large share of the Issues are about who writes and where: routing, handoff and owner overrides ([#73](https://github.com/amitkarpe/awsops/issues/73), [#77](https://github.com/amitkarpe/awsops/issues/77), [#100](https://github.com/amitkarpe/awsops/issues/100), [#102](https://github.com/amitkarpe/awsops/issues/102)) `[inferred: a count by topic was not made]`. |

## agentCore2 ([mytestlab123/agentcore2](https://github.com/mytestlab123/agentcore2))

| | |
|---|---|
| **What it was** | A hands-on AgentCore compliance lab: three UI previews, a real agent, governed fix of one test bucket ([#3](https://github.com/mytestlab123/agentcore2/issues/3), 30 Sep 2026). It turned into a mock-first showcase ([#22](https://github.com/mytestlab123/agentcore2/issues/22)). |
| **What it reached** | One shared contract and three UIs that differ only in how they interact: a Config-style table, a table with a side assistant, and action cards ([preview-comparison.md](https://github.com/mytestlab123/agentcore2/blob/main/docs/preview-comparison.md)). Later: story packs, offline shift-review tools ([#29](https://github.com/mytestlab123/agentcore2/issues/29) to [#35](https://github.com/mytestlab123/agentcore2/issues/35)), and the Defence Factory mock import ([#39](https://github.com/mytestlab123/agentcore2/issues/39)). Live proof only for one S3 check ([#22](https://github.com/mytestlab123/agentcore2/issues/22)). |
| **What it never reached** | A real viewer. The owner asked to "pause new features" and test one four-minute journey with a real viewer ([#37](https://github.com/mytestlab123/agentcore2/issues/37)). That test stayed "NOT RUN". Real writes stayed at zero ([CONTEXT.md](https://github.com/mytestlab123/agentcore2/blob/main/CONTEXT.md)). Stable preview URLs were first blocked by missing permissions ([RESULT.md](https://github.com/mytestlab123/agentcore2/blob/main/RESULT.md)); the owner then chose mock-first ([#22](https://github.com/mytestlab123/agentcore2/issues/22)). |
| **Why it stopped** | Same move to the cloud queue. All Issues are closed. [#37](https://github.com/mytestlab123/agentcore2/issues/37) and [#42](https://github.com/mytestlab123/agentcore2/issues/42) were closed as "transferred", with "a permitted actual person must run the existing four-minute journey" still open. Last commit: [01b625c](https://github.com/mytestlab123/agentcore2/commit/01b625c), 29 Oct 2026. The `README.md` is now an empty template `[inferred: reset on purpose when the repository was retired]`. |
| **Leftovers** | Demo resources were kept on a cost rule of about USD 2–5 a month ([#23](https://github.com/mytestlab123/agentcore2/issues/23)). `INTENT.md` records eleven past their end date and tagged for review. |

## Was awsops the "earlier attempt" in INTENT.md?

`INTENT.md` says: "The earlier attempt (awsops, agentCore2) proved pieces but its screens grew cluttered, and the owner never used them."

- **"proved pieces": confirmed, for both.** See the two tables above.
- **"screens grew cluttered": not confirmed in text.** A search of both repositories (files and all Issues) finds no such statement. What the evidence shows: agentCore2 built three UIs, then a showcase site, story packs and shift-review tools, all on the same mock data and with no real viewer. awsops built a 4 x 2 dashboard and an agent screen for a demo `[inferred: "cluttered" fits the volume, not a written finding]`.
- **"owner never used them": partly confirmed.** The real-viewer test in agentCore2 [#37](https://github.com/mytestlab123/agentcore2/issues/37) was never run, and the owner's own basic test was "not viewer acceptance" ([CONTEXT.md](https://github.com/mytestlab123/agentcore2/blob/main/CONTEXT.md)). For awsops, a real owner Reject was never run. No file records the owner's ordinary use either way `[inferred]`.
- **Answer: it was both repositories, not awsops alone.** awsops supplied the backend pieces INTENT.md keeps (intake, ledger, read-back, read-only agent). agentCore2 supplied the screens. Ask Amit to confirm or correct the "cluttered" wording, since only he can say what he saw.

## Lessons for Goal 20

| # | Lesson | Evidence | Milestone it changes |
|---|---|---|---|
| 1 | **Name the real person and the measure first.** A screen with no named user never gets tested. | agentCore2 [#37](https://github.com/mytestlab123/agentcore2/issues/37) stayed "NOT RUN" for 18 days until it was transferred. | **M1 pilot plan:** the plan lists the person who runs it and the date, before any build. |
| 2 | **Count only a real person's observation.** Synthetic checks, CI and a basic access test are not acceptance. | The closing note of [#37](https://github.com/mytestlab123/agentcore2/issues/37) says so in plain words. | **M4 pilot result:** each row is marked "agent acting as L1" or "Amit", and the two are counted apart (Amit, 12 Nov 2026: agents may act in his place on public advisories). An agent run is evidence of the page. Amit's own run is evidence of a real user. A passing test is neither. |
| 3 | **Do not add a screen until one screen has been used.** Three previews were built before one viewer saw one. | [preview-comparison.md](https://github.com/mytestlab123/agentcore2/blob/main/docs/preview-comparison.md); [#25](https://github.com/mytestlab123/agentcore2/issues/25), [#27](https://github.com/mytestlab123/agentcore2/issues/27). | **M5 decide B:** a tab is kept only if the pilot used it. Any other tab goes to "wrap" or "delete" in [aws-native-path.md](aws-native-path.md). |
| 4 | **Keep the write path out of the pilot, and prove one real write later in the smallest way.** Both repositories built approval and write machinery that no real run tested. | awsops: "Remediation remains disabled", Reject "NOT_RUN". agentCore2: "real writes remain zero". | **M2 harden the kept core:** keep tests on the approval seam (one name, one approval). **M4:** read-only, as planned. The first write is a later goal. |
| 5 | **Keep pilot evidence in Git and in sanitized form, not on one host.** Lost state cost weeks of "recovery" work. | awsops [#39](https://github.com/amitkarpe/awsops/issues/39) (demo outside Git) and [CONTEXT.md](https://github.com/amitkarpe/awsops/blob/main/CONTEXT.md) (ledger not found, host stopped). | **M4:** the pilot result file holds the numbers and the redacted inputs. The raw advisories stay with Amit, outside Git. |
| 6 | **Limit the process around the work.** Routing and writer-handoff Issues grew next to the product, and the final closing words were "transferred, not planned", not "done". `[inferred]` | awsops [#73](https://github.com/amitkarpe/awsops/issues/73), [#77](https://github.com/amitkarpe/awsops/issues/77), [#100](https://github.com/amitkarpe/awsops/issues/100); agentCore2 [#51](https://github.com/mytestlab123/agentcore2/issues/51). | **All milestones:** one Issue per milestone, one PR, one result file. M3 is Amit's. Agents prepare and summarise. |
| 7 | **Wrap what AWS already shows.** agentCore2 Preview A is a "Config-style baseline", which is what AWS Config and Security Hub already give. | [preview-comparison.md](https://github.com/mytestlab123/agentcore2/blob/main/docs/preview-comparison.md) | **M5:** the B plan builds only the gaps listed in [aws-native-path.md](aws-native-path.md): answers, a plain approve screen, one joined proof. |

## What to reuse, what to leave

- **Reuse (read-only reference):** the bounded intake parser, the approval ledger with one-time Approve/Reject, and the read-back pattern, as `INTENT.md` already says.
- **Leave:** the three-preview design, the story packs and offline shift tools, and the writer-routing process.
- **Do not touch:** both repositories stay read-only ([POLICY.md](../../POLICY.md)). Reuse means reading, then rewriting here.
