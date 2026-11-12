// Real sign-in for the page (Goal 27, Issue #151): a passkey per person, checked on this Mac. No password, no secret:
// the file holds public keys only. It sits outside Git, next to the people list. The people list (Goal 8) still says who
// exists and what role they have; this file says which passkey proves each one. It is read again for every request.
//
// With at least one passkey registered, every change needs a signed-in session, and the name comes from the session,
// never from the page. With none, the page works as in Goal 8: a picked name that is not proof.

import { createHash, randomBytes, randomInt } from "node:crypto";
import { chmod, readFile, rename, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { findPerson, type Person } from "../app/src/core/people.ts";
import { b64u, checkAssertion, checkClientData, keyProblem, newChallenge } from "./webauthn.ts";

export const PASSKEY_FILE = process.env.DF_PASSKEY_FILE ?? `${homedir()}/.config/defense-factory/passkeys.json`;
/** A passkey is tied to a host name, and a bare IP address cannot be one. The page must be opened as http://localhost:PORT. */
export const RP_ID = "localhost";
export const RP_NAME = "Defense Factory";
const MAX_BYTES = 256 * 1024;
const CHALLENGE_MS = 2 * 60_000;
const SESSION_MS = 8 * 3_600_000;
const INVITE_MS = 10 * 60_000;
const MAX_TRIES = 5;

export class SigninRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Key { id: string; publicKey: string; counter: number; added: string }
interface Invite { name: string; hash: string; expires: string; tries: number }
interface Store { people: Record<string, Key[]>; invites: Invite[] }

async function load(): Promise<Store> {
  try {
    if ((await stat(PASSKEY_FILE)).size > MAX_BYTES) return { people: {}, invites: [] };
    const d = JSON.parse(await readFile(PASSKEY_FILE, "utf8")) as Partial<Store>;
    return { people: d.people && typeof d.people === "object" ? d.people : {}, invites: Array.isArray(d.invites) ? d.invites : [] };
  } catch { return { people: {}, invites: [] }; }
}

async function save(s: Store): Promise<void> {
  const tmp = `${PASSKEY_FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
  await chmod(tmp, 0o600);
  await rename(tmp, PASSKEY_FILE);
}

const hashCode = (code: string): string => createHash("sha256").update(code.replace(/[\s-]/g, "").toUpperCase()).digest("hex");

/** One-time code for one person to register a passkey. Run on this Mac by a person at the keyboard (bridge/enrol.ts). */
export async function makeInvite(name: string): Promise<string> {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const code = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
  const s = await load();
  const now = Date.now();
  s.invites = s.invites.filter((i) => Date.parse(i.expires) > now && i.name !== name);
  s.invites.push({ name, hash: hashCode(code), expires: new Date(now + INVITE_MS).toISOString(), tries: 0 });
  await save(s);
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

/** True when at least one passkey is registered: from then on every change needs a signed-in session. */
export async function signinOn(): Promise<boolean> {
  const s = await load();
  return Object.values(s.people).some((k) => Array.isArray(k) && k.length > 0);
}

/** Which people have a passkey. Names only. */
export async function registered(): Promise<string[]> {
  const s = await load();
  return Object.entries(s.people).filter(([, k]) => Array.isArray(k) && k.length > 0).map(([n]) => n);
}

// ---------- challenges and sessions: in memory only, gone when the bridge stops ----------

const challenges = new Map<string, { name: string; kind: "get" | "create"; until: number }>();
const sessions = new Map<string, { name: string; until: number }>();

function newOne(name: string, kind: "get" | "create"): string {
  const now = Date.now();
  for (const [c, v] of challenges) if (v.until < now) challenges.delete(c);
  const challenge = newChallenge();
  challenges.set(challenge, { name, kind, until: now + CHALLENGE_MS });
  return challenge;
}
/** A challenge is good once, for the person and the kind it was made for. */
function takeOne(challenge: string, name: string, kind: "get" | "create"): void {
  const c = challenges.get(challenge);
  challenges.delete(challenge);
  if (!c || c.until < Date.now() || c.name !== name || c.kind !== kind) throw new SigninRefusal(400, "This sign-in request is too old or was used already. Try again.");
}

/** The signed-in person of a request, or undefined. Checked against the people list again, so a removed person is out at once. */
export function sessionPerson(token: string, people: Person[]): Person | undefined {
  const s = sessions.get(token);
  if (!s) return undefined;
  if (s.until < Date.now()) { sessions.delete(token); return undefined; }
  return findPerson(people, s.name);
}

const text = (v: unknown, max = 4000): string => String(v ?? "").slice(0, max);

function personOf(people: Person[], name: string): Person {
  const p = findPerson(people, name);
  if (!p) throw new SigninRefusal(400, "This name is not on the people list.");
  return p;
}

/** The routes under /api/signin. `origins`: the page addresses a passkey may come from. Returns the JSON answer. */
export async function signinRoute(path: string, body: Record<string, unknown>, people: Person[], origins: ReadonlySet<string>): Promise<unknown> {
  const name = text(body.name, 80).trim();

  // Register: the first call checks the one-time code and gives a challenge; the second stores the public key.
  if (path === "/api/signin/enrol-challenge") {
    const p = personOf(people, name);
    const s = await load();
    const hash = hashCode(text(body.code, 40));
    const invite = s.invites.find((i) => i.name === p.name);
    if (!invite || Date.parse(invite.expires) < Date.now()) throw new SigninRefusal(403, "There is no valid code for this name. Ask for a new one.");
    if (invite.hash !== hash) {
      invite.tries += 1;
      if (invite.tries >= MAX_TRIES) s.invites = s.invites.filter((i) => i !== invite);
      await save(s);
      throw new SigninRefusal(403, invite.tries >= MAX_TRIES ? "Too many wrong codes. The code was cancelled. Ask for a new one." : "The code is not right.");
    }
    return { challenge: newOne(p.name, "create"), rpId: RP_ID, rpName: RP_NAME, user: b64u(Buffer.from(p.name)), name: p.name };
  }
  if (path === "/api/signin/register") {
    const p = personOf(people, name);
    const s = await load();
    const hash = hashCode(text(body.code, 40));
    const invite = s.invites.find((i) => i.name === p.name);
    if (!invite || invite.hash !== hash || Date.parse(invite.expires) < Date.now()) throw new SigninRefusal(403, "The code is not valid any more. Ask for a new one.");
    takeOne(text(body.challenge, 100), p.name, "create");
    const client = checkClientData(text(body.clientDataJSON), { type: "webauthn.create", challenge: text(body.challenge, 100), origins });
    if (client) throw new SigninRefusal(400, client);
    const id = text(body.credentialId, 1400), publicKey = text(body.publicKey, 400);
    const problem = id ? keyProblem(publicKey) : "The passkey cannot be read.";
    if (problem) throw new SigninRefusal(400, problem);
    if (Object.values(s.people).some((ks) => ks.some((k) => k.id === id))) throw new SigninRefusal(409, "This passkey is already registered.");
    s.invites = s.invites.filter((i) => i !== invite); // one use
    (s.people[p.name] ??= []).push({ id, publicKey, counter: 0, added: new Date().toISOString() });
    await save(s);
    return { ok: true, name: p.name };
  }

  // Sign in: a challenge for one name, then the passkey's answer.
  if (path === "/api/signin/challenge") {
    const p = personOf(people, name);
    const keys = (await load()).people[p.name] ?? [];
    if (!keys.length) throw new SigninRefusal(403, "This person has no passkey yet. Ask for a code and register one.");
    return { challenge: newOne(p.name, "get"), rpId: RP_ID, credentialIds: keys.map((k) => k.id) };
  }
  if (path === "/api/signin/verify") {
    const p = personOf(people, name);
    const challenge = text(body.challenge, 100);
    takeOne(challenge, p.name, "get");
    const s = await load();
    const key = (s.people[p.name] ?? []).find((k) => k.id === text(body.credentialId, 1400));
    // A passkey of another person, or none: the same answer, so a guess learns nothing.
    if (!key) throw new SigninRefusal(403, "This passkey does not belong to this name.");
    const r = checkAssertion(
      { clientDataJSON: text(body.clientDataJSON), authenticatorData: text(body.authenticatorData), signature: text(body.signature) },
      key, { type: "webauthn.get", challenge, origins }, RP_ID);
    if (r.problem) throw new SigninRefusal(403, r.problem);
    key.counter = r.counter;
    await save(s);
    const token = b64u(randomBytes(32));
    sessions.set(token, { name: p.name, until: Date.now() + SESSION_MS });
    return { token, name: p.name, role: p.role, until: new Date(Date.now() + SESSION_MS).toISOString() };
  }
  if (path === "/api/signin/out") { sessions.delete(text(body.token, 100)); return { ok: true }; }
  throw new SigninRefusal(404, "Not found.");
}
