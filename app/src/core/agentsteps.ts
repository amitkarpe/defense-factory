// The live agent sidebar (Goal 14): what the AI agent does, step by step. Watch only.
// The bridge sends AG-UI-shaped events (https://docs.ag-ui.com: RUN_STARTED, STEP_STARTED, STEP_FINISHED, RUN_FINISHED, RUN_ERROR, CUSTOM).
// No chat, no tool call, no text from the notice: only the step names, the name of the dropped file, counts, tokens and dollars.

export type AgentTask = "EXTRACT" | "COMPARE" | "SUMMARIZE" | "DOCS";

export type AgentEvent =
  | { type: "RUN_STARTED"; threadId: string; runId: string; timestamp: number; what: string }
  | { type: "STEP_STARTED"; threadId: string; runId: string; timestamp: number; stepName: AgentTask }
  | { type: "STEP_FINISHED"; threadId: string; runId: string; timestamp: number; stepName: AgentTask }
  | { type: "CUSTOM"; threadId: string; runId: string; timestamp: number; name: "usage"; value: { tokensIn: number; tokensOut: number; cost: string } }
  | { type: "CUSTOM"; threadId: string; runId: string; timestamp: number; name: "rows"; value: { found: number; dropped: number } }
  | { type: "CUSTOM"; threadId: string; runId: string; timestamp: number; name: "retry"; value: { attempt: number; of: number } }
  | { type: "RUN_FINISHED"; threadId: string; runId: string; timestamp: number }
  | { type: "RUN_ERROR"; threadId: string; runId: string; timestamp: number; message: string };

/** The plain name of each step, for the sidebar. */
export const STEP_TEXT: Record<AgentTask, string> = {
  EXTRACT: "Reading the notice",
  COMPARE: "Comparing with earlier notices in memory",
  SUMMARIZE: "Writing the two-sentence summary",
  DOCS: "Searching the documents",
};

/** One line of the sidebar: a step of the agent, with its state and what it used. */
export interface StepRow {
  runId: string; threadId: string; what: string; step: string; state: "running" | "done" | "failed";
  started: number; seconds?: number; note: string;
}

/** The most rows the sidebar keeps; older steps fall off. */
export const MAX_ROWS = 30;

/** Folds the events into sidebar rows, newest first. Unknown or broken events are skipped. */
export function foldSteps(events: AgentEvent[]): StepRow[] {
  const rows = new Map<string, StepRow>();
  const what = new Map<string, string>();
  for (const e of events) {
    if (!e || typeof e !== "object" || typeof e.runId !== "string") continue;
    const row = rows.get(e.runId);
    if (e.type === "RUN_STARTED") what.set(e.runId, String(e.what ?? "").slice(0, 120));
    else if (e.type === "STEP_STARTED" && STEP_TEXT[e.stepName]) {
      rows.set(e.runId, { runId: e.runId, threadId: e.threadId, what: what.get(e.runId) ?? "", step: STEP_TEXT[e.stepName], state: "running", started: e.timestamp, note: "" });
    } else if (row && e.type === "STEP_FINISHED") {
      row.state = "done"; row.seconds = Math.max(0, Math.round((e.timestamp - row.started) / 1000));
    } else if (row && e.type === "CUSTOM" && e.name === "usage") {
      const v = e.value;
      row.note = [row.note, `${Number(v.tokensIn).toLocaleString("en-US")} tokens in, ${Number(v.tokensOut).toLocaleString("en-US")} out${v.cost ? `, ${v.cost}` : ""}`].filter(Boolean).join(". ");
    } else if (row && e.type === "CUSTOM" && e.name === "rows") {
      const v = e.value;
      row.note = [`${v.found} ${v.found === 1 ? "row" : "rows"} found${v.dropped ? `, ${v.dropped} dropped (a CVE number not in the text)` : ""}`, row.note].filter(Boolean).join(". ");
    } else if (row && e.type === "CUSTOM" && e.name === "retry") {
      row.note = [row.note, `The model gave no usable answer; asked again (try ${Number(e.value.attempt) + 1} of ${Number(e.value.of)})`].filter(Boolean).join(". ");
    } else if (row && e.type === "RUN_ERROR") {
      row.state = "failed"; row.note = [row.note, String(e.message ?? "").slice(0, 200)].filter(Boolean).join(". "); // the numbers of a failed step stay
    }
  }
  return [...rows.values()].sort((a, b) => b.started - a.started).slice(0, MAX_ROWS);
}
