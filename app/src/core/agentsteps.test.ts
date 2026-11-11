import assert from "node:assert/strict";
import { test } from "node:test";
import { foldSteps, MAX_ROWS, type AgentEvent } from "./agentsteps.ts";

const ids = (runId: string) => ({ threadId: "t1", runId });

test("the sidebar folds AG-UI-shaped events into one row per step, newest first", () => {
  const events: AgentEvent[] = [
    { type: "RUN_STARTED", ...ids("r1"), timestamp: 1_000, what: "vendor-notice.txt" },
    { type: "STEP_STARTED", ...ids("r1"), timestamp: 1_000, stepName: "EXTRACT" },
    { type: "STEP_FINISHED", ...ids("r1"), timestamp: 4_200, stepName: "EXTRACT" },
    { type: "CUSTOM", ...ids("r1"), timestamp: 4_200, name: "usage", value: { tokensIn: 1200, tokensOut: 300, cost: "about USD 0.0015" } },
    { type: "CUSTOM", ...ids("r1"), timestamp: 4_201, name: "rows", value: { found: 3, dropped: 1 } },
    { type: "RUN_FINISHED", ...ids("r1"), timestamp: 4_201 },
    { type: "RUN_STARTED", ...ids("r2"), timestamp: 5_000, what: "vendor-notice.txt" },
    { type: "STEP_STARTED", ...ids("r2"), timestamp: 5_000, stepName: "COMPARE" },
  ];
  const rows = foldSteps(events);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].step, "Comparing with earlier notices in memory");
  assert.equal(rows[0].state, "running");
  assert.equal(rows[1].state, "done");
  assert.equal(rows[1].seconds, 3);
  assert.equal(rows[1].what, "vendor-notice.txt");
  assert.equal(rows[1].note, "3 rows found, 1 dropped (a CVE number not in the text). 1,200 tokens in, 300 out, about USD 0.0015");
});

test("an error marks the step failed; broken or unknown events are skipped; old rows fall off", () => {
  const rows = foldSteps([
    { type: "STEP_STARTED", ...ids("r1"), timestamp: 1, stepName: "SUMMARIZE" },
    { type: "RUN_ERROR", ...ids("r1"), timestamp: 2, message: "The AI reader gave no usable answer." },
    null as never, { type: "STEP_STARTED", ...ids("r9"), timestamp: 3, stepName: "RUN_SHELL" as never },
    { type: "STEP_FINISHED", ...ids("nobody"), timestamp: 4, stepName: "EXTRACT" },
  ]);
  assert.deepEqual(rows.map((r) => [r.state, r.note]), [["failed", "The AI reader gave no usable answer."]]);
  const many = Array.from({ length: 40 }, (_, i): AgentEvent => ({ type: "STEP_STARTED", ...ids(`r${i}`), timestamp: i, stepName: "EXTRACT" }));
  assert.equal(foldSteps(many).length, MAX_ROWS);
  assert.equal(foldSteps(many)[0].runId, "r39");
});
