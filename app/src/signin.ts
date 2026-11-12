// Real sign-in in the browser (Goal 27, Issue #151): a passkey per person, through the browser's own WebAuthn.
// Nothing secret is kept here: the page holds a session token for this tab only (sessionStorage), and it is gone when the tab closes.
import { setSession } from "./backend.ts";

const KEY = "defense-factory.session";
export interface Me { name: string; role: "ops" | "manager"; email?: string | null; method?: string; since?: string }

const b64u = (b: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string): ArrayBuffer => { const p = s.replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(p + "=".repeat((4 - (p.length % 4)) % 4)); return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer; };

async function post<T>(path: string, body: unknown, token = ""): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-defense-factory": "page", ...(token ? { "x-df-session": token } : {}) }, body: JSON.stringify(body) });
  } catch { throw new Error("The lab bridge does not answer. Is it running?"); }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok || data === null) throw new Error((data as { error?: string } | null)?.error ?? "The lab bridge does not answer. Is it running?");
  return data as T;
}

/** A passkey is tied to "localhost": the page opened as 127.0.0.1 cannot use one. */
export const passkeyHost = (): boolean => location.hostname === "localhost" && !!navigator.credentials && typeof PublicKeyCredential !== "undefined";
export const wrongHostNote = "Passkeys need this page opened as http://localhost:… (not 127.0.0.1).";

function saved(): string { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } }

/** Takes the session of this tab, if it still holds. Returns who is signed in, or null. */
export async function restoreSession(): Promise<Me | null> {
  const token = saved();
  if (!token) { setSession(""); return null; }
  try { const me = await post<Me>("/api/signin/me", {}, token); setSession(token); return me; }
  catch { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } setSession(""); return null; }
}

export async function signIn(name: string): Promise<Me> {
  if (!passkeyHost()) throw new Error(wrongHostNote);
  const c = await post<{ challenge: string; rpId: string; credentialIds: string[] }>("/api/signin/challenge", { name });
  const cred = await navigator.credentials.get({ publicKey: { challenge: fromB64u(c.challenge), rpId: c.rpId, userVerification: "required", timeout: 60_000,
    allowCredentials: c.credentialIds.map((id) => ({ type: "public-key" as const, id: fromB64u(id) })) } }) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was chosen.");
  const r = cred.response as AuthenticatorAssertionResponse;
  const done = await post<Me & { token: string }>("/api/signin/verify", { name, challenge: c.challenge, credentialId: cred.id,
    clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) });
  try { sessionStorage.setItem(KEY, done.token); } catch { /* the sign-in holds until a reload */ }
  setSession(done.token);
  return profileOf(done.token, { name: done.name, role: done.role, method: "passkey" });
}

/** Goal 28: sign in with an e-mail and a password. Cognito checks them in the bridge; the people list says whether this person may act. */
export async function signInPassword(email: string, password: string): Promise<Me> {
  const done = await post<Me & { token: string }>("/api/signin/password", { email, password });
  try { sessionStorage.setItem(KEY, done.token); } catch { /* the sign-in holds until a reload */ }
  setSession(done.token);
  return profileOf(done.token, { name: done.name, role: done.role, method: "password" });
}

/** The profile (e-mail, how and since when) comes from the bridge, the one place that knows it. */
const profileOf = (token: string, fallback: Me): Promise<Me> => post<Me>("/api/signin/me", {}, token).catch(() => fallback);

/** Registers a passkey for `name` with the one-time code that `node bridge/enrol.ts` printed. */
export async function register(name: string, code: string): Promise<void> {
  if (!passkeyHost()) throw new Error(wrongHostNote);
  const c = await post<{ challenge: string; rpId: string; rpName: string; user: string; name: string }>("/api/signin/enrol-challenge", { name, code });
  const cred = await navigator.credentials.create({ publicKey: { challenge: fromB64u(c.challenge), rp: { id: c.rpId, name: c.rpName }, timeout: 60_000,
    user: { id: fromB64u(c.user), name: c.name, displayName: c.name }, pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" }, attestation: "none" } }) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was made.");
  const r = cred.response as AuthenticatorAttestationResponse;
  const key = r.getPublicKey();
  if (!key) throw new Error("This browser cannot give the public key of the passkey.");
  await post("/api/signin/register", { name, code, challenge: c.challenge, credentialId: cred.id, publicKey: b64u(key), clientDataJSON: b64u(r.clientDataJSON) });
}

export async function signOut(): Promise<void> {
  const token = saved();
  setSession("");
  try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ }
  if (token) await post("/api/signin/out", { token }).catch(() => undefined);
}
