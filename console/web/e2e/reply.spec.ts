// The reply page for the sender of a notice (Goal 42, M1 slice 1.1; FUTURE rows 45 and 50): its status, one block
// per row, the "same as" note, and the 72-hour and 7-day clock of a critical notice. The server's answer is proven
// against replyFor and clockFor in a unit test that is deleted (docs/TESTING.md); here the page reads an answer with no log and no lab.
import { expect, findings, shot, test } from './kit.ts';

/** A notice that is still open, with no clock: the reply of an ordinary notice. */
const open = {
  reply: {
    file: 'advisory-sample.csv',
    receivedAt: '2026-11-15T02:00:00.000Z',
    mode: 'MOCK',
    lines: [
      {
        outcome: 'fix',
        name: 'openssl',
        cves: ['CVE-2023-1111'],
        appliesTo: '2 servers: srv-a, srv-b. Fix: openssl 3.0.7.',
        done: 'Waiting for approval. Nothing has run yet.',
        closed: false,
      },
      {
        outcome: 'hosted',
        name: 'Confluence',
        cves: ['CVE-2023-2222'],
        appliesTo: 'It is run by another team.',
        done: 'A person confirmed that no action is needed. Nothing was changed.',
        closed: true,
        at: '2026-11-15T03:00:00.000Z',
        by: 'Ben Tan',
      },
    ],
    closed: false,
  },
  clock: null,
};

/** A critical notice that has just arrived: both clocks run. */
const critical = {
  reply: {
    file: 'critical-notice.csv',
    receivedAt: '2026-11-16T01:00:00.000Z',
    mode: 'MOCK',
    sameAs: {
      dropId: 'd-0',
      file: 'earlier-notice.csv',
      at: '2026-11-01T02:00:00.000Z',
      reason: 'The AI agent read it as the same advice.',
    },
    lines: [
      {
        outcome: 'fix',
        name: 'kernel',
        cves: ['CVE-2025-38352'],
        appliesTo: '1 server: srv-a. Fix: kernel 6.1.10, with a restart.',
        done: 'Waiting for approval. Nothing has run yet.',
        closed: false,
      },
    ],
    closed: false,
  },
  clock: {
    dropId: 'd-1',
    file: 'critical-notice.csv',
    receivedAt: '2026-11-16T01:00:00.000Z',
    why: ['CVE-2025-38352 is on the CISA list of flaws that attackers use (since 29 Sep 2025).'],
    reply: {
      due: '2026-11-19T01:00:00.000Z',
      state: 'running',
      text: '2 days 23 hours left',
    },
    fix: {
      due: '2026-11-23T01:00:00.000Z',
      state: 'running',
      text: '6 days 23 hours left',
    },
    open: true,
  },
};

test('Notice: the reply page shows the status and rows, and a critical notice both clocks', async ({
  page,
}) => {
  let answer: unknown = open;
  await page.route('**/v1/notice/reply?*', (route) => route.fulfill({ status: 200, json: answer }));

  // An ordinary notice: its status, one block per row, and no clock.
  await page.goto('/notice/reply?drop=d-0&file=advisory-sample.csv');
  const reply = page.locator('[data-part="reply"]');
  await expect(reply.locator('[data-part="reply-status"]')).toHaveText(
    '⏳ Open: 1 of 2 items not closed yet.',
  );
  await expect(reply).toContainText('openssl');
  await expect(reply).toContainText('CVE-2023-1111');
  await expect(reply).toContainText('Applies to');
  await expect(reply).toContainText('Waiting for approval. Nothing has run yet.');
  await expect(reply).toContainText('Ben Tan');
  await expect(reply.locator('[data-part="reply-clock"]')).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'reply-open');

  // A critical notice: why it is critical, and the reply (72 hours) and fix (7 days) clocks running.
  answer = critical;
  await page.goto('/notice/reply?drop=d-1&file=critical-notice.csv');
  await expect(reply.locator('[data-part="reply-status"]')).toHaveText(
    '⏳ Open: 1 of 1 item not closed yet.',
  );
  await expect(reply).toContainText('This notice names no CVE number');
  await expect(reply).toContainText('earlier-notice.csv');
  const clock = reply.locator('[data-part="reply-clock"]');
  await expect(clock).toContainText('CVE-2025-38352 is on the CISA list of flaws that attackers use');
  await expect(reply.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'running');
  await expect(reply.locator('[data-part="reply-clock-reply"]')).toContainText('2 days 23 hours left');
  await expect(reply.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'running');
  await expect(reply.locator('[data-part="reply-clock-fix"]')).toContainText('6 days 23 hours left');
  await expect(clock).toContainText('Reply due');
  await expect(clock).toContainText('Fix due');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'reply-critical');
});

test('Notice: a reply that arrives a few seconds late still opens, and a missing notice still says it is not in the log', async ({
  page,
}) => {
  const miss = { status: 404, json: { error: 'This notice is not in the log.' } };
  let missing = false;
  let calls = 0;
  await page.route('**/v1/notice/reply?*', (route) => {
    calls += 1;
    if (!missing && calls >= 4) return route.fulfill({ status: 200, json: open });
    return route.fulfill(miss);
  });

  // Three misses, then the notice is in the copy. The page looks again and reaches Open. It does not
  // stop on the first miss.
  await page.goto('/notice/reply?drop=d-late&file=advisory-sample.csv');
  await expect(page.locator('[data-part="reply-status"]')).toContainText('Open', { timeout: 12_000 });
  expect(calls).toBeGreaterThanOrEqual(4);

  // A notice that stays missing still ends on the same words, and not on the first read.
  missing = true;
  calls = 0;
  await page.goto('/notice/reply?drop=d-missing&file=missing.csv');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The reply is not here', { timeout: 12_000 });
  await expect(alert).toContainText('This notice is not in the log.');
  expect(calls).toBeGreaterThan(1);
  await expect(page.locator('[data-part="reply-status"]')).toHaveCount(0);
});
