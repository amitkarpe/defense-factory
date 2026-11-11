# Policy check (research 6): what public sources say

Status: **research, not authority.** Written 11 Nov 2026 for the red-team review. Docs only: no AWS call, no lab.

**Purpose.** A yes / no / unknown list for four questions, from **public primary sources only**. Where public sources do not answer, the row says "Unknown — ask <role>". Nothing here comes from memory or from an internal document.

**Inputs.** The public pages listed under [Sources](#sources), read on 11 Nov 2026.

**Outputs.** This list, and the open questions at the end. The next step is `path-to-dev.md`.

**Limits.**
- The full Instruction Manual for ICT&SS Management (IM8) is **not public**. Only the "ICT&SS Policy Reform" control catalog is. An internal rule can be stricter than a public one.
- This file does not classify any data and does not approve anything. An agency officer with that role must do both.
- Quotes are short and exact. Where a row gives a summary and not a quote, it says "summary".

## TL;DR

| # | Question | Answer |
|---|---|---|
| 1 | Where may such a tool run? | **Yes** for an agency cloud system on Government on Commercial Cloud (GCC), reached from a hardened device. **Unknown** for a tool that runs on an engineer's own laptop, as Defense Factory does today |
| 2 | May it use an AI model on government data? | **Yes, with conditions** that depend on the data class. Today's lab setting (a **global** model profile) **does not meet** the condition for the higher class. The Zero Data Retention condition is **unknown** for our model |
| 3 | What class are advisories and scan findings? | Public advisories: public. Scan findings of real government servers: **unknown — the data owner decides**. No public source classifies them |
| 4 | May an officer publish work-related demo material? | **Unknown.** The Code of Conduct is an internal document. The demo films use invented data and a personal lab; whether that needs approval is a question for the supervisor |

## 1. Where may such a tool run?

| Point | Answer | What the public source says | Source |
|---|---|---|---|
| Agency systems on commercial cloud (AWS) | **Yes** | GCC is a "wrapper" platform for agencies to use AWS, Azure and Google Cloud. "The GCC supports hosting systems up to the Confidential level." Confidential (Cloud-Eligible) can go on GCC 2.0 (summary) | [S1] |
| A low-risk cloud system | **Yes**, up to a limit | The "Low-Risk Cloud System" plan covers data "Up to Restricted, Sensitive Normal" | [S3] |
| The device that administers it | **Yes, a hardened device only** | Control AC-5: "Require hardened endpoint devices for remote developer, maintainer, or administrator access." | [S3] |
| Access to GCC from that device | **Yes, through SEED** | SEED "Prevents access to the resources of GCC and the SGTS services if the above requirements are not satisfied." It checks the hardening baseline and patch level of the device | [S5] |
| A personal laptop that reaches an agency account | **Unknown — ask the agency's GCC tenant manager.** The SEED page does not say which devices may enrol | — | [S5] |
| A local tool (web page plus bridge on the engineer's device) that calls AWS with the engineer's rights | **Unknown — ask the agency ICT security officer (the IM8 owner in the agency).** No public control names this pattern. The public catalog is written for hosted systems | — | [S2] [S3] |
| Is a personal AWS lab account covered by these rules? | **Not addressed.** The public controls are for "government agencies and industry partners" and their systems. A personal lab with no government data is outside them; that is this project's own rule (`POLICY.md`: personal lab only) | "provide the same control requirements to government agencies and industry partners" | [S2] |
| Does GCC watch the account? | **Yes** | CloudSCAPE "performs daily scans of agencies' cloud resources" and checks them against each system's security plan (summary) | [S6] |
| Open-source parts (Prowler, the page itself): is approval needed? | **Unknown — ask the agency ICT security officer.** The part of the low-risk plan on secure development was not read in full | — | [S3] |

## 2. Use of AI models on government data

The rule is in the public **Generative AI** security plan. Control **GA-9** (external AI API services) sets conditions by data class. Exact words:

| Data class | Condition (quote) | Source |
|---|---|---|
| CONFIDENTIAL | "Use only services served by models hosted in Singapore." Plus Zero Data Retention, plus "environments authorized for CONFIDENTIAL data (e.g. GCC+)" | [S4] |
| CONFIDENTIAL (CLOUD-ELIGIBLE) or SENSITIVE-HIGH | "Use services served by models hosted in Singapore, or services whitelisted by GovTech." Plus Zero Data Retention, plus access through GCC | [S4] |
| RESTRICTED or SENSITIVE-NORMAL | "Obtain a legally binding Zero Data Retention (ZDR) commitment from the API service provider(s)." Plus "Access the service via environments authorized for RESTRICTED data (e.g. GCC)." | [S4] |

Other public statements:

| Point | Answer | What the public source says | Source |
|---|---|---|---|
| May officers put sensitive data into any AI tool? | **No** | "They are not permitted to enter sensitive or classified information into unapproved AI systems" (reply in Parliament, 7 May 2026) | [S8] |
| Is there a general approach? | **Yes** | A "risk-calibrated approach to data security in AI systems"; "We mandate technical and contractual safeguards commensurate with the classification and sensitivity of data involved" (7 Jul 2026) | [S9] |
| Commercial models for less sensitive work | **Yes, under agreements** | Agreements cover "the non-retention of data, and limitations on the use of data to train other products or models" (9 Jan 2024) | [S7] |
| Who approves a deviation? | The AI Development Group (AIDG), for level 1 controls (summary) | — | [S4] |
| The officer stays responsible | **Yes** | "Officers remain responsible for the replies they draft, even if aided by AI tools." | [S8] |

**What this means for Defense Factory's AI reader** (facts from this repository: `lab/agent.sh`, `lab/agent.yaml`):

| Fact today | Against the public rule | Answer |
|---|---|---|
| The model profile is `global.…` (a **global** cross-Region inference profile) | AWS: with a global profile, "Amazon Bedrock automatically selects a commercial AWS Region to process the request", "Any supported AWS commercial Region worldwide" [S10]. So the model is **not** "hosted in Singapore" for each request | **No** for SENSITIVE-HIGH and above, unless GovTech has whitelisted the service. **Unknown — ask AIDG** whether Amazon Bedrock is on that whitelist: the list is not public |
| No Zero Data Retention setting is made by this project | AWS has a setting for it: mode `none` = "Zero data retention. No request or response data is written to durable storage by AWS or shared with the model provider." [S11]. Whether an AWS setting counts as a "legally binding" commitment is a contract question | **Unknown — ask AIDG and the agency's AWS contract owner** |
| Model providers | "Model providers don't have any access to those accounts." [S12] | Meets the intent; not a ZDR proof |
| The agent has no tools and only reads | The public plan has more controls (GA-12 to GA-23) that this check did not map | **Unknown — a full mapping is needed before any DEV use** |

## 3. Data classification of advisories and scan findings

| Data | Answer | Why | Source |
|---|---|---|---|
| A public advisory (a vendor notice, a public CVE number) | Public information. No class needed for the notice itself | It is already published | — |
| An advisory mail **sent to an agency** (with the agency's names, systems or contacts) | **Unknown — the data owner classifies it** | No public source gives a class for it | — |
| Scan findings of real government servers (host names, versions, open findings) | **Unknown — the data owner classifies it.** Treat as not public until classified | No public source gives a class. The public plans only say which class a system may hold: low-risk cloud "Up to Restricted, Sensitive Normal"; generative AI "Up to Confidential, Sensitive High" | [S3] [S4] |
| Who decides the class? | The data owner | GovTech's own search summary of the catalog says to verify the class "with data owner" before use with an AI service (summary; the exact control text was not retrieved) | [S4] |
| The proof page and the audit log of a real fix | **Unknown — same class as the findings they contain, until the data owner says otherwise** | — | — |
| Sample data in this repository and in the demo films | Not government data | Invented servers, `.example` addresses, public CVE numbers (see `demo-files/` and the films' `CLAIMS.md`) | — |

## 4. An officer publishing work-related demo material

| Point | Answer | What the public source says | Source |
|---|---|---|---|
| Is there a public rule on publishing work-related material? | **Unknown.** The Public Service Code of Conduct is an internal document; its text on publishing is not public | "As public officers, the Code serves as a compass for us as we discharge our official duties." | [S13] |
| Use of official information | **No** to any use for private interest | Officers must never use information from their official duties for private interests, and unauthorised disclosure of official information may be an offence (summary of the Public Service Division's public answer; the page itself blocked automated reading) | [S14] |
| A demo of a **personal** project, on a **personal** lab, with **invented** data | **Unknown — ask the supervisor and the agency's corporate communications or HR.** No public source says whether this needs approval, or whether it counts as outside activity | — | — |
| Naming the employer, or "office DEV", in a public film | **Unknown — same owners.** Until answered, the films should name no agency and show no agency system (they do not today) | — | — |

## Open questions (one owner each)

| # | Question | Ask |
|---|---|---|
| 1 | May a local tool on an engineer's device run changes in an agency DEV account with the engineer's rights, or must it be a hosted, registered system? | Agency ICT security officer (IM8 owner) |
| 2 | Which devices may reach the agency's GCC account, and may the bridge run on one? | GCC tenant manager |
| 3 | Is Amazon Bedrock (and which models, which Regions) whitelisted for SENSITIVE-HIGH? What counts as a ZDR commitment? | AI Development Group (AIDG) |
| 4 | What class are advisory mails and scan findings of the agency's servers? | Data owner |
| 5 | Does a public demo of a personal project in the same field need approval? | Supervisor; corporate communications or HR |

## Sources

All read on 11 Nov 2026. Public pages only.

- [S1] GovTech, Government on Commercial Cloud, overview: https://developer.tech.gov.sg/products/categories/infrastructure-and-hosting/gcc/overview
- [S2] ICT&SS Policy Reform, about, and the control catalog: https://info.standards.tech.gov.sg/about/ · https://info.standards.tech.gov.sg/control-catalog/ · https://github.com/GovTechSG/tech-standards
- [S3] System security plan, Low-Risk Cloud: https://info.standards.tech.gov.sg/ssp/low-risk-cloud/
- [S4] System security plan, Generative AI, and its controls (GA-9, GA-11): https://info.standards.tech.gov.sg/ssp/gen-ai/ · https://info.standards.tech.gov.sg/control-catalog/cybersecurity/ga/
- [S5] GovTech, SEED overview: https://developer.tech.gov.sg/products/categories/cybersecurity/seed/overview
- [S6] GovTech, CloudSCAPE, how it works: https://developer.tech.gov.sg/products/categories/cybersecurity/cloudscape/how-it-works
- [S7] MDDI, reply in Parliament, 9 Jan 2024 (input prompts for large language models): https://www.mddi.gov.sg/newsroom/09012024b/
- [S8] MDDI, reply in Parliament, 7 May 2026 (AI tools for replies to residents): https://www.mddi.gov.sg/newsroom/mddi-s-response-to-pq-on-use-of-ai-tools-to-support-crafting-of-civil-service-responses-to-residents/
- [S9] MDDI, reply in Parliament, 7 Jul 2026 (rules on government data in AI): https://www.mddi.gov.sg/newsroom/mddi-s-response-to-pq-on-strengthen-rules-governing-use-of-classified-and-unclassified-government-data-given-rapid-development-of-ai-technologies/
- [S10] AWS, Amazon Bedrock, cross-Region inference: https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html
- [S11] AWS, Amazon Bedrock, data retention: https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html
- [S12] AWS, Amazon Bedrock, data protection: https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html
- [S13] Public Service Division, reply on the Code of Conduct (23 Feb 2013): https://www.psd.gov.sg/newsroom/st-forum-letter-update-civil-servants-on-code-of-conduct/
- [S14] Public Service Division, answer on misuse of non-public information (seen as a search summary only; the page returned "403 Forbidden" to the reader): https://ask.gov.sg/psd/questions/cmuyuk7en00bj5l01cg8icfd5

**Not found in public sources** (searched, no result): the GCC account types and their rules (the GCC 2.0 pages returned "404 Not Found"); the IM8 page on the developer portal ("404"); the GovTech whitelist of AI services; the day counts for patching in the low-risk plan (the public page shows placeholders).
