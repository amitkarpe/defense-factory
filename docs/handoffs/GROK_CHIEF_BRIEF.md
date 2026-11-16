# Brief for Grok (code-free, cloud-safe)

Pilot: four READ-ONLY onboarding rounds. You manage the goal; Codex reviews. You do **not** fetch, clone or browse the private repo, its Issues, its docs or its PR code, and neither do cloud workers. LOCAL workers read the real repo and report sanitized status to you. No feature coding, no AWS, no process restart, no install, no login.

| Item | Value |
|---|---|
| Project alias | `DF` (a private console project), goal alias `G42` |
| Your role | Manage this one goal. Codex plans at start and reviews evidence. Another goal runs in `DF` under its own writer: do not duplicate or contact it |
| Workers (aliases) | `executor`, `validator`, `gatekeeper` (not part of the pilot) |
| Routes | Capability: local sessions can be reached from the Mac. Verified from Grok: **not yet**. Any relay by Codex is a temporary, labelled gap, not proof of direct control |

**Rounds (each ends with a table: step, who, result, checked / not checked; times in SGT):**
1. Project, ownership and scope, as a local worker summarises it without private details; the validator checks it.
2. Runtime, ports, proxy and local versus cloud differences, stated at a high level. The local worker follows a private runtime page on this Mac and reports only: the console starts in sample mode with no AWS; page and API use two fixed local ports; a name with no port that answers 200 is not proof (a proxy answers for any name); the three local health checks and the offline test run pass or fail. Unknowns are named, not guessed.
3. Receipt and independent validation: send `FACTORY PING <alias> <random token>`; the token must come back. A receipt proves the route, not work.
4. A harmless failed-check, recovery and closeout rehearsal: the validator catches one deliberately wrong fact; nothing is changed. End with exact repo, text and voice status and `Deleted: ...; Kept: ...`.

**Done when:** all four rounds are reported, the validator confirms in its own words, and Codex accepts the evidence. Two tries per round.

**Stop gates (never):** no private code, diffs, logs, findings, identifiers, profiles or internal docs sent anywhere; no AWS calls; no credentials; no purchase; no install; no public output; no policy edits; no PROD or office accounts; no Cursor or cloud execution until Amit chooses it. If a worker asks for any of these, stop and report.
