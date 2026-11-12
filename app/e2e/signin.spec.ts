import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// Real sign-in with passkeys, two people (Goal 27, Issue #151). Runs only when asked: DF_E2E_SIGNIN=1, the page opened as
// http://localhost:PORT, and the REAL bridge started with DF_PEOPLE_FILE and DF_PASSKEY_FILE in a temp folder (ci.sh step 8b does it).
// There is no AWS: the bridge starts without it, and everything here is decided before AWS is asked. Each person is a
// separate browser window with a virtual passkey of its own (Chrome's test authenticator: no sensor is touched).
test.skip(!process.env.DF_E2E_SIGNIN, "set DF_E2E_SIGNIN=1 (ci.sh step 8b)");

const post = { "x-defense-factory": "page", "content-type": "application/json" };

async function person(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const base = process.env.DF_E2E_URL!;
  const ctx = await browser.newContext({ baseURL: base, storageState: { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: "defense-factory.mode", value: "lab" }] }] } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  // The only thing faked: the health check asks AWS, and there is no AWS here. Everything else is the real bridge.
  await ctx.route("**/api/health", (route) => route.fulfill({ json: { ok: true, mode: "LAB", approval: "HUMAN", approver: "Ops engineer (you)", region: "test", commandsSent: 0, role: null } }));
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  return { ctx, page };
}

/** The one-time code, asked the way a person at the keyboard does it: `node bridge/enrol.ts "Name"`. */
const codeFor = (name: string): string => /\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(execFileSync("node", ["../bridge/enrol.ts", name], { env: process.env, encoding: "utf8" }))![0];

const index = (name: string) => (name === "Asha Rao" ? 0 : 1); // the order of the people list that ci.sh writes
async function register(page: Page, name: string, code: string) {
  await page.getByTestId("register-open").click();
  await page.getByTestId("signin-name").selectOption({ index: index(name) });
  await page.getByTestId("register-code").fill(code);
  await page.getByTestId("register-go").click();
  await expect(page.getByTestId("signin-note")).toContainText(`Passkey registered for ${name}`);
}
async function signIn(page: Page, name: string) {
  await expect(page.getByTestId("signin-go")).toBeVisible();
  await page.getByTestId("signin-name").selectOption({ index: index(name) });
  await page.getByTestId("signin-go").click();
}
const tokenOf = (page: Page) => page.evaluate(() => sessionStorage.getItem("defense-factory.session") ?? "");
const promote = (page: Page, headers: Record<string, string>) => page.request.post("/api/earned/promote", { headers: { ...post, ...headers }, data: {} });

test("two people register a passkey and sign in; the wrong person is refused", async ({ browser }) => {
  const asha = await person(browser), mei = await person(browser);

  // 1. No passkey yet: the old name pick works (Goal 8). Asha registers the first passkey with a one-time code. A wrong code is refused.
  await expect(asha.page.getByTestId("person")).toBeVisible();
  await asha.page.getByTestId("register-open").click();
  await asha.page.getByTestId("register-code").fill("AAAA-BBBB-CCCC");
  await asha.page.getByTestId("register-go").click();
  await expect(asha.page.getByTestId("signin-note")).toContainText(/no valid code/);
  await asha.page.getByTestId("register-open").click();
  await register(asha.page, "Asha Rao", codeFor("Asha Rao"));
  // From now on a person must sign in: the name pick is gone.
  await expect(asha.page.getByTestId("person")).toHaveCount(0);
  await expect(asha.page.getByText("Sign in to approve")).toBeVisible();
  await signIn(asha.page, "Asha Rao");
  await expect(asha.page.getByTestId("signed-in-as")).toContainText("Asha Rao (Ops engineer) ✓ signed in");

  // 2. Mei, a manager, in another window: the page sees that sign-in is on. Register, sign in.
  await mei.page.reload();
  await expect(mei.page.getByText("Sign in to approve")).toBeVisible();
  await expect(mei.page.getByTestId("signin-go")).toBeVisible();
  await register(mei.page, "Mei Tan", codeFor("Mei Tan"));
  await signIn(mei.page, "Mei Tan");
  await expect(mei.page.getByTestId("signed-in-as")).toContainText("Mei Tan (Manager) ✓ signed in");
  const [ashaToken, meiToken] = [await tokenOf(asha.page), await tokenOf(mei.page)];
  expect(ashaToken).not.toBe("");
  expect(meiToken).not.toBe(ashaToken);

  // 3. The wrong person is refused, asked of the real bridge. No session, and a forged name, are not people.
  for (const headers of [{}, { "x-df-person": encodeURIComponent("Mei Tan") }, { "x-df-session": "made-up" }, { "x-df-session": "", "x-df-person": encodeURIComponent("Asha Rao") }]) {
    const r = await promote(asha.page, headers);
    expect(r.status()).toBe(401);
    expect(((await r.json()) as { error: string }).error).toMatch(/Sign in first/);
  }
  // A session is its person, and nobody else: Asha's session with Mei's name in the old header is still Asha.
  const who = async (token: string, extra: Record<string, string> = {}) => (await (await asha.page.request.post("/api/signin/me", { headers: { ...post, "x-df-session": token, ...extra }, data: {} })).json()) as { name: string; role: string };
  expect(await who(ashaToken, { "x-df-person": encodeURIComponent("Mei Tan") })).toMatchObject({ name: "Asha Rao", role: "ops" });
  expect(await who(meiToken)).toMatchObject({ name: "Mei Tan", role: "manager" });
  // Both sessions pass the gate of a real change (the answer after it is about the request, not about who sent it).
  expect((await promote(asha.page, { "x-df-session": ashaToken, "x-df-person": encodeURIComponent("Mei Tan") })).status()).not.toBe(401);
  expect((await promote(asha.page, { "x-df-session": meiToken })).status()).not.toBe(401);

  // 4. Asha's passkey cannot sign in as Mei. The answer is real (Asha's sensor signed it), the name is not hers.
  const cross = await asha.page.evaluate(async () => {
    const api = async (path: string, body: unknown) => { const r = await fetch(path, { method: "POST", headers: { "x-defense-factory": "page", "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() as Record<string, string> }; };
    const b64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const ashaC = (await api("/api/signin/challenge", { name: "Asha Rao" })).json as unknown as { challenge: string; credentialIds: string[] };
    const meiC = (await api("/api/signin/challenge", { name: "Mei Tan" })).json as unknown as { challenge: string };
    const get = async (challenge: string, ids: string[]) => await navigator.credentials.get({ publicKey: { challenge: raw(challenge), rpId: "localhost", userVerification: "required", allowCredentials: ids.map((id) => ({ type: "public-key" as const, id: raw(id) })) } }) as PublicKeyCredential;
    const mine = await get(meiC.challenge, ashaC.credentialIds); // Asha's passkey signs Mei's challenge
    const r = mine.response as AuthenticatorAssertionResponse;
    const claim = (name: string, c: string, cred: PublicKeyCredential, a: AuthenticatorAssertionResponse) => api("/api/signin/verify", { name, challenge: c, credentialId: cred.id, clientDataJSON: b64u(a.clientDataJSON), authenticatorData: b64u(a.authenticatorData), signature: b64u(a.signature) });
    const asMei = await claim("Mei Tan", meiC.challenge, mine, r);
    // A good sign-in by Asha is used a second time: refused.
    const again = (await api("/api/signin/challenge", { name: "Asha Rao" })).json as unknown as { challenge: string };
    const c2 = await get(again.challenge, ashaC.credentialIds), a2 = c2.response as AuthenticatorAssertionResponse;
    const first = await claim("Asha Rao", again.challenge, c2, a2), replay = await claim("Asha Rao", again.challenge, c2, a2);
    return { asMei, first: first.status, replay };
  });
  expect(cross.asMei.status).toBe(403);
  expect(cross.asMei.json.error).toMatch(/does not belong/);
  expect(cross.first).toBe(200);
  expect(cross.replay.status).toBe(400);
  expect(cross.replay.json.error).toMatch(/too old or was used/);

  // 5. A reload keeps the session of this window only. Another window has its own.
  await asha.page.reload();
  await expect(asha.page.getByTestId("signed-in-as")).toContainText("Asha Rao");
  const fresh = await asha.ctx.newPage();
  await fresh.goto("/");
  await expect(fresh.getByTestId("sign-in")).toBeVisible();
  await expect(fresh.getByTestId("signed-in")).toHaveCount(0);
  await fresh.close();

  // 6. Sign out ends the session at the bridge, not only on the page.
  await asha.page.getByTestId("sign-out").click();
  await expect(asha.page.getByText("Sign in to approve")).toBeVisible();
  expect((await promote(asha.page, { "x-df-session": ashaToken })).status()).toBe(401);
  expect((await promote(mei.page, { "x-df-session": meiToken })).status()).not.toBe(401); // Mei is not signed out by that

  // 6b. A passkey file that cannot be read stops every change (it never turns sign-in off), even for a valid session.
  const passkeyFile = process.env.DF_PASSKEY_FILE!, good = readFileSync(passkeyFile, "utf8");
  try {
    writeFileSync(passkeyFile, "{ broken");
    for (const headers of [{ "x-df-session": meiToken }, { "x-df-person": encodeURIComponent("Mei Tan") }, {}]) {
      const r = await promote(mei.page, headers);
      expect(r.status()).toBe(503);
      expect(((await r.json()) as { error: string }).error).toMatch(/cannot be read/);
    }
  } finally { writeFileSync(passkeyFile, good, { mode: 0o600 }); }
  expect((await promote(mei.page, { "x-df-session": meiToken })).status()).not.toBe(503);

  // 7. Opened as 127.0.0.1 a passkey cannot be used (it is tied to "localhost"): the page says so and the button is off.
  const ip = await asha.ctx.newPage();
  await ip.addInitScript(() => localStorage.setItem("defense-factory.mode", "lab")); // another address is another storage
  await ip.goto(process.env.DF_E2E_URL!.replace("localhost", "127.0.0.1"));
  await expect(ip.getByTestId("signin-host")).toContainText("localhost");
  await expect(ip.getByTestId("signin-go")).toBeDisabled();
  await ip.close();
  await asha.ctx.close(); await mei.ctx.close();
});
