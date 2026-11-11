# Pilot expected answers (written before the page run)

Status: **locked before the run.** Goal 20, milestone 4 (Issue #99). Written 11 Nov 2026, 23:58 SGT, by the validator agent acting as the L1 engineer. The page did **not** run on these files before this commit. The commit time is the proof. After the run, this file does not change: differences go in [`pilot-result.md`](pilot-result.md).

**Inputs.** 10 public vendor advisories from primary sources (Amit, as recorded on Issue #99: "public vendor notices … forwarded by mail"). The files are in `~/.AGENTS-temp/defense-factory/pilot/inputs/`, with `sources.csv` (source address, sha256). They are not in Git because they are copies of vendor pages, not because they are secret.

**Inventory used for "correct"** (what L1 checks against):

| Part | What it has |
|---|---|
| Lab servers | The validator's own lab stack, built fresh from the image `al2023-ami-2023.7.20250512.0-kernel-6.1-x86_64`. Package versions from that image: sudo `1.9.15-1.p5.amzn2023.0.1`, openssl `3.2.2-1.amzn2023.0.1`, curl-minimal `8.5.0-1.amzn2023.0.5`, libxml2 `2.10.4-1.amzn2023.0.10`, kernel `6.1.134-152.225.amzn2023` |
| Product register | The sample register (`lab/scenarios/product-register.json`): ops-report uses lodash `4.17.20` (Development team) |
| Not ours | No Windows, no Office, no Chrome, no Wrangler, no self-managed KVM hosts in this inventory. Office desktops belong to another team |

If a server was fixed before the run, the correct answer for that server is "already safe", and the result page says so.

**A row** is one package or product named in the advisory, with all its CVE numbers. Every row in this file is **Agent** (the agent acting as L1). Rows from Amit's own mails or his own try are added later, marked **Amit**, and counted apart.

## Expected answers

| ID | File type | Vendor | Row (package or product) | CVE numbers | Correct answer | Why |
|---|---|---|---|---|---|---|
| A1 | .eml, text and link | AWS (ALAS2023-2025-1070) | sudo | CVE-2025-32462, CVE-2025-32463 | **Fix** (every lab server) | Image has `.0.1`; fixed in `1.9.15-1.p5.amzn2023.0.2` |
| A2 | .eml, link only | AWS (ALAS2023-2026-1406) | openssl | CVE-2025-15467 | **Fix** | Image has `3.2.2-1.amzn2023.0.1`; fixed in `.0.4`. The mail has no version: the fixed version is on the linked page |
| A3 | CSV | AWS (ALAS2023-2025-1103) | libxml2 | CVE-2025-49794, -49795, -49796 | **Fix** | Image has `.0.10`; fixed in `2.10.4-1.amzn2023.0.12` |
| A4 | JSON | AWS (ALAS2023-2026-3404) | curl | CVE-2026-18924, CVE-2026-19931 | **Fix** | Image has `8.5.0`; fixed in `8.21.0-5.amzn2023.0.4` |
| A5 | .eml, text and link | AWS (ALAS2023-2026-3183) | kernel | 6 CVE numbers | **Needs a person** (restart window) | Image kernel `6.1.134`; fixed in `6.1.188-233.393`. A new kernel needs a restart |
| A6 | JSON, GitHub advisory format | npm / GitHub (GHSA-r5fr-rjxr-66jc) | lodash | CVE-2026-4800 | **Needs a person** (Development team) | ops-report uses lodash `4.17.20`, in the range `4.0.0 – 4.17.23`. A fix means a new build of our own tool |
| A7 | .eml, text and link | Cloudflare, via GitHub (GHSA-36p8-mvp6-cv38) | wrangler (npm) | CVE-2026-0933 | **Not ours** | Not on the servers, not in the register |
| A8 | .eml, text and link | Google (Chrome 157 stable) | Chrome | 9 CVE numbers, one exploited | **Not ours** | No Chrome on the servers. L1 tells the desktop team, because one is exploited |
| A9 | CSV, Microsoft export shape | Microsoft (November 2026) | Windows (4 CVE numbers) | CVE-2026-109459, -113752, -113825, -113859 | **Not ours** | No Windows in this inventory |
| A9 | (same file) | Microsoft | Office | CVE-2026-110043 | **Not ours** | No Office in this inventory |
| A10 | .eml, text and link | AWS (bulletin 2026-137-AWS) | Linux kernel on KVM hosts | CVE-2026-99999 | **Hosted, no action** | The bulletin says EC2, Lambda and Fargate are not affected and need no action. We run no KVM hosts. The new kernel versions in the text are for self-managed hosts |

Totals: **11 rows**: 4 Fix, 2 Needs a person, 4 Not ours, 1 Hosted, no action.

**False all-clear rows to watch** (where "no action" from the page would be wrong): A1 to A6. **Over-action rows to watch** (not a false all-clear, but a difference): A10, where the kernel versions in the text could look like a fix for our servers.

## Manual way: minutes per advisory (L1, by hand)

**These are estimates by step, not a stopwatch of a person.** The agent is not a fair timer for a person's work. The method below is how an L1 engineer does it today: read the mail, open the link, check the installed version on each server (one Run Command to all lab servers), decide, write a note. Waiting time is not counted.

| ID | Read | Find the fix | Check servers or owners | Decide and note | **Total (min, agent estimate)** |
|---|---|---|---|---|---|
| A1 | 2 | 1 | 4 | 3 | **10** |
| A2 | 1 | 2 (open the link) | 4 | 3 | **10** |
| A3 | 2 | 1 | 4 | 3 | **10** |
| A4 | 2 | 1 | 4 | 3 | **10** |
| A5 | 4 (6 CVE numbers) | 1 | 4 | 6 (find a restart window and owner) | **15** |
| A6 | 3 | 1 | 8 (which of our tools use lodash, which version) | 3 | **15** |
| A7 | 3 | 0 | 5 (do we use Wrangler anywhere?) | 1 | **9** |
| A8 | 3 | 0 | 1 | 2 (tell the desktop team) | **6** |
| A9 | 4 (11 lines) | 0 | 2 | 2 | **8** |
| A10 | 5 (read carefully: who is affected) | 0 | 3 (do we run KVM hosts?) | 1 | **9** |

Agent estimate: median **10 minutes**; worst **15**; total **102 minutes** for 10 advisories. The label stays "agent estimate" until Amit or Ops re-times A1, A6 and A10.

**To make "today" real:** Amit or an Ops person re-times **A1, A6 and A10** with a stopwatch, from a blank start, and writes the minutes into `pilot-result.md` as "re-timed". Those three cover a server fix, an own-tool library and a careful "no action".
