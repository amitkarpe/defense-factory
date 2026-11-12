# Discovery

Documents that help us learn before we build. Docs only: nothing here changes the app.

| File | Job | Who fills it |
|---|---|---|
| [threat-model.md](threat-model.md) | What we protect, who could hurt it, today's controls and gaps | Read by Amit; updated by agents |
| [advisory-timeline.md](advisory-timeline.md) | Shadow one advisory: step, device, person, minutes, wait | Amit, beside a real person |
| [approval-map.md](approval-map.md) | Who must say yes, and what evidence each accepts | Amit, with each owner |
| [interview-guide.md](interview-guide.md) | 30-minute interview: pain first, show nothing early | Amit |
| [baseline-table.md](baseline-table.md) | Today's numbers: advisories per month, time to close, no-action share, image roll vs in place | Amit, from tickets and exports |
| [aws-native-path.md](aws-native-path.md) | Each tab against the AWS managed service that covers it: keep / wrap / delete, and the gaps that would be the product | Read by Amit; updated by agents |
| [policy-check.md](policy-check.md) | A yes / no / unknown list from public sources: where the tool may run, AI on government data, data class, publishing demo material | Read by Amit; he asks the named roles |
| [path-to-dev.md](path-to-dev.md) | What office DEV would need: account, narrow IAM role, device, owner, review. Verdict: runbook and report first | Read by Amit; updated by agents |
| [pilot-plan.md](pilot-plan.md) | Read-only pilot on about 10 past advisories: protocol, measures, data rules, success and stop criteria | Amit brings the advisories; agent and Amit run it |
| [pilot-expected.md](pilot-expected.md) | The correct answer for each row and today's minutes, committed before the page runs | Agent as L1; Amit corrects |
| [pilot-result.md](pilot-result.md) | One-page result template for the pilot: the four numbers and the decision | Agent fills the numbers; Amit decides |
| [lessons-from-earlier-repos.md](lessons-from-earlier-repos.md) | What awsops and agentCore2 reached and why they stopped, and the lessons for Goal 20 | Read by Amit; updated by agents |
| [aws-emulator.md](aws-emulator.md) | The local AWS Emulator (Docker, no compile): rules, pinned package hash, telemetry-off check, and each bridge call as ok / 501 / differs | Agent writes; read by Amit and the reviewers |

Keep names of people and account numbers out of these files: use roles.
