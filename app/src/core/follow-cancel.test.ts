import assert from "node:assert/strict";
import { test } from "node:test";
import { isLeft, labBackend } from "../backend.ts";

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
