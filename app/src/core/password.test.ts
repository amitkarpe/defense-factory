// Goal 28 (Issue #166): sign-in with an e-mail and a password through Amazon Cognito, against a fake Cognito (no AWS).
// The people list stays the authority: Cognito proves the e-mail, the list says who may act and in which role.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPeople } from "./people.ts";

const dir = mkdtempSync(join(tmpdir(), "df-password-"));
process.env.DF_PASSKEY_FILE = join(dir, "passkeys.json");
process.env.DF_COGNITO_FILE = join(dir, "cognito.json");
const CLIENT = "fakeclient0000";
const { startFakeCognito } = await import("../../../lab/tools/fake-cognito.ts");
const fake = await startFakeCognito({ "asha@example.test": "Asha-pass-1234", "mei@example.test": "Mei-pass-5678", "stranger@example.test": "Stranger-pass-9" }, CLIENT);
process.env.DF_COGNITO_ENDPOINT = fake.url;
const S = await import("../../../bridge/signin.ts");

const { people, problems } = readPeople({ people: [
  { name: "Asha Rao", role: "ops", email: "Asha@Example.test" },
  { name: "Mei Tan", role: "manager", email: "mei@example.test" },
  { name: "No Mail", role: "ops" },
] });
const origins = new Set(["http://localhost:4490"]);
const route = (path: string, body: Record<string, unknown>) => S.signinRoute(path, body, people, origins);
const refused = async (p: Promise<unknown>, status: number, re: RegExp) => { try { await p; assert.fail("was not refused"); } catch (e) { assert.ok(e instanceof S.SigninRefusal, String(e)); assert.equal((e as { status: number }).status, status); assert.match((e as Error).message, re); } };
const setUp = () => writeFileSync(process.env.DF_COGNITO_FILE!, JSON.stringify({ clientId: CLIENT, region: "ap-southeast-1" }));

test("the people list reads an e-mail per person, in lower case; a bad or repeated e-mail leaves the row out", () => {
  assert.deepEqual(problems, []);
  assert.equal(people[0].email, "asha@example.test");
  assert.equal(people[2].email, undefined);
  const r = readPeople({ people: [{ name: "A One", role: "ops", email: "a@x.test" }, { name: "B Two", role: "ops", email: "A@X.TEST" }, { name: "C Three", role: "ops", email: "not an address" }] });
  assert.deepEqual(r.people.map((p) => p.name), ["A One"]);
  assert.equal(r.problems.length, 2);
});

test("with no Cognito file, password sign-in is off and says so", async () => {
  rmSync(process.env.DF_COGNITO_FILE!, { force: true });
  assert.equal(await S.passwordOn(), false);
  await refused(route("/api/signin/password", { email: "asha@example.test", password: "Asha-pass-1234" }), 404, /not set up/);
});

test("two people sign in with their own e-mail and password and get their own session; the wrong person, a wrong password and a stranger are refused", async () => {
  setUp();
  assert.equal(await S.passwordOn(), true);
  assert.equal(await S.signinOn(), true); // password sign-in turns sign-in on, like the first passkey
  const asha = await route("/api/signin/password", { email: "Asha@Example.test", password: "Asha-pass-1234" }) as { token: string; name: string; role: string; method: string };
  const mei = await route("/api/signin/password", { email: "mei@example.test", password: "Mei-pass-5678" }) as { token: string; name: string; role: string; method: string };
  // Issue #181 L1: other letter case and spaces round the e-mail are the same person (the pool keeps it in lower case).
  assert.equal((await route("/api/signin/password", { email: "  MEI@Example.TEST ", password: "Mei-pass-5678" }) as { name: string }).name, "Mei Tan");
  assert.deepEqual([asha.name, asha.role, asha.method], ["Asha Rao", "ops", "password"]);
  assert.deepEqual([mei.name, mei.role, mei.method], ["Mei Tan", "manager", "password"]);
  assert.notEqual(asha.token, mei.token);
  // Each session is its own person, and every change then carries that name.
  assert.equal(S.sessionPerson(asha.token, people)?.name, "Asha Rao");
  assert.equal(S.sessionPerson(mei.token, people)?.name, "Mei Tan");
  assert.equal((await S.whoPasses({ file: true, people }, mei.token))?.role, "manager");
  assert.equal(S.sessionFacts(asha.token)?.method, "password");
  // A wrong password, and an e-mail that Cognito does not know: the same words.
  await refused(route("/api/signin/password", { email: "asha@example.test", password: "wrong" }), 401, /e-mail or the password is wrong/);
  await refused(route("/api/signin/password", { email: "nobody@example.test", password: "x" }), 401, /e-mail or the password is wrong/);
  await refused(route("/api/signin/password", { email: "", password: "" }), 400, /Type the e-mail/);
  // Cognito knows this person, the people list does not: refused, no session.
  await refused(route("/api/signin/password", { email: "stranger@example.test", password: "Stranger-pass-9" }), 403, /not on the people list/);
  // A person with no e-mail on the list cannot get in by password, even with a real pool user: nothing matches.
  assert.equal(people.find((p) => p.name === "No Mail")?.email, undefined);
});

test("every change needs a session once password sign-in is on", async () => {
  setUp();
  await refused(S.whoPasses({ file: true, people }, ""), 401, /Sign in first/);
  await refused(S.whoPasses({ file: true, people }, "made-up"), 401, /Sign in first/);
});

test("a Cognito file that cannot be read stops every change: sign-in never turns itself off", async () => {
  for (const bad of ["{ not json", "[]", '{"clientId":"x"}', '{"clientId":"fakeclient0000"}', '{"clientId":"../../etc","region":"ap-southeast-1"}']) {
    writeFileSync(process.env.DF_COGNITO_FILE!, bad);
    await refused(S.signinOn(), 503, /Cognito file cannot be read/);
    await refused(S.whoPasses({ file: true, people }, "any"), 503, /Cognito file cannot be read/);
    // The password route itself says 503 too, not a generic 502.
    await refused(route("/api/signin/password", { email: "asha@example.test", password: "Asha-pass-1234" }), 503, /Cognito file cannot be read/);
  }
});

test("Cognito down: a clear 502, no session", async () => {
  setUp();
  const keep = process.env.DF_COGNITO_ENDPOINT;
  process.env.DF_COGNITO_ENDPOINT = "http://127.0.0.1:1/";
  try { await refused(route("/api/signin/password", { email: "asha@example.test", password: "Asha-pass-1234" }), 502, /does not answer/); }
  finally { process.env.DF_COGNITO_ENDPOINT = keep; }
});

test("cleanup", () => { fake.server.close(); rmSync(dir, { recursive: true, force: true }); });
