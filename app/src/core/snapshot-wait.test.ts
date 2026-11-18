// Safety rule (#469): a before-fix snapshot is deleted only when AWS has finished it. Deleted while "pending", it keeps the disk of a server
// that is torn down right after in "deleting" for about 40 minutes, and the teardown readback (strict: a "deleting" disk is not gone) fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deleteSnapshotsWith } from "../../../bridge/aws.ts";

/** A fake AWS: each snapshot answers its states in order (the last one stays), and every call is written down. */
function fake(states: Record<string, string[]>, servers: Record<string, string> = {}, failDelete: string[] = []) {
  const calls: string[] = [];
  const asked: Record<string, number> = {};
  return {
    calls,
    deps: {
      list: async () => {
        calls.push("list");
        return Object.keys(states).map((id) => {
          const seen = (asked[id] = (asked[id] ?? -1) + 1);
          const list = states[id];
          return { id, server: servers[id] ?? "a", state: list[Math.min(seen, list.length - 1)] };
        });
      },
      remove: async (id: string) => { calls.push(`delete ${id}`); if (failDelete.includes(id)) throw new Error("refused"); },
      sleep: async (ms: number) => { calls.push(`sleep ${ms}`); },
    },
  };
}

test("a pending snapshot is deleted only after AWS says completed", async () => {
  const f = fake({ "snap-1": ["pending", "pending", "completed"] });
  assert.equal(await deleteSnapshotsWith(f.deps), 1);
  const at = f.calls.indexOf("delete snap-1");
  assert.ok(at > 0 && f.calls.slice(0, at).filter((c) => c === "sleep 10000").length === 2, `two waits of 10 s before the delete: ${f.calls.join(", ")}`);
  assert.equal(f.calls.filter((c) => c.startsWith("delete")).length, 1);
});

test("a completed snapshot is deleted at once, with no wait", async () => {
  const f = fake({ "snap-1": ["completed"] });
  assert.equal(await deleteSnapshotsWith(f.deps), 1);
  assert.ok(!f.calls.some((c) => c.startsWith("sleep")), f.calls.join(", "));
});

test("the wait is bounded: a snapshot still pending after the tries is NOT deleted (it stays for the cost check and lab down)", async () => {
  const f = fake({ "snap-1": ["pending"] });
  assert.equal(await deleteSnapshotsWith(f.deps, undefined, 3), 0);
  assert.equal(f.calls.filter((c) => c === "sleep 10000").length, 3);
  assert.ok(!f.calls.some((c) => c.startsWith("delete")), f.calls.join(", "));
});

test("a poll that fails keeps the deletes already made, and the snapshot it could not read is not deleted", async () => {
  const f = fake({ "snap-1": ["completed"], "snap-2": ["pending"] });
  const list = f.deps.list;
  let reads = 0;
  f.deps.list = async () => { if (reads++ >= 1) throw new Error("throttled"); return list(); };   // the first read lists both; every later read fails
  assert.equal(await deleteSnapshotsWith(f.deps), 1);
  assert.deepEqual(f.calls.filter((c) => c.startsWith("delete")), ["delete snap-1"]);
});

test("a snapshot that is gone while waiting is not deleted again; one server's snapshots only when a server is named", async () => {
  const gone = fake({ "snap-1": ["pending"] });
  const list = gone.deps.list;
  let reads = 0;
  gone.deps.list = async () => (reads++ === 0 ? list() : []);
  assert.equal(await deleteSnapshotsWith(gone.deps), 0);
  assert.ok(!gone.calls.some((c) => c.startsWith("delete")));

  const two = fake({ "snap-a": ["pending", "completed"], "snap-b": ["completed"] }, { "snap-a": "a", "snap-b": "b" });
  assert.equal(await deleteSnapshotsWith(two.deps, "b"), 1);
  assert.deepEqual(two.calls.filter((c) => c.startsWith("delete")), ["delete snap-b"]);
  assert.ok(!two.calls.some((c) => c.startsWith("sleep")), "the pending snapshot of the other server is not waited for");
});

test("a delete that AWS refuses is not counted, and the others still go", async () => {
  const f = fake({ "snap-1": ["completed"], "snap-2": ["completed"] }, {}, ["snap-1"]);
  assert.equal(await deleteSnapshotsWith(f.deps), 1);
  assert.deepEqual(f.calls.filter((c) => c.startsWith("delete")), ["delete snap-1", "delete snap-2"]);
});

test("the delete waits through every pending read (3 waits for 3 pending reads), then goes", async () => {
  const f = fake({ "snap-1": ["pending", "pending", "pending", "completed"] });
  await deleteSnapshotsWith(f.deps);
  const at = f.calls.indexOf("delete snap-1");
  assert.equal(f.calls.slice(0, at).filter((c) => c === "sleep 10000").length, 3);
});
