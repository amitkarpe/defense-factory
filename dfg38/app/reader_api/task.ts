// Pure helpers of the adapter: the task names, the size limit, and the check of the Harness answer.
export const TASKS = ["EXTRACT", "COMPARE", "SUMMARIZE", "LABSTATUS"] as const;
export type Task = (typeof TASKS)[number];

/** Goal 38 M2: what the Harness may do for each task. The task decides, never the caller. Three tasks have no tool; LABSTATUS has the one read tool. */
export const NO_TOOLS = "no_tools_allowed";
export const READ_TOOL = "@reads/facts___readLabStatus";
export const LIMITS: Record<Task, { allowedTools: string[]; maxIterations: number }> = {
  EXTRACT: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  COMPARE: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  SUMMARIZE: { allowedTools: [NO_TOOLS], maxIterations: 1 },
  LABSTATUS: { allowedTools: [READ_TOOL], maxIterations: 3 }, // one tool call, then the answer
};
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
