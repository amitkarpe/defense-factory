import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleWatched, watchedRefusal, watchedServer, watchedSummary, type Seen } from "./watch.ts";

const now = new Date("2026-12-10T04:00:00Z");
const ok: Seen = { name: "web-1", power: "running", info: { ping: "Online", platform: "Amazon Linux" }, scan: { at: "2026-12-09T04:00:00Z", open: 1 }, patches: [{ title: "sudo.x86_64:0:1.9.15-1", severity: "Critical", state: "Missing" }] };

test("a read server shows its missing patches and the day of the scan", () => {
  const s = watchedServer(ok, now);
  assert.deepEqual([s.state, s.missing, s.scannedAt], ["read", [{ name: "sudo 0:1.9.15-1", severity: "Critical" }], "2026-12-09T04:00:00Z"]);
});

test("a patch that failed or waits for a restart is not in force, and is shown", () => {
  const s = watchedServer({ ...ok, patches: [{ title: "sudo.x86_64:0:1.9.15-1", severity: "Critical", state: "InstalledPendingReboot" }] }, now);
  assert.equal(s.missing[0].name, "sudo 0:1.9.15-1, waits for a restart");
});

test("every way of not knowing is said, and none of them reads as clean", () => {
  const cases: Seen[] = [
    { ...ok, power: "stopped" },
    { ...ok, info: undefined },
    { ...ok, info: { ping: "ConnectionLost", platform: "Amazon Linux" } },
    { ...ok, scan: undefined },
    { ...ok, patches: undefined },
    { ...ok, scan: { at: "2026-11-01T00:00:00Z", open: 0 }, patches: [] },
    { ...ok, scan: { at: "2027-01-01T00:00:00Z", open: 0 }, patches: [] },
    { ...ok, patches: [] },
    { ...ok, scan: { at: "not a date", open: 0 }, patches: [] },
  ];
  for (const c of cases) {
    const s = watchedServer(c, now);
    assert.equal(s.state, "cannot be read");
    assert.ok(s.why.length > 0);
    assert.match(watchedSummary({ servers: [s] }), /0 with none missing, 1 that cannot be read/);
  }
});

test("the sample has one behind, one with nothing missing and one that cannot be read", () => {
  assert.equal(watchedSummary(sampleWatched(now)), "3 watched servers: 1 with missing patches, 1 with none missing, 1 that cannot be read.");
  assert.match(watchedRefusal("web-1"), /^web-1 is watched, not managed: .*Nothing was sent\.$/);
});
