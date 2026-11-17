// The console's sign-in with an e-mail and a password (Goal 41, slice 5.0): every check of the old page's
// app/e2e/signin-password.spec.ts (Goal 28, Issue #166), with the console's Sign in drawer in place of the old page's
// form. Each window opens the console as http://localhost:<page port>, as the passkey spec does.
// The run brings its own files (lab/e2e.sh writes them into the evidence folder; ./ci.sh 7b did it first for the old
// page): the people list with a test password each, the fake Cognito, and one Cognito account that is not on the
// people list (DF_E2E_STRANGER). DF_E2E_SIGNIN=1 runs it, DF_E2E_LAB=1 comes from lab/e2e.sh.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { LAB, LOCAL, SERVER, SERVER_LOCAL, SHOTS, testPerson, type Who } from './kit.ts';

const [strangerEmail = '', strangerPassword = ''] = (process.env.DF_E2E_STRANGER ?? '').split(':');
test.skip(!LAB, 'Set DF_E2E_LAB=1 to run against the lab (lab/e2e.sh does).');
test.skip(
  !process.env.DF_E2E_SIGNIN,
  'Set DF_E2E_SIGNIN=1 to sign in with an e-mail and a password (lab/e2e.sh: DF_E2E_SIGNIN=1 does).',
);

const POST = { 'content-type': 'application/json', 'x-df-console': 'page' };
interface Meta {
  actor: { name: string; role: string };
  signedIn: boolean;
}
/** Who the console says the browser's session is. */
const meta = async (page: Page): Promise<Meta> =>
  (await (await page.request.get(`${SERVER_LOCAL}/v1/meta`)).json()) as Meta;

/** A browser window on the console as "localhost", signed out. */
async function window(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ baseURL: LOCAL })).newPage();
  await page.goto('/');
  return page;
}

/** The Sign in drawer, opened from the frame (the old page's "Sign in to approve" box). */
async function openSignIn(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('E-mail')).toBeVisible();
  return drawer;
}

/** The password form of an open drawer, sent as a person at the keyboard does it. */
async function signInWith(drawer: Locator, email: string, password: string): Promise<void> {
  await drawer.getByLabel('E-mail').fill(email);
  await drawer.getByLabel('Password').fill(password);
  await drawer.getByRole('button', { name: 'Sign in' }).click();
}

/** A person of the run signs in, and the frame names them (the page loads again after a sign-in). */
async function signInAs(page: Page, who: Who): Promise<void> {
  const p = testPerson(who);
  await signInWith(await openSignIn(page), p.email, p.password);
  await expect(page.getByRole('button', { name: new RegExp(who) })).toBeVisible({ timeout: 30_000 });
}

/** The profile, opened from the person's name in the header (Goal 42, M5 slice 5.1: FUTURE row 65). */
async function openProfile(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(page.locator('[data-part="profile-who"]')).toBeVisible();
}

test('lab: two people sign in with an e-mail and a password, each window is its own person; sign out ends it', async ({
  browser,
  request,
}) => {
  test.setTimeout(10 * 60_000);
  const ben = await window(browser);
  const mei = await window(browser);

  // 1. Password sign-in is on, so the page asks for it: there is no name pick at all. With no passkey yet, a person
  //    can still start the first passkey (the old page's register-open).
  await expect(ben.getByRole('combobox')).toHaveCount(0);
  const drawer = await openSignIn(ben);
  await expect(drawer.getByLabel('Password')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Register a passkey' })).toBeVisible();

  // 2. A wrong password is refused, in plain words, and no one is signed in.
  await signInWith(drawer, testPerson('Ben Tan').email, 'wrong-password');
  await expect(drawer.getByRole('alert')).toContainText('The e-mail or the password is wrong.');
  expect(await meta(ben)).toMatchObject({ signedIn: false });

  // 3. The run's own people sign in, each in a window of its own, and each window is its own person: the frame
  //    shows the name and the role of the people list, and never the other person's name.
  const benPerson = testPerson('Ben Tan');
  const meiPerson = testPerson('Mei Lin');
  await signInWith(drawer, benPerson.email, benPerson.password);
  await expect(ben.getByRole('button', { name: new RegExp(benPerson.name) })).toBeVisible({
    timeout: 30_000,
  });
  await signInAs(mei, 'Mei Lin');
  expect(await meta(ben)).toMatchObject({
    actor: { name: benPerson.name, role: benPerson.role },
    signedIn: true,
  });
  expect(await meta(mei)).toMatchObject({
    actor: { name: meiPerson.name, role: meiPerson.role },
    signedIn: true,
  });
  await expect(ben.locator('[data-part="person"]')).toContainText(benPerson.role);
  await expect(mei.locator('[data-part="person"]')).toContainText(meiPerson.role);
  await expect(mei.locator('[data-part="person"]')).not.toContainText(benPerson.name);
  // The profile: each person's own e-mail and how they signed in, and nothing of the other person.
  await openProfile(ben, benPerson.name);
  const benProfile = ben.locator('[data-part="profile-who"]');
  await expect(benProfile).toContainText(benPerson.email);
  await expect(benProfile).toContainText('an e-mail and a password');
  await expect(ben.locator('main')).not.toContainText(meiPerson.email);
  await openProfile(mei, meiPerson.name);
  const meiProfile = mei.locator('[data-part="profile-who"]');
  await expect(meiProfile).toContainText(meiPerson.email);
  await expect(meiProfile).toContainText('an e-mail and a password');
  await expect(mei.locator('main')).not.toContainText(benPerson.email);
  await ben.screenshot({ path: `${SHOTS}/s5-password-ben.png`, fullPage: true });
  await mei.screenshot({ path: `${SHOTS}/s5-password-mei.png`, fullPage: true });

  // 4. The session holds after a reload, and is the same person. Signing out ends it, and the page asks again.
  await ben.reload();
  expect(await meta(ben)).toMatchObject({ actor: { name: 'Ben Tan' }, signedIn: true });
  const cookie = (await ben.context().cookies()).find((c) => c.name.startsWith('df_console_session'));
  if (!cookie) throw new Error('Ben signed in, but the console set no session cookie.');
  await ben.getByRole('button', { name: /Ben Tan/ }).click();
  await ben.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(ben.getByRole('button', { name: 'Sign in' }).first()).toBeVisible({ timeout: 30_000 });
  expect(await meta(ben)).toMatchObject({ signedIn: false });
  // The old cookie is nobody: the console server ended the session, and asked the bridge to end it too.
  const stale = await request.get(`${SERVER}/v1/meta`, {
    headers: { cookie: `${cookie.name}=${cookie.value}` },
  });
  expect(((await stale.json()) as { signedIn: boolean }).signedIn).toBe(false);
  // The page cannot read the session at all (the old page kept a token in the page's own storage).
  expect(await ben.evaluate((name) => document.cookie.includes(name), cookie.name)).toBe(false);
  // Mei is not signed out by that.
  expect(await meta(mei)).toMatchObject({ actor: { name: 'Mei Lin' }, signedIn: true });
});

test('lab: an account the fake Cognito knows, but the people list does not, is refused', async ({
  browser,
}) => {
  test.skip(
    !strangerEmail || !strangerPassword,
    "Set DF_E2E_STRANGER (email:password) to the run's own Cognito account that is not on the people list.",
  );
  const page = await window(browser);
  const drawer = await openSignIn(page);
  await signInWith(drawer, strangerEmail, strangerPassword);
  // Cognito knows this e-mail, but the people list decides who may act here: the wrong person is refused, whoever they are.
  await expect(drawer.getByRole('alert')).toContainText('not on the people list');
  expect(await meta(page)).toMatchObject({ signedIn: false });
  // The same words as the console's own request: nothing of a person was created.
  const answer = await page.request.post(`${SERVER_LOCAL}/v1/automation/commands/promote`, {
    headers: { ...POST, 'idempotency-key': 'signin-test-0000000000' },
    data: { input: {} },
  });
  expect(answer.status()).toBe(403); // still nobody: a refused sign-in leaves no way to act
});
