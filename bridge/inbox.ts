// The mail folder (Goal 18): mail files (.eml) that a person saved into one folder on this Mac.
// No mailbox login and no secret: the bridge only reads files from this one folder, and moves a file that was read
// into the folder "read" inside it. It never deletes a mail. The files are untrusted input: the page reads them
// with the same bounded reader as a dropped mail file.

import { lstat, mkdir, readdir, readFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { labDataDir } from "../app/src/core/labname.ts";
import { DEFAULT_LAB, LAB } from "./lab.ts";

// Goal 19: the default lab keeps the owner's folder; another lab's bridge reads its own (labs/<name>/inbox), so two bridges
// on one Mac never take each other's mail.
export const INBOX_DIR = process.env.DF_INBOX_DIR ?? join(labDataDir(LAB, { default: DEFAULT_LAB }, join(homedir(), ".config", "defense-factory")), "inbox");
const MAX_MAIL_BYTES = 8 * 1024 * 1024;
/** One click reads at most this many mail files; the rest stay for the next click. */
export const MAX_MAILS = 5;
const NAME = /^[^/\\\u0000-\u001f]{1,150}\.eml$/i;

export class InboxRefusal extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export interface InboxFile { name: string; bytes: number; at: string }

/** The mail files that wait in the folder, oldest first. A link, a folder or a file over 8 MB is not listed as a mail. */
export async function inboxNow(): Promise<{ dir: string; files: InboxFile[]; waiting: number; tooBig: string[] }> {
  let names: string[] = [];
  try { names = (await readdir(INBOX_DIR, { withFileTypes: true })).filter((d) => d.isFile() && NAME.test(d.name) && !d.name.startsWith(".")).map((d) => d.name); } catch { /* no folder yet: nothing waits */ }
  const files: InboxFile[] = [], tooBig: string[] = [];
  for (const name of names) {
    try {
      const s = await lstat(join(INBOX_DIR, name));
      if (!s.isFile()) continue;
      if (s.size > MAX_MAIL_BYTES) tooBig.push(name); else files.push({ name, bytes: s.size, at: s.mtime.toISOString() });
    } catch { /* gone in the meantime */ }
  }
  files.sort((a, b) => a.at.localeCompare(b.at) || a.name.localeCompare(b.name));
  return { dir: INBOX_DIR, files: files.slice(0, MAX_MAILS), waiting: files.length, tooBig };
}

function safeName(value: unknown): string {
  const name = String(value ?? "");
  if (!NAME.test(name) || name.startsWith(".")) throw new InboxRefusal(400, "This is not a mail file in the mail folder.");
  return name;
}

/** One mail file, as base64. Only a plain file directly in the folder. */
export async function inboxRead(body: { name?: unknown }): Promise<{ name: string; data: string }> {
  const name = safeName(body.name);
  try {
    const s = await lstat(join(INBOX_DIR, name));
    if (!s.isFile() || s.size > MAX_MAIL_BYTES) throw new Error("not a mail");
    return { name, data: (await readFile(join(INBOX_DIR, name))).toString("base64") };
  } catch { throw new InboxRefusal(404, `${name} is not in the mail folder, or it is larger than 8 MB.`); }
}

/** After a mail was read into a drop: it moves to the folder "read", with the time in front of its name. Nothing is deleted. */
export async function inboxDone(body: { names?: unknown }): Promise<{ moved: number }> {
  // A name that is not a mail file in the folder is left out; it must not stop the others from moving.
  const names = (Array.isArray(body.names) ? body.names.slice(0, MAX_MAILS) : []).flatMap((n) => { try { return [safeName(n)]; } catch { return []; } });
  const done = join(INBOX_DIR, "read");
  await mkdir(done, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let moved = 0;
  for (const name of names) {
    try { await rename(join(INBOX_DIR, name), join(done, `${stamp}-${name}`)); moved += 1; } catch { /* already moved or gone */ }
  }
  return { moved };
}
