// Goal J, milestone 3 (#561): "Where it listens" on a missing patch. MOCK (the console's own sample: two sample servers, one read, one cut).
// A person who may ask presses "Look where it listens"; the drawer names the package's listeners (port and scope) for each server, says
// "Not read" for the server whose answer was cut, and always says that firewalls and security groups were not read. Light and dark
// pictures are compared. Nothing changes: the page shows the words only.
import { createHash } from 'node:crypto';
import { as, expect, findings, shot, test } from './kit.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

test('Where it listens: read, not read, and the limits, light and dark', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  const row = page.getByRole('listitem').filter({ hasText: 'sample-openssl' });
  await row.getByRole('button', { name: /^Explain sample-openssl/ }).click();
  const drawer = page.getByRole('dialog');
  const block = drawer.locator('[data-part="listens"]');
  await expect(block).toContainText('one read-only command each');
  await expect(block).not.toContainText('port 443');
  // Codex P2 on #564: the page names only the row's own servers, never the rest of the lab.
  const asked = page.waitForRequest((r) => r.url().includes('/v1/operations/listeners'));
  await block.locator('[data-action="listeners-read"]').click();
  const query = new URL((await asked).url()).searchParams.getAll('server');
  expect(query).toEqual(['sample-server-a', 'sample-server-b']);
  await expect(block).toContainText('sample-server-a: sample-proxy: port 443 (tcp), all addresses');
  await expect(block).toContainText('sample-server-a: sample-proxy: port 8443 (tcp), this machine only');
  await expect(block).toContainText('sample-server-b: Not read:');
  await expect(block).not.toContainText('sample-server-b: no listening');
  // Goal X (#613): the AWS network rules are read too. Server a: one rule lets the whole internet to 443; 8443 listens on this machine only.
  await expect(block).toContainText(
    'sample-server-a: sample-proxy: port 443 (tcp), all addresses. The network rules let the whole internet reach tcp 443',
  );
  await expect(block).toContainText('sgr-sample-https');
  await expect(block).toContainText(
    'sample-proxy: port 8443 (tcp), this machine only. tcp 8443 listens on this machine only',
  );
  await expect(block).toContainText(
    "The server's own socket table was read. Only AWS network rules were read",
  );
  await expect(block).toContainText('This does not say whether the program can be attacked.');
  await expect(block).not.toContainText(/\b(is|are) (reachable|exploitable|safe)\b/);
  // Goal R (#605): the same read answers Protection on the score card; what blocks the port stays not known.
  const card = drawer.locator('[data-part="review"]');
  await expect(card).toContainText('Protection: AWS network rules, read');
  await expect(card).toContainText('for IPv4 only');
  await expect(card).toContainText('A firewall on the server, a load balancer and IPv6 are not known.');
  await expect(card).not.toContainText(/exploitable|\bsafe\b/);
  await expect(card).toContainText('sample-server-a: sample-proxy: port 443 (tcp), all addresses');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'listens-light');
  const light = sha(await page.screenshot());
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'listens-dark');
  expect(sha(await page.screenshot())).not.toBe(light);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
});

test('Where it listens: a reader who may not ask sees no button', async ({ page }) => {
  await page.goto('/patching');
  const row = page.getByRole('listitem').filter({ hasText: 'sample-openssl' });
  await row.getByRole('button', { name: /^Explain sample-openssl/ }).click();
  await expect(page.getByRole('dialog').locator('[data-part="listens"]')).toHaveCount(0);
});
