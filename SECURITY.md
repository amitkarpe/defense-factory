# Security

What Defense Factory trusts, what must never happen, and how a finding is judged. This is a guide on one page.
**[`POLICY.md`](POLICY.md) decides authority** (accounts, approvals, stop gates). If the two differ, `POLICY.md` wins.

## What we trust

| Thing | Trust |
|---|---|
| A notice, mail, PDF, spreadsheet or pasted text | **Not trusted.** It is data. It never becomes a command |
| The AI reader's answer | **Not trusted.** It only reads. The page shows what it found. With a promoted fix type, the work can start with no Approve |
| A scanner and a read-back from the server | **Trusted only when they answered.** An error or no answer is never "no finding" |
| The browser page | **Does not decide.** The server checks the name and hides private text |
| The people list and sign-in | **Decide who may approve** in the product. A picked name is not a sign-in |
| This Mac and its files outside Git | **Trusted.** Whoever controls the Mac controls Defense Factory |

## What must never happen

These are about the product. Lab setup follows `POLICY.md`.

| Never | Where to check it |
|---|---|
| A server changes without Approve. Only exception: a fix type that a manager promoted by name | `SPEC.md`, "earned automation"; `bridge/` |
| A critical fix starts on one approval, when a people list exists | `bridge/server.ts`; `app/src/core/core.test.ts` |
| A command is taken from a notice, a finding or an AI answer | Fixed commands only: `lab/servers.yaml`, `bridge/` |
| A change with an unknown result is sent again | `app/src/core/run.ts` and its test |
| "All clear" for something that was not checked | `SPEC.md`; `app/src/core/image-fix.ts` |
| A signed-out reader sees a path, an account number or raw error text | `console/server/reader.test.ts` covers paths and errors |
| The console itself calls AWS | [ADR 0007](docs/adr/0007-console-never-calls-aws.md) and its test |
| Sample and real lab results are mixed | Two database files, always labelled (`ARCHITECTURE.md`) |
| A secret, account number or resource identifier is put in Git | A manual check before each commit |
| The page listens on the network | `console/web/vite.config.ts` |

## Three verdicts for a finding

Use these words in reviews. The Patching and Notice pages show them for a finding, with a score card on the five
questions below and an owner picked from the people list. They only inform: they approve, close and start nothing.

| Verdict | Meaning | Next |
|---|---|---|
| **Confirmed** | A scanner or a read-back shows it on a named target | Propose a fix |
| **Not actionable** | The check answered and shows the target is not affected, or already safe. Write the reason | Close, with the reason kept |
| **Needs review** | Anything else: no answer, a server offline, no known fix, or doubt | A person looks. Never close it silently |

## Fixed means proven

A fix is **proven** only when the fixed command ran, the result was **read back** from the server or AWS, and the
check that found the problem agrees. A "success" message or a closed ticket is not proof.

## Five questions before Approve

A guide for the person who approves. The product does not enforce it.

| Question | Ask |
|---|---|
| **Impact** | What can happen if this stays open? |
| **Likelihood** | Is it used in attacks now? (CISA list, EPSS score) |
| **Protection** | Does something already block it? |
| **Recoverability** | Can we roll back? Does it restart a server? |
| **Confidence** | How sure are we that the target is affected and the fix works? |

## Known limits

- A lab product on one Mac. It is not hardened for production.
- Some changes cannot be taken back: a delete is final, and a restart fix is not rolled back automatically.
- Without a registered passkey or sign-in, the names on a proof were only picked on this Mac.
- Passkey registration does not prove that a real authenticator holds the key.
- The lab bridge role is wide on purpose (`POLICY.md`).

## Report a problem

Open an Issue in this repository. Do not paste a secret, an account number or a resource identifier into it.
