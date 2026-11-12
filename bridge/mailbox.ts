// The test mailbox (Goal 36, Issue #173): mail that arrived in an AgentMail test inbox is copied into the mail folder of Goal 18 as
// .eml files. From there the page does what it always did: counts them, reads them with one click, moves them to "read".
// Receive only. The bridge never sends, deletes or marks a mail in the mailbox. The key stays in its own file (mode 600), is read
// when it is needed, and is never printed, logged or put in an answer. All mail in it is fake test mail.

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { INBOX_DIR, InboxRefusal } from "./inbox.ts";

export const MAILBOX_FILE = process.env.DF_AGENTMAIL_ENV ?? join(homedir(), ".config", "defense-factory", "agentmail.env");
const ENDPOINT = (process.env.DF_AGENTMAIL_ENDPOINT ?? "https://api.agentmail.to/v0").replace(/\/+$/, "");
/** The test inbox that the page reads. The file may name another one with AGENTMAIL_INTAKE_INBOX. */
const DEFAULT_INBOX = "df-analyst-2@agentmail.to";
const MAX_MAIL_BYTES = 8 * 1024 * 1024;
/** One pull looks at the newest messages only. */
const LIST = 20;
/** The sign-in codes of Cognito come to the same test inbox. They are not notices. */
const NOT_A_NOTICE = "verificationemail.com";

const get = (text: string, name: string) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*(.*?)\\s*$`, "m").exec(text)?.[1].replace(/^(['"])(.*)\1$/, "$2") ?? "";

async function config(): Promise<{ key: string; inbox: string } | null> {
  let text: string;
  try { text = await readFile(MAILBOX_FILE, "utf8"); } catch { return null; }
  const key = get(text, "AGENTMAIL_API_KEY");
  return key ? { key, inbox: get(text, "AGENTMAIL_INTAKE_INBOX") || process.env.DF_INTAKE_INBOX || DEFAULT_INBOX } : null;
}

/** Is a mailbox key file there? The page shows the fetch button only then. */
export async function mailboxOn(): Promise<boolean> { return (await config()) !== null; }

const nameOf = (messageId: string) => `agentmail-${createHash("sha256").update(messageId).digest("hex").slice(0, 16)}.eml`;

async function api(key: string, path: string): Promise<unknown> {
  let r: Response;
  try { r = await fetch(`${ENDPOINT}${path}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) }); }
  catch { throw new InboxRefusal(502, "The test mailbox did not answer."); }
  if (!r.ok) throw new InboxRefusal(502, `The test mailbox answered ${r.status}.`);
  return r.json();
}

/** The signed link of a raw mail is fetched without the key. It must lead to AgentMail (or, in a test, to the same host as the endpoint). */
function linkOk(link: string): boolean {
  try {
    const u = new URL(link);
    return u.hostname === new URL(ENDPOINT).hostname || (u.protocol === "https:" && /(^|\.)agentmail\.to$/.test(u.hostname));
  } catch { return false; }
}

async function raw(key: string, inbox: string, id: string): Promise<Buffer | null> {
  const { download_url } = (await api(key, `/inboxes/${encodeURIComponent(inbox)}/messages/${encodeURIComponent(id)}/raw`)) as { download_url?: string };
  if (typeof download_url !== "string" || !linkOk(download_url)) return null;
  let r: Response;
  try { r = await fetch(download_url, { signal: AbortSignal.timeout(30_000) }); } catch { throw new InboxRefusal(502, "The test mailbox did not answer."); }
  if (!r.ok) throw new InboxRefusal(502, `The test mailbox answered ${r.status}.`);
  const bytes = Buffer.from(await r.arrayBuffer());
  return bytes.length > MAX_MAIL_BYTES ? null : bytes;
}

async function have(name: string): Promise<boolean> {
  try { await stat(join(INBOX_DIR, name)); return true; } catch { /* not waiting */ }
  try { return (await readdir(join(INBOX_DIR, "read"))).some((f) => f.endsWith(`-${name}`)); } catch { return false; }
}

/** Copies the new mail of the test inbox into the mail folder. A mail that is already there, or was read, is not copied again. */
export async function pullMailbox(): Promise<{ fetched: number; seen: number; skipped: number }> {
  const c = await config();
  if (!c) throw new InboxRefusal(404, "No test mailbox is set up on this Mac.");
  const { messages } = (await api(c.key, `/inboxes/${encodeURIComponent(c.inbox)}/messages?limit=${LIST}`)) as { messages?: { message_id?: string; from?: string }[] };
  let fetched = 0, seen = 0, skipped = 0;
  await mkdir(INBOX_DIR, { recursive: true });
  for (const m of Array.isArray(messages) ? messages : []) {
    if (typeof m.message_id !== "string") continue;
    if (String(m.from ?? "").toLowerCase().includes(NOT_A_NOTICE)) { skipped += 1; continue; }
    const name = nameOf(m.message_id);
    if (await have(name)) { seen += 1; continue; }
    const bytes = await raw(c.key, c.inbox, m.message_id);
    if (!bytes) { skipped += 1; continue; }
    try { await writeFile(join(INBOX_DIR, name), bytes, { flag: "wx", mode: 0o600 }); fetched += 1; } catch { seen += 1; }
  }
  return { fetched, seen, skipped };
}
