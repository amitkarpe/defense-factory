// Goal G, milestone 3 (#545): the proposed restart groups are pure and deterministic; accounts never merge.
import assert from "node:assert/strict";
import test from "node:test";
import { planLine, restartGroups, type PlanRow, type ServerRef } from "./restartgroups.ts";

const S = (name: string, account = "acct-a", region = "r1"): ServerRef => ({ account, region, name });
const R = (id: string, servers: ServerRef[], restart: PlanRow["restart"], deadline?: string): PlanRow => ({ id, servers, restart, ...(deadline ? { deadline } : {}) });

test("no rows: no servers and no groups", () => {
  const p = restartGroups([]);
  assert.deepEqual([p.servers, p.groups.length], [0, 0]);
  assert.equal(planLine(p), "0 servers, 0 proposed restart groups");
});
test("servers with the same restart need in one account and region share a group; every group lists its rows", () => {
  const p = restartGroups([R("openssl", [S("a"), S("b")], "yes"), R("kernel", [S("a")], "yes")]);
  assert.equal(p.groups.length, 1);
  assert.deepEqual(p.groups[0].servers, ["a", "b"]);
  assert.deepEqual(p.groups[0].rows, ["kernel", "openssl"]);
  assert.equal(planLine(p), "2 servers, 1 proposed restart group");
});
test("one server takes the strongest need of its rows: yes, then unknown, then no", () => {
  assert.equal(restartGroups([R("x", [S("a")], "no"), R("y", [S("a")], "yes")]).groups[0].restart, "yes");
  assert.equal(restartGroups([R("x", [S("a")], "no"), R("y", [S("a")], "unknown")]).groups[0].restart, "unknown");
  assert.equal(restartGroups([R("x", [S("a")], "no")]).groups[0].restart, "no");
});
test("the same server name in two accounts or two regions is two servers in two groups, never merged", () => {
  const p = restartGroups([R("x", [S("a", "acct-a"), S("a", "acct-b"), S("a", "acct-a", "r2")], "yes")]);
  assert.equal(p.servers, 3);
  assert.equal(p.groups.length, 3);
  assert.equal(new Set(p.groups.map((g) => `${g.account}/${g.region}`)).size, 3);
});
test("different restart needs make different groups; a server is in exactly one group", () => {
  const p = restartGroups([R("k", [S("a")], "yes"), R("o", [S("a"), S("b")], "no")]);
  assert.deepEqual(p.groups.map((g) => [g.restart, g.servers]), [["yes", ["a"]], ["no", ["b"]]]);
  assert.equal(p.groups.flatMap((g) => g.servers).length, p.servers);
});
test("the earliest recorded deadline wins; none recorded is null and sorts last", () => {
  const p = restartGroups([R("x", [S("a")], "yes", "2026-12-05T00:00:00Z"), R("y", [S("a")], "yes", "2026-12-01T00:00:00Z"), R("z", [S("b", "acct-b")], "yes"), R("w", [S("c", "acct-c")], "yes", "2026-12-03T00:00:00Z"), R("bad", [S("c", "acct-c")], "yes", "not a date")]);
  assert.deepEqual(p.groups.map((g) => g.deadline?.slice(0, 10) ?? null), ["2026-12-01", "2026-12-03", null]);
});
test("the same input in any order gives the same plan", () => {
  const rows = [R("a", [S("s1"), S("s2")], "yes", "2026-12-02T00:00:00Z"), R("b", [S("s2")], "unknown"), R("c", [S("s3", "acct-b")], "no")];
  assert.deepEqual(restartGroups(rows), restartGroups([...rows].reverse()));
});
test("a row with no server adds nothing", () => {
  const p = restartGroups([R("x", [], "yes")]);
  assert.deepEqual([p.servers, p.groups.length, p.rows], [0, 0, 0]);
});
