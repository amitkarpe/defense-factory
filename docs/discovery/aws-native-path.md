# AWS-native path: what does the product add?

Status: research, 11 Nov 2026. It is not authority (`POLICY.md` is). It changes no code and no rule.

**Why this page exists.** A red-team review said that several tabs rebuild an AWS managed service, and that nobody compared the product with the AWS-native path. This page does that comparison, tab by tab.

**How to read it.**

- **Facts** about AWS come from AWS documentation. Each has a URL. I checked them on 11 Nov 2026 with the AWS documentation search, so they can change.
- **Verdicts** (keep / wrap / delete) are my opinion. Amit or the manager decides.
- **L1 ops engineer** means the person who uses the page and is not an AWS expert.
- Where the docs I read say nothing, I write "not stated". That is not proof that AWS cannot do it.
- Some choices below were decided by the owner (no EC2 Image Builder, Prowler instead of AWS Config, no new IAM role). This page questions them. It does not overrule them.

## TL;DR

| Feature | AWS service(s) that cover it | Verdict |
|---|---|---|
| 1. Advisory intake and matching | Inspector (already used); EventBridge; Security Hub | **Wrap.** Inspector decides what is affected. Reading the notice is ours. |
| 2. Four answers and memory | Inspector suppression rules; Security Hub automation rules (partly) | **Keep.** No AWS service answers one notice row by row. |
| 3. Approvals and two-person rule | SSM Automation `aws:approve`. Change Manager is closed | **Wrap.** Put the gate in `aws:approve`. Keep the page as the screen. |
| 4. Weekly patching | Patch Manager (already used); Quick Setup patch policy | **Wrap.** Already a thin wrapper. Keep it thin. |
| 5. Monthly image | EC2 Image Builder pipeline and lifecycle policy | **Delete** image making and old-image cleanup. **Keep** the one-by-one server replace. |
| 6. Rule checks | AWS Config rules and remediation; Security Hub | **Wrap**, after the owner re-decides Prowler. Delete our three fixers. |
| 7. Cost and tidy-up | Cost Optimization Hub | **Wrap** for disks and servers. **Keep** for snapshots, addresses and images. |
| 8. Audit line | CloudTrail event history and CloudTrail Lake | **Keep** the line. **Wrap** CloudTrail for the technical record (already done). |
| 9. Earned automation | Config auto-remediation; EventBridge; Patch Manager schedules | **Keep**, small. AWS has the switch. It has no proof rule for the switch. |

**Change Manager claim: TRUE.** AWS closed Systems Manager Change Manager to new customers from 7 Nov 2025. Existing customers can keep using it. See section "Change Manager" below.

The gaps that would be the product are at the end.

## Feature by feature

### 1. Advisory intake and matching (Security tab)

**What the product does.** A person drops a CSV, JSON, Excel, PDF or mail file. The page reads it. Amazon Inspector decides which servers are affected. The notice only names the CVE numbers (`SPEC.md`, Goal 2).

**AWS services.**

- Amazon Inspector scans EC2 instances for software vulnerabilities, with the SSM agent or without an agent. [Supported systems and scan methods](https://docs.aws.amazon.com/inspector/latest/user/supported.html); [Scanning EC2 instances](https://docs.aws.amazon.com/inspector/latest/user/scanning-ec2.html).
- Inspector sends an EventBridge event for each new finding and each change of a finding. It sends events on a best-effort basis, to the default bus of the Region. [Custom responses with EventBridge](https://docs.aws.amazon.com/inspector/latest/user/findings-managing-automating-responses.html).
- Inspector sends findings to Security Hub, and Security Hub can open tickets in Jira Cloud or ServiceNow. [Automations in Security Hub](https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-v2-automations.html).
- Inspector closes a finding by itself when the fix is installed, and reopens it within seven days if the problem returns. [Understanding Inspector findings](https://docs.aws.amazon.com/inspector/latest/user/findings-understanding.html).

**What the L1 ops engineer still lacks.**

- A way to give AWS a vendor notice. In the pages I read, Inspector lists findings. It does not take a notice file in. Not stated: any intake of mail, PDF or Excel.
- A list "by notice". Inspector shows findings by resource and CVE, not by "the notice that came on Monday".
- Events are best effort, so a pure event design can miss a finding. A scheduled read is also needed.

**Verdict: WRAP.** The product already lets Inspector decide. Keep that. The reader for notices (mail, PDF, scanned PDF, Excel) is the part AWS does not offer. Keep the reader, and do not build a second scanner.

### 2. Four answers and memory (Security tab)

**What the product does.** Every row of a notice ends as Fix, Hosted (no action), Not ours, or Needs a person. A memory (the log) says "already handled" with date and proof. A product register says who patches what (`SPEC.md`, Goals 4 and 5).

**AWS services.**

- Inspector suppression rules hide findings that match a filter. [Managing findings in Inspector](https://docs.aws.amazon.com/inspector/latest/user/findings-managing.html).
- Security Hub automation rules can update or suppress findings, and add notes. [Understanding automation rules](https://docs.aws.amazon.com/securityhub/latest/userguide/automation-rules.html).

**What the L1 ops engineer still lacks.**

- A suppression rule is a filter on a finding. It does not answer "this notice row is for a hosted product, and I confirmed it". It has no register of products, no owner, no reply to the sender.
- No AWS service in these pages keeps "we answered this notice, this way, on this date" and finds it again when a similar notice comes.
- A suppressed finding disappears from the view. The product wants the row to stay, with its reason, on the reply page.

**Verdict: KEEP.** This is the core of the product. One caution, which is my opinion: the AI comparison of free-text notices with earlier notices (`SPEC.md`, Goal 5) is the least proven part. It is the first candidate to delete if the product must be smaller. The CVE-and-outcome memory is cheap, because it is only the log.

### 3. Approvals, including the two-person rule

**What the product does.** One Approve covers the exact frozen selection. A critical fix needs two approvals. The second must come from a manager who is not the first approver. The names come from a people list on the Mac. The proof says "a name is not a sign-in" (`SPEC.md`, Goals 8 and 15).

**AWS services.**

- SSM Automation step `aws:approve` pauses a runbook until named IAM principals approve or reject. Up to 10 approvers. `MinRequiredApprovals` sets how many approvals are needed. It notifies through an SNS topic. The default wait is 7 days (maximum 30). The output lists each approver's decision. [aws:approve](https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-action-approve.html).
- Approvers use the Automation console or the CLI (Approve or Deny, with a comment). [Run an automation that requires approvals](https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-require-approvals.html).
- `EnhancedApprovals` (approvers by type, such as an IAM group or role, with a minimum for each) "is only used for Change Manager templates". [aws:approve](https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-action-approve.html).
- Change Manager is closed to new customers (see below).

**What the L1 ops engineer still lacks.**

- The approval screen in `aws:approve` shows the Automation details and a message of up to 4096 characters. It is not our page with the grouped servers, the pre-ticked safe choice and the plain sentence for each item.
- A rule "the second approver must be a manager and a different person". With plain `aws:approve`, I found only a list and a count. Not stated: that the same person cannot count twice, and not stated: a role check. The role-based form is Change Manager only.
- `aws:approve` "doesn't support multi-account and Region automations". The lab is one account and one Region, so this does not hurt today. It would hurt a later office use.

**Why it still matters.** Real IAM principals are a stronger identity than a name picked on a Mac. `POLICY.md` says "a person approves every real change". A gate inside AWS makes that a control, not only a rule in text.

**Verdict: WRAP.** In a later goal, move the gate into an `aws:approve` step. Keep our page as the screen that prepares the selection and shows it in plain words. Keep a small check for "second approver is a manager and not the first approver", because AWS does not give it without Change Manager. Do not build a full change-management system.

### 4. Weekly patching (Operations tab)

**What the product does.** Patch Manager says which approved patches each server misses. A person approves. The product runs the AWS document `AWS-RunPatchBaseline` one server at a time, then writes proof (`SPEC.md`, Goal 6).

**AWS services.**

- A Quick Setup patch policy sets one scan schedule and one install schedule. The recommended default is a daily scan at 01:00 UTC and a weekly install at 02:00 UTC on Sunday, with an optional reboot. [Quick Setup patch policy](https://docs.aws.amazon.com/systems-manager/latest/userguide/quick-setup-patch-manager.html); [Patch policy features](https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-policies.html).
- A patch baseline approves patches by rule, with an auto-approval delay in days or a cutoff date. A rejected list wins over the rules. [Predefined and custom baselines](https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-predefined-and-custom-patch-baselines.html); [Working with patch baselines](https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-create-a-patch-baseline.html).
- A patch policy can use concurrency and an error threshold. [Quick Setup patch policy, example](https://aws.amazon.com/blogs/mt/deploy-aws-systems-manager-quick-setup-programmatically-across-your-aws-organization/).
- Setting up an organization-wide policy needs the management account. [Quick Setup patch policy](https://docs.aws.amazon.com/systems-manager/latest/userguide/quick-setup-patch-manager.html).

**What the L1 ops engineer still lacks.**

- A patch policy installs on its schedule with no person in the loop. Our rule is that a person approves every install. The two do not fit without an approval step in front of the install.
- One page with before and after, who approved, and which servers wait for a restart.

**Verdict: WRAP.** The product already uses Patch Manager and `AWS-RunPatchBaseline`. It adds the Approve and the proof. Keep it thin. Do not add our own patch list or patch groups (the spec already says so).

### 5. Monthly image (Operations tab)

**What the product does.** It copies a patched server into an image. It replaces servers one at a time from that image, checks each one, and can roll back. It deletes old images that no server uses. The owner chose a plain copy, with no EC2 Image Builder and no new IAM role (`SPEC.md`, Goal 7).

**AWS services.**

- An EC2 Image Builder pipeline can run on a schedule, as a cron or rate expression. It can run only when the base image or a component has an update. [Schedule in the API reference](https://docs.aws.amazon.com/aws-sdk-php/v3/api/api-imagebuilder-2019-12-02.html); [Up-to-date images with Image Builder pipelines](https://aws.amazon.com/blogs/compute/implementing-up-to-date-images-with-automated-ec2-image-builder-pipelines/); [EventBridge with Image Builder](https://docs.aws.amazon.com/imagebuilder/latest/userguide/ev-rules-for-pipeline.html).
- Lifecycle policies deprecate, disable or delete images by age or by count. They can deregister the AMI and delete its snapshots. They keep images with an exclusion tag, and they can keep at least N images. [Lifecycle rules](https://docs.aws.amazon.com/imagebuilder/latest/userguide/image-lifecycle-rules.html); [CloudFormation resource, `RetainAtLeast`](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-imagebuilder-lifecyclepolicy.html).

**What the L1 ops engineer still lacks.**

- In the pages I read, Image Builder makes and cleans images. Not stated: replacing running servers one at a time with a health check and a roll-back.
- A "yes, replace the servers now" step with proof.

**One reason has changed.** The "no new IAM role" reason is weaker now. `POLICY.md` (Amit, 11 Nov 2026) allows wide IAM roles in the lab. An Image Builder build role is no longer a cost.

**Verdict: DELETE** our image-making and old-image cleanup, and use an Image Builder pipeline with a lifecycle policy. **KEEP** the replace step (one at a time, check, roll back, proof). This needs the owner to change a decision. It is a code change, so it needs its own Issue.

### 6. Rule checks (Operations tab)

**What the product does.** Prowler runs on the Mac and reads the lab account. The page groups failed rules. Three fixed fixes touch only this project's resources. Prowler checks again for proof. AWS Config and Security Hub are not turned on, by the owner's decision (`SPEC.md`, Goal 9).

**AWS services.**

- AWS Config rules check resources, and conformance packs bundle rules. A rule can have a remediation action that runs an SSM Automation document. [Remediation with conformance packs](https://docs.aws.amazon.com/wellarchitected/latest/digital-sovereignty-lens/dsops05-bp02.html); [Conformance packs](https://aws.amazon.com/blogs/mt/introducing-aws-config-conformance-packs/).
- With every remediation action you can choose manual or automatic remediation. [Setting up remediation](https://docs.aws.amazon.com/config/latest/developerguide/setup-autoremediation.html).
- AWS ships a runbook that closes SSH and RDP ports that are open to all addresses (`AWS-DisablePublicAccessForSecurityGroup`). [Public sector blog](https://aws.amazon.com/blogs/publicsector/securing-and-automating-compliance-in-the-public-sector-with-aws/). This is close to our first fixer.
- Security Hub CSPM also checks posture and sends findings to EventBridge, where a rule can start an SSM runbook. [Security Hub CSPM features](https://aws.amazon.com/security-hub/cspm/features/).

**What the L1 ops engineer still lacks.**

- Config shows noncompliant resources. It does not show "worst first, in plain words, with the exact fix that I approve and the before-and-after proof".
- Cost: I did not check AWS Config or Security Hub prices. The owner chose Prowler, which is free and open source. Check the price before you change this.

**Verdict: WRAP**, if the owner re-decides. Use Config rules and Config remediation actions for check and fix. Keep the plain-words page and the proof. Delete our three fixers, because AWS runbooks do the same work. Until the owner decides, leave Prowler as it is.

### 7. Cost and tidy-up (Operations tab)

**What the product does.** One click reads the lab account and lists what costs money for nothing: unused disks, unused snapshots, stopped servers, unused public addresses, old images. A delete touches only this project's resources (`SPEC.md`, Goal 10).

**AWS services.**

- Cost Optimization Hub collects recommendations (idle resources, rightsizing, purchase options). It removes double-counted savings. Data takes about 24 hours at first and refreshes daily. [New Cost Optimization Hub](https://aws.amazon.com/blogs/aws/new-cost-optimization-hub-to-find-all-recommended-actions-in-one-place-for-saving-you-money/); [Savings estimates](https://docs.aws.amazon.com/cost-management/latest/userguide/coh-cost-efficiency.html).
- Supported resources include EC2 instances, EBS volumes, Auto Scaling groups, NAT gateways, RDS, Lambda and more. The list I read does not show snapshots, public addresses or AMIs. [Identifying opportunities](https://docs.aws.amazon.com/cost-management/latest/userguide/cost-optimization-hub.html).
- To act, the Hub sends you to the service console, where you delete the resource. [Savings opportunities](https://docs.aws.amazon.com/cost-management/latest/userguide/bcm-lite-coh-savings.html).

**What the L1 ops engineer still lacks.**

- A guarded delete: the tag and the "nothing uses it" state checked again right before each delete, one delete at a time, and a read-back that proves it is gone.
- Coverage of snapshots, public addresses and old images, if the Hub list above is complete for them. Check this in the console before you rely on it.

**Verdict: WRAP** for disks and servers (read from the Hub). **KEEP** our check for snapshots, addresses and images, until the Hub lists them. Image cleanup moves to the Image Builder lifecycle policy if verdict 5 is taken.

### 8. Audit line (Audit tab)

**What the product does.** The log holds every drop and every decision: who, what, when, result. One click reads AWS CloudTrail event history for that session (`SPEC.md`, Goal 15).

**AWS services.**

- CloudTrail event history keeps 90 days. A trail is needed for longer. [Knowledge Center](https://repost.aws/knowledge-center/cloudtrail-logs-iam-user-activity).
- CloudTrail Lake stores events immutably, with a default retention of seven years, and answers SQL queries. [CloudTrail Lake](https://aws.amazon.com/blogs/mt/announcing-aws-cloudtrail-lake-a-managed-audit-and-security-lake/).
- Log file integrity validation uses SHA-256 and RSA signing to show that a log file was not changed. [Integrity validation](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html).
- `StartAutomationExecution` shows in CloudTrail event history. [Config remediation troubleshooting](https://repost.aws/knowledge-center/config-remediation-executions).

**What the L1 ops engineer still lacks.** CloudTrail records API calls by principal. It does not know "this was the answer to notice X, for CVE Y, and the selection that the person saw". Only our log holds that meaning.

**Verdict: KEEP** the line. **WRAP** CloudTrail for the technical record (already done). If the gate moves to `aws:approve` (verdict 3), AWS also keeps each approver's decision in the Automation output, and our line points to it.

### 9. Earned automation and promotion (Operations tab)

**What the product does.** A fix type with a clean record (5 fixes in a row, at least 2 runs, scanner agrees) can be promoted by a manager. A promoted type runs with no Approve. One failure demotes it at once (`SPEC.md`, Goal 11).

**AWS services.**

- Config remediation can run automatically (`Automatic: true`), with retries. [Setting up remediation](https://docs.aws.amazon.com/config/latest/developerguide/setup-autoremediation.html).
- Patch policies install on a schedule with no person. [Patch policy features](https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-policies.html).
- EventBridge rules can start an SSM Automation runbook from a finding. [Security Hub CSPM features](https://aws.amazon.com/security-hub/cspm/features/).
- Security Hub automation rules can act on findings in near real time. [Automations in Security Hub](https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-v2-automations.html).

**What the L1 ops engineer still lacks.** AWS has the switch (automatic or manual). It has no rule that says "turn the switch on only after N proven fixes, and turn it off at the first failure". Not stated: any such evidence rule in the pages I read.

**Verdict: KEEP, small.** This may be the most original part. It only makes sense when the gate and the proof are in one place, so it depends on verdicts 3 and 8.

## Change Manager: the claim, checked

**Claim:** "Systems Manager Change Manager is closed to new customers."

**Result: TRUE.** AWS wrote: "we decided to close AWS Systems Manager Change Manager to new customers starting November 7, 2025. ... Existing customers can continue to use the service as normal." AWS recommends partner solutions for enterprise change management.

Sources:

- [Change Manager availability change](https://docs.aws.amazon.com/systems-manager/latest/userguide/change-manager-availability-change.html)
- [Change Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/change-manager.html) (banner on the first page)
- [Systems Manager pricing](https://aws.amazon.com/systems-manager/pricing/)

Limits of this check:

- I did not check whether the lab account signed up for Change Manager before 7 Nov 2025. A new customer cannot start. An old customer can keep using it.
- The `aws:approve` action itself is not closed. Only the `EnhancedApprovals` input is for Change Manager templates, so a role-based second approval is not available through plain `aws:approve`.

## The gaps that would be the product

After the verdicts above, these are what AWS does not give an L1 ops engineer. Everything else should be AWS.

1. **Notice to answers.** Read a vendor notice (mail, PDF, scan, Excel). Give every row one of four answers. Show a reply page and the 72-hour and 7-day clock. No AWS service in these pages does this.
2. **A plain approve screen, with a real second approver.** AWS gives the gate (`aws:approve`) but not the screen. It gives the "manager and not the same person" rule only in Change Manager, which is closed. This is a small piece of glue, but it is the central one.
3. **One proof for one decision.** Inspector, Patch Manager, CloudTrail and Automation each hold a piece. Our proof joins them: notice, approval, action, read-back, scanner agreement.
4. **The earned-automation rule.** Promote a fix type after a clean record, demote at the first failure, name who promoted it. AWS has the switch but not the rule.
5. **Notice memory and the product register.** "Already handled", "hosted, vendor patches it", "not ours". Suppression rules hide findings. They do not remember answers to notices.

## What to delete or replace (if the owner agrees)

| Piece | Replace with | Needs |
|---|---|---|
| Image making and old-image cleanup | Image Builder pipeline and lifecycle policy | Owner changes the Goal 7 decision. New Issue. |
| Three rule fixers | Config remediation actions | Owner re-decides Prowler. Check Config price first. |
| Approval store (people list) | `aws:approve` with IAM principals | New Issue. Keep the two-person check. |
| Disk and server tidy-up detection | Cost Optimization Hub | Check Hub in the lab console first. |

Nothing here is started. Each line is a separate Issue and goes through the manager first.
