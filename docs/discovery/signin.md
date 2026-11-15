# Real sign-in for Approve (Goal 27, Issue #151)

> History: the old page named below (`app/e2e/`) was replaced by the console in Goal 41 (Issue #325). The sign-in test now runs on the console in `lab/e2e.sh` (step 2d); the bridge's own tests stay in `app/src/core/`.

**TL;DR:** passkeys (WebAuthn) on this Mac. A person proves who they are with a sensor (Touch ID) or a PIN. The bridge keeps public keys only. No password, no secret, no cost.

## Why passkeys

| Option | Free | Local | Secret to keep | Verdict |
|---|---|---|---|---|
| **Passkey / WebAuthn** | yes | yes | none (public key) | **Built** |
| AWS IAM Identity Center | yes | no (needs an Organization and a round trip to AWS) | none | Later |
| Password + hash | yes | yes | one per person | Rejected |

## How it works

| Step | What happens |
|---|---|
| Names | `people.json` (Goal 8) says who exists and the role |
| Register | `node bridge/enrol.ts "Name"` on this Mac prints a code: 10 minutes, one use, only its hash is stored, 5 wrong tries cancel it. On the page the person picks the name, types the code and touches the sensor. The public key goes to `~/.config/defense-factory/passkeys.json` (mode 600, outside Git) |
| Sign in | The bridge makes a challenge (2 minutes, one use, for one name). The passkey signs it. The bridge checks the type, challenge, page address, site, the touch and the user check, the counter, and the ES256 signature (`bridge/webauthn.ts`, node:crypto only) |
| Session | A random token in the bridge's memory (8 hours) and in the page's `sessionStorage` (this tab only). A bridge restart means sign in again |
| Every change | With one passkey registered, a change without a valid session is refused (401). The name comes from the session; the old name header is ignored. The role is read from the people list each time, so a removed person is out at once |
| Log | The name on the log line and in the AWS session name (Goal 15) is the same, with ", signed in" on the log line |
| No passkey registered | The page works as in Goal 8: a picked name, which is not proof |

## Proof

| Test | Shows |
|---|---|
| `app/src/core/signin.test.ts` (7 unit tests) | every wrong part of an answer is refused; the file holds public keys only (mode 600); another person's passkey, a replay, a made-up challenge, a wrong, used or expired code are refused |
| `app/e2e/signin.spec.ts`, run by `./ci.sh` step 8b | two browser windows, one virtual passkey each, against the REAL bridge (it starts without AWS): both register and sign in; no session, a forged name and a made-up session are refused with 401; a session is its person even with another name in the old header; Asha's real passkey cannot sign in as Mei; a replay is refused; a reload keeps the session; sign-out ends it at the bridge; `127.0.0.1` shows a warning and the button is off |
| Mutation check | with the session gate off the browser test fails; with the signature check off the unit tests fail |

## Limits (honest)

- The browser test uses Chrome's virtual authenticator. It is the same WebAuthn path, but no real Touch ID was touched. A real touch on this Mac is for the validator or Amit.
- The health check asks AWS, and there is none in lane 1: the test fakes that one answer. Everything else is the real bridge.
- The page must be opened as `http://localhost:PORT`. A passkey cannot be tied to a bare IP address.
- This is a sign-in for the page. A person who can edit files on this Mac can still edit the passkey file or the people list; it does not protect against the owner of the machine.
- Not run live: a critical fix with two signed-in people in the lab. `app/e2e/critical.spec.ts` still runs with the name pick (no passkey file). Open in `docs/FUTURE.md`, row 29.
- Passkey sync (iCloud Keychain) always reports counter 0: the counter rule only applies to a key that counts.
- Registration does not prove that the key is held by a real authenticator (attestation: none). Accepted: the one-time code is made at the keyboard on this Mac.
- Writes to the passkey file are one at a time, between the bridge and `node bridge/enrol.ts` too: a queue in each process and a lock file (`passkeys.json.lock`, waited for up to 5 s; never taken over by age, because age does not show that the holder is dead. If a stopped process leaves it, the answer is 503 with the path, and the owner deletes it by hand once the bridge and enrol.ts are both stopped). The lock holds a token and is removed only while it still holds ours; a lock that cannot be removed after a write gives 503 with the path (the write is not repeated). The file is replaced atomically, so it is never half-written.
- The passkey file never fails open: an unreadable, oversized, malformed or incomplete file (no `people` or no `invites`) stops every change (503) until it is fixed or restored.
