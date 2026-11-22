# v0.12.0: where a flawed service listens (Goal J)

**Goal J ([#561](https://github.com/amitkarpe/defense-factory/issues/561)): on a missing patch, a person can look at where the package's programs listen on the servers that miss it: the port, and whether it listens on all addresses, on this machine only, or on one address.**

Private release. The pictures are MOCK stills (invented servers). The real-lab pictures are kept out of Git.

**What it is, and is not**
- It is a **local** reading: the server's own socket table (`ss`), one read-only command to each server. Nothing changes on the server.
- It does **not** read firewalls, security groups or routes. It never says "reachable", "safe" or "exploitable". Every answer ends with the limits sentence. Call rule v1 is **unchanged**; the call word and the totals do not move.
- A server that was not read, was cut or did not parse says **"Not read"**, never "nothing listens". Listeners whose owning package is not known (an interpreter script, a program from no package) are counted, not guessed.

**A person can now**
- Press **"Look where it listens"** in the Explain drawer of a missing patch (roles ops and manager) and read one line per listener, for example `sshd: port 22 (tcp), all addresses`, for the servers that miss that patch only. *M3.*
- Read a stated limit for a **shared library** (for example `openssl-libs`): a program from another package can still load it, so an empty list does not mean nothing uses it. *M3, Codex P1 on #564.*

**What the real run showed (M4, 22 Nov 2026, personal lab, 2 servers)**
- `openssh-server`: `sshd: port 22 (tcp), all addresses` on both servers. `systemd-networkd`: UDP 68 and 546, one named address each. `chronyd` (UDP 323, **this machine only**) is in the raw read; `chrony` has no missing-patch row on that image, so the drawer cannot show it. `openssl-libs`: no listening program of that package, with the library note.
- **12 SSM commands, all read-only** (2 patch scans, 2 scan reads, 8 listener reads). No install, update or fix command. Torn down and read back: no stack.
- The run found a defect that the sample tests could not: the page bundled `node:net` and the live page went blank. Fixed (pure `isIp()`, checked against `node:net` on 29 cases).

**Limits (on the page too)**
- Local socket table only. A package is matched by the package that owns the program's file, not by the libraries it loads.
- A very large socket table (over 18,000 characters) is refused and read as "Not read".
- Only the Patching page's Explain drawer shows it; the Notice page does not.

**Blast radius**
- **Touched:** `app/src/core/exposure.ts` (parser and words), the `listeners` document in `lab/servers.yaml`, the bridge read (`GET /api/listeners`), the console route (`GET /v1/operations/listeners`), the Explain drawer.
- **Not touched:** `POLICY.md`, the call rule, the changing fixed commands. **No IAM change** to the base role beyond the new read-only document in the lab stack. The console makes no AWS call itself.
- **Cost:** a few cents of lab time. Monthly budget USD 50.
- **Proof:** `./ci.sh` green on each merged head; Codex reviewed each pull request (M1 to M3 three rounds each, then a hand-merge by the manager; M4 clean); the real run above.

| Light | Dark |
|---|---|
| ![Where it listens in the Explain drawer (MOCK)](listens-light.png) | ![The same, dark](listens-dark.png) |

**Links:** [Goal J #561](https://github.com/amitkarpe/defense-factory/issues/561) · PRs [#562](https://github.com/amitkarpe/defense-factory/pull/562) (M1), [#563](https://github.com/amitkarpe/defense-factory/pull/563) (M2), [#564](https://github.com/amitkarpe/defense-factory/pull/564) (M3), [#565](https://github.com/amitkarpe/defense-factory/pull/565) (M4).

**Not in this release:**
- Whether a service can be **reached** (security groups, firewalls, routes) or exploited.
- A consolidated change window (Goal K) and a proof receipt (Goal L).
