// Pure helpers of the adapter: the task names, the size limit, and the check of the Harness answer.
export const TASKS = ["EXTRACT", "COMPARE", "SUMMARIZE", "LABSTATUS", "NOTE", "RECALL", "DOCS"] as const;
export type Task = (typeof TASKS)[number];

/** Goal 38 M2: what the Harness may do for each task. The task decides, never the caller. Three tasks have no tool; LABSTATUS has the one read tool. */
export const NO_TOOLS = "no_tools_allowed";
export const READ_TOOL = "@reads/facts___readLabStatus";
export const DOCS_TOOL = "@reads/docs___Retrieve"; // M3: one search of the knowledge base, never the agentic variant
export const LIMITS: Record<Task, { allowedTools: string[]; maxIterations: number }> = {
  EXTRACT: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  COMPARE: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  SUMMARIZE: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  LABSTATUS: { allowedTools: [READ_TOOL], maxIterations: 3 }, // one tool call, then the answer
  DOCS: { allowedTools: [DOCS_TOOL], maxIterations: 3 },
  NOTE: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  RECALL: { allowedTools: [NO_TOOLS], maxIterations: 1 },
};
/** Goal 38 M3: NOTE and RECALL go to the one Harness with memory ("advisor"); the others go to the stateless "reader". The task decides, never the caller. */
export const MEMORY_TASKS: readonly Task[] = ["NOTE", "RECALL"];
/** The memory actor is fixed here. A caller can never name it, so one caller cannot read or write another actor's notes. */
export const MEMORY_ACTOR = "operator";
/** A caller may name the conversation (the session) for NOTE/RECALL, to get short-term recall. Plain letters, digits and dashes only. */
export const SESSION_ID = /^[a-z0-9-]{33,64}$/;
/** A trace id a caller may bring (Goal F M3): 32 lowercase hex, not all zero (W3C trace context). */
export const TRACE_ID = /^(?!0{32}$)[0-9a-f]{32}$/;
/** Characters the adapter accepts. The bridge limits a notice to 20,000 and adds a short wrapper and, for COMPARE, a short list of earlier notices. */
export const TEXT_LIMIT = 60_000;

/** The Harness answer must hold one JSON object. Anything else is an error: never a guess. */
export function answerOf(text: string): { answer: Record<string, unknown> } {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The reader gave no usable answer.");
  let parsed: unknown;
  try { parsed = JSON.parse(text.slice(start, end + 1)); } catch { throw new Error("The reader gave no usable answer."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The reader gave no usable answer.");
  return { answer: parsed as Record<string, unknown> };
}

/** The document tag as the reader could take it: any case, spaces inside. The notice cannot bring its own tag (same rule as app/src/core/reader.ts). */
const DOCUMENT_TAG = /<\s*\/?\s*document\s*>/gi;

/** The message for the Harness, built here from the checked task and the raw notice: the task line, then the notice between one pair of tags. */
export function envelope(task: string, text: string): string {
  let body = text;
  for (let i = 0; ; i++) { // one pass is not enough: "</docu</document>ment>" becomes "</document>" after one
    const next = body.replace(DOCUMENT_TAG, "");
    if (next === body) break;
    body = next;
    if (i >= 100) { body = ""; break; }
  }
  return `TASK: ${task}\n<document>\n${body}\n</document>`;
}

/**
 * The passage text of a tool result: every string in it, one per line. A string that is itself JSON (the Gateway returns the KB answer as a JSON text) is opened too,
 * so a quote, a backslash or a line break in the passage is plain text again and not an escape sequence. The depth is bounded.
 */
export function evidenceText(value: unknown, depth = 0): string {
  if (depth > 12) return "";
  if (typeof value === "string") {
    const t = value.trim();
    if (t.startsWith("{") || t.startsWith("[")) { try { return evidenceText(JSON.parse(t), depth + 1); } catch { /* plain text */ } }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => evidenceText(v, depth + 1)).join("\n");
  if (value && typeof value === "object") return Object.values(value).map((v) => evidenceText(v, depth + 1)).join("\n");
  return "";
}

const squash = (t: string) => t.replace(/\s+/g, " ").trim();
const letters = (t: string) => (t.match(/\p{L}/gu) ?? []).length;

/** One retrieved passage and the file it came from. The file name is read from the search result itself, never from the model. */
export type Passage = { text: string; file: string };
const PLAIN_FILE = /^[\w][\w .\-]{0,119}$/;
/** The last path segment of a location (a URI or a key), without a query or a fragment; "" when it is not a plain file name. */
function fileOf(location: unknown): string {
  if (typeof location !== "string") return "";
  const last = location.split(/[?#]/)[0].split("/").pop() ?? "";
  let name = last;
  try { name = decodeURIComponent(last); } catch { /* keep as is */ }
  return PLAIN_FILE.test(name) ? name : "";
}
/** The file a search result names: its S3 location, else its document id, else its title. */
function resultFile(o: Record<string, unknown>): string {
  const loc = o.location as { s3Location?: { uri?: unknown } } | undefined;
  const meta = o.metadata as Record<string, unknown> | undefined;
  return fileOf(loc?.s3Location?.uri) || fileOf(o.documentId) || fileOf(meta?._source_uri) || fileOf(meta?._document_title);
}
/**
 * The passages of a tool result: every search result (an object whose content has text) with the file that result names. A string that
 * is itself JSON is opened too (the Gateway returns the KB answer as JSON text). A result with no plain file name is kept with file "",
 * and a quote from it never counts.
 */
export function passagesOf(value: unknown, depth = 0): Passage[] {
  if (depth > 12) return [];
  if (typeof value === "string") {
    const t = value.trim();
    if (t.startsWith("{") || t.startsWith("[")) { try { return passagesOf(JSON.parse(t), depth + 1); } catch { /* plain text */ } }
    return [];
  }
  if (Array.isArray(value)) return value.flatMap((v) => passagesOf(v, depth + 1));
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const content = o.content as { text?: unknown } | string | undefined;
    const text = typeof content === "string" ? content : typeof content?.text === "string" ? content.text : "";
    if (text) return [{ text, file: resultFile(o) }];
    return Object.values(o).flatMap((v) => passagesOf(v, depth + 1));
  }
  return [];
}

/** The text of one chunk of a tool result: the "text" of each item of an array, or a plain string; anything else ("toolUseId", "status") has none. */
export function chunkText(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((i) => (i && typeof i === "object" && typeof (i as { text?: unknown }).text === "string" ? (i as { text: string }).text : "")).join("");
  return "";
}

/**
 * The tool results of one reading. The Harness streams a result in pieces, and a piece can end in the middle of a word or a JSON string:
 * every piece of one result is joined first, and only then read as JSON. A new result starts a new buffer, so two searches never run together.
 */
export class ToolResults {
  private buffers: string[] = [];
  start(): void { this.buffers.push(""); }
  add(chunk: unknown): void {
    if (!this.buffers.length) this.start();
    this.buffers[this.buffers.length - 1] += chunkText(chunk);
  }
  passages(): Passage[] { return this.buffers.flatMap((b) => passagesOf(b)); }
}

/**
 * DOCS: an answer counts only with a quote of ten or more letters that really is in ONE retrieved passage. The source is the file of that
 * passage, taken from the search result: a name that the model made up is never used. Advice only; never proof of a fix.
 */
export function checkCitation(answer: Record<string, unknown>, passages: Passage[]): Record<string, unknown> {
  const quote = typeof answer.quote === "string" ? squash(answer.quote) : "";
  const none = { found: false, answer: "", source: "", quote: "" };
  if (answer.found !== true || letters(quote) < 10) return none;
  const hit = passages.find((p) => p.file && squash(p.text).includes(quote));
  if (!hit) return none;
  // The words shown are the passage's own: the model's own sentence ("answer") is never shown, only the quote that was found in the passage.
  return { found: true, answer: quote.slice(0, 400), source: hit.file, quote };
}
