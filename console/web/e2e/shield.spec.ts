// Goal Y (#619): "Shield (not a fix)" on a missing patch of a service that is on the shield list. MOCK: the console's own sample, with the card's
// first package renamed "httpd" on the way to the page. The look shows the exact change, says the flaw stays, offers "Ask to shield", and the ask
// posts the plan's own words. In MOCK the approval cannot change anything. A package that is not on the list gets no panel.
import { as, expect, test } from './kit.ts';

test('Shield: the look shows the exact change and says it is not a fix; a package off the list has no panel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  // Two rows of our own, made from the card's first row: one on the list, one off it (the sample data may hold only one package).
  const other = 'sample-other-package';
  await page.route('**/v1/operations/patching', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { missing: { name: string }[] };
    // Whole rows of our own, so the page draws them whatever the sample holds.
    const row = {
      version: '1.0-1',
      severity: 'Important',
      security: true,
      cves: [],
      servers: ['sample-server-a', 'sample-server-b'],
    };
    body.missing = [
      { ...row, name: 'httpd' },
      { ...row, name: other },
    ];
    await route.fulfill({ response, json: body });
  });
  await page.goto('/patching');
  // The page settles first (the rows are drawn), so the person switch is not replaced under the click.
  await expect(page.getByRole('listitem').filter({ hasText: 'httpd' }).first()).toBeVisible({
    timeout: 60_000,
  });
  await as(page, 'Ben Tan');
  await page
    .getByRole('listitem')
    .filter({ hasText: other })
    .getByRole('button', { name: new RegExp(`^Explain ${other}`) })
    .first()
    .click();
  await expect(page.getByRole('dialog').locator('[data-part="shield"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const row = page.getByRole('listitem').filter({ hasText: 'httpd' });
  await row.getByRole('button', { name: /^Explain httpd/ }).click();
  const block = page.getByRole('dialog').locator('[data-part="shield"]');
  await expect(block).toContainText('A shield is a stop-gap, not a fix');
  const asked = page.waitForRequest((r) => r.url().includes('/v1/operations/shield'));
  await block.locator('[data-action="shield-look"]').click();
  const url = new URL((await asked).url());
  expect(url.searchParams.get('service')).toBe('httpd');
  await expect(block).toContainText(
    'Shield sample-server-a: stop and disable httpd and remove the inbound rule tcp 8080 from 192.0.2.0/24',
  );
  await expect(block).toContainText('The flaw stays in the package.');
  await expect(block).toContainText('A shield is not a fix.');
  await expect(block).not.toContainText(/\bfixed\b|\bsafe\b/i);
  const post = page.waitForRequest((r) => r.url().includes('/v1/operations/commands/shield-apply'));
  await block.locator('[data-action="shield-ask"]').first().click();
  const body = (await post).postDataJSON() as { input: { planId: string; what: string } };
  expect(body.input.what).toBe(
    'Shield sample-server-a: stop and disable httpd and remove the inbound rule tcp 8080 from 192.0.2.0/24',
  );
  expect(body.input.planId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(block).toContainText('Asked. A manager who did not ask decides, in Approvals.');
});
