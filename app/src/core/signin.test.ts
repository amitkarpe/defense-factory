// Safety rule (docs/TESTING.md): The asker never approves. Here: only the person with their own passkey signs in; a wrong part, a replay or a forged answer is refused.
// Goal 27 (Issue #151): the passkey check and the sign-in routes. A software passkey (P-256) stands in for the person's sensor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { b64u, checkAssertion, keyProblem } from "../../../bridge/webauthn.ts";

const ORIGIN = "http://localhost:4490", RP = "localhost";
const origins = new Set([ORIGIN]);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();

function passkey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { priv: privateKey, publicKey: b64u(publicKey.export({ type: "spki", format: "der" })) };
}
/** What a passkey sends for a challenge. `flags`: 0x05 = present and verified. */
function answer(priv: KeyObject, challenge: string, o: { origin?: string; rp?: string; flags?: number; counter?: number; type?: string } = {}) {
  const client = Buffer.from(JSON.stringify({ type: o.type ?? "webauthn.get", challenge, origin: o.origin ?? ORIGIN, crossOrigin: false }));
  const auth = Buffer.alloc(37);
  sha(o.rp ?? RP).copy(auth, 0);
  auth[32] = o.flags ?? 0x05;
  auth.writeUInt32BE(o.counter ?? 0, 33);
  const signature = sign("sha256", Buffer.concat([auth, sha(client)]), priv);
  return { clientDataJSON: b64u(client), authenticatorData: b64u(auth), signature: b64u(signature) };
}
const want = (challenge: string) => ({ type: "webauthn.get" as const, challenge, origins });

test("a good answer passes, and the counter is taken", () => {
  const k = passkey();
  const r = checkAssertion(answer(k.priv, "c1", { counter: 7 }), { publicKey: k.publicKey, counter: 3 }, want("c1"), RP);
  assert.deepEqual(r, { problem: "", counter: 7 });
});

test("each wrong part is refused with its own reason", () => {
  const k = passkey(), other = passkey();
  const key = { publicKey: k.publicKey, counter: 0 };
  const bad = (a: ReturnType<typeof answer>, w = want("c1")) => checkAssertion(a, key, w, RP).problem;
  assert.match(bad(answer(k.priv, "c1"), want("c2")), /not for this request/);
  assert.match(bad(answer(k.priv, "c1", { origin: "http://localhost:9999" })), /another web address/);
  assert.match(bad(answer(k.priv, "c1", { origin: "http://127.0.0.1:4490" })), /another web address/);
  assert.match(bad(answer(k.priv, "c1", { rp: "example.com" })), /another site/);
  assert.match(bad(answer(k.priv, "c1", { flags: 0x04 })), /not touched/);
  assert.match(bad(answer(k.priv, "c1", { flags: 0x01 })), /did not check who you are/);
  assert.match(bad(answer(k.priv, "c1", { type: "webauthn.create" })), /another kind/);
  assert.match(bad(answer(other.priv, "c1")), /does not match/); // signed by a key that is not the stored one
  const tampered = answer(k.priv, "c1"); tampered.signature = b64u(Buffer.from("not a signature"));
  assert.match(bad(tampered), /does not match/);
  assert.match(checkAssertion(answer(k.priv, "c1", { counter: 5 }), { ...key, counter: 5 }, want("c1"), RP).problem, /old/);
  assert.match(checkAssertion(answer(k.priv, "c1", { counter: 4 }), { ...key, counter: 5 }, want("c1"), RP).problem, /old/);
  assert.match(checkAssertion(answer(k.priv, "c1", { counter: 0 }), { ...key, counter: 5 }, want("c1"), RP).problem, /old/);
});

test("only an ES256 key can be stored", () => {
  assert.equal(keyProblem(passkey().publicKey), "");
  assert.match(keyProblem("AAAA"), /cannot be read/);
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "der" });
  assert.match(keyProblem(b64u(rsa)), /ES256/);
});

// ---- the routes, against a passkey file in a temp folder (DF_PASSKEY_FILE is read when the module loads) ----
const dir = mkdtempSync(join(tmpdir(), "df-signin-"));
process.env.DF_PASSKEY_FILE = join(dir, "passkeys.json");
process.env.DF_COGNITO_FILE = join(dir, "cognito.json"); // no file: password sign-in is off here, whatever this Mac has
const S = await import("../../../bridge/signin.ts");
const people = [{ name: "Asha Rao", role: "ops" as const }, { name: "Mei Tan", role: "manager" as const }];
const route = (path: string, body: Record<string, unknown>) => S.signinRoute(path, body, people, origins);
const refused = async (p: Promise<unknown>, status: number, words: RegExp) => assert.rejects(p, (e: Error & { status?: number }) => e.status === status && words.test(e.message));

/** Registers a passkey for `name` the way the page does, and returns the key. */
async function enrol(name: string) {
  const k = passkey();
  const code = await S.makeInvite(name);
  const c = await route("/api/signin/enrol-challenge", { name, code }) as { challenge: string };
  const client = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: ORIGIN }));
  const id = b64u(Buffer.from(`cred-${name}`));
  await route("/api/signin/register", { name, code, challenge: c.challenge, credentialId: id, publicKey: k.publicKey, clientDataJSON: b64u(client) });
  return { ...k, id };
}
async function signIn(name: string, who: { priv: KeyObject; id: string }, counter = 1) {
  const c = await route("/api/signin/challenge", { name }) as { challenge: string };
  return { c, body: { name, challenge: c.challenge, credentialId: who.id, ...answer(who.priv, c.challenge, { counter }) } };
}

test("the file holds public keys only, and nothing signs in before a passkey is registered", async () => {
  assert.equal(await S.signinOn(), false);
  await refused(route("/api/signin/challenge", { name: "Asha Rao" }), 403, /no passkey yet/);
  const asha = await enrol("Asha Rao");
  assert.equal(await S.signinOn(), true);
  const text = readFileSync(S.PASSKEY_FILE, "utf8");
  assert.ok(!text.includes("PRIVATE") && !text.includes(asha.priv.export({ type: "pkcs8", format: "pem" }).toString().split("\n")[1]));
  assert.equal(statSync(S.PASSKEY_FILE).mode & 0o777, 0o600);
});

test("a person signs in, and the session is that person's", async () => {
  const mei = await enrol("Mei Tan");
  const { body } = await signIn("Mei Tan", mei);
  const r = await route("/api/signin/verify", body) as { token: string; name: string; role: string };
  assert.equal(r.name, "Mei Tan");
  assert.equal(r.role, "manager");
  assert.equal(S.sessionPerson(r.token, people)?.name, "Mei Tan");
  assert.equal(S.sessionPerson("made-up", people), undefined);
  assert.equal(S.sessionPerson(r.token, people.filter((p) => p.name !== "Mei Tan")), undefined); // removed from the list: out at once
  await route("/api/signin/out", { token: r.token });
  assert.equal(S.sessionPerson(r.token, people), undefined);
});

test("the wrong person is refused: another person's passkey, a replay, a forged answer", async () => {
  const keys = JSON.parse(readFileSync(S.PASSKEY_FILE, "utf8")).people as Record<string, { id: string }[]>;
  const ashaId = keys["Asha Rao"][0].id, meiId = keys["Mei Tan"][0].id;
  assert.notEqual(ashaId, meiId);
  // Asha's passkey cannot sign in as Mei, even if Asha holds a good answer for her own challenge.
  const mei = { priv: passkey().priv, id: meiId };
  const { body } = await signIn("Mei Tan", mei);
  await refused(route("/api/signin/verify", { ...body, credentialId: ashaId }), 403, /does not belong/);
  // A signature by a key that is not Mei's stored key.
  const { body: b2 } = await signIn("Mei Tan", mei);
  await refused(route("/api/signin/verify", b2), 403, /does not match/);
  // A challenge is good once: the second use of the same one fails, and a challenge made for Asha is not good for Mei.
  const asha = { priv: passkey().priv, id: ashaId };
  const { c } = await signIn("Asha Rao", asha);
  await refused(route("/api/signin/verify", { name: "Mei Tan", challenge: c.challenge, credentialId: meiId, ...answer(mei.priv, c.challenge) }), 400, /too old or was used/);
  await refused(route("/api/signin/verify", { name: "Mei Tan", challenge: "never-made", credentialId: meiId, ...answer(mei.priv, "never-made") }), 400, /too old or was used/);
  await refused(route("/api/signin/challenge", { name: "Nobody" }), 400, /not on the people list/);
});

test("a registration code works once, for one name, and a wrong guess five times cancels it", async () => {
  const code = await S.makeInvite("Asha Rao");
  await refused(route("/api/signin/enrol-challenge", { name: "Mei Tan", code }), 403, /no valid code/); // the code of Asha is not Mei's
  for (let i = 1; i < 5; i++) await refused(route("/api/signin/enrol-challenge", { name: "Asha Rao", code: "WRONG-CODE-0000" }), 403, /not right/);
  await refused(route("/api/signin/enrol-challenge", { name: "Asha Rao", code: "WRONG-CODE-0000" }), 403, /cancelled/);
  await refused(route("/api/signin/enrol-challenge", { name: "Asha Rao", code }), 403, /no valid code/); // even the right code is dead now
  // One use: after a registration the same code is gone.
  const code2 = await S.makeInvite("Asha Rao");
  const c = await route("/api/signin/enrol-challenge", { name: "Asha Rao", code: code2 }) as { challenge: string };
  const client = b64u(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: "http://evil.example" })));
  await refused(route("/api/signin/register", { name: "Asha Rao", code: code2, challenge: c.challenge, credentialId: "x", publicKey: passkey().publicKey, clientDataJSON: client }), 400, /another web address/);
  const c2 = await route("/api/signin/enrol-challenge", { name: "Asha Rao", code: code2 }) as { challenge: string };
  const ok = b64u(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c2.challenge, origin: ORIGIN })));
  await route("/api/signin/register", { name: "Asha Rao", code: code2, challenge: c2.challenge, credentialId: "second-device", publicKey: passkey().publicKey, clientDataJSON: ok });
  await refused(route("/api/signin/enrol-challenge", { name: "Asha Rao", code: code2 }), 403, /no valid code/);
});

// ---- review fixes (PR 156): never fail open, one try count, one write at a time ----
import { copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync, readdirSync, utimesSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Runs `fn` with the passkey file replaced by `text` (or removed when null), then puts the real file back. */
async function withFile(text: string | null, fn: () => Promise<void>) {
  const keep = join(dir, "keep.json");
  copyFileSync(S.PASSKEY_FILE, keep);
  try {
    if (text === null) rmSync(S.PASSKEY_FILE); else writeFileSync(S.PASSKEY_FILE, text);
    await fn();
  } finally { renameSync(keep, S.PASSKEY_FILE); }
}
const peopleList = { file: true, people };

test("a passkey file that cannot be used stops every change: sign-in never turns itself off", async () => {
  const before = readFileSync(S.PASSKEY_FILE, "utf8");
  for (const bad of ["{ not json", "[]", "{}", '{"invites":[]}', '{"people":{}}', '{"people":null,"invites":[]}', '{"people":[]}', '{"people":{"Asha Rao":"x"}}', '{"people":{},"invites":{}}', "x".repeat(300 * 1024)]) {
    await withFile(bad, async () => {
      await refused(S.signinOn(), 503, /cannot be read/);
      await refused(S.whoPasses(peopleList, "any"), 503, /cannot be read/);
      await refused(S.whoPasses({ file: false, people: [], }, ""), 503, /cannot be read/);
      await refused(S.makeInvite("Asha Rao"), 503, /cannot be read/);
      await refused(route("/api/signin/challenge", { name: "Asha Rao" }), 503, /cannot be read/);
      assert.equal(readFileSync(S.PASSKEY_FILE, "utf8"), bad); // nothing was saved over it
    });
  }
  assert.equal(readFileSync(S.PASSKEY_FILE, "utf8"), before);
  // No file at all is the only "no passkeys": the name pick of Goal 8 stays.
  await withFile(null, async () => {
    assert.equal(await S.signinOn(), false);
    assert.equal(await S.whoPasses(peopleList, ""), null);
  });
});

test("the gate of every change: a missing people list does not let a request through while passkeys exist", async () => {
  await refused(S.whoPasses({ file: false, people: [] }, "anything"), 503, /people list cannot be read/);
  await refused(S.whoPasses(peopleList, ""), 401, /Sign in first/);
  await refused(S.whoPasses(peopleList, "made-up"), 401, /Sign in first/);
  const mei = await enrolAgain("Mei Tan");
  const { body } = await signIn("Mei Tan", mei, 9);
  const r = await route("/api/signin/verify", body) as { token: string };
  assert.equal((await S.whoPasses(peopleList, r.token))?.name, "Mei Tan");
  await route("/api/signin/out", { token: r.token });
});

/** Another passkey for a name that already has one (a second device). */
async function enrolAgain(name: string) {
  const k = passkey();
  const code = await S.makeInvite(name);
  const c = await route("/api/signin/enrol-challenge", { name, code }) as { challenge: string };
  const client = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: ORIGIN }));
  const id = b64u(Buffer.from(`cred-${name}-${Math.random()}`));
  await route("/api/signin/register", { name, code, challenge: c.challenge, credentialId: id, publicKey: k.publicKey, clientDataJSON: b64u(client) });
  return { ...k, id };
}

test("wrong codes sent straight to register count too, and five cancel the code", async () => {
  const code = await S.makeInvite("Asha Rao");
  const send = (c: string) => route("/api/signin/register", { name: "Asha Rao", code: c, challenge: "none", credentialId: "x", publicKey: "", clientDataJSON: "" });
  for (let i = 1; i < 5; i++) await refused(send("WRONG-CODE-0000"), 403, /not right/);
  await refused(send("WRONG-CODE-0000"), 403, /cancelled/);
  await refused(send(code), 403, /no valid code/); // the right code is dead, and says nothing else
});

test("two requests at once do not lose a try count or a new key", async () => {
  // Six wrong codes at once: exactly five are counted, the sixth finds the code gone.
  await S.makeInvite("Asha Rao");
  const six = await Promise.allSettled(Array.from({ length: 6 }, () => route("/api/signin/enrol-challenge", { name: "Asha Rao", code: "WRONG-CODE-0000" })));
  const words = six.map((r) => (r.status === "rejected" ? (r.reason as Error).message : "ok")).sort();
  assert.equal(words.filter((m) => /not right/.test(m)).length, 4);
  assert.equal(words.filter((m) => /cancelled/.test(m)).length, 1);
  assert.equal(words.filter((m) => /no valid code/.test(m)).length, 1);
  // Two people register at the same moment: both keys are in the file, and no temporary file is left.
  const before = JSON.parse(readFileSync(S.PASSKEY_FILE, "utf8")).people as Record<string, unknown[]>;
  const [a, m] = await Promise.all([enrolAgain("Asha Rao"), enrolAgain("Mei Tan")]);
  const after = JSON.parse(readFileSync(S.PASSKEY_FILE, "utf8")).people as Record<string, { id: string }[]>;
  assert.equal(after["Asha Rao"].length, before["Asha Rao"].length + 1);
  assert.equal(after["Mei Tan"].length, before["Mei Tan"].length + 1);
  assert.ok(after["Asha Rao"].some((k) => k.id === a.id) && after["Mei Tan"].some((k) => k.id === m.id));
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
});

test("the bridge and the enrol command (two processes) write the passkey file one at a time", async () => {
  // Two other processes and this one each make 12 invites at the same moment. With no lock, a process saves its old copy
  // over the others' and invites (or a cancelled invite) come back or go missing. With the lock, all 36 are in the file.
  const child = join(dir, "child.mjs");
  writeFileSync(child, `import { makeInvite } from ${JSON.stringify(new URL("../../../bridge/signin.ts", import.meta.url).href)};
const who = process.argv[2];
await Promise.all(Array.from({ length: 12 }, (_, i) => makeInvite(who + "-" + i)));`);
  const run = (who: string) => new Promise<void>((ok, bad) => {
    const p = spawn(process.execPath, [child, who], { env: { ...process.env, DF_PASSKEY_FILE: S.PASSKEY_FILE }, stdio: ["ignore", "inherit", "inherit"] });
    p.on("exit", (c) => (c === 0 ? ok() : bad(new Error(`child ${who} exit ${c}`))));
  });
  await Promise.all([run("race-a"), run("race-b"), Promise.all(Array.from({ length: 12 }, (_, i) => S.makeInvite(`race-p-${i}`)))]);
  const invites = JSON.parse(readFileSync(S.PASSKEY_FILE, "utf8")).invites as { name: string }[];
  for (const who of ["race-a", "race-b", "race-p"]) assert.equal(invites.filter((i) => i.name.startsWith(who + "-")).length, 12, who);
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp") || f.endsWith(".lock")), []);
});

test("a lock that someone holds is waited for; one that stays is never taken over, and the next operation still runs", async () => {
  const lock = `${S.PASSKEY_FILE}.lock`;
  writeFileSync(lock, "someone-else");
  setTimeout(() => rmSync(lock), 300);
  const t0 = Date.now();
  await S.makeInvite("Mei Tan");
  assert.ok(Date.now() - t0 >= 250, "it waited for the holder");
  // A lock that stays, even an old one, is not ours to remove: after 5 s the answer is 503 with the path to delete.
  writeFileSync(lock, "dead-process");
  const old = new Date(Date.now() - 3_600_000);
  utimesSync(lock, old, old);
  await refused(S.makeInvite("Mei Tan"), 503, /busy.*both stopped.*delete .*passkeys\.json\.lock/);
  assert.equal(readFileSync(lock, "utf8"), "dead-process"); // untouched
  // The failure did not break the queue: when the owner deletes the lock, the next operation runs.
  rmSync(lock);
  await S.makeInvite("Mei Tan");
  assert.deepEqual(readdirSync(dir).filter((f) => f.includes(".lock")), []);
});

test("the lock is removed only while it holds our token; a lock that cannot be removed is reported, and the queue still works", async () => {
  const lock = `${S.PASSKEY_FILE}.lock`;
  // Deleted by hand while we work: nothing to remove, no error.
  assert.equal(await S.withLock(async () => { rmSync(lock); return "done"; }), "done");
  // Another holder took the lock after a manual delete: it is not ours, so it stays.
  assert.equal(await S.withLock(async () => { rmSync(lock); writeFileSync(lock, "another-holder"); return "done"; }), "done");
  assert.equal(readFileSync(lock, "utf8"), "another-holder");
  rmSync(lock);
  // A release that fails (the lock became a folder, so it cannot be read or removed): 503 with the path, after the work was done.
  let ran = 0;
  await refused(S.withLock(async () => { ran++; rmSync(lock); mkdirSync(join(lock, "x"), { recursive: true }); }), 503, /updated, but its lock could not be removed.*stopping the bridge and enrol\.ts/);
  assert.equal(ran, 1); // not repeated
  rmSync(lock, { recursive: true });
  // The real error of the work wins over a failed release.
  await assert.rejects(S.withLock(async () => { rmSync(lock, { recursive: true }); mkdirSync(join(lock, "x"), { recursive: true }); throw new Error("work failed"); }), /work failed/);
  rmSync(lock, { recursive: true });
  await S.makeInvite("Mei Tan"); // the queue is usable after all of that
  assert.deepEqual(readdirSync(dir).filter((f) => f.includes(".lock")), []);
});

// ---- Issue #159: a name is a plain name; a people list that cannot be used fails closed with 503 ----
test("a person named like an object property (constructor, toString, valueOf, hasOwnProperty) can register and sign in", async () => {
  const odd = ["constructor", "toString", "valueOf", "hasOwnProperty"].map((name) => ({ name, role: "ops" as const }));
  const routeOdd = (path: string, body: Record<string, unknown>) => S.signinRoute(path, body, odd, origins);
  for (const { name } of odd) {
    const k = passkey();
    const code = await S.makeInvite(name);
    const c = await routeOdd("/api/signin/enrol-challenge", { name, code }) as { challenge: string };
    const client = b64u(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: ORIGIN })));
    const id = b64u(Buffer.from(`cred-${name}`));
    assert.deepEqual(await routeOdd("/api/signin/register", { name, code, challenge: c.challenge, credentialId: id, publicKey: k.publicKey, clientDataJSON: client }), { ok: true, name });
    // The key is stored under the name as a plain own key, and the person is listed.
    const stored = JSON.parse(readFileSync(S.PASSKEY_FILE, "utf8")).people as Record<string, { id: string }[]>;
    assert.ok(Object.hasOwn(stored, name) && stored[name].length === 1 && stored[name][0].id === id, name);
    assert.ok((await S.registered()).includes(name), name);
    // Sign in: a challenge that lists exactly this person's key, then the passkey's answer.
    const ch = await routeOdd("/api/signin/challenge", { name }) as { challenge: string; credentialIds: string[] };
    assert.deepEqual(ch.credentialIds, [id]);
    const r = await routeOdd("/api/signin/verify", { name, challenge: ch.challenge, credentialId: id, ...answer(k.priv, ch.challenge, { counter: 1 }) }) as { token: string; name: string };
    assert.equal(r.name, name);
    assert.equal(S.sessionPerson(r.token, odd)?.name, name);
  }
  // A name with no passkey is still "no passkey yet", not a crash from a built-in property.
  await refused(S.signinRoute("/api/signin/challenge", { name: "Kay Lim" }, [{ name: "Kay Lim", role: "ops" }, ...odd], origins), 403, /no passkey yet/);
});

test("a people list that exists but cannot be used stops every change with 503 and says why, not 401", async () => {
  const bad = (problem?: string) => ({ file: true, people: [], problems: problem ? [problem] : [] });
  await refused(S.whoPasses(bad("The people list is not valid JSON."), "a-real-looking-token"), 503, /people list cannot be read.*not valid JSON/);
  await refused(S.whoPasses(bad("The people list is larger than 64 KB. It was not read."), ""), 503, /cannot be read.*64 KB/);
  await refused(S.whoPasses(bad("The people list must be a list of names with a role."), ""), 503, /cannot be read.*must be a list/);
  await refused(S.whoPasses(bad(), ""), 503, /cannot be read.*no names/); // empty list
  // A usable list still says 401 for a person who is not signed in: that case is not changed.
  await refused(S.whoPasses({ file: true, people: [{ name: "Asha Rao", role: "ops" }], problems: [] }, "made-up"), 401, /Sign in first/);
});
