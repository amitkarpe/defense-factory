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
/**
 * DOCS: an answer counts only with a quote that really is in the passages the search returned. The model's word is not enough:
 * no quote, or a quote that is not in the evidence, becomes "not found". Advice only; never proof of a fix.
 */
export function checkCitation(answer: Record<string, unknown>, evidence: string): Record<string, unknown> {
  const quote = typeof answer.quote === "string" ? squash(answer.quote) : "";
  const none = { found: false, answer: "", source: "", quote: "" };
  if (answer.found !== true || quote.length < 10 || !squash(evidence).includes(quote)) return none;
  return { found: true, answer: String(answer.answer ?? "").slice(0, 400), source: String(answer.source ?? "").slice(0, 120), quote };
}
