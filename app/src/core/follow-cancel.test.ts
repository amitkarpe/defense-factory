import assert from "node:assert/strict";
import { test } from "node:test";
import { isLeft, labBackend, pollJob } from "../backend.ts";

// Issue #223: a follower of a run stops reading when the page that started it is gone. The run itself goes on in the bridge.
test("Issue #223: an aborted follower stops after its wait and sends no more reads", async () => {
  const real = globalThis.fetch;
  let reads = 0;
  globalThis.fetch = (async () => { reads++; return new Response(JSON.stringify({ state: "running", results: [] }), { status: 200 }); }) as typeof fetch;
  try {
    const gone = new AbortController();
    const backend = labBackend();
    const followed = backend.followRun!("run-1", () => undefined, gone.signal);
    gone.abort(); // the tab goes away during the first wait
    await assert.rejects(followed, (e) => isLeft(e));
    assert.equal(reads, 0, "no read after the page left");
    // Still follows when the page stays: the first read comes after one wait, and a done run with a proof ends the loop.
    globalThis.fetch = (async () => { reads++; return new Response(JSON.stringify({ state: "done", results: [], proof: { plan: {} } }), { status: 200 }); }) as typeof fetch;
    const stays = new AbortController();
    const proof = await backend.followRun!("run-2", () => undefined, stays.signal);
    assert.equal(reads, 1);
    assert.ok(proof);
  } finally { globalThis.fetch = real; }
});

// Review of PR 225: a read that fails after the page left is a stop, not an error to show.
test("Issue #223: a read that fails after the page left ends the follower as a stop", async () => {
  const real = globalThis.fetch;
  let fail!: () => void;
  let reads = 0;
  globalThis.fetch = (() => { reads++; return new Promise((_, reject) => { fail = () => reject(new Error("network lost")); }); }) as typeof fetch;
  try {
    const gone = new AbortController();
    const followed = labBackend().followRun!("run-3", () => undefined, gone.signal);
    const caught = followed.catch((e: unknown) => e);
    while (reads === 0) await new Promise((r) => setTimeout(r, 50)); // the first read is in flight
    gone.abort(); // the tab goes away while the read is pending
    fail();       // and the read fails
    assert.ok(isLeft(await caught), "the follower ends as a stop (AbortError), not as a network error");
  } finally { globalThis.fetch = real; }
});

// The six tabs follow their jobs with pollJob: once the tab is gone nothing is shown, not after a done job and not after a failed read.
test("Issue #223: pollJob shows and reads nothing after the tab is gone", async () => {
  let here = true, shown = 0;
  const done = pollJob(async () => { here = false; return { state: "done" }; }, () => { shown++; }, () => here, 1);
  assert.equal(await done, null, "the tab left while the read was pending: no result, nothing shown");
  assert.equal(shown, 0);
  here = true;
  const failed = pollJob(async (): Promise<{ state: string }> => { here = false; throw new Error("down"); }, () => { shown++; }, () => here, 1);
  assert.equal(await failed, null, "a failed read after the tab left is a stop, not 'lost contact'");
  here = true;
  const stays = await pollJob(async () => ({ state: "done" }), () => { shown++; }, () => here, 1);
  assert.deepEqual(stays, { job: { state: "done" } });
  assert.equal(shown, 1);
});
