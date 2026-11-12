// Goal 36 (Issue #173): the test mailbox. A fake AgentMail on a local port stands in for the real one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEY = "am_test_key_that_must_never_show_up_anywhere";
const dir = mkdtempSync(join(tmpdir(), "mailbox-"));
const keyFile = join(dir, "agentmail.env");
const folder = join(dir, "inbox");

const mails: Record<string, { from: string; eml: string }> = {
  "<a@x>": { from: "Sample Manager <manager@example.com>", eml: "From: manager@example.com\r\nSubject: npm package lodash: command injection\r\n\r\nlodash 4.17.20 is affected.\r\n" },
  "<b@x>": { from: "no-reply@verificationemail.com", eml: "Subject: Your confirmation code\r\n\r\ncode is 123456\r\n" },
  "<c@x>": { from: "Other <other@example.com>", eml: "Subject: second notice\r\n\r\nbody\r\n" },
};
let downloadAuth: string | undefined = "unset";
const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname.startsWith("/dl/")) { downloadAuth = req.headers.authorization; res.end(mails[decodeURIComponent(url.pathname.slice(4))].eml); return; }
  if (req.headers.authorization !== `Bearer ${KEY}`) { res.statusCode = 401; res.end("{}"); return; }
  const list = /^\/v0\/inboxes\/([^/]+)\/messages$/.exec(url.pathname);
  if (list) { assert.equal(decodeURIComponent(list[1]), "df-analyst-2@agentmail.to"); res.end(JSON.stringify({ messages: Object.entries(mails).map(([id, m]) => ({ message_id: id, from: m.from })) })); return; }
  const rawRoute = /^\/v0\/inboxes\/[^/]+\/messages\/([^/]+)\/raw$/.exec(url.pathname);
  if (rawRoute) { const id = decodeURIComponent(rawRoute[1]); res.end(JSON.stringify({ message_id: id, download_url: `http://127.0.0.1:${(server.address() as { port: number }).port}/dl/${encodeURIComponent(id)}` })); return; }
  res.statusCode = 404; res.end("{}");
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
process.env.DF_AGENTMAIL_ENDPOINT = `http://127.0.0.1:${(server.address() as { port: number }).port}/v0`;
process.env.DF_AGENTMAIL_ENV = keyFile;
process.env.DF_INBOX_DIR = folder;
const { mailboxOn, pullMailbox } = await import("../../../bridge/mailbox.ts");
const { InboxRefusal } = await import("../../../bridge/inbox.ts");

test("no key file: the mailbox is off and a pull is refused with 404", async () => {
  assert.equal(await mailboxOn(), false);
  await assert.rejects(pullMailbox(), (e: unknown) => e instanceof InboxRefusal && e.status === 404);
});

test("new mail is copied once as .eml; the sign-in code mail is skipped; the key is never sent to the download link or shown", async () => {
  writeFileSync(keyFile, `# test\nexport AGENTMAIL_API_KEY="${KEY}"\n`, { mode: 0o600 });
  assert.equal(await mailboxOn(), true);
  const first = await pullMailbox();
  assert.deepEqual(first, { fetched: 2, seen: 0, skipped: 1 });
  const files = readdirSync(folder).filter((f) => f.endsWith(".eml"));
  assert.equal(files.length, 2);
  assert.ok(files.every((f) => /^agentmail-[0-9a-f]{16}\.eml$/.test(f)));
  assert.ok(files.some((f) => readFileSync(join(folder, f), "utf8").includes("lodash 4.17.20")));
  assert.ok(!files.some((f) => readFileSync(join(folder, f), "utf8").includes("code is 123456")));
  assert.equal(statSync(join(folder, files[0])).mode & 0o077, 0);
  assert.equal(downloadAuth, undefined);
  assert.ok(!JSON.stringify(first).includes(KEY));
  // A second pull copies nothing.
  assert.deepEqual(await pullMailbox(), { fetched: 0, seen: 2, skipped: 1 });
});

test("a mail that was read (moved to \"read\") is not copied again", async () => {
  mkdirSync(join(folder, "read"), { recursive: true });
  for (const f of readdirSync(folder).filter((n) => n.endsWith(".eml"))) renameSync(join(folder, f), join(folder, "read", `2026-11-12T12-00-00-000Z-${f}`));
  assert.deepEqual(await pullMailbox(), { fetched: 0, seen: 2, skipped: 1 });
  assert.equal(readdirSync(folder).filter((n) => n.endsWith(".eml")).length, 0);
});

test("a wrong key gives a refusal that does not contain the key", async () => {
  writeFileSync(keyFile, "AGENTMAIL_API_KEY=wrong_key_value\n", { mode: 0o600 });
  await assert.rejects(pullMailbox(), (e: unknown) => e instanceof InboxRefusal && e.status === 502 && !e.message.includes("wrong_key_value") && !e.message.includes(KEY));
});

test.after(() => { server.close(); });
