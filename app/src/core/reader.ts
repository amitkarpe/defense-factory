// What goes to the AI reader and what comes back (threat model R5, steps 1 and 4). Pure: no network, no file system.
// The reader is not trusted. The notice is untrusted text, so it is wrapped so that it cannot end its own block, and the rows that
// come back are cut to a safe shape, so a name or a version from a hostile notice cannot carry anything but a name or a version.

/**
 * Is this the name of a secret (a field, or a key in free text)? The secret word counts as a PART of the name, whatever its case and any `_` or `-`
 * or camel-case prefix or suffix: DB_PASSWORD, AWS_SECRET_ACCESS_KEY, GITHUB_TOKEN, dbPassword, secretKey, x-api-key, bearerToken, token_value.
 * A name that only starts like one (tokensIn, secretary) is not a secret. Issue #186.
 */
export function isSecretName(name: string): boolean {
  const flat = name.toLowerCase().replace(/[\s_-]/g, "");
  if (/apikey|accesskey|privatekey|secretkey|clientsecret|sessionkey/.test(flat) || /(?:secret|password|passwd|pwd|passphrase|token|credentials?|authorization)$/.test(flat)) return true;
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[\s_-]+/)
    .some((w) => /^(?:secret|password|passwd|pwd|passphrase|token|credentials?|authorization|apikey)$/.test(w));
}
/**
 * In free text: a name (one word, or two: "api key"), then ":" or "=". The value is read only after a name that IS a secret, from the spot right after the
 * separator (sticky), so a text with many non-secret "a=b" pairs is scanned once, not once per pair. The value is: a quoted string (with spaces, commas, escaped
 * quotes; also a string inside a JSON string, `\"a b\"`), a whole `{…}` or `[…]`, a Digest header (to the end of its line: it has many parts), an HTTP scheme and
 * its credentials ("Basic dXNl…", any case), or one word. An UNQUOTED value ends at the first space, so "token=abc def" leaves "def"
 * (prose cannot be told from a value; quote a value with spaces). Issue #190.
 */
const KEY = /(?<![\w-])([\w-]+(?: [\w-]+)?)(\\?["']?\s*[:=]\s*)/g;
const VALUE = /Digest\s+[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|(?:(?:Basic|Bearer|Negotiate)\s+)?[^\s"',}]+/iy;
/** The end of a balanced `{…}` or `[…]` that starts at `from` (quoted strings skipped), or the end of the text when it is never closed. */
function groupEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++; }
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i + 1;
  }
  return text.length;
}
/**
 * The end of a string inside a JSON string (it starts with a backslash and a quote) at `from`, or -1 when it is never closed. A quote closes the string when the
 * backslashes before it number 1 more than a multiple of 4 (the second encoding turns each backslash of the first into two): 1 closes, 3 is a quote inside the
 * value, 5 closes after a real trailing backslash.
 */
function encodedEnd(text: string, from: number): number {
  for (let i = from + 2; i < text.length; i++) {
    if (text[i] !== "\\") continue;
    let j = i;
    while (text[j] === "\\") j++;
    if (text[j] === '"' && (j - i) % 4 === 1) return j + 1;
    i = j - 1;
  }
  return -1;
}
function scrubKeyValues(text: string): string {
  let out = "", last = 0;
  KEY.lastIndex = 0;
  for (let m = KEY.exec(text); m; m = KEY.exec(text)) {
    if (!isSecretName(m[1].replace(" ", ""))) continue; // the search goes on right after the separator, so a value is searched too
    let end: number;
    if (text[KEY.lastIndex] === "{" || text[KEY.lastIndex] === "[") end = groupEnd(text, KEY.lastIndex);
    else {
      const encoded = text.startsWith('\\"', KEY.lastIndex);
      // An encoded opening with no closing \" (a cut log or notice): the rest of the text goes, as groupEnd does for an open group.
      if (encoded) { const enc = encodedEnd(text, KEY.lastIndex); end = enc >= 0 ? enc : text.length; }
      else {
        VALUE.lastIndex = KEY.lastIndex;
        if (!VALUE.exec(text)) continue;
        end = VALUE.lastIndex;
      }
    }
    out += text.slice(last, m.index) + m[1] + m[2] + "(secret)";
    last = KEY.lastIndex = end;
  }
  return out + text.slice(last);
}
/** Key and token shapes: AWS access key ids, GitHub / Slack / OpenAI-style tokens, JWTs, bearer tokens and PEM private keys. */
const SECRET_SHAPES = /\b(?:A[KS]IA|AGPA|AIDA|AROA|ANPA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bxox[abprs]-[\w-]{10,}|\bsk-[A-Za-z0-9_-]{20,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}|\b[Bb][Ee][Aa][Rr][Ee][Rr]\s+[A-Za-z0-9._~+\/=-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

/** Removes account numbers, resource identifiers and key or token text from one string. Keeps the text's shape (no cut, no space change). */
export function scrub(text: string): string {
  return scrubKeyValues(text.replace(/arn:aws[^\s"'\\]*/g, "(resource)").replace(/(?<!\d)\d{12}(?!\d)/g, "(account)")
    .replace(/\b(i|ami|snap|sg|subnet|vpc|lt|vol|eni)-[0-9a-f]{8,17}\b/g, "($1)")
    .replace(SECRET_SHAPES, "(secret)"));
}

/**
 * The same value with every string scrubbed, nested objects and lists included. The whole value under a field named like a secret
 * (password, token, api key, credentials …) goes, whatever it is: a string, a number, an object. A 12-digit number is an account number too.
 * The result is always a value that JSON.stringify can write.
 */
export function scrubDeep(value: unknown): unknown {
  if (typeof value === "string") return scrub(value);
  if (typeof value === "number") return /^\d{12}$/.test(String(value)) ? "(account)" : value;
  if (Array.isArray(value)) return value.map(scrubDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrub(k), isSecretName(k) ? "(secret)" : scrubDeep(v)]));
  }
  return value;
}

/** Removes account numbers and resource identifiers from text before it can reach the page or a log. */
export function clean(text: string): string {
  return scrub(text).replace(/\s+/g, " ").trim().slice(0, 300);
}

/** The most text the AI reader takes. A longer notice is refused before this, never cut (Codex P1 on PR 33). */
export const AGENT_TEXT_LIMIT = 20_000;

/** The closing tag as the reader could take it: any case, spaces inside. The opening tag goes too, so the notice cannot start a second block. */
const DOCUMENT_TAG = /<\s*\/?\s*document\s*>/gi;

/** "EARLIER:" as the reader could take it: any case, spaces before the colon, and the full-width colon. */
const EARLIER_MARK = /EARLIER\s*[:\uff1a]/gi;

/**
 * Removes every copy of a marker from untrusted text, until none is left. One pass is not enough:
 * "</docu</document>ment>" becomes "</document>" after one pass (threat model, step 4).
 */
export function stripMarker(text: string, marker: string | RegExp): string {
  const pattern = typeof marker === "string" ? new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi") : marker;
  let out = text;
  for (let i = 0; i < 100; i++) {
    const next = out.replace(pattern, "");
    if (next === out) return out;
    out = next;
  }
  // A text that still changes after 100 passes is not a notice: nothing of it is kept.
  return "";
}

/** The message for the reader: the task, then the notice between one pair of tags. The notice cannot bring its own tag. */
export const wrapDocument = (task: string, document: string): string => `TASK: ${task}\n<document>\n${stripMarker(document, DOCUMENT_TAG)}\n</document>`;

/** The COMPARE document: the new notice, then the one list of earlier notices that the bridge made. The notice cannot bring its own list. */
export const compareDocument = (text: string, earlierJson: string): string => `${stripMarker(text.slice(0, 12_000), EARLIER_MARK)}\nEARLIER:\n${earlierJson}`;

const short = (value: unknown, max: number) => clean(String(value ?? "")).slice(0, max);
/** A product name from a notice as one word: "Cisco IOS XE" becomes "cisco-ios-xe". Linux package names stay as they are. */
export const packageName = (value: unknown): string => short(value, 100).toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9@._+/-]/g, "").replace(/^[^a-z0-9@]+/, "") || "unknown";

/** The first version number in the agent's answer: "8.3.3, 8.4.3 and 8.5.2" gives "8.3.3". "0" when there is none; the scanner decides anyway. */
export const firstVersion = (value: unknown): string => /[0-9][A-Za-z0-9.+:~_-]{0,59}/.exec(short(value, 120))?.[0].replace(/[.,:;-]+$/, "") || "0";

export interface ReaderRow { cve: string; package: string; fixed_version: string; severity: string; title: string }

/**
 * The rows of the reader's answer, cut to a safe shape. A row that names a CVE number that is not in the notice, letter for letter,
 * is dropped: the reader may not invent. The number must stand whole in the notice, in any case. At most 200 rows are looked at.
 */
export function readerRows(answer: Record<string, unknown>, text: string): { rows: ReaderRow[]; dropped: number } {
  // The CVE numbers of the notice, whole: CVE-2024-33334 in the text does not give a row for CVE-2024-3333.
  const seen = new Set(text.toUpperCase().match(/CVE-\d{4}-\d{4,7}(?!\d)/g));
  const all = Array.isArray(answer.rows) ? (answer.rows as Record<string, unknown>[]).slice(0, 200) : [];
  const rows = all.filter((r) => r && typeof r === "object" && /^CVE-\d{4}-\d{4,7}$/.test(String(r.cve)) && seen.has(String(r.cve)))
    .map((r) => ({ cve: String(r.cve), package: packageName(r.package), fixed_version: firstVersion(r.fixed_version),
      severity: short(r.severity, 10).toLowerCase(), title: short(r.title, 120) }));
  return { rows, dropped: all.length - rows.length };
}

/** How many times one question is asked when the model gives no usable answer. */
export const READ_TRIES = 3;

/** The Runtime answers 500 when the model gives no usable answer; a direct provider says "HTTP 500.". Only these are worth asking again; a refusal, a tool request, a 429 (it asked us to wait: three tries at once would all fall inside the throttle window and spend three of the daily calls) and a 400 or 401 (a bad request or key) are not. */
export const isNoUsableAnswer = (e: unknown): boolean => /no usable answer|\(500\)|failed: HTTP 5\d\d\b/.test(e instanceof Error ? e.message : String(e));

/** The one JSON object in a model's text, or an error "no usable answer". */
export function answerObject(out: string): Record<string, unknown> {
  const start = out.indexOf("{"), end = out.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI reader gave no usable answer.");
  try { return JSON.parse(out.slice(start, end + 1)) as Record<string, unknown>; } catch { throw new Error("The AI reader gave no usable answer."); }
}

/** Asks again (up to `tries` in all) while the answer is "no usable answer"; any other error, or the last failure, is thrown as it is. `onRetry` is told each time. */
export async function askAgain<T>(once: () => Promise<T>, onRetry: (attempt: number, tries: number) => void, tries = READ_TRIES): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await once(); } catch (e) {
      if (attempt >= tries || !isNoUsableAnswer(e)) throw e;
      onRetry(attempt, tries);
    }
  }
}
