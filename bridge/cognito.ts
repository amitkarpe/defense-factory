// Sign-in with an e-mail and a password through Amazon Cognito (Goal 28, Issue #166).
// The page's people list stays the authority for who may act. Cognito only proves that this person knows the password for this e-mail.
// One call, InitiateAuth, which needs no AWS credentials: the password goes over TLS to Cognito from the bridge, never in a command line, a file or the log.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";

/** Written by `lab/lab.sh signin up`, outside Git. No file means: no password sign-in. */
export const COGNITO_FILE = process.env.DF_COGNITO_FILE ?? `${homedir()}/.config/defense-factory/cognito.json`;
const AUTH_MS = 15_000;

export interface Cognito { clientId: string; region: string }

export class CognitoRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** The pool's client id, or null when there is no file. A file that is there but wrong stops sign-in with 503 rather than turning it off. */
export async function loadCognito(): Promise<Cognito | null> {
  let text: string;
  try { text = await readFile(COGNITO_FILE, "utf8"); }
  catch (e) { if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return null; throw new CognitoRefusal(503, "The Cognito file cannot be read, so changes are stopped. Fix or remove the file, then try again."); }
  try {
    const d = JSON.parse(text) as Partial<Cognito>;
    if (typeof d.clientId === "string" && /^[a-z0-9]{10,40}$/.test(d.clientId) && typeof d.region === "string" && /^[a-z]{2}-[a-z]+-\d$/.test(d.region)) return { clientId: d.clientId, region: d.region };
  } catch { /* handled below */ }
  throw new CognitoRefusal(503, "The Cognito file cannot be read, so changes are stopped. Fix or remove the file, then try again.");
}

/** The e-mail that Cognito vouches for, or a refusal. `DF_COGNITO_ENDPOINT` points the call at a fake Cognito in the tests. */
export async function passwordLogin(c: Cognito, email: string, password: string): Promise<string> {
  email = email.trim().toLowerCase(); // Cognito keeps the e-mail in lower case: "Val.Listed@Example.com" must find "val.listed@example.com" (Issue #181 L1)
  if (!email || !password) throw new CognitoRefusal(400, "Type the e-mail and the password.");
  const endpoint = process.env.DF_COGNITO_ENDPOINT ?? `https://cognito-idp.${c.region}.amazonaws.com/`;
  let res: Response;
  try {
    res = await fetch(endpoint, { method: "POST", signal: AbortSignal.timeout(AUTH_MS),
      headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
      body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: c.clientId, AuthParameters: { USERNAME: email, PASSWORD: password } }) });
  } catch { throw new CognitoRefusal(502, "Cognito does not answer. Try again, or use a passkey."); }
  type Answer = { AuthenticationResult?: { IdToken?: string }; ChallengeName?: string; __type?: string };
  let data: Answer | null = null;
  try { data = await res.json() as Answer; } catch { /* handled below */ }
  if (!res.ok || !data) {
    const type = String(data?.__type ?? "");
    // The same words for a wrong password and an unknown e-mail: a guess learns nothing.
    if (res.status === 400 && /NotAuthorized|UserNotFound|UserNotConfirmed/.test(type)) throw new CognitoRefusal(401, "The e-mail or the password is wrong.");
    if (/TooManyRequests|LimitExceeded/.test(type)) throw new CognitoRefusal(429, "Too many tries. Wait a minute and try again.");
    throw new CognitoRefusal(502, "Cognito did not accept the sign-in. Try again, or use a passkey.");
  }
  if (data.ChallengeName) throw new CognitoRefusal(403, "This account must set a new password first. Ask the person who made it.");
  const token = data.AuthenticationResult?.IdToken;
  if (!token) throw new CognitoRefusal(502, "Cognito gave no answer that can be read.");
  // Cognito itself handed this token over TLS in answer to the call above, so it is read, not re-signed. Still every claim that matters is checked.
  let claims: { email?: unknown; email_verified?: unknown; aud?: unknown; token_use?: unknown; exp?: unknown };
  try { claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")); } catch { throw new CognitoRefusal(502, "Cognito gave no answer that can be read."); }
  const ok = claims.token_use === "id" && claims.aud === c.clientId && typeof claims.exp === "number" && claims.exp * 1000 > Date.now()
    && (claims.email_verified === true || claims.email_verified === "true") && typeof claims.email === "string" && claims.email.length > 0;
  if (!ok) throw new CognitoRefusal(403, "Cognito did not vouch for this e-mail.");
  return String(claims.email).toLowerCase();
}
