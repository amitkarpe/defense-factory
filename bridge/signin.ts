// Real sign-in for the page (Goal 27, Issue #151): a passkey per person, checked on this Mac. No password, no secret:
// the file holds public keys only. It sits outside Git, next to the people list. The people list (Goal 8) still says who
// exists and what role they have; this file says which passkey proves each one. It is read again for every request.
//
// With at least one passkey registered, every change needs a signed-in session, and the name comes from the session,
// never from the page. With none, the page works as in Goal 8: a picked name that is not proof.

import { createHash, randomBytes, randomInt } from "node:crypto";
import { chmod, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { findByEmail, findPerson, type Person } from "../app/src/core/people.ts";
import { CognitoRefusal, loadCognito, passwordLogin } from "./cognito.ts";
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

/**
 * Reads the passkey file. Only "there is no file" means "no passkeys". Any other problem (cannot be read, too big, not valid,
 * wrong shape) stops every change with 503: an empty answer there would turn sign-in off and let a picked name through.
 */
async function load(): Promise<Store> {
  const broken = () => new SigninRefusal(503, "The passkey file cannot be read, so changes are stopped. Fix or restore the file, then try again.");
  let text: string;
  try {
    if ((await stat(PASSKEY_FILE)).size > MAX_BYTES) throw broken();
    text = await readFile(PASSKEY_FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return { people: {}, invites: [] };
    throw e instanceof SigninRefusal ? e : broken();
  }
  let d: Partial<Store>;
  try { d = JSON.parse(text) as Partial<Store>; } catch { throw broken(); }
  const keyOk = (k: unknown): boolean => !!k && typeof k === "object" && typeof (k as Key).id === "string" && typeof (k as Key).publicKey === "string" && Number.isInteger((k as Key).counter);
  const inviteOk = (i: unknown): boolean => !!i && typeof i === "object" && typeof (i as Invite).name === "string" && typeof (i as Invite).hash === "string" && typeof (i as Invite).expires === "string" && Number.isInteger((i as Invite).tries);
  if (!d || typeof d !== "object" || Array.isArray(d)) throw broken();
  // Both parts must be there. A file without them ({} or a null) is damaged, not empty: reading it as empty would turn sign-in off.
  const people = d.people, invites = d.invites;
  if (!people || typeof people !== "object" || Array.isArray(people) || !Array.isArray(invites)) throw broken();
  if (!Object.values(people).every((ks) => Array.isArray(ks) && ks.every(keyOk)) || !invites.every(inviteOk)) throw broken();
  return { people, invites };
}

// A name is a plain name, never an object property: `constructor` and `toString` are names too. Read and write the map by own keys only.
const keysOf = (s: Store, name: string): Key[] => (Object.hasOwn(s.people, name) ? s.people[name] : []);
function addKey(s: Store, name: string, key: Key): void {
  if (Object.hasOwn(s.people, name)) s.people[name].push(key);
  else Object.defineProperty(s.people, name, { value: [key], enumerable: true, writable: true, configurable: true }); // not `=`: a name like `__proto__` must stay a key
}

// One write at a time. Inside this process a queue; between processes (the bridge and `node bridge/enrol.ts`) a lock file.
// Each read-check-update-save runs alone, so nobody works from an old copy or saves over a newer one.
const LOCK_FILE = `${PASSKEY_FILE}.lock`;
const LOCK_WAIT_MS = 5_000;
const home = (p: string): string => p.replace(process.env.HOME ?? "\0", "~");

/**
 * Takes the lock (a file made with "wx": it exists or it does not), runs `fn`, and removes the lock. A lock that is there
 * is waited for, up to 5 s. It is never taken over by age: age does not show that the holder is dead. If it stays, the
 * owner deletes it by hand (the message says where). The lock holds our token, and is removed only while it still does.
 */
export async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const token = `${process.pid}.${randomBytes(8).toString("hex")}`;
  const until = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try { await writeFile(LOCK_FILE, token, { flag: "wx", mode: 0o600 }); break; }
    catch (e) {
      if ((e as NodeJS.ErrnoException)?.code !== "EEXIST") throw new SigninRefusal(503, "The passkey file cannot be locked, so changes are stopped.");
      if (Date.now() > until) throw new SigninRefusal(503, `The passkey file is busy. If the bridge and enrol.ts are both stopped, delete ${home(LOCK_FILE)} and try again.`);
      await new Promise((r) => setTimeout(r, 20 + randomInt(30)));
    }
  }
  let result: T;
  try { result = await fn(); }
  catch (e) { await release(token).catch(() => undefined); throw e; } // the real error is the one to report
  await release(token); // the write was done: a lock that cannot be removed is reported, the write is not repeated
  return result;
}

/** Removes our own lock. Gone already, or held by another token (deleted by hand): nothing to do. Any other failure: 503. */
async function release(token: string): Promise<void> {
  const stuck = () => new SigninRefusal(503, `The passkey store was updated, but its lock could not be removed. Delete ${home(LOCK_FILE)} after stopping the bridge and enrol.ts.`);
  let held: string;
  try { held = await readFile(LOCK_FILE, "utf8"); }
  catch (e) { if ((e as NodeJS.ErrnoException)?.code === "ENOENT") return; throw stuck(); }
  if (held !== token) return;
  try { await rm(LOCK_FILE); } catch (e) { if ((e as NodeJS.ErrnoException)?.code !== "ENOENT") throw stuck(); }
}

let chain: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(() => withLock(fn), () => withLock(fn));
  chain = run.then(() => undefined, () => undefined);
  return run;
}

async function save(s: Store): Promise<void> {
  const tmp = `${PASSKEY_FILE}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
    await chmod(tmp, 0o600);
    await rename(tmp, PASSKEY_FILE);
  } catch (e) { await rm(tmp, { force: true }); throw e; }
}

const hashCode = (code: string): string => createHash("sha256").update(code.replace(/[\s-]/g, "").toUpperCase()).digest("hex");

/** One-time code for one person to register a passkey. Run on this Mac by a person at the keyboard (bridge/enrol.ts). */
export const makeInvite = (name: string): Promise<string> => exclusive(() => makeInviteNow(name));
async function makeInviteNow(name: string): Promise<string> {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const code = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
  const s = await load();
  const now = Date.now();
  s.invites = s.invites.filter((i) => Date.parse(i.expires) > now && i.name !== name);
  s.invites.push({ name, hash: hashCode(code), expires: new Date(now + INVITE_MS).toISOString(), tries: 0 });
  await save(s);
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

/** True when at least one passkey is registered: from then on every change needs a signed-in session. Throws 503 when the file cannot be read. */
export async function signinOn(): Promise<boolean> {
  const s = await load();
  if (Object.values(s.people).some((k) => Array.isArray(k) && k.length > 0)) return true;
  return await passwordOn();
}

/** Is password sign-in set up (Goal 28)? Then sign-in is on too, as with the first passkey. An unreadable Cognito file stops changes with 503. */
export async function passwordOn(): Promise<boolean> {
  try { return (await loadCognito()) !== null; } catch (e) { if (e instanceof CognitoRefusal) throw new SigninRefusal(e.status, e.message); throw e; }
}

/** Which people have a passkey. Names only. */
export async function registered(): Promise<string[]> {
  const s = await load();
  return Object.entries(s.people).filter(([, k]) => Array.isArray(k) && k.length > 0).map(([n]) => n);
}

// ---------- challenges and sessions: in memory only, gone when the bridge stops ----------

const challenges = new Map<string, { name: string; kind: "get" | "create"; until: number }>();
const sessions = new Map<string, { name: string; until: number; method: "passkey" | "password"; since: number }>();

/** Drops challenges and sessions whose time is over. Runs for every new challenge and session, and once a minute. */
function prune(): void {
  const now = Date.now();
  for (const [c, v] of challenges) if (v.until < now) challenges.delete(c);
  for (const [t, v] of sessions) if (v.until < now) sessions.delete(t);
}
setInterval(prune, 60_000).unref();

function newOne(name: string, kind: "get" | "create"): string {
  prune();
  const now = Date.now();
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

/**
 * The one check of a one-time code, for both register steps. A wrong code counts, and the fifth cancels the invite.
 * Must run inside `exclusive`: it saves the new try count.
 */
async function checkInvite(s: Store, name: string, code: string): Promise<Invite> {
  const invite = s.invites.find((i) => i.name === name);
  if (!invite || Date.parse(invite.expires) < Date.now()) throw new SigninRefusal(403, "There is no valid code for this name. Ask for a new one.");
  if (invite.hash !== hashCode(code)) {
    invite.tries += 1;
    if (invite.tries >= MAX_TRIES) s.invites = s.invites.filter((i) => i !== invite);
    await save(s);
    throw new SigninRefusal(403, invite.tries >= MAX_TRIES ? "Too many wrong codes. The code was cancelled. Ask for a new one." : "The code is not right.");
  }
  return invite;
}

/** The routes under /api/signin. `origins`: the page addresses a passkey may come from. Returns the JSON answer. */
export const signinRoute = (path: string, body: Record<string, unknown>, people: Person[], origins: ReadonlySet<string>): Promise<unknown> =>
  // The password sign-in waits for Cognito and touches no passkey file, so it does not take the lock the passkey routes share.
  path === "/api/signin/password" ? passwordRoute(body, people) : exclusive(() => signinRouteNow(path, body, people, origins));

// Sign in with an e-mail and a password (Goal 28): Cognito says which e-mail it is, the people list says whether that person may act, and in which role.
async function passwordRoute(body: Record<string, unknown>, people: Person[]): Promise<unknown> {
  let email: string;
  try {
    const c = await loadCognito(); // an unreadable file is a 503, like the passkey file
    if (!c) throw new SigninRefusal(404, "Password sign-in is not set up. Run 'lab/lab.sh signin up'.");
    email = await passwordLogin(c, text(body.email, 200).trim(), text(body.password, 256));
  } catch (e) { if (e instanceof CognitoRefusal) throw new SigninRefusal(e.status, e.message); throw e; }
  const p = findByEmail(people, email);
  // Cognito knows this e-mail, but the page does not: the wrong person is refused, whoever they are.
  if (!p) throw new SigninRefusal(403, "This account is not on the people list of this page, so it may not act here.");
  return startSession(p, "password");
}

async function signinRouteNow(path: string, body: Record<string, unknown>, people: Person[], origins: ReadonlySet<string>): Promise<unknown> {
  const name = text(body.name, 80).trim();

  // Register: the first call checks the one-time code and gives a challenge; the second stores the public key.
  if (path === "/api/signin/enrol-challenge") {
    const p = personOf(people, name);
    await checkInvite(await load(), p.name, text(body.code, 40));
    return { challenge: newOne(p.name, "create"), rpId: RP_ID, rpName: RP_NAME, user: b64u(Buffer.from(p.name)), name: p.name };
  }
  if (path === "/api/signin/register") {
    const p = personOf(people, name);
    const s = await load();
    const invite = await checkInvite(s, p.name, text(body.code, 40));
    takeOne(text(body.challenge, 100), p.name, "create");
    const client = checkClientData(text(body.clientDataJSON), { type: "webauthn.create", challenge: text(body.challenge, 100), origins });
    if (client) throw new SigninRefusal(400, client);
    const id = text(body.credentialId, 1400), publicKey = text(body.publicKey, 400);
    const problem = id ? keyProblem(publicKey) : "The passkey cannot be read.";
    if (problem) throw new SigninRefusal(400, problem);
    if (Object.values(s.people).some((ks) => ks.some((k) => k.id === id))) throw new SigninRefusal(409, "This passkey is already registered.");
    s.invites = s.invites.filter((i) => i !== invite); // one use
    addKey(s, p.name, { id, publicKey, counter: 0, added: new Date().toISOString() });
    await save(s);
    return { ok: true, name: p.name };
  }

  // Sign in: a challenge for one name, then the passkey's answer.
  if (path === "/api/signin/challenge") {
    const p = personOf(people, name);
    const keys = keysOf(await load(), p.name);
    if (!keys.length) throw new SigninRefusal(403, "This person has no passkey yet. Ask for a code and register one.");
    return { challenge: newOne(p.name, "get"), rpId: RP_ID, credentialIds: keys.map((k) => k.id) };
  }
  if (path === "/api/signin/verify") {
    const p = personOf(people, name);
    const challenge = text(body.challenge, 100);
    takeOne(challenge, p.name, "get");
    const s = await load();
    const key = keysOf(s, p.name).find((k) => k.id === text(body.credentialId, 1400));
    // A passkey of another person, or none: the same answer, so a guess learns nothing.
    if (!key) throw new SigninRefusal(403, "This passkey does not belong to this name.");
    const r = checkAssertion(
      { clientDataJSON: text(body.clientDataJSON), authenticatorData: text(body.authenticatorData), signature: text(body.signature) },
      key, { type: "webauthn.get", challenge, origins }, RP_ID);
    if (r.problem) throw new SigninRefusal(403, r.problem);
    key.counter = r.counter;
    await save(s);
    return startSession(p, "passkey");
  }
  if (path === "/api/signin/out") { sessions.delete(text(body.token, 100)); return { ok: true }; }
  throw new SigninRefusal(404, "Not found.");
}

function startSession(p: Person, method: "passkey" | "password"): { token: string; name: string; role: Person["role"]; method: string; until: string } {
  const token = b64u(randomBytes(32));
  prune();
  sessions.set(token, { name: p.name, until: Date.now() + SESSION_MS, method, since: Date.now() });
  return { token, name: p.name, role: p.role, method, until: new Date(Date.now() + SESSION_MS).toISOString() };
}

/** How and since when the session of this token signed in (for the profile). Only for a token that still holds. */
export function sessionFacts(token: string): { method: string; since: string } | undefined {
  const s = sessions.get(token);
  return s && s.until >= Date.now() ? { method: s.method, since: new Date(s.since).toISOString() } : undefined;
}

/**
 * The sign-in gate of every change (used by the bridge's actorOf). Returns the signed-in person when sign-in is on, and
 * null when no passkey is registered (the Goal 8 name pick then applies). It never lets a request through by accident:
 * an unreadable passkey file or people list, while a passkey exists or may exist, stops the change.
 */
export async function whoPasses(list: { file: boolean; people: Person[]; problems?: string[] }, token: string): Promise<Person | null> {
  const on = await signinOn(); // throws 503 when the passkey file cannot be read
  if (!on) return null;
  if (!list.file) throw new SigninRefusal(503, "The people list cannot be read, but sign-in is on, so changes are stopped.");
  // A list that exists but cannot be used (bad JSON, empty, too big, wrong shape) is the same failure as a missing one: nobody could be found, so this is not "sign in first".
  if (!list.people.length) throw new SigninRefusal(503, `The people list cannot be read: ${list.problems?.[0] ?? "it has no names."} Sign-in is on, so changes are stopped. Fix the people list and try again.`);
  const person = sessionPerson(token.slice(0, 100), list.people);
  if (!person) throw new SigninRefusal(401, "Sign in first, at the top of the page.");
  return person;
}
