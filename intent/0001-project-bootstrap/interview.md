# Interview record: intent 0001

Amit's answers from the first-intent interview, 10 Nov 2026. The intent (`INTENT.md` in the repository root) is the decision. This file keeps the questions, the answers and Amit's words, so nothing said for the future is lost. Future items are tracked in `docs/FUTURE.md`.

Answers marked 🎤 were dictated. Quotes are Amit's words, lightly cleaned.

## Problem and people

| Question | Answer |
|---|---|
| Who drops the file? | Both, same door: other departments and the own team |
| Who approves? | The Ops Engineer (Cloud Engineer). "We have a very big Ops team" |
| What hurts most? 🎤 | All levels. Finding the match: the same npm package can be on a server, in a Docker container, or inside a product. Fixing safely is complex. Then "I have to communicate back to the respective team, showing the proof, audit and compliance" |
| Today's process 🎤 | "So much manual, so much slow." Email works on one laptop, production access is on another. Files are mailed to oneself and uploaded to a bucket. A script needs an exact CSV. "It hurts a lot. It is a blocker for real work." |
| First file? 🎤 | Vulnerability list first. Next: vendor and agency patch notices (MongoDB, GitLab, Docker, npm packages, own tools; hosted products such as Databricks and Tableau) |
| Hosted products 🎤 | Keep a record: "on so-and-so date we received an email from this vendor; because it is hosted, it is taken care of." A repeat email needs no new action. Today "every email is like a new case"; there is no central knowledge system. Amit suggested Amazon Bedrock Knowledge Bases |

## First demo

| Question | Answer |
|---|---|
| Where to look? | EC2 servers only. "It's very good to focus on one type… focus on EC2 servers." |
| Later surfaces | Containers, Docker images, S3 buckets, Lambda functions we built on an older or vulnerable base. Not often, but the design must allow for them |
| How far after Approve? | Full loop on a real lab server |
| Memory? | A simple log now. Smart "already handled" later |
| Proof back to the sender? | A one-page proof report |
| Success? | "I do it alone in 5 minutes", twice in a row |
| End purpose? | A demo for the department |

## The page

| Question | Answer |
|---|---|
| Server view | Short list with a count |
| Approve covers | The whole prepared fix. "Approve means apply also." No approve, apply, confirm chain |
| Other button | Decline, with a reason |
| Cannot auto-fix | A separate "needs a person" list |
| Tabs 🎤 | Multiple tabs, all three from day one. "One page, one tab, one work." Security work shows only security; operations only operations; compliance only audit and governance |
| Style 🎤 | "Very dumb, very kiddish UI/UX, ADHD brain-oriented." Logo, emoji, pictures, most things pre-selected, three to five options. The old page had so much on it that "I was not able to take any call" |
| Bulk 🎤 | Upload many files. Select by group or filter, for example all low severity across five servers, or one npm package across ten servers, then Approve |
| Why a match? 🎤 | Hidden by default; one plain sentence on click. Later maybe an always-on switch, and an agent assistant in a sidebar "if it's easy" |
| 72-hour and 7-day clock | Later phase |
| Look | Calm cards (shadcn/ui). Simple page first; CopilotKit later to watch the agent live; Refine when the Audit tab grows |

## Boundaries

| Question | Answer |
|---|---|
| Environment | Personal lab only. "This is the profile. This is the AWS account you're going to use for live development. This is my personal lab." Always Singapore |
| Data | Public CVE numbers and lab servers. No work data |
| Cost | USD 100 in total |
| Page access | On Amit's Mac only |
| Who runs the fix | AWS tools run it. The agent only reads and prepares |
| If still not fixed 🎤 | Wait for the scanner, then check again about three times with a two to three minute pause. "Otherwise we will have a false positive: we did a patching, but patching is not working." Keep improving this logic |
| Lab servers 🎤 | Small, from code ("lab init, lab setup"), with a stop mechanism built first: stop when idle, terminate when the end time passes. "Whatever you create, you will delete." Chosen design: servers that delete themselves |

## Two tracks 🎤

| Topic | Amit's words and decisions |
|---|---|
| Operations priorities | 1 patching, 2 compliance and config, 3 cost and hygiene, 4 audit and governance. "Priority one is routine patching. All other points, don't forget, record them as future phases." |
| Patching model | Inspired by AWS Factory: a monthly automated image (AMI) upgrade, and weekly Systems Manager Patch Manager with Quick Setup |
| Critical vulnerability | Operations decides, "with an appropriate management approval". Typically 72 hours to tell Security the plan, and about seven days to fix. Resilient infrastructure allows a restart |
| Compliance | AWS Config controls, AWS Security Hub, and GovTech's Cloudscape. Gaps such as open ports, no encryption, logging and audit log not enabled |
| Audit | "Everything should be recorded; every action must have evidence." |
| Governance | "Who approved, who was the doer, who was the reviewer." |
| Role of people later | Once automation works, Ops "will review. They will not drive, they will not decide." |
| Earning automation | Amit promotes a flow by name. Start: a person in the loop every time. Later, with high confidence, type by type. Example: Patch Manager patches that need no restart can run with no person |
| AWS built-in fixes | Reuse what AWS already offers (Patch Manager, Inspector, image scanning, Security Hub) before building our own |
| Aim | "Our aim is agentic." The core is the Amazon Bedrock AgentCore Harness. When and how to bring it in is the agent's call |

## Research asked for and done

- Similar tools and the risk of approval fatigue; the three looks; how Refine, CopilotKit, Cloudscape and Kumo fit together; what AWS fixes by itself. Shown to Amit as a page and a Decision Studio form. He agreed with the four recommendations.
- Read-only lab inventory. Summary in `INTENT.md`, Verified facts.
