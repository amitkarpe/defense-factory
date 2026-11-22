// Safety rules (Goal J, #561): a socket table is read exactly or refused; scope is decided by the address; the lines never
// claim more than the table says.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPOSURE_LIMITS, exposureFromRun, isIp, unownedOf, listenerLine, listenersOf, parseListeners, scopeOf } from "./exposure.ts";

const TABLE = [
  `tcp   LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1200,fd=3))`,
  `tcp   LISTEN 0 128 [::]:22 [::]:* users:(("sshd",pid=1200,fd=4))`,
  `udp   UNCONN 0 0 127.0.0.1:323 0.0.0.0:* users:(("chronyd",pid=900,fd=5))`,
  `udp   UNCONN 0 0 [::1]:323 [::]:* users:(("chronyd",pid=900,fd=6))`,
  `tcp   LISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:* users:(("systemd-resolve",pid=700,fd=14))`,
  `tcp   LISTEN 0 128 10.0.1.5:8080 0.0.0.0:* users:(("app",pid=1500,fd=7))`,
  `OWNER 1200 openssh-server`,
  `OWNER 900 chrony`,
  `END 6`,
].join("\n");

test("a whole table is read: ports, scope, owner package", () => {
  const r = parseListeners(TABLE);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.listeners.map((l) => [l.process, l.port, l.scope, l.pkg]), [
    ["sshd", 22, "all", "openssh-server"], ["sshd", 22, "all", "openssh-server"],
    ["chronyd", 323, "local", "chrony"], ["chronyd", 323, "local", "chrony"],
    ["systemd-resolve", 53, "local", undefined], ["app", 8080, "address", undefined],
  ]);
  assert.equal(r.listeners[4].address, "127.0.0.53%lo");
});

test("scope follows the address", () => {
  for (const [a, s] of [["0.0.0.0", "all"], ["::", "all"], ["*", "all"], ["127.0.0.1", "local"], ["127.9.9.9", "local"], ["::1", "local"], ["10.0.1.5", "address"], ["127.0.0.1.evil", "address"], ["::ffff:0.0.0.0", "all"], ["::ffff:127.0.0.1", "local"], ["::FFFF:10.0.1.5", "address"]] as const) assert.equal(scopeOf(a), s, a);
});

test("an empty table with its end line is read as no listener; without the end line it is refused", () => {
  const ok = parseListeners("END 0");
  assert.ok(ok.ok && ok.listeners.length === 0);
  for (const bad of ["", "\n", `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))`]) {
    const r = parseListeners(bad);
    assert.ok(!r.ok && r.message.length > 0, JSON.stringify(bad));
  }
});

test("a cut or odd table is refused, never read as fewer listeners", () => {
  const first = TABLE.split("\n");
  const cut = [first[0], first[1], first[8]].join("\n"); // two rows then END 6
  const odd = [...first.slice(0, 2), "tcp LISTEN 0 128 0.0.0.0:99999 0.0.0.0:*", first[8]].join("\n");
  for (const bad of [cut, odd, "tcp LISTEN 0 128 0.0.0.0:22\nEND 1", "tcp ESTAB 0 0 0.0.0.0:22 0.0.0.0:*\nEND 1", "udp LISTEN 0 0 0.0.0.0:53 0.0.0.0:*\nEND 1", `tcp LISTEN 0 128 :22 0.0.0.0:* users:(("a",pid=1,fd=1))\nEND 1`, "tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* junk\nEND 1", `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",garbage\nEND 1`, `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))junk\nEND 1`, `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3),junk)\nEND 1`, "tcp LISTEN 0 128 127.999.999.999:22 0.0.0.0:*\nEND 1", "tcp LISTEN 0 128 not-an-address:22 0.0.0.0:*\nEND 1", "tcp LISTEN 0 128 [12::zz]:22 [::]:*\nEND 1", 7 as never]) {
    const r = parseListeners(bad);
    assert.ok(!r.ok && r.message.length > 0, JSON.stringify(bad));
  }
});

test("a row with no process column still reads, as unknown", () => {
  const r = parseListeners("tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\nEND 1");
  assert.ok(r.ok && r.listeners[0].process === "unknown");
});

test("lines: one per port, the wider scope wins, and the limits are stated", () => {
  const r = parseListeners(TABLE);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(listenersOf(r.listeners, "openssh-server").map(listenerLine), ["sshd: port 22 (tcp), all addresses"]);
  assert.deepEqual(listenersOf(r.listeners, "chrony").map(listenerLine), ["chronyd: port 323 (udp), this machine only"]);
  assert.deepEqual(listenersOf(r.listeners, "zlib"), []);
  assert.equal(listenerLine({ proto: "tcp", port: 8080, address: "10.0.1.5", scope: "address", process: "app" }), "app: port 8080 (tcp), one address (10.0.1.5)");
  assert.match(EXPOSURE_LIMITS, /not proof/);
  assert.doesNotMatch(EXPOSURE_LIMITS + listenerLine(r.listeners[0]), /safe|exploitable|reachable from/i);
});

test("two separate addresses on one port are both named, and a wildcard hides none (Codex P2s on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 10.0.1.5:8080 0.0.0.0:* users:((\"app\",pid=1,fd=3))", "tcp LISTEN 0 128 10.0.2.9:8080 0.0.0.0:* users:((\"app\",pid=1,fd=4))", "tcp LISTEN 0 128 127.0.0.1:8080 0.0.0.0:* users:((\"app\",pid=1,fd=5))", "OWNER 1 myapp", "END 3"].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(listenersOf(r.listeners, "myapp").map(listenerLine), ["app: port 8080 (tcp), one address (10.0.1.5)", "app: port 8080 (tcp), one address (10.0.2.9)", "app: port 8080 (tcp), this machine only"]);
  // A wildcard does not hide a narrower binding of the same port, in either address family (Codex P2 round 2).
  const w = parseListeners(["tcp LISTEN 0 128 0.0.0.0:8080 0.0.0.0:* users:((\"app\",pid=1,fd=3))", "tcp LISTEN 0 128 [::1]:8080 [::]:* users:((\"app\",pid=1,fd=4))", "tcp LISTEN 0 128 [::]:8080 [::]:* users:((\"app\",pid=1,fd=6))", "OWNER 1 myapp", "END 3"].join("\n"));
  assert.ok(w.ok);
  if (w.ok) assert.deepEqual(listenersOf(w.listeners, "myapp").map(listenerLine), ["app: port 8080 (tcp), all addresses", "app: port 8080 (tcp), this machine only"]);
});

test("a missing process never takes an owner, and two processes of one package keep their own lines (Codex P2s round 4 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 0.0.0.0:9000 0.0.0.0:*", "tcp LISTEN 0 128 0.0.0.0:9001 0.0.0.0:* users:((\"unknown\",pid=2,fd=3))", "OWNER 2 strangepkg", "END 2"].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(listenersOf(r.listeners, "strangepkg").map((l) => l.port), [9001]);
  const w = parseListeners(["tcp LISTEN 0 128 0.0.0.0:8080 0.0.0.0:* users:((\"front\",pid=1,fd=3))", "tcp LISTEN 0 128 [::]:8080 [::]:* users:((\"back\",pid=2,fd=4))", "OWNER 1 suite", "OWNER 2 suite", "END 2"].join("\n"));
  assert.ok(w.ok);
  if (w.ok) assert.deepEqual(listenersOf(w.listeners, "suite").map(listenerLine), ["back: port 8080 (tcp), all addresses", "front: port 8080 (tcp), all addresses"]);
});

test("ownership is by process id, not by name (Codex P2s round 5 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 0.0.0.0:3000 0.0.0.0:* users:((\"node\",pid=10,fd=3))", "tcp LISTEN 0 128 127.0.0.1:3001 0.0.0.0:* users:((\"node\",pid=11,fd=3))", "tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"nginx\",pid=5,fd=3),(\"nginx\",pid=6,fd=3))", "OWNER 10 appone", "OWNER 11 apptwo", "OWNER 5 nginx", "END 3"].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(listenersOf(r.listeners, "appone").map((l) => l.port), [3000]);
  assert.deepEqual(listenersOf(r.listeners, "apptwo").map((l) => l.port), [3001]);
  assert.deepEqual(listenersOf(r.listeners, "nginx").map((l) => l.port), [80]);
});

test("a socket shared by several processes gives every owning package its line (Codex P2 round 6 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"master\",pid=5,fd=3),(\"worker\",pid=6,fd=3))", "OWNER 5 pkga", "OWNER 6 pkgb", "END 1"].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(listenersOf(r.listeners, "pkga").map((l) => l.port), [80]);
  assert.deepEqual(listenersOf(r.listeners, "pkgb").map((l) => l.port), [80]);
});

test("a process name with spaces is read; two owners for one process id are refused (Codex P2s round 7 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"my app\",pid=5,fd=3))", "OWNER 5 mypkg", "END 1"].join("\n"));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(listenersOf(r.listeners, "mypkg").map(listenerLine), ["my app: port 80 (tcp), all addresses"]);
  for (const bad of [["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"a\",pid=5,fd=3))", "OWNER 5 pkga", "OWNER 5 pkgb", "END 1"].join("\n")]) {
    const w = parseListeners(bad);
    assert.ok(!w.ok && w.message.length > 0);
  }
  const same = parseListeners(["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"a\",pid=5,fd=3))", "OWNER 5 pkga", "OWNER 5 pkga", "END 1"].join("\n"));
  assert.ok(same.ok);
});

test("a scoped IPv6 address reads; one pid under two names is refused (Codex P2s round 8 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 [fe80::1]%eth0:443 [::]:* users:((\"app\",pid=5,fd=3))", "OWNER 5 mypkg", "END 1"].join("\n"));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.listeners[0].address, r.listeners[0].scope], ["fe80::1%eth0", "address"]);
  const bad = ["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"a\",pid=5,fd=3))", "tcp LISTEN 0 128 0.0.0.0:81 0.0.0.0:* users:((\"b\",pid=5,fd=3))", "END 2"].join("\n");
  assert.ok(!parseListeners(bad).ok);
  assert.ok(!parseListeners(["tcp LISTEN 0 128 0.0.0.0:80 0.0.0.0:* users:((\"a\",pid=5,fd=3),(\"b\",pid=5,fd=4))", "END 1"].join("\n")).ok);
});

test("the same link-local address on two interfaces is two bindings (Codex P2 round 10 on #562)", () => {
  const r = parseListeners(["tcp LISTEN 0 128 [fe80::1]%eth0:443 [::]:* users:((\"app\",pid=5,fd=3))", "tcp LISTEN 0 128 [fe80::1]%eth1:443 [::]:* users:((\"app\",pid=5,fd=4))", "OWNER 5 mypkg", "END 2"].join("\n"));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(listenersOf(r.listeners, "mypkg").map(listenerLine), ["app: port 443 (tcp), one address (fe80::1%eth0)", "app: port 443 (tcp), one address (fe80::1%eth1)"]);
});

test("a wildcard bound to one interface is one named address, not all addresses", () => {
  const r = parseListeners([`tcp LISTEN 0 128 0.0.0.0%eth0:8443 0.0.0.0:* users:(("app",pid=5,fd=3))`, `END 1`].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.listeners[0].scope, "address");
  assert.equal(listenerLine(r.listeners[0]), "app: port 8443 (tcp), one address (0.0.0.0%eth0)");
});

test("a read that did not finish or did not parse says not read, never nothing listens", () => {
  const cut = exposureFromRun("worker1", { status: "Success", output: `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))\n` });
  assert.equal(cut.read, false);
  const failed = exposureFromRun("worker1", { status: "Failed", output: "", error: "boom" });
  assert.equal(failed.read, false);
  if (!failed.read) assert.match(failed.message, /^Not read:/);
  const timed = exposureFromRun("worker1", { status: "Unknown", output: "END 0" });
  assert.equal(timed.read, false);
  const empty = exposureFromRun("worker1", { status: "Success", output: "END 0\n" });
  assert.deepEqual(empty.read && empty.lines, []);
});

test("a whole answer gives one line for each program, port and scope", () => {
  const r = exposureFromRun("worker1", { status: "Success", output: TABLE });
  assert.ok(r.read);
  if (!r.read) return;
  assert.ok(r.lines.includes("sshd: port 22 (tcp), all addresses"));
  assert.equal(r.lines.filter((l) => l.startsWith("sshd")).length, 1);
  assert.ok(r.lines.includes("chronyd: port 323 (udp), this machine only"));
});

test("listeners with no known owner are counted apart, never dropped", () => {
  const r = parseListeners([
    `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))`,
    `tcp LISTEN 0 128 0.0.0.0:8080 0.0.0.0:* users:(("python3",pid=2,fd=3))`,
    `OWNER 1 openssh-server`, `END 2`].join("\n"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(unownedOf(r.listeners).map((l) => [l.process, l.port]), [["python3", 8080]]);
  assert.deepEqual(listenersOf(r.listeners, "openssh-server").map((l) => l.port), [22]);
});

// Goal J M4: the page bundles exposure.ts, so it may not import node:net. isIp must agree with node's own isIP on real and odd addresses.
test("isIp agrees with node:net isIP", async () => {
  const { isIP } = await import("node:net");
  const cases = ["0.0.0.0", "127.0.0.1", "172.31.44.127", "255.255.255.255", "256.1.1.1", "1.2.3", "01.2.3.4", "1.2.3.4.5", "::", "::1", "fe80::4ff:f9ff:fe09:1011", "2001:db8::", "2001:db8:0:0:0:0:0:1", "1:2:3:4:5:6:7:8", "1:2:3:4:5:6:7:8:9", "1::2::3", ":::", "::ffff:1.2.3.4", "::ffff:0.0.0.0", "::ffff:1.2.3.256", "1:2:3:4:5:6:1.2.3.4", "1:2:3:4:5:6:7:1.2.3.4", "g::1", "12345::1", "", "*", "abc", "1.2.3.4:5", "::1.2.3.4"];
  for (const c of cases) assert.equal(isIp(c), isIP(c) !== 0, `isIp(${JSON.stringify(c)})`);
});

test("exposure.ts imports no node: module (the console page bundles it; the live page went blank on node:net)", async () => {
  const { readFileSync } = await import("node:fs");
  assert.doesNotMatch(readFileSync(new URL("./exposure.ts", import.meta.url), "utf8"), /from\s+["']node:/);
});
