// The console's sign-in with a passkey (Goal 41, slice 5.0): every check of the old page's app/e2e/signin.spec.ts
// (Goal 27, Issue #151), with the console's Sign in drawer in place of the old page's name pick and Register form.
// A passkey is tied to "localhost", so every window here opens the console as http://localhost:<page port>; the
// console's own session is one HttpOnly cookie, so it is read through the server's /v1/meta.
// The run brings its own files and one-time codes: lab/e2e.sh makes a people list, a fake Cognito, a passkey file of
// its own and two codes (`node bridge/enrol.ts`, as a person at the keyboard does; the console's own tests start no
// program, A10), and writes them into the evidence folder. ./ci.sh 7b did it first for the old page. DF_E2E_SIGNIN=1
// runs it, DF_E2E_LAB=1 comes from lab/e2e.sh.
// What the old page did and the console does not:
//  - A name pick before any passkey: in LIVE the console never takes a person from the page (M3 decision 1), so a
//    signed-out reader is "This Mac" and cannot act. Named here, not skipped.
//  - A session for one tab: the console's cookie is for the whole browser, so another tab is the same person.
//  - A broken passkey file: the console's source may not name the bridge's store, and the console's door asks only who
//    the session is (M3 decision 1). That check stays at the bridge's own gate, where it was enforced for the old page
//    too: app/src/core/signin.test.ts proves 503 on whoPasses and on every passkey route.
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { LAB, LOCAL, PAGE_PORT, SERVER, SERVER_LOCAL, SHOTS, testPerson } from './kit.ts';

const codes: Record<string, string> = {
  'Ben Tan': process.env.DF_E2E_CODE_BEN ?? '',
  'Mei Lin': process.env.DF_E2E_CODE_MEI ?? '',
};
test.skip(!LAB, 'Set DF_E2E_LAB=1 to run against the lab (lab/e2e.sh does).');
test.skip(
  !process.env.DF_E2E_SIGNIN,
  'Set DF_E2E_SIGNIN=1 to sign in with a passkey (lab/e2e.sh: DF_E2E_SIGNIN=1 does).',
);
test.skip(
  !codes['Ben Tan'] || !codes['Mei Lin'],
  'Set DF_E2E_CODE_BEN and DF_E2E_CODE_MEI to two one-time codes of the run (lab/e2e.sh asks for them).',
);

/** The console's own contract for a POST: the page's header and a JSON body. */
const POST = { 'content-type': 'application/json', 'x-df-console': 'page' };
/** One key for these checks: the request is refused at its input, so nothing is ever filed under it. */
const KEY = 'signin-test-0000000000';
const COOKIE = `df_console_session_${new URL(SERVER).port}`;
interface Meta {
  actor: { name: string; role: string };
  signedIn: boolean;
}
/** Who the console says the browser's session is: the old page read the same from its sessionStorage. */
const meta = async (page: Page): Promise<Meta> =>
  (await (await page.request.get(`${SERVER_LOCAL}/v1/meta`)).json()) as Meta;
/** A real change of the console, refused before it changes anything: an empty input names no fix type (400). */
const promote = (page: Page) =>
  page.request.post(`${SERVER_LOCAL}/v1/automation/commands/promote`, {
    headers: { ...POST, 'idempotency-key': KEY },
    data: { input: {} },
  });

/** A browser window on the console as "localhost", with a virtual passkey (Chrome's test authenticator: no sensor is touched). */
async function window(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL: LOCAL });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto('/');
  return { ctx, page };
}

/** The Sign in drawer, opened from the frame (the old page's "Sign in to approve" box). */
async function openSignIn(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('E-mail')).toBeVisible();
  return drawer;
}

/** The profile, opened from the person's name in the header (Goal 42, M5 slice 5.1: FUTURE row 65). */
async function openProfile(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(page.locator('[data-part="profile-who"]')).toBeVisible();
}

/** A new passkey with a one-time code, then a sign-in with it (the old page's Register form and its name pick). */
async function register(page: Page, name: string, code: string): Promise<void> {
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Your name, as on the people list').fill(name);
  await drawer.getByLabel('One-time code').fill(code);
  await drawer.getByRole('button', { name: 'Register a passkey' }).click();
  await expect(drawer.getByRole('status')).toContainText('Your passkey is registered');
  await drawer.getByRole('button', { name: 'Use my passkey' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible({ timeout: 30_000 });
}

/** One passkey's answer to a challenge, made in the window (the old spec's step 4 made it in the page too). */
async function assertion(
  page: Page,
  challenge: string,
  ids: string[],
): Promise<{ credentialId: string; clientDataJSON: string; authenticatorData: string; signature: string }> {
  return page.evaluate(
    async ({ challenge, ids }) => {
      const raw = (s: string) =>
        Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const b64u = (b: ArrayBuffer) =>
        btoa(String.fromCharCode(...new Uint8Array(b)))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');
      const mine = (await navigator.credentials.get({
        publicKey: {
          challenge: raw(challenge),
          rpId: 'localhost',
          userVerification: 'required',
          allowCredentials: ids.map((id) => ({ type: 'public-key' as const, id: raw(id) })),
        },
      })) as PublicKeyCredential;
      const r = mine.response as AuthenticatorAssertionResponse;
      return {
        credentialId: mine.id,
        clientDataJSON: b64u(r.clientDataJSON),
        authenticatorData: b64u(r.authenticatorData),
        signature: b64u(r.signature),
      };
    },
    { challenge, ids },
  );
}

test('lab: two people register a passkey and sign in; the wrong person is refused', async ({
  browser,
  request,
}) => {
  test.setTimeout(10 * 60_000);
  const benPerson = testPerson('Ben Tan');
  const meiPerson = testPerson('Mei Lin');
  const ben = await window(browser);
  const mei = await window(browser);
  /** One sign-in step of the bridge, through the console's own route (the console passes its answer on). */
  const ask = (step: string, body: object) =>
    request.post(`${SERVER}/v1/session/${step}`, { headers: POST, data: body });
  const challenge = async (name: string) => {
    const r = await ask('challenge', { name });
    expect(r.status()).toBe(200);
    return (await r.json()) as { challenge: string; credentialIds: string[] };
  };
  const claim = (name: string, challengeId: string, proof: Awaited<ReturnType<typeof assertion>>) =>
    ask('verify', { name, challenge: challengeId, ...proof });

  // 1. No passkey yet. The console has no name pick (the old page's picker): the reader is "This Mac", the frame
  //    asks to sign in, and a change needs a person. A wrong one-time code is refused, in the bridge's own words.
  expect(await meta(ben.page)).toMatchObject({ actor: { name: 'This Mac' }, signedIn: false });
  await expect(ben.page.getByRole('combobox')).toHaveCount(0);
  expect((await promote(ben.page)).status()).toBe(403); // a reader may not act
  const drawer = await openSignIn(ben.page);
  // A name with no code yet (the run asks for Ben's and Mei's only), as the old page's first attempt was.
  await drawer.getByLabel('Your name, as on the people list').fill('Dev Kumar');
  await drawer.getByLabel('One-time code').fill('AAAA-BBBB-CCCC');
  await drawer.getByRole('button', { name: 'Register a passkey' }).click();
  await expect(drawer.getByRole('alert')).toContainText(/no valid code/);
  // Ben, the run's ops person, registers the first passkey with the run's code, then signs in with it.
  await register(ben.page, benPerson.name, codes[benPerson.name]);
  // Signed in: the frame names the person and the role of the people list (the old page's "Ops engineer ✓ signed in").
  expect(await meta(ben.page)).toMatchObject({
    actor: { name: benPerson.name, role: benPerson.role },
    signedIn: true,
  });
  await expect(ben.page.locator('[data-part="person"]')).toContainText(benPerson.role);
  await ben.page.screenshot({ path: `${SHOTS}/s5-passkey-ben.png`, fullPage: true });

  // 2. Mei, a manager, in another window: the page asks for a sign-in, not for a name. Register, sign in.
  await mei.page.reload();
  await expect(mei.page.getByRole('button', { name: 'Sign in' }).first()).toBeVisible();
  await openSignIn(mei.page);
  await register(mei.page, meiPerson.name, codes[meiPerson.name]);
  expect(await meta(mei.page)).toMatchObject({
    actor: { name: meiPerson.name, role: meiPerson.role },
    signedIn: true,
  });

  // The profile of each person: the e-mail of the run's people list and the passkey words, and nothing of the other.
  await openProfile(ben.page, benPerson.name);
  const benProfile = ben.page.locator('[data-part="profile-who"]');
  await expect(benProfile).toContainText(benPerson.email);
  await expect(benProfile).toContainText('a passkey');
  await expect(ben.page.locator('main')).not.toContainText(meiPerson.email);
  await openProfile(mei.page, meiPerson.name);
  const meiProfile = mei.page.locator('[data-part="profile-who"]');
  await expect(meiProfile).toContainText(meiPerson.email);
  await expect(meiProfile).toContainText('a passkey');
  await expect(mei.page.locator('main')).not.toContainText(benPerson.email);

  // 3. A session is its person, and nobody else. The old page's name header is ignored in LIVE: Ben's session with
  //    Mei's name is still Ben. A made-up session, or none, is nobody, so only a real sign-in passes a change's gate.
  const forged = await ben.page.request.get(`${SERVER_LOCAL}/v1/meta`, {
    headers: { 'x-df-person': encodeURIComponent(meiPerson.name) },
  });
  expect(((await forged.json()) as { actor: unknown }).actor).toEqual({
    name: benPerson.name,
    role: benPerson.role,
  });
  for (const page of [ben.page, mei.page]) expect((await promote(page)).status()).toBe(400); // the answer is about the request
  const invented = await request.get(`${SERVER}/v1/meta`, { headers: { cookie: `${COOKIE}=made-up` } });
  expect(await invented.json()).toMatchObject({ actor: { name: 'This Mac' }, signedIn: false });

  // 4. Ben's passkey cannot sign in as Mei: the answer is real (Ben's key signed it), the name is not its own.
  //    Then a good sign-in by Ben is used a second time: refused.
  const meiKeys = await challenge(meiPerson.name);
  const benKeys = await challenge(benPerson.name);
  const asMei = await claim(
    meiPerson.name,
    meiKeys.challenge,
    await assertion(ben.page, meiKeys.challenge, benKeys.credentialIds),
  );
  expect(asMei.status()).toBe(403);
  expect(((await asMei.json()) as { error: string }).error).toMatch(/does not belong/);
  const again = await challenge(benPerson.name);
  const proof = await assertion(ben.page, again.challenge, again.credentialIds);
  expect((await claim(benPerson.name, again.challenge, proof)).status()).toBe(200);
  const replay = await claim(benPerson.name, again.challenge, proof);
  expect(replay.status()).toBe(400);
  expect(((await replay.json()) as { error: string }).error).toMatch(/too old or was used/);

  // 5. A reload keeps the session and the person. The console's session is one cookie for the browser (M3 decision
  //    1), not the old page's token for one tab: another tab is the same person, and another browser is its own
  //    (Mei's window is Mei). The page cannot read the session at all: it is an HttpOnly cookie.
  await ben.page.reload();
  expect(await meta(ben.page)).toMatchObject({ actor: { name: benPerson.name }, signedIn: true });
  const tab = await ben.ctx.newPage();
  await tab.goto('/');
  await expect(tab.getByRole('button', { name: new RegExp(benPerson.name) })).toBeVisible();
  expect(await meta(tab)).toMatchObject({ actor: { name: benPerson.name }, signedIn: true });
  await tab.close();
  expect(await ben.page.evaluate((name) => document.cookie.includes(name), COOKIE)).toBe(false);

  // 6. Sign out ends the session at the console server, which ends it at the bridge: the cookie of the window is
  //    nobody afterwards, and Mei is not signed out by it.
  const cookie = (await ben.ctx.cookies()).find((c) => c.name === COOKIE);
  if (!cookie) throw new Error('Ben signed in, but the console set no session cookie.');
  await ben.page.getByRole('button', { name: new RegExp(benPerson.name) }).click();
  await ben.page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(ben.page.getByRole('button', { name: 'Sign in' }).first()).toBeVisible({ timeout: 30_000 });
  const stale = await ben.page.request.get(`${SERVER_LOCAL}/v1/meta`, {
    headers: { cookie: `${COOKIE}=${cookie.value}` },
  });
  expect(await stale.json()).toMatchObject({ actor: { name: 'This Mac' }, signedIn: false });
  expect(await meta(mei.page)).toMatchObject({ actor: { name: meiPerson.name }, signedIn: true });
  await mei.page.screenshot({ path: `${SHOTS}/s5-passkey-mei.png`, fullPage: true });

  // 7. Opened as 127.0.0.1 a passkey cannot be used (it is tied to "localhost"): the drawer says so and its button is off.
  const ip = await (await browser.newContext()).newPage();
  await ip.goto(`http://127.0.0.1:${PAGE_PORT}/`);
  const ipDrawer = await openSignIn(ip);
  await expect(ipDrawer).toContainText('Passkeys need this page opened as http://localhost');
  await expect(ipDrawer.getByRole('button', { name: 'Use my passkey' })).toBeDisabled();
  await ip.close();
  await ben.ctx.close();
  await mei.ctx.close();
});
