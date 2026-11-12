// What goes to the AI reader and what comes back (threat model R5, steps 1 and 4). Pure: no network, no file system.
// The reader is not trusted. The notice is untrusted text, so it is wrapped so that it cannot end its own block, and the rows that
// come back are cut to a safe shape, so a name or a version from a hostile notice cannot carry anything but a name or a version.

/** The value after a key such as password, token, secret or api key (in JSON text, or key=value). Only the value goes; the key and its quotes stay. */
const SECRET_VALUE = /(?<=\b(?:secret(?:[_-]?access[_-]?key)?|password|passwd|token|api[_-]?key|access[_-]?key)\\?["']?\s*[:=]\s*\\?["']?)[^\s"',}\\]+/gi;
/** Key and token shapes: AWS access key ids, GitHub / Slack / OpenAI-style tokens, JWTs, bearer tokens and PEM private keys. */
const SECRET_SHAPES = /\b(?:A[KS]IA|AGPA|AIDA|AROA|ANPA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bxox[abprs]-[\w-]{10,}|\bsk-[A-Za-z0-9_-]{20,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}|\bBearer\s+[A-Za-z0-9._~+\/=-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

/**
 * Removes account numbers, resource identifiers and key or token text. Keeps the text's shape (no cut, no space change), so it also fits a line of JSON.
 * A line that stops being valid JSON after this (a bare number value) is held back by the caller, never sent.
 */
export function scrub(text: string): string {
  return text.replace(/arn:aws[^\s"'\\]*/g, "(resource)").replace(/\b\d{12}\b/g, "(account)")
    .replace(/\b(i|ami|snap|sg|subnet|vpc|lt|vol|eni)-[0-9a-f]{8,17}\b/g, "($1)")
    .replace(SECRET_SHAPES, "(secret)").replace(SECRET_VALUE, "(secret)");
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
