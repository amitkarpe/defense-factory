// Goal AF (#630): a server that was not read is never "not affected", the page escapes names, and nothing but a read gets in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answers, html, myServer, turnedAway, type Read } from "./mine.ts";

const NOW = new Date("2026-12-10T04:00:00Z");
const entry = (Name: string, Version: string, Release = "1.amzn2023.0.1") => ({ Name, Version, Release });
const base = [entry("bash", "5.2.15"), entry("glibc", "2.34"), entry("system-release", "2023.7.20250512")];
const server = (name: string, entries: unknown[], over: Partial<Read> = {}): Read => ({
  name, power: "running", info: { ping: "Online", platform: "Amazon Linux 2023" }, inventory: { takenAt: "2026-12-10T03:00:00Z", entries }, ...over,
});

test("each server gets its own answer, and one that was not read is a person's", () => {
  const servers = [
    server("new", [...base, entry("openssl", "3.0.8", "9.amzn2023.0.1")]),
    server("old", [...base, entry("openssl", "3.0.8", "1.amzn2023.0.1")]),
    server("stopped", base, { power: "stopped" }),
    server("unmanaged", base, { info: undefined }),
    server("offline", base, { info: { ping: "ConnectionLost", platform: "Amazon Linux 2023" } }),
    server("no-inventory", []),
    server("stale", base, { inventory: { takenAt: "2026-12-07T00:00:00Z", entries: base } }),
    server("ubuntu", [entry("openssl", "3.0.13", "0ubuntu3")]),
    server("half-readable", [...base, { Name: "openssl" }]),
  ].map((s) => myServer(s, NOW));
  const rows = answers(servers, "CVE-2026-1111", [["openssl", "3.0.8-5.amzn2023.0.1"]]);
  assert.deepEqual(rows.map((r) => `${r.server}: ${r.verdict}`), [
    "old: affected",
    "half-readable: a person decides",
    "no-inventory: a person decides",
    "offline: a person decides",
    "stale: a person decides",
    "stopped: a person decides",
    "ubuntu: a person decides",
    "unmanaged: a person decides",
    "new: not affected",
  ]);
  // A CVE Amazon names no fix for clears no server.
  assert.ok(answers(servers, "CVE-2026-2222", undefined).every((r) => r.verdict === "a person decides"));
});

test("a name from AWS or a word from the address bar cannot become markup", () => {
  const page = html({ readAt: NOW.toISOString(), region: "ap-southeast-1", servers: [myServer(server("<script>x</script>", base), NOW)], cve: '"><img>' });
  assert.ok(!page.includes("<script>") && !page.includes("<img>"));
});

test("only a read from this computer's own address is answered", () => {
  assert.equal(turnedAway("GET", "127.0.0.1:4430", 4430), undefined);
  assert.equal(turnedAway("POST", "127.0.0.1:4430", 4430)?.status, 405);
  assert.equal(turnedAway("DELETE", "localhost:4430", 4430)?.status, 405);
  assert.equal(turnedAway("GET", "attacker.example:4430", 4430)?.status, 403);
});
