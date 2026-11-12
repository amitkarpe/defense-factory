import test from "node:test";
import assert from "node:assert/strict";
import { TASKS, TEXT_LIMIT, answerOf } from "./task.ts";

test("answerOf: one JSON object is read, with text around it", () => {
  assert.deepEqual(answerOf('Here: {"summary":"x","rows":[]} done'), { answer: { summary: "x", rows: [] } });
});
test("answerOf: no object, broken JSON or an array is an error, never a guess", () => {
  for (const bad of ["", "no json", "{broken", "[1,2]"]) assert.throws(() => answerOf(bad), /no usable answer/);
});
test("the adapter knows three tasks and a size limit", () => {
  assert.deepEqual([...TASKS], ["EXTRACT", "COMPARE", "SUMMARIZE"]);
  assert.ok(TEXT_LIMIT >= 20_000);
});
