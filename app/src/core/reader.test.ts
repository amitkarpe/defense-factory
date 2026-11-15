import assert from "node:assert/strict";
import { test } from "node:test";
import { askAgain, isNoUsableAnswer, READ_TRIES } from "./reader.ts";
import { foldSteps, type AgentEvent } from "./agentsteps.ts";

const noAnswer = () => new Error("The AI reader gave no usable answer.");

test("only a 500 or no usable answer is asked again", () => {
  assert.equal(isNoUsableAnswer(noAnswer()), true);
  assert.equal(isNoUsableAnswer(new Error("Received error (500) from runtime")), true);
  assert.equal(isNoUsableAnswer(new Error("Received error (403) from runtime")), false);
  assert.equal(isNoUsableAnswer(new Error("The AI reader asked for a tool.")), false);
});

test("a question that fails twice and then works is answered, and each retry is told", async () => {
  let calls = 0; const told: number[] = [];
  const answer = await askAgain(async () => { if (++calls < 3) throw noAnswer(); return { rows: [] }; }, (n) => told.push(n));
  assert.deepEqual(answer, { rows: [] });
  assert.equal(calls, 3);
  assert.deepEqual(told, [1, 2]);
});

test("after three tries the last failure is thrown as it is", async () => {
  let calls = 0; const told: number[] = [];
  await assert.rejects(askAgain(async () => { calls++; throw noAnswer(); }, (n) => told.push(n)), /no usable answer/);
  assert.equal(calls, READ_TRIES);
  assert.deepEqual(told, [1, 2]);
});

test("any other error is thrown at once, with no retry", async () => {
  let calls = 0; let told = 0;
  await assert.rejects(askAgain(async () => { calls++; throw new Error("Received error (403) from runtime"); }, () => told++), /403/);
  assert.equal(calls, 1);
  assert.equal(told, 0);
});

test("the sidebar row says the question was asked again", () => {
  const ids = { threadId: "t1", runId: "r1" };
  const events: AgentEvent[] = [
    { type: "RUN_STARTED", ...ids, timestamp: 1_000, what: "notice.txt" },
    { type: "STEP_STARTED", ...ids, timestamp: 1_000, stepName: "EXTRACT" },
    { type: "CUSTOM", ...ids, timestamp: 2_000, name: "retry", value: { attempt: 1, of: 3 } },
    { type: "STEP_FINISHED", ...ids, timestamp: 3_000, stepName: "EXTRACT" },
  ];
  assert.match(foldSteps(events)[0].note, /asked again \(try 2 of 3\)/);
});
