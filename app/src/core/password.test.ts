// Safety rule (docs/TESTING.md): Auth fails closed: a Cognito file that cannot be read stops every change; no session without a password.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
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
