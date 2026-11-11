import assert from "node:assert/strict";
import { test } from "node:test";
import { createFeed } from "./agentfeed.ts";
import type { AgentEvent } from "./agentsteps.ts";

const ev = (runId: string): AgentEvent => ({ type: "RUN_FINISHED", threadId: "t", runId, timestamp: 1 });

test("a page that reconnects with Last-Event-ID gets each event once; a stopped listener gets nothing", () => {
  const feed = createFeed(1000, 3);
  const seen: number[] = [];
  const first = feed.watch((n) => seen.push(n));
  feed.emit(ev("a")); feed.emit(ev("b"));
  assert.deepEqual(seen, [1001, 1002]);
  first.stop();
  feed.emit(ev("c"));
  assert.deepEqual(seen, [1001, 1002]);
  // The page saw up to 1002 and reconnects: it gets only 1003. A page that is new gets the recent ones (3 are kept).
  assert.deepEqual(feed.watch(() => {}, 1002).recent.map((r) => r.seq), [1003]);
  feed.emit(ev("d"));
  assert.deepEqual(feed.watch(() => {}, 0).recent.map((r) => r.seq), [1002, 1003, 1004]);
});
