# Bridge

A small local server between the page and the personal lab. It starts with `npm run lab` in `app/`.

```
page (127.0.0.1:4400)  ->  bridge (127.0.0.1:4401)  ->  AWS lab, profile amit, Singapore
```

## What it can do

| Kind | What | Where |
|---|---|---|
| Read | Lab servers, Amazon Inspector findings, installed versions | `aws.ts` |
| Write | Update named packages on a lab server, through one fixed command | `aws.ts`, `lab/servers.yaml` |
| Roll back | Take back one confirmed update after a run that stopped half-way, through one fixed command, when a person asks | `aws.ts`, `lab/servers.yaml` |
| Ask | After a confirmed fix: one request per server to let the scanner look again now, so it agrees in minutes and not hours | `aws.ts`, `lab/servers.yaml` |
| Read with AI | Turn a notice (text, pasted text, or the text of a PDF) into rows; write two sentences for the proof | `agent.ts` |
| Answer | For a row with no finding on any server: what the product register says (hosted, ours to patch by hand, or not ours). A person confirms "hosted" and "not ours" with one click; that writes one log line and sends nothing | `app/src/core/register.ts`, `app/src/core/notice.ts` |
| Remember | Every drop and decision, one line each, in a file on this Mac. An advisory handled before is shown as handled, from this log | `ledger.ts`, `app/src/core/memory.ts` |

There is no general "run this command" path. Not for the page, not for the AI agent.

## Safety

| Rule | How |
|---|---|
| This Mac only | Listens on 127.0.0.1. Refuses other hosts and other web sites |
| Personal lab only | Checks the AWS account against a number kept outside Git. Region is fixed |
| The page cannot change the plan | Approve sends only the names of the ticked groups. The bridge builds the plan from its own copy |
| Decide first, then act | The decision is written to the log before anything is sent to a server |
| One write, never repeated | An unknown result goes to a person. Only the check repeats |
| Stop at the first problem | One server at a time. A fix that is not confirmed stops the run; the servers after it are not touched |
| A bounded wait for the scanner | It looks often at first, then less often, and stops after 45 minutes. The "scan again now" request is sent once per server and never repeated |
| No identifiers leave | The page sees server names. Account numbers and resource identifiers are removed from every message |
| The AI agent is a reader | No tools. Its rows are checked like any file. A CVE number that is not in the text is dropped |
| A confirm is only a record | "Hosted" and "Not ours" write one log line. `/api/health` shows how many commands the bridge has sent to servers; the test reads it before and after the click |
| The register is outside Git | `DF_REGISTER_FILE`, default `~/.config/defense-factory/product-register.json`. Only the sample register is in Git |
| Test approvals stay test approvals | Started with `DF_APPROVER=test-agent`, every Approve is recorded as a test approval by an agent |

## Files outside Git

| File | Holds |
|---|---|
| `~/.config/defense-factory/lab-account` | The expected lab account number |
| `~/.local/share/defense-factory/ledger.jsonl` | The lab log behind the Audit tab |

The AI agent needs two packages: run `npm install` in this folder once. Without them the bridge still works; free-text notices are refused with a clear message.
