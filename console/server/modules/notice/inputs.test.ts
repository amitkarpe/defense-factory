// The notice's other inputs (docs/foundation/M5.md, slice 6): the example, the mail folder and a scanned PDF.
// MOCK has no mail folder and no scan reader, and says so. LIVE: the bridge's routes, for a signed-in person.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MailFolder, MailRead } from '../../../contract/notice.ts';
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from '../../../../app/src/core/samplenotice.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { operationsModule } from '../operations/index.ts';
import { noticeModule } from './index.ts';

let n = 0;
const key = () => ({ 'idempotency-key': `notice-inputs-${String(++n).padStart(6, '0')}` });

test('MOCK: the example is the old page’s; the mail folder and the scan reader are on the lab Mac', async () => {
  const s = server('MOCK', undefined, undefined, [noticeModule(), operationsModule()]);
  const ben = { ...PAGE, 'x-df-person': encodeURIComponent('Ben Tan') };
  assert.deepEqual(await (await s.call('/v1/notice/example')).json(), {
    name: SAMPLE_FILE_NAME,
    text: SAMPLE_ADVISORY_CSV,
  });
  const folder = (await (await s.call('/v1/notice/mail', ben)).json()) as MailFolder;
  assert.deepEqual(
    [folder.files, folder.words],
    [[], 'Sample data: the mail folder and the scan reader are on the lab Mac.'],
  );
  assert.equal((await s.call('/v1/notice/mail', PAGE)).status, 403, 'the reader sees no mail folder');
  assert.equal((await s.call('/v1/notice/mail/read', ben, post('{"name":"a.eml"}'))).status, 409);
  assert.equal(
    (await s.call('/v1/notice/scan', ben, post('{"name":"a.pdf","data":"JVBERi0="}'))).status,
    409,
  );
  const pull = await s.call('/v1/operations/commands/mail-pull', { ...ben, ...key() }, post('{"input":{}}'));
  const answer = (await pull.json()) as { command: { state: string; result: { error: string } } };
  assert.deepEqual(
    [answer.command.state, answer.command.result.error],
    ['failed', 'Sample data: the mail folder is on the lab Mac.'],
  );
});

const MAIL = [
  'From: Security Team <team@example.com>',
  'To: ops@example.com',
  'Subject: Patch these',
  'Date: Fri, 14 Nov 2026 09:00:00 +0800',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain',
  '',
  'Please patch the servers below.',
  '--b1',
  'Content-Type: text/csv; name="advisory.csv"',
  'Content-Disposition: attachment; filename="advisory.csv"',
  '',
  'package,fixed version,cve',
  'openssl,3.0.7,CVE-2022-3602',
  '--b1',
  'Content-Type: application/pdf; name="scan.pdf"',
  'Content-Disposition: attachment; filename="scan.pdf"',
  'Content-Transfer-Encoding: base64',
  '',
  Buffer.from('%PDF-1.4 scanned').toString('base64'),
  '--b1',
  'Content-Type: image/png; name="logo.png"',
  'Content-Disposition: attachment; filename="logo.png"',
  'Content-Transfer-Encoding: base64',
  '',
  'iVBORw0KGgo=',
  '--b1--',
  '',
].join('\r\n');

test('LIVE: the example, the mail folder, one mail read with its scan, and the mail moved into "read"', async () => {
  const fb = fakeBridge(() => {
    const call = fb.calls.at(-1)!;
    const path = call.url.replace(/^http:\/\/[^/]+/, '');
    if (path === '/api/signin/me') return person('Ben Tan', 'ops')();
    if (path === '/api/example')
      return Response.json({ name: 'lab-advisory.csv', text: 'package,fixed version\n' });
    if (path === '/api/inbox')
      return Response.json({
        dir: '/Users/someone/mail',
        files: [{ name: 'notice.eml', bytes: MAIL.length, at: '2026-11-14T01:00:00.000Z' }, { name: '../x' }],
        waiting: 1,
        tooBig: [],
        mailbox: true,
      });
    if (path === '/api/inbox/read')
      return Response.json({ name: 'notice.eml', data: Buffer.from(MAIL).toString('base64') });
    if (path === '/api/scan')
      return Response.json({ text: 'curl 8.4.0 CVE-2023-38545', pages: 1, skipped: 0, seconds: 1 });
    return Response.json({ moved: 1 });
  });
  const s = server('LIVE', fb.ask, undefined, [noticeModule(), operationsModule()]);
  const ben = { ...PAGE, 'x-df-session': 'ben-token' };

  assert.deepEqual(await (await s.call('/v1/notice/example')).json(), {
    name: 'lab-advisory.csv',
    text: 'package,fixed version\n',
  });
  // The folder's path on the bridge's Mac never leaves the server; a name that is not a mail file is left out.
  assert.deepEqual(await (await s.call('/v1/notice/mail', ben)).json(), {
    files: [{ name: 'notice.eml', bytes: MAIL.length, at: '2026-11-14T01:00:00.000Z' }],
    waiting: 1,
    tooBig: [],
    mailbox: true,
    words: '',
  });
  assert.equal((await s.call('/v1/notice/mail/read', ben, post('{"name":"../x.eml"}'))).status, 400);
  const mail = (await (
    await s.call('/v1/notice/mail/read', ben, post('{"name":"notice.eml"}'))
  ).json()) as MailRead;
  assert.deepEqual(
    [mail.subject, mail.parts.map((p) => p.name), mail.skipped, mail.problems],
    [
      'Patch these',
      ['notice.txt', 'advisory.csv', 'scan.txt'],
      ['logo.png (this kind of file is not read)'],
      [],
    ],
  );
  assert.match(mail.parts[1].text, /openssl,3\.0\.7/);
  assert.equal(mail.parts[2].text, 'curl 8.4.0 CVE-2023-38545');
  const scan = fb.calls.find((c) => c.url.endsWith('/api/scan'))!;
  assert.deepEqual(
    [scan.headers['x-df-session'], (JSON.parse(scan.body ?? '{}') as { name: string }).name],
    ['ben-token', 'scan.pdf'],
  );

  const pdf = Buffer.from('%PDF-1.4').toString('base64');
  const scanned = await s.call(
    '/v1/notice/scan',
    ben,
    post(JSON.stringify({ name: 'letter.pdf', data: pdf })),
  );
  assert.deepEqual(await scanned.json(), { name: 'letter.txt', text: 'curl 8.4.0 CVE-2023-38545' });

  // Moving the mail into "read" changes only the bridge's folder: the person who asks runs it at once.
  const done = await s.call(
    '/v1/operations/commands/mail-done',
    { ...ben, ...key() },
    post('{"input":{"names":["notice.eml"]}}'),
  );
  assert.equal(((await done.json()) as { command: { state: string } }).command.state, 'done');
  const last = fb.calls.at(-1)!;
  assert.deepEqual(
    [last.url.replace(/^http:\/\/[^/]+/, ''), last.headers['x-df-session'], last.body],
    ['/api/inbox/done', 'ben-token', '{"names":["notice.eml"]}'],
  );
  assert.equal(
    (
      await s.call(
        '/v1/operations/commands/mail-done',
        { ...ben, ...key() },
        post('{"input":{"names":["a.txt"]}}'),
      )
    ).status,
    400,
  );
});
