import { appendFileSync, rmSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// Sign-in with an e-mail and a password, two people (Goal 28, Issue #166). Same set-up as signin.spec.ts (ci.sh step 8b), plus a fake Cognito
// (lab/tools/fake-cognito.ts) that DF_COGNITO_ENDPOINT points the REAL bridge at. No AWS. The Cognito file is written for this test only and removed after it,
// so the passkey test that runs next still starts with sign-in off.
test.skip(!process.env.DF_E2E_SIGNIN, "set DF_E2E_SIGNIN=1 (ci.sh step 8b)");

const PEOPLE = { asha: ["asha@example.test", "Asha-pass-1234"], mei: ["mei@example.test", "Mei-pass-5678"], stranger: ["stranger@example.test", "Stranger-pass-9"] };

async function person(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const base = process.env.DF_E2E_URL!;
  const ctx = await browser.newContext({ baseURL: base, storageState: { cookies: [], origins: [{ origin: new URL(base).origin, localStorage: [{ name: "defense-factory.mode", value: "lab" }] }] } });
  const page = await ctx.newPage();
  // The only thing faked besides Cognito: the health check asks AWS, and there is no AWS here.
  await ctx.route("**/api/health", (route) => route.fulfill({ json: { ok: true, mode: "LAB", approval: "HUMAN", approver: "Ops engineer (you)", region: "test", commandsSent: 0, role: null } }));
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  return { ctx, page };
}
async function login(page: Page, [email, password]: string[]) {
  await page.getByTestId("password-email").fill(email);
  await page.getByTestId("password-secret").fill(password);
  await page.getByTestId("password-go").click();
}

test("two people sign in with an e-mail and a password, each sees their own profile; the wrong person is refused", async ({ browser }) => {
  const cognito = process.env.DF_COGNITO_FILE!;
  const at = new Date().toISOString();
  // One line in the log that is Asha's, so the profile has something of hers to show and nothing of Mei's.
  appendFileSync(process.env.DF_LEDGER_FILE!, JSON.stringify({ type: "entry", entry: { id: "pw-test-1", at, kind: "replied", mode: "LAB", who: "Asha Rao (Ops engineer), signed in", what: "Reply sent for a notice", outcome: "Logged" } }) + "\n");
  writeFileSync(cognito, JSON.stringify({ clientId: process.env.DF_FAKE_COGNITO_CLIENT!, region: "ap-southeast-1" }));
  try {
    const asha = await person(browser), mei = await person(browser), other = await person(browser);

    // Sign-in is on (password sign-in counts), so the page asks for it: no name pick.
    await expect(asha.page.getByTestId("password-form")).toBeVisible();
    await expect(asha.page.getByTestId("person")).toHaveCount(0);
    // With password sign-in on and no passkey yet, a person can still start the first passkey (Issue #181 L2).
    await expect(asha.page.getByTestId("register-open")).toBeVisible();

    // A wrong password is refused, in plain words.
    await login(asha.page, [PEOPLE.asha[0], "wrong-password"]);
    await expect(asha.page.getByTestId("signin-note")).toContainText("The e-mail or the password is wrong.");
    await expect(asha.page.getByTestId("signed-in-as")).toHaveCount(0);

    // A person Cognito knows, but the people list does not: refused.
    await login(other.page, PEOPLE.stranger);
    await expect(other.page.getByTestId("signin-note")).toContainText("not on the people list");
    await expect(other.page.getByTestId("signed-in-as")).toHaveCount(0);

    // Asha and Mei sign in, each in a window of their own, and each sees their own profile.
    await login(asha.page, PEOPLE.asha);
    await expect(asha.page.getByTestId("signed-in-as")).toContainText("Asha Rao (Ops engineer) ✓ signed in");
    await login(mei.page, PEOPLE.mei);
    await expect(mei.page.getByTestId("signed-in-as")).toContainText("Mei Tan (Manager) ✓ signed in");

    await asha.page.getByTestId("profile-open").click();
    await expect(asha.page.getByTestId("profile-name")).toContainText("Asha Rao");
    await expect(asha.page.getByTestId("profile-role")).toHaveText("Ops engineer");
    await expect(asha.page.getByTestId("profile-email")).toHaveText(PEOPLE.asha[0]);
    await expect(asha.page.getByTestId("profile-method")).toContainText("e-mail and a password");
    await expect(asha.page.getByTestId("profile-actions")).toContainText("Reply sent for a notice");

    await mei.page.getByTestId("profile-open").click();
    await expect(mei.page.getByTestId("profile-name")).toContainText("Mei Tan");
    await expect(mei.page.getByTestId("profile-role")).toHaveText("Manager");
    await expect(mei.page.getByTestId("profile-email")).toHaveText(PEOPLE.mei[0]);
    await expect(mei.page.getByTestId("profile-none")).toBeVisible(); // nothing of Asha's is Mei's
    await expect(mei.page.getByText("Reply sent for a notice")).toHaveCount(0);

    // The session holds after a reload, and is the same person. Signing out ends it.
    await asha.page.reload();
    await expect(asha.page.getByTestId("signed-in-as")).toContainText("Asha Rao");
    await asha.page.getByTestId("sign-out").click();
    await expect(asha.page.getByTestId("password-form")).toBeVisible();
    await expect(asha.page.getByTestId("profile")).toHaveCount(0);
    for (const w of [asha, mei, other]) await w.ctx.close();
  } finally { rmSync(cognito, { force: true }); }
});
