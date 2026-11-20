# Intent: Defense Factory

Status: ACCEPTED
Owner: Amit Karpe
Owning issue/PR: the INIT pull request for branch `init/0001-project-bootstrap`
Acceptance evidence: Amit accepted the restated intent in the owning Claude Code conversation on 10 Nov 2026 ("Yes, I accept"); recorded in pull request #1
Accepted intent revision: 7179e84e12dcafac6042f05fadf8b09bec8fe30f

The project intent of this repository, accepted by Amit. It moved here from the `intent/0001-project-bootstrap/` folder on 10 Nov 2026 with no change to its content. The interview behind it is in `intent/0001-project-bootstrap/interview.md`. Intent grants no authority; `POLICY.md` does.

## Originator words

- "Every cloud operation, done the agentic way." Agents read the real environment and prepare the exact change. A person approves once. The change runs, is checked, and leaves proof. (Vision accepted 10 Nov 2026, video-factory #24.)
- "Our current process is so much manual, so much slow." "It hurts a lot. It is a blocker for real work."
- "One page, one tab, one work. Very simple GUI, but more powerful." "Very dumb, very kiddish UI/UX, ADHD brain-oriented."
- "Approve means apply also." No approve / apply / confirm chain.
- "It's very good to focus on one type… focus on EC2 servers."
- "To start with, everything is human in the loop. Slowly, phase by phase, we go more agentic." "Our aim is agentic."
- "This is the profile. This is the AWS account you're going to use for live development. This is my personal lab."

## Problem / Why now

A security advisory arrives (a vulnerability list, a vendor patch notice). The Ops team must find what is affected, fix it safely, and report proof back. Today each step is manual and slow:

- finding the match is hard: the same package can sit on a server, in a container, or inside a product;
- the fix is risky and needs many hands;
- the proof for audit and compliance is assembled by hand;
- files travel by email between laptops, then to a bucket, then to a script that needs an exact format;
- every email is a new task; there is no central memory of what was already handled.

The earlier attempt (awsops, agentCore2) proved pieces but its screens grew complex, not Ops-friendly, and the owner never used them. This repository restarts with simplicity as a hard requirement.

## Desired outcome

One calm page where an Ops engineer:

1. drops one or more advisory files;
2. sees a short list of affected servers, grouped, with the safe choice already ticked;
3. presses **Approve** once (Approve means apply), or **Decline** with a reason;
4. sees the fix run, the servers checked again, and a one-page proof report.

Agents on Amazon Bedrock AgentCore read and prepare. Fixed, reviewed AWS tools run the change. Every decision leaves evidence.

## Users / Operators

| Who | Does what |
|---|---|
| Other departments and the own team | Drop an advisory through the same door |
| Ops Engineer (Cloud Engineer) | Reviews the prepared fix and approves once. Ops is a large department |
| Requesting team, audit, compliance | Receive the one-page proof report |
| Amit | Owner. First user. Promotes a flow to automatic by name |

End purpose: a working lab demo that shows the Ops department a better way. Work systems stay untouched until a separate decision.

## Phases

| Phase | Target | Status |
|---|---|---|
| 1 | **EC2 servers only**: vulnerability advisory → affected servers → patch → Approve once → re-check → evidence | Build starts on Amit's OK |
| 2 | Vendor patch notices; memory of "already handled" (including hosted products that need a record but no action) | Later |
| 3 | Operations track: routine patching first (monthly image refresh, weekly Patch Manager), then compliance and config rules, then cost and hygiene | Later |
| 4 | Earned automation: well-proven, low-risk fix types run without Approve, promoted by Amit type by type | Later |

## In scope (Phase 1)

- Intake: vulnerability list as CSV or JSON; several files at once.
- Match against EC2 servers in the personal lab.
- Page with three tabs from day one: **Security**, **Operations**, **Audit**. One tab, one job. Operations shows what is coming.
- Short list with a count; groups pre-selected; bulk select by group; one Approve for the selection.
- Decline with a reason chosen by click. A separate "needs a person" list for what cannot be fixed automatically.
- The reason an item matched is hidden by default; one plain sentence appears on click.
- Full loop on real lab servers: the fix runs, the check repeats, proof is written.
- Re-check logic: wait for the scanner, then re-check about three times with a 2–3 minute pause before calling a server "not fixed". The check repeats, not the patch. This logic is expected to improve with experience.
- A simple log of every drop (date, source, outcome) and every decision (who approved, what, when, result).
- One-page proof report.

## Out of scope now / future surfaces

Design must allow for these; none is developed in Phase 1.

- Containers
- Docker images
- S3 buckets
- Lambda functions we built that sit on an older or vulnerable base
- Email, Excel, PDF and free-text intake
- Vendor patch notices and the "already handled" memory (a knowledge base is a candidate)
- The 72-hour reply / 7-day fix clock on the page (dates are still recorded)
- A live agent sidebar (CopilotKit with AG-UI), and an always-on reasoning switch
- Refine for lists, logins and roles (add when the Audit tab grows)
- Automatic runs without Approve
- Any work, company, GovTech or production account
- Renaming or archiving awsops; AWS Factory (separate project, not touched)

## Constraints

- **Environment:** personal lab only. AWS profile `lab` (the free lab account; `amit` until 12 Nov 2026), region `ap-southeast-1` (Singapore), always. Account and resource identifiers stay out of the repository.
- **Data:** public CVE identifiers matched against lab servers. No work emails, names or findings.
- **Cost:** USD 100 total for the experiment. Stop and ask if a step could pass it. Small instance sizes.
- **Page access:** runs on Amit's Mac only for the first demo. Nothing is exposed to the internet.
- **Look:** calm cards (shadcn/ui). A simple page; no chat window in the first demo.
- **Simplicity is a hard requirement:** pictures, icons and few words; most things pre-selected; 3–5 options at most.
- **Process:** light; use this repository's own files.
- **References:** awsops and agentCore2 are read-only. Harvest proven parts only.

## Verified facts

Repository reading and one read-only lab inventory on 10 Nov 2026 (profile `amit`, Singapore):

| Area | Fact |
|---|---|
| Servers | One instance, stopped (older retained host). No running servers; none managed by Systems Manager right now |
| Finding | Amazon Inspector is enabled for EC2 and ECR |
| Patching | No patch baselines, patch groups or maintenance windows exist |
| Agents | Five AgentCore harnesses are ready, including the Compliance Agent |
| Rules | AWS Config records; two controls are deployed |
| Audit | No CloudTrail trail is configured; Security Hub is not enabled |
| Identity | A read-only GitHub role exists. No write role exists. The local `amit` profile is a non-root IAM user |
| Leftovers | Eleven agentCore2 resources are past their end date and tagged for review. Nothing was deleted |

From awsops (read-only reference): a bounded CSV/JSON intake parser, an approval and decision ledger with one-time Approve/Reject, a provider read-back pattern, and a read-only Compliance Agent on an AgentCore Harness are proven in source or in the lab. Its write path was never run live.

From research (10 Nov 2026): "select, approve, evidence" is an established pattern in patch tools and in AWS itself. The known risk is approval fatigue; the answer is one clear plan per Approve, the exact change visible, and a recorded decision. AgentCore keeps no approval log of its own, so this project keeps its own.

## Assumptions / Open questions

- The first demo runs the fix from Amit's Mac under the `amit` profile, so no new IAM or OIDC role is needed in Phase 1. (Assumption; confirm at the first write.)
- AWS Systems Manager Patch Manager is the tool that applies the patch, without reboot where possible. (Assumption; confirm in the Phase 1 plan.)
- Which old package the throwaway servers carry, so Inspector reports a real finding. (Open.)
- Whether to add a CloudTrail trail for the audit story. (Open; has a small cost.)
- Whether Amazon Bedrock Knowledge Bases suits the "already handled" memory. (Open; Phase 2.)
- Proof and logs are kept until Amit deletes them. (Assumption.)

## Success evidence

- Amit drops a sample advisory, selects, presses Approve and reads the proof page **alone, in about five minutes, twice in a row**.
- The proof page shows: what was affected, what was fixed, who approved and when, the re-check result, and anything still open.
- The Audit tab shows the same decisions.
- Mock results and real lab results are labelled differently and never mixed.

## Safety / Authority / Cleanup

- Accepting this intent confirms the outcome and boundaries. It does **not** authorize any AWS write, IAM or OIDC change, spending, merge or publication.
- Read-only inventory of the lab is authorized (Amit, 10 Nov 2026).
- Each real fix needs one human Approve for the exact frozen selection shown on the page.
- The agent reads and prepares only. It never runs its own commands against AWS.
- Creating the throwaway servers inside an agreed goal is pre-approved (`POLICY.md`). They carry lifecycle tags and an end date.
- After a demo the servers are **stopped, not deleted**. Deleting what this project made is allowed; deleting anything else needs Amit's word.
- An unknown result of a write is reconciled by reading the provider before any retry.
- Protected and untouched: the stopped retained host, the Lightsail instances, the awsops Issue #89 fixtures, and every resource this project did not create.
- No secrets, account identifiers or private findings in Git.
