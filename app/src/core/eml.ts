// A mail file (.eml): the text of the mail and its attachments (Goal 18).
// Pure and bounded: no network, no file system, nothing in the file runs. The file is untrusted input.
// It reads the usual shapes: plain text, HTML, multipart, base64, quoted-printable, a forwarded mail inside a mail.

export const MAX_EML_BYTES = 8 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;
const MAX_PARTS = 60;
const MAX_DEPTH = 5;
const MAX_TEXT = 256 * 1024;

/** One attachment that the page can read, as bytes. `name` is the file name from the mail, cleaned. */
export interface MailFile { name: string; bytes: Uint8Array }

export interface Mail {
  subject: string; from: string; date: string;
  /** The words of the mail, as plain text. A forwarded mail inside it follows, with its own subject line. */
  text: string;
  /** Attachments of a kind the page reads: CSV, JSON, Excel, PDF, text. */
  files: MailFile[];
  /** Attachments that are not read, by name: pictures, signatures, archives, and anything over a limit. */
  skipped: string[];
}

/** The kinds of attachment that the page reads. Everything else is named in `skipped`. */
export const READABLE = /\.(csv|json|xlsx|pdf|txt|md)$/i;

/** True when the text starts like a mail: header lines, with at least two of the usual ones, before the first empty line. */
export function looksLikeMail(head: string): boolean {
  const top = head.slice(0, 16_384).split(/\r?\n\r?\n/)[0] ?? "";
  if (!/^[A-Za-z][A-Za-z0-9-]*:[ \t]?/.test(top)) return false;
  const found = new Set((top.match(/^(from|to|subject|date|message-id|mime-version|content-type|received):/gim) ?? []).map((h) => h.toLowerCase()));
  return found.size >= 2;
}

const latin1 = (bytes: Uint8Array): string => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};
const toBytes = (binary: string): Uint8Array => Uint8Array.from(binary, (c) => c.charCodeAt(0) & 0xff);

function decodeText(bytes: Uint8Array, charset: string): string {
  try { return new TextDecoder(charset || "utf-8").decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}

function fromBase64(body: string): Uint8Array {
  const clean = body.replace(/[^A-Za-z0-9+/]/g, "");
  try { return toBytes(atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0)))); } catch { return new Uint8Array(); }
}

function fromQuotedPrintable(body: string): Uint8Array {
  return toBytes(body.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))));
}

/** "=?utf-8?B?…?=" and "=?utf-8?Q?…?=" in a header value. */
function decodeWords(value: string): string {
  return value.replace(/=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=(\s+(?==\?))?/g, (_, charset: string, kind: string, data: string) =>
    decodeText(kind.toLowerCase() === "b" ? fromBase64(data) : fromQuotedPrintable(data.replace(/_/g, " ")), charset));
}

interface Headers { get(name: string): string }

function splitHeaders(raw: string): { headers: Headers; body: string } {
  const cut = /\r?\n\r?\n/.exec(raw);
  const head = cut ? raw.slice(0, cut.index) : raw;
  const body = cut ? raw.slice(cut.index + cut[0].length) : "";
  const map = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at < 1) continue;
    const name = line.slice(0, at).trim().toLowerCase();
    if (!map.has(name)) map.set(name, line.slice(at + 1).trim());
  }
  return { headers: { get: (name) => map.get(name) ?? "" }, body };
}

/** "text/plain; charset=utf-8; name="a b.csv"" -> the type and its parameters. */
function parseType(value: string): { type: string; params: Map<string, string> } {
  const [type, ...rest] = value.split(";");
  const params = new Map<string, string>();
  const pieces = new Map<string, { n: number; v: string; coded: boolean }[]>(); // name*0=, name*1*= ...
  for (const m of rest.join(";").matchAll(/([A-Za-z0-9*_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]*))/g)) {
    let key = m[1].toLowerCase(), v = m[2] !== undefined ? m[2].replace(/\\(.)/g, "$1") : m[3];
    const part = /^(.+?)\*(\d+)(\*?)$/.exec(key);
    if (part) { const list = pieces.get(part[1]) ?? []; list.push({ n: Number(part[2]), v, coded: part[3] === "*" }); pieces.set(part[1], list); continue; }
    if (key.endsWith("*")) { // RFC 2231: name*=utf-8''a%20b.csv
      key = key.slice(0, -1);
      const parts = v.split("'");
      if (parts.length >= 3) v = decodeText(toBytes(parts.slice(2).join("'").replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))), parts[0]);
    }
    if (!params.has(key)) params.set(key, decodeWords(v));
  }
  for (const [key, list] of pieces) {
    if (params.has(key)) continue;
    list.sort((a, b) => a.n - b.n);
    let v = list.map((p) => p.v).join("");
    if (list[0].coded) { // the first piece names the charset: utf-8''a%20b
      const at = v.split("'");
      const body = at.length >= 3 ? at.slice(2).join("'") : v;
      v = decodeText(toBytes(body.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))), at.length >= 3 ? at[0] : "utf-8");
    }
    params.set(key, decodeWords(v));
  }
  return { type: type.trim().toLowerCase(), params };
}

/** A file name from a mail, made safe to show: no path, no control characters, bounded. */
function cleanName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()!.trim().slice(0, 120);
}

/** Removes <script>, <style> and <head> blocks in one pass. A block that never closes runs to the end. Linear: no regex backtracking. */
function dropBlocks(html: string): string {
  const opener = /<(script|style|head)\b/gi;
  let out = "", from = 0;
  for (let m = opener.exec(html); m; m = opener.exec(html)) {
    out += html.slice(from, m.index) + " ";
    const close = html.toLowerCase().indexOf(`</${m[1].toLowerCase()}`, m.index);
    if (close < 0) return out;
    const end = html.indexOf(">", close);
    from = end < 0 ? html.length : end + 1;
    opener.lastIndex = from;
  }
  return out + html.slice(from);
}

/** HTML as plain words: scripts and styles go, a block ends a line, a few entities are read. Nothing is run. */
export function htmlToText(html: string): string {
  return dropBlocks(html.slice(0, 1024 * 1024))
    .replace(/<\/?(p|div|br|tr|li|h[1-6]|table|ul|ol|blockquote)\b[^>]*>/gi, "\n").replace(/<\/?(td|th)\b[^>]*>/gi, " | ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

interface Walk { texts: string[]; htmls: string[]; files: MailFile[]; skipped: string[]; parts: number; alt?: boolean }

function decodeBody(body: string, encoding: string): Uint8Array {
  const kind = encoding.trim().toLowerCase();
  return kind === "base64" ? fromBase64(body) : kind === "quoted-printable" ? fromQuotedPrintable(body) : toBytes(body);
}

function walk(raw: string, depth: number, out: Walk): void {
  if (depth > MAX_DEPTH || out.parts >= MAX_PARTS) return;
  out.parts += 1;
  const { headers, body } = splitHeaders(raw);
  const { type, params } = parseType(headers.get("content-type") || "text/plain");
  const disposition = parseType(headers.get("content-disposition"));
  const fileName = cleanName(disposition.params.get("filename") ?? params.get("name") ?? "");
  if (type.startsWith("multipart/")) {
    const boundary = params.get("boundary");
    if (!boundary) return;
    const pieces = body.split(new RegExp(`(?:^|\\r?\\n)--${boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?[ \\t]*(?:\\r?\\n|$)`));
    const inner: Walk = type === "multipart/alternative" ? { texts: [], htmls: [], files: out.files, skipped: out.skipped, parts: out.parts, alt: true } : out;
    for (const piece of pieces.slice(1)) if (piece.trim()) walk(piece, depth + 1, inner);
    if (inner !== out) { // the same words twice: the plain text wins, the HTML is used only when there is no plain text
      out.parts = inner.parts;
      if (inner.texts.length) out.texts.push(...inner.texts); else out.htmls.push(...inner.htmls);
    }
    return;
  }
  const bytes = decodeBody(body, headers.get("content-transfer-encoding"));
  if (type === "message/rfc822") { // a forwarded mail: its words and its attachments count too
    const inner = parseMail(bytes, depth + 1);
    if (inner.text) out.texts.push(`Forwarded mail. ${inner.text}`);
    for (const f of inner.files) addFile(out, f.name, f.bytes);
    out.skipped.push(...inner.skipped);
    return;
  }
  const attached = disposition.type === "attachment" || (fileName !== "" && !type.startsWith("text/")) || (fileName !== "" && READABLE.test(fileName) && disposition.type !== "inline");
  if (attached || !(type === "text/plain" || type === "text/html")) {
    if (fileName) addFile(out, fileName, bytes); else if (!type.startsWith("text/")) out.skipped.push(`a part with no name (${type || "unknown type"})`);
    return;
  }
  const words = decodeText(bytes, params.get("charset") ?? "utf-8");
  // Plain text and HTML are copies of each other only inside multipart/alternative; elsewhere both are different parts of the mail.
  if (type === "text/html") (out.alt ? out.htmls : out.texts).push(htmlToText(words)); else out.texts.push(words.replace(/\r\n/g, "\n").trim());
}

function addFile(out: Walk, name: string, bytes: Uint8Array): void {
  if (!READABLE.test(name)) out.skipped.push(`${name} (this kind of file is not read)`);
  else if (bytes.length > MAX_ATTACHMENT_BYTES) out.skipped.push(`${name} (larger than 5 MB)`);
  else if (out.files.length >= MAX_ATTACHMENTS) out.skipped.push(`${name} (only the first ${MAX_ATTACHMENTS} attachments are read)`);
  else if (bytes.length) out.files.push({ name, bytes });
}

/** Reads one mail file. It never throws: a part that cannot be read is left out. */
export function parseMail(raw: Uint8Array | string, depth = 0): Mail {
  // A forwarded mail inside a forwarded mail counts toward the same depth limit as parts inside parts.
  if (depth > MAX_DEPTH) return { subject: "", from: "", date: "", text: "", files: [], skipped: ["a forwarded mail nested too deep"] };
  const source = typeof raw === "string" ? raw : latin1(raw.subarray(0, MAX_EML_BYTES));
  const { headers } = splitHeaders(source);
  const out: Walk = { texts: [], htmls: [], files: [], skipped: [], parts: 0 };
  walk(source, depth, out);
  const subject = decodeWords(headers.get("subject")).slice(0, 300);
  const from = decodeWords(headers.get("from")).slice(0, 200);
  const date = headers.get("date").slice(0, 80);
  const body = out.texts.filter(Boolean).join("\n\n");
  const head = [subject && `Subject: ${subject}`, from && `From: ${from}`, date && `Date: ${date}`].filter(Boolean).join("\n");
  return { subject, from, date, text: [head, body].filter(Boolean).join("\n\n").slice(0, MAX_TEXT), files: out.files, skipped: out.skipped };
}

/**
 * The note of one mail on the page: how many attachments were read, how many could not be read, and what was left out.
 * An attachment that is not text (a damaged file) counts as "could not be read", never as "was read" (validation #80/3).
 */
export function mailNote(label: string, mail: Pick<Mail, "subject" | "from" | "skipped">, read: number, failed: number): string {
  const n = (count: number, verb: [string, string]) => `${count} attachment${count === 1 ? ` ${verb[0]}` : `s ${verb[1]}`}`;
  const parts = [read ? `${n(read, ["was", "were"])} read.` : "", failed ? `${n(failed, ["could", "could"])} not be read.` : ""].filter(Boolean);
  return `✉️ ${label}: ${mail.subject ? `"${mail.subject}"` : "a mail"}${mail.from ? ` from ${mail.from}` : ""}. ${parts.join(" ") || "No attachment was read."}`
    + (mail.skipped.length ? ` Not read: ${mail.skipped.join("; ")}.` : "");
}
