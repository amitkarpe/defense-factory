# Path to office DEV (research 8): could Defense Factory run there?

Status: **research, not authority, and not a plan to do it.** Written 11 Nov 2026 for the red-team review. Docs only: no AWS call, no lab. `POLICY.md` still says: personal lab only. Any office account is a stop gate that needs Amit's own word.

**Purpose.** Say honestly what it would take to run this tool in an office development environment (DEV): the account, the IAM role, the device, the owner, the review. Then give a verdict.

**Inputs.** `bridge/*.ts` at `main` `14eea93` (every AWS call), `lab/bridge-role.yaml`, `lab/agent.sh`, and [`policy-check.md`](policy-check.md) (public sources only).

**Outputs.** The table of AWS actions the bridge uses today, five answers, and a verdict.

**Limits.** No office fact is in this file: no account, no role name, no network. Office rules that are not public are marked "Unknown — ask <role>".

## TL;DR

**Verdict: it cannot run in office DEV as it is today. Ship the runbook and the report first.** It **could** run in DEV later **if** five things are true (see [Verdict](#verdict)). The biggest gaps:

1. The lab role is wide on purpose (`PowerUserAccess` + `SecurityAudit`). DEV needs the narrow role below.
2. The AI reader uses a **global** model profile, which does not meet the public rule for sensitive data.
3. It is a local tool on one person's laptop. No public rule covers that pattern; the agency's security officer must decide.

## 1. Which account type

| Option | Fit | Why |
|---|---|---|
| A **sandbox or DEV** account of the agency on Government on Commercial Cloud (GCC), with **throwaway test servers only** | Best first step | Same shape as the lab: servers that this tool's own stack makes and deletes. No real workload, so no real findings |
| The DEV account, on **existing DEV servers** | Later, only after the step above | The findings are then real agency data. The data owner must classify them first ([policy-check.md](policy-check.md), section 3) |
| PROD | **No** | Out of scope. PROD changes go through the formal change process |
| The exact account types of GCC and their rules | **Unknown — ask the GCC tenant manager.** The public GCC 2.0 pages did not load | |

## 2. A narrow IAM role: the exact actions the bridge uses today

Every AWS call is an `aws` command line call in `bridge/*.ts` (plus one SDK call for the AI reader). This is the full list at `14eea93`: **37 command line calls and 1 SDK call**. The IAM action names follow the usual `service:Operation` form; **check each name against the AWS Service Authorization Reference before use**.

### Reads (no change)

| Service | Actions | Used for |
|---|---|---|
| STS | `sts:GetCallerIdentity`, `sts:AssumeRole` (to the bridge role itself) | Who am I; work as the bridge role |
| EC2 | `ec2:DescribeInstances`, `DescribeImages`, `DescribeSnapshots`, `DescribeVolumes`, `DescribeAddresses`, `DescribeSecurityGroups`, `DescribeSecurityGroupRules`, `DescribeReplaceRootVolumeTasks` | Servers, images, leftovers, rule checks |
| Systems Manager | `ssm:DescribeInstanceInformation`, `DescribeInstancePatchStates`, `DescribeInstancePatches`, `GetCommandInvocation`, `ListCommandInvocations`, `ListAssociations` | Is the server reachable; patch state; the result of a command |
| Inspector | `inspector2:ListFindings`, `ListCoverage`, `ListFindingAggregations`, `SearchVulnerabilities` | The scanner's findings |
| CloudFormation | `cloudformation:DescribeStacks`, `DescribeStackResource` | Our own stack |
| CloudTrail | `cloudtrail:LookupEvents` | "What did this tool change", from AWS's own record |
| AgentCore | list and get the harness (`bedrock-agentcore-control list-harnesses`, `get-harness`) | Is the AI reader set up; which model |
| Prowler (rule checks, `bridge/rules.ts`) | Its own read-only set; the lab gives it `SecurityAudit` | The rule check reads the whole account |

### Changes (each one needs a person's Approve on the page)

| Action | What it does | How to narrow it |
|---|---|---|
| `ssm:SendCommand` | Runs **fixed documents only**: `defense-factory-update-packages`, `-check-packages`, `-undo-update`, `-health`, `-scan-now`, `-scan-oss`, and `AWS-RunPatchBaseline` with three fixed parameters | Resource = these seven documents only, and instances with the tag `project=defense-factory` |
| `ec2:CreateSnapshot`, `ec2:DeleteSnapshot` | A snapshot before a fix; delete our own old ones | Tag condition `project=defense-factory` |
| `ec2:CreateReplaceRootVolumeTask` | The roll-back to the snapshot | Same tag condition |
| `ec2:CreateImage`, `ec2:DeregisterImage`, `ec2:CreateTags` | The monthly image; delete our own old images | Same tag condition; `CreateTags` only on create |
| `ec2:DeleteVolume` | Cost and tidy-up: delete our own unused disk | Same tag condition |
| `ec2:RevokeSecurityGroupIngress`, `ec2:MonitorInstances`, `cloudformation:UpdateTerminationProtection` | The three fixed rule fixes | Our own security group, servers and stack only |
| `cloudformation:UpdateStack` | Sets the image of one server in **our own stack** (replaces that server) | Resource = our stack only. **Note:** CloudFormation then acts with the caller's rights (or a service role), so it also needs the EC2 rights to replace an instance and `iam:PassRole` for the server's instance profile, to `ec2.amazonaws.com` only |
| Invoke the AI reader (SDK `InvokeHarnessCommand`) | Sends the notice text and facts to one model. The agent has no tools | Resource = our one harness. The agent's own role may call one model profile only (`lab/agent.yaml`) |

### What the lab role has today, and the gap

| Today (lab) | For DEV |
|---|---|
| `PowerUserAccess` + `SecurityAudit` + `iam:PassRole` to EC2. "Wide on purpose" (`lab/bridge-role.yaml`, `POLICY.md`) | **Not acceptable.** The public low-risk plan applies least privilege (control AC-1). A new role with only the rows above, tag conditions, and a permissions boundary |
| Anyone in the account can assume the role | Only named engineers, through the agency's single sign-on. **A new or wider IAM role in an office account is a stop gate** |
| No one has tested the tool with the narrow role | **A test in the personal lab with the narrow role comes first.** Until then the list above is from reading the code, not from a run |

## 3. Which device

| Point | Answer |
|---|---|
| Today | The page and the bridge run on a personal Mac, bound to `127.0.0.1` only. The bridge calls AWS with the engineer's own command line profile |
| For DEV | A device that the agency allows to reach its GCC account: hardened, and checked by SEED ([policy-check.md](policy-check.md), section 1). A personal laptop: **Unknown — ask the GCC tenant manager** |
| Extra software on that device | Node.js, the AWS command line and Prowler (Python). Scanned PDFs are read with the text recognition built into macOS (`bridge/ocr.swift`), so that part works on a Mac only. Each needs the agency's approval for the device: **Unknown — ask the agency ICT security officer** |
| Network | The device must reach AWS endpoints (and the npm registry at install time, or a private mirror). In a private-only office network this needs its own check. For the second source of fixed versions it also needs outbound access to `api.osv.dev` (npm, pip and maven parts) and `cdn.amazonlinux.com` (Amazon Linux advisories), **or a copied cache** (`lab/tools/alas-refresh.sh` on another machine: copy the cache file **and** its `.meta.json` note, or the page will not use it; and the OSV cache folder). Without one of them the Audit tab says the feed is old or unreachable, and those rows stay with a person |
| Better shape for DEV | A small **hosted** internal service in the DEV account (so it is a registered system with a security plan), not a laptop tool. That is a redesign, not a setting |

## 4. Who owns and patches the tool

| Question | Honest answer today | Needed for DEV |
|---|---|---|
| Who owns it? | One person's personal project. Built by AI coding agents, approved by Amit | A named system owner in the agency, and a second person who can run it |
| Who patches it? | No one on a schedule. Dependencies (`package-lock.json`) are updated when work touches them | A dependency scan and an update routine; a fix time for critical findings (the public plan has control ST-5; its day counts are not public) |
| Who reads the code? | AI review on each PR; an independent AI validator; no human code review | A human security review of `bridge/` (about 2,900 lines) and of the six fixed Systems Manager documents |
| Records | The audit log is a local file on the laptop | The log in a place the agency keeps (and CloudTrail already records each AWS call under the engineer's session name) |
| If the owner leaves | The tool stops | A runbook that works **without** the tool. This is why the runbook comes first |

## 5. What security review it needs

| Review | Who | Public basis |
|---|---|---|
| Risk level of the system, then a system security plan from the matching template | Agency ICT security officer | [Low-Risk Cloud plan](https://info.standards.tech.gov.sg/ssp/low-risk-cloud/): "Agencies are to customise this template to create their own system-specific System Security Plan." |
| Data class of findings, proofs and audit lines | Data owner | [policy-check.md](policy-check.md), section 3 |
| The AI reader: model location, Zero Data Retention, the other generative AI controls | AI Development Group (AIDG), through the agency | [Generative AI plan](https://info.standards.tech.gov.sg/ssp/gen-ai/), control GA-9 |
| The IAM role and the permissions boundary | The agency's cloud team | Least privilege (control AC-1) |
| Vulnerability scan and a penetration test of the bridge | Internal team or an outside party | Controls ST-1 and ST-4 (the intervals are not public) |
| The device | GCC tenant manager | Control AC-5 and SEED |
| **Which of these the agency really asks for a local tool** | **Unknown — ask the agency ICT security officer** | No public rule covers a local tool |

## Verdict

**Today: cannot. Ship as a runbook and a report.**

What can go to the office now, with no approval beyond normal work:

- The **method** as a runbook: drop the notice, find the affected servers, one approval, fix in batches with a health check, read back, proof. Each step with the AWS console or the agency's own tools.
- The **report**: what the lab runs proved (issues, proofs, the validator's findings), on invented and lab data only.
- The **demo films**, if the publishing question is answered ([policy-check.md](policy-check.md), section 4).

**It could run in DEV if all five are true:**

1. **Amit says so** in his own words (office accounts are a stop gate), and the agency's ICT security officer agrees to the pattern, most likely as a small hosted service with a security plan, not a laptop tool.
2. **A narrow role** (section 2) is made by the agency's cloud team, and the tool has first passed its full lab run with that same narrow role.
3. **The AI reader is off, or fixed:** a Singapore-hosted or whitelisted model, no global profile, Zero Data Retention settled with AIDG. The tool already works with the reader off for table files (CSV, Excel, JSON).
4. **First run on throwaway test servers** in a sandbox or DEV account, so no real finding is read until the data owner has classified that data.
5. **An owner and a second person** are named, with a patch routine and a human review of the bridge.

If any one is missing, the answer stays: runbook and report.

## Not checked

- No office document, account or network was read for this file.
- The IAM action names were not tested against a narrow role. The list is from the code.
- The generative AI controls GA-12 to GA-23 and the secure development controls of the low-risk plan were not mapped.
