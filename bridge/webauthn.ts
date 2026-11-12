// The check of a passkey (WebAuthn, Goal 27, Issue #151). Only the part this page needs: one kind of key (ES256, the
// P-256 key that Touch ID, Chrome and Safari make), no attestation, no secret. It uses node:crypto and nothing else.
// A passkey answer is trusted only when every line of `checkAssertion` agrees.

import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";

export const b64u = (b: Buffer | Uint8Array): string => Buffer.from(b).toString("base64url");
export const fromB64u = (s: string): Buffer => Buffer.from(s, "base64url");
export const newChallenge = (): string => b64u(randomBytes(32));

export interface ClientCheck { type: "webauthn.get" | "webauthn.create"; challenge: string; origins: ReadonlySet<string> }

/** Reads clientDataJSON and checks type, challenge and origin. Returns "" when all three are right, else why not. */
export function checkClientData(clientDataJSON: string, want: ClientCheck): string {
  let data: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try { data = JSON.parse(fromB64u(clientDataJSON).toString("utf8")); } catch { return "The sign-in answer cannot be read."; }
  if (data.type !== want.type) return "The sign-in answer is for another kind of request.";
  if (data.challenge !== want.challenge) return "The sign-in answer is not for this request.";
  if (typeof data.origin !== "string" || !want.origins.has(data.origin)) return "The sign-in came from another web address than this page.";
  if (data.crossOrigin === true) return "The sign-in came from inside another page.";
  return "";
}

export interface Assertion { clientDataJSON: string; authenticatorData: string; signature: string }
export interface Stored { publicKey: string; counter: number }

/**
 * Checks a sign-in answer against one stored public key. "" means the person holds that passkey: the right challenge,
 * this page's address, the right relying party, the person was present and verified (touch or PIN), the counter did not
 * go back, and the signature is the key's. Otherwise the reason, in plain words.
 */
export function checkAssertion(a: Assertion, key: Stored, want: ClientCheck, rpId: string): { problem: string; counter: number } {
  const bad = (problem: string) => ({ problem, counter: key.counter });
  const client = checkClientData(a.clientDataJSON, want);
  if (client) return bad(client);
  const authData = fromB64u(a.authenticatorData);
  if (authData.length < 37) return bad("The sign-in answer cannot be read.");
  if (!authData.subarray(0, 32).equals(createHash("sha256").update(rpId).digest())) return bad("The sign-in is for another site.");
  const flags = authData[32];
  if (!(flags & 0x01)) return bad("The passkey was not touched.");
  if (!(flags & 0x04)) return bad("The passkey did not check who you are (touch or PIN).");
  let ok = false;
  try {
    const pub = createPublicKey({ key: fromB64u(key.publicKey), format: "der", type: "spki" });
    const signed = Buffer.concat([authData, createHash("sha256").update(fromB64u(a.clientDataJSON)).digest()]);
    ok = verify("sha256", signed, pub, fromB64u(a.signature));
  } catch { ok = false; }
  if (!ok) return bad("The passkey does not match.");
  const counter = authData.readUInt32BE(33);
  // Synced passkeys always say 0. A key that counts must keep counting up: a copy of it would go back.
  if ((counter !== 0 || key.counter !== 0) && counter <= key.counter) return bad("This passkey answer is old. It cannot be used again.");
  return { problem: "", counter };
}

/** A key that can be stored: an ES256 (P-256) public key as SPKI. "" when it is, else why not. */
export function keyProblem(publicKey: string): string {
  try {
    const k = createPublicKey({ key: fromB64u(publicKey), format: "der", type: "spki" });
    const d = k.asymmetricKeyDetails;
    return k.asymmetricKeyType === "ec" && d?.namedCurve === "prime256v1" ? "" : "Only a passkey made with ES256 can be used.";
  } catch { return "The passkey cannot be read."; }
}
