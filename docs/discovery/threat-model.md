# Threat model: Defense Factory

One page. Written 11 Nov 2026 from the code at `main` (`14eea93`), after a red-team review found none. It says what we protect, who could hurt it, where they get in, and what stops them today. Gaps are named, not hidden. Facts are read from code; "no test" means I searched and found none.

**Scope today:** one person's Mac and the personal lab (see [POLICY.md](../../POLICY.md)). It is not yet a design for an office or a shared server. Every "gap" below matters more the day a second real person or an office account is added.

```
 notice (file, mail, text)           person at the page
        │                                   │  x-df-person header (a name)
        ▼                                   ▼
  ┌──────────┐  rows   ┌────────────────────────────┐   fixed SSM commands   ┌──────────┐
  │ AI reader │───────▶│ bridge  127.0.0.1 only      │──────────────────────▶ │ servers  │
  │ (no tools)│        │ role: PowerUserAccess       │   (2 documents)        └──────────┘
  └──────────┘         │ ledger.jsonl (a plain file) │
                       └────────────────────────────┘
  boundary 1: file/mail/text → page      boundary 2: page → bridge (local HTTP)
  boundary 3: bridge → AWS (wide role)   boundary 4: reader ← notice (untrusted text)
```

## 1. What we protect

| Asset | Why it matters |
|---|---|
| **The servers** | A wrong fix, or a fix nobody approved, changes production-like machines |
| **The audit record** (ledger) | It is the proof of who approved what. A wrong record is worse than none |
| **The "all clear"** | When the page says "no action", a person stops looking. A false all-clear leaves a live hole |
| **The bridge role** | PowerUserAccess in the lab account: almost everything except IAM |
| **Notices, register, people list** | Local files with names and product facts; not secret, but they steer decisions |

## 2. Who could hurt it

| Actor | Can do |
|---|---|
| **Author of a notice** (forged mail, hostile vendor file) | Put any text in front of the reader and the page |
| **A rushed or curious insider** (L1 ops, team lead) | Click through; approve without reading; use two names |
| **Another process on the Mac** (malware, a script) | Call the bridge on 127.0.0.1 as anyone |
| **A web page in the same browser** | Try to call the bridge from outside |
| **The AI reader itself** (wrong or manipulated) | Return wrong rows, a wrong "same as before", a wrong summary |

## 3. Entry points

| Entry point | What comes in | Control today |
|---|---|---|
| **Dropped files** (CSV, Excel, JSON) | Rows | Parsed by our own code; binary files refused; 8 MB request limit |
| **Mail** (`.eml`) | Text with a table, or free text | Read by our own code; the text goes on as a free-text notice |
| **AI reader** | Free text in, JSON rows out | No tools (`lab/agent-prompt.txt`, `lab/agent.sh`); the text sits between `<document>` tags with a stray closing tag removed; max 20,000 characters; only CVE numbers that are in the text are kept; names and versions are cleaned to a safe shape; a tool request stops the call |
| **Bridge HTTP** | Page calls | Listens on 127.0.0.1; host and origin allow-list; a `POST` needs `x-defense-factory: page` and JSON; reads need no header |
| **Promotion** (automation without Approve) | A manager's click | Only a manager from the people list; never a critical fix, never a restart; a limit on servers; one click stops it |
| **Memory import** | A ledger file from another Mac | Each line checked; known ids skipped |

## 4. Top risks

| # | Risk | Control today | Gap | Test today |
|---|---|---|---|---|
| **R1** | **Identity is a header.** The person is the `x-df-person` name the page sends. The bridge checks the name is on `people.json`, nothing more. No sign-in, no secret. | Local only; the names list; a person must be picked first | Any local script can send any name, with no `Origin` header, which the allow-list lets through. The page itself lets one user pick another name | Unit: names list is read; no test that a header is not proof of a person |
| **R2** | **The two-person rule is one person clicking two names.** A critical fix needs a first approval, then a manager other than the first. Both come from the same header. And with **no people list at all, one approval is enough** | The rule exists and the same name cannot give both | It stops a mistake, not a person who wants to cheat. Without `people.json` the rule is off, silently | Unit and lab e2e test the rule with two names; nothing tests "one human, two names" or "no list" as a risk |
| **R3** | **PowerUserAccess bridge role.** Wide on purpose ([POLICY.md](../../POLICY.md), Amit, 11 Nov 2026). Cannot create users, roles or keys. | Role trusts only the lab account; the page can ask for two fixed commands only (`lab/servers.yaml`); the agent has no tools | A bug or a local caller in the bridge reaches far more than two commands. Session name = the header name, so AWS records the name the header gave | None for the role. `/api/health` counts commands sent; tests read it to prove "nothing was sent" |
| **R4** | **Editable ledger.** `ledger.jsonl` is a plain file on the Mac. "Append only" is a habit of our code, not a lock. | Mode `0600`, folder `0700`; each lab line has an AWS session name, so CloudTrail event history (90 days) can be compared | No hash chain, no copy off the Mac. Anyone with the Mac's account can change `who` or an outcome. CloudTrail shows the action, not the true person | The Audit tab shows the CloudTrail match; no test for a changed file |
| **R5** | **False all-clear** (see section 5) | The decision "hosted / not ours / safe" is made by the register and the scanner, not the reader; a person confirms it | The reader shapes the rows the person sees; the confirm is one click | Partly (section 5) |
| **R6** | **Automation after promotion** runs with no Approve | Not critical, not a restart, a server limit, demoted at once by a person, a clean record needed first | A promotion is only as good as its manager name (R1) | Unit tests of the rules; no test of a forged promotion |
| **R7** | **Package names into a shell.** The update document builds a `dnf` line from `{{ Packages }}` | SSM `allowedPattern`; lab names come from scanner findings, not the reader | The pattern allows a space then a leading dash, so an option word such as `--allowerasing` would pass the document. Only our own code stops it today (I read the pattern; no test at document level) | None |

## 5. The false all-clear

**The case:** a crafted notice makes the page say *hosted, no action* or *not ours* about a product we really run, so a person stops.

**How it can happen.** The reader does three jobs only: read rows (EXTRACT), say "same as an earlier notice" (COMPARE), write a summary (SUMMARIZE). It never decides the class of a row. A crafted notice can still:

1. **Change a row it reads**: a package name that the register calls *hosted* or *not ours*, or a low fixed version, so the version check says "already at or above".
2. **Return no rows**: then the notice itself is shown as the open item (the page does not call it clear).
3. **Say "same as before"**: only a clear "same" with a valid number counts; the earlier notice's items are then checked again live.
4. **Write a calm summary**: the summary is text for a person; it does not set a class.

**What stops it today**

| Layer | Control | Covered by a test? |
|---|---|---|
| Scanner first | A row with a scanner finding becomes a fix group before the register is asked | Yes (unit, "product register …", `core.test.ts`) |
| "Not ours" is strict | Needs an answer from every online server; with none online a person checks | Yes ("not ours needs an answer from every online server") |
| Other name | A package named another way, installed and old, means a person looks, never "not ours" | Yes (`core.test.ts`) |
| "Same advice" | Only a clear "same" with a valid number; a live finding is never hidden | Yes ("the same advice in other words") |
| Memory | Only a person's confirm counts; a new CVE is a new row | Yes ("notice-level memory") |
| Confirm is a record | "Hosted" and "Not ours" write one log line and send nothing | Lab e2e reads `commandsSent` before and after |
| Reader limits | CVE must be in the text; no tools; closing tag and `EARLIER:` removed | **No test** for the tag and `EARLIER:` removal; none that the reader has no tool |

**Is the false all-clear tested today? Only on the side after the reader.** The register, scanner and memory rules are unit-tested. **Nothing feeds the reader a hostile notice and checks the outcome**, and nothing proves the reader cannot change a package name or version in a way that flips a class.

**Gap:** the person confirms "hosted" or "not ours" with one click, from the reader's rows. I did not find the notice's own text next to that click. To check, then close: show the source lines next to each row, and add a fixed set of hostile notices (names that look hosted, "ignore the above", a closing tag, a long text) with the expected "a person looks" outcome.

## 6. Next steps, in order

| # | Step | Closes |
|---|---|---|
| 1 | A fixed set of hostile notices and a check of what the page shows for each (deterministic part first; the reader part in the lab) | R5 |
| 2 | Show the notice text beside each "hosted / not ours" confirm | R5 |
| 3 | Say plainly on the page when there is no people list: "one approval only" | R2 |
| 4 | Tests: the stripped tag and `EARLIER:`; one name cannot approve both; a header with no list | R1, R2, R5 |
| 5 | A shared secret or sign-in between page and bridge, when a second real person joins | R1, R2 |
| 6 | A copy of the ledger off the Mac, or a hash chain | R4 |
| 7 | A tighter bridge role than PowerUserAccess, when the lab becomes a shared place | R3 |
| 8 | A stricter package-name pattern in the update document | R7 |

These steps are a proposal. Nothing here changes the app; Amit picks the order, and each chosen step then goes to [FUTURE.md](../FUTURE.md) or an Issue.
