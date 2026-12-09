import { test } from "node:test";
import assert from "node:assert/strict";
import { netFactsFrom, netRead, reachLines, reachOf, type NaclEntry, type NetFacts, type RawNet, type SgRule } from "./reach.ts";

const ssh = { proto: "tcp", port: 22, scope: "all" } as const;
const rule = (id: string, source: SgRule["source"], port = 22): SgRule => ({ id, group: "sg-a", proto: "tcp", from: port, to: port, source });
const allow: NaclEntry[] = [{ num: 100, action: "allow", proto: "-1", from: null, to: null, cidr: "0.0.0.0/0" }, { num: 32767, action: "deny", proto: "-1", from: null, to: null, cidr: "0.0.0.0/0" }];
const wide = rule("sgr-wide", { kind: "v4", value: "0.0.0.0/0" });
const base: NetFacts = { groups: ["sg-a"], rules: [wide], publicIp: true, route: "internet", nacl: allow };

test("every fact allows it: open, naming the three rules behind it", () => {
  const r = reachOf(ssh, base);
  assert.equal(r.state, "open");
  assert.match(r.text, /sgr-wide/);
  assert.match(r.text, /internet gateway/);
  assert.match(r.text, /access list rule 100/);
});

test("no rule for the port: blocked, naming the groups; a rule for IPv6 only does not open IPv4", () => {
  assert.equal(reachOf(ssh, { ...base, rules: [] }).state, "blocked");
  assert.match(reachOf(ssh, { ...base, rules: [] }).text, /sg-a/);
  assert.equal(reachOf(ssh, { ...base, rules: [rule("sgr-6", { kind: "v6", value: "::/0" })] }).state, "blocked");
  assert.equal(reachOf(ssh, { ...base, rules: [rule("sgr-other", { kind: "v4", value: "0.0.0.0/0" }, 80)] }).state, "blocked");
});

test("a rule for a range, a group or a list is limited, never open", () => {
  const r = reachOf(ssh, { ...base, rules: [rule("sgr-net", { kind: "v4", value: "192.0.2.0/24" })] });
  assert.equal(r.state, "limited");
  assert.match(r.text, /192\.0\.2\.0\/24/);
  assert.match(r.text, /sgr-net/);
  assert.equal(reachOf(ssh, { ...base, rules: [rule("sgr-g", { kind: "group", value: "another security group" })] }).state, "limited");
});

test("a fact that was not read is named and gives not known, never open or blocked", () => {
  assert.match(reachOf(ssh, { ...base, rules: null }).text, /security group rules were not read/);
  assert.equal(reachOf(ssh, { ...base, publicIp: null }).state, "not-known");
  assert.equal(reachOf(ssh, { ...base, route: null }).state, "not-known");
  assert.match(reachOf(ssh, { ...base, nacl: null }).text, /network access list was not read/);
  for (const f of [{ rules: null }, { publicIp: null }, { route: null }, { nacl: null }]) assert.equal(reachOf(ssh, { ...base, ...f }).state, "not-known");
});

test("no public address, no route to a gateway, or an access list deny: blocked, with the reason", () => {
  assert.match(reachOf(ssh, { ...base, publicIp: false }).text, /no public IPv4 address/);
  assert.match(reachOf(ssh, { ...base, route: "none" }).text, /no route to an internet gateway/);
  const deny: NaclEntry[] = [{ num: 90, action: "deny", proto: "6", from: 22, to: 22, cidr: "0.0.0.0/0" }, ...allow];
  const r = reachOf(ssh, { ...base, nacl: deny });
  assert.equal(r.state, "blocked");
  assert.match(r.text, /rule 90 denies/);
  // The default deny at the end: with no allow before it, it blocks.
  assert.equal(reachOf(ssh, { ...base, nacl: allow.slice(1) }).state, "blocked");
});

test("a program that listens on this machine only is not kept out by a network rule", () => {
  const r = reachOf({ proto: "tcp", port: 631, scope: "local" }, { ...base, rules: [] });
  assert.equal(r.state, "blocked");
  assert.match(r.text, /this machine only/);
});

test("the words never say exploitable, safe or vulnerable", () => {
  const facts: NetFacts[] = [base, { ...base, rules: [] }, { ...base, rules: null }, { ...base, publicIp: false }, { ...base, nacl: null }];
  for (const f of facts) assert.doesNotMatch(reachOf(ssh, f).text, /exploit|safe|vulnerable|secure/i);
});

test("two listeners of one port and protocol give one line", () => {
  assert.equal(reachLines([ssh, { ...ssh }, { proto: "tcp", port: 80, scope: "all" }], base).length, 2);
});

const raw = (more: Partial<RawNet> = {}): RawNet => ({
  instance: { publicIp: "198.51.100.7", subnet: "subnet-1", groups: ["sg-a"] },
  rules: { SecurityGroupRules: [
    { SecurityGroupRuleId: "sgr-1", GroupId: "sg-a", IsEgress: false, IpProtocol: "tcp", FromPort: 22, ToPort: 22, CidrIpv4: "192.0.2.0/24" },
    { SecurityGroupRuleId: "sgr-out", GroupId: "sg-a", IsEgress: true, IpProtocol: "-1", FromPort: -1, ToPort: -1, CidrIpv4: "0.0.0.0/0" },
    { SecurityGroupRuleId: "sgr-else", GroupId: "sg-other", IsEgress: false, IpProtocol: "tcp", FromPort: 22, ToPort: 22, CidrIpv4: "0.0.0.0/0" },
  ] },
  acls: { NetworkAcls: [{ Associations: [{ SubnetId: "subnet-1" }], Entries: [
    { RuleNumber: 100, Egress: false, Protocol: "-1", RuleAction: "allow", CidrBlock: "0.0.0.0/0" },
    { RuleNumber: 100, Egress: true, Protocol: "-1", RuleAction: "allow", CidrBlock: "0.0.0.0/0" },
  ] }] },
  routes: { RouteTables: [{ Associations: [{ Main: true }], Routes: [{ DestinationCidrBlock: "0.0.0.0/0", GatewayId: "igw-1", State: "active" }] }] },
  ...more,
});

test("what AWS says becomes facts: only this server's groups, only inbound, the subnet's list, the main route as a fallback", () => {
  const f = netFactsFrom(raw());
  assert.deepEqual(f.groups, ["sg-a"]);
  assert.deepEqual(f.rules?.map((r) => r.id), ["sgr-1"]);
  assert.equal(f.publicIp, true);
  assert.equal(f.route, "internet");
  assert.deepEqual(f.nacl?.map((e) => e.num), [100]);
  assert.equal(reachOf(ssh, f).state, "limited");
});

test("an answer that is missing or odd stays not read", () => {
  const f = netFactsFrom(raw({ instance: null, rules: null, acls: null, routes: null }));
  assert.deepEqual([f.rules, f.publicIp, f.route, f.nacl], [null, null, null, null]);
  // A rule with no source that is understood: the whole rule list is not read.
  const odd = netFactsFrom(raw({ rules: { SecurityGroupRules: [{ SecurityGroupRuleId: "sgr-x", GroupId: "sg-a", IsEgress: false, IpProtocol: "tcp", FromPort: 22, ToPort: 22 }] } }));
  assert.equal(odd.rules, null);
  // A subnet whose table has no route out: none, not unknown.
  const none = netFactsFrom(raw({ routes: { RouteTables: [{ Associations: [{ SubnetId: "subnet-1" }], Routes: [{ DestinationCidrBlock: "10.0.0.0/16", GatewayId: "local", State: "active" }] }] } }));
  assert.equal(none.route, "none");
  // No public address on the server is a fact, not a missing read.
  assert.equal(netFactsFrom(raw({ instance: { publicIp: null, subnet: "subnet-1", groups: ["sg-a"] } })).publicIp, false);
});

test("a prefix list, a narrower access list entry or a narrower gateway route is not worked out: not known, never blocked or open", () => {
  assert.equal(reachOf(ssh, { ...base, rules: [rule("sgr-pl", { kind: "list", value: "a prefix list" })] }).state, "not-known");
  const partial: NaclEntry[] = [{ num: 90, action: "allow", proto: "-1", from: null, to: null, cidr: "203.0.113.0/24" }, ...allow];
  assert.equal(reachOf(ssh, { ...base, nacl: partial }).state, "not-known");
  const denyThenAllow: NaclEntry[] = [{ num: 90, action: "deny", proto: "-1", from: null, to: null, cidr: "198.51.100.0/24" }, ...allow];
  assert.equal(reachOf(ssh, { ...base, nacl: denyThenAllow }).state, "not-known");
  assert.equal(reachOf(ssh, { ...base, route: "partial" }).state, "not-known");
  // An entry for another port does not make it partial.
  const other: NaclEntry[] = [{ num: 90, action: "deny", proto: "6", from: 80, to: 80, cidr: "198.51.100.0/24" }, ...allow];
  assert.equal(reachOf(ssh, { ...base, nacl: other }).state, "open");
  const routes = netFactsFrom({ ...raw(), routes: { RouteTables: [{ Associations: [{ SubnetId: "subnet-1" }], Routes: [{ DestinationCidrBlock: "198.51.100.0/24", GatewayId: "igw-1", State: "active" }] }] } });
  assert.equal(routes.route, "partial");
});

test("a very wide range is not worked out, and a server whose every read failed has read nothing", () => {
  const r = reachOf(ssh, { ...base, rules: [rule("sgr-half", { kind: "v4", value: "0.0.0.0/1" })] });
  assert.equal(r.state, "not-known");
  assert.match(r.text, /so wide/);
  assert.equal(netRead({ groups: [], rules: null, publicIp: null, route: null, nacl: null }), false);
  assert.equal(netRead(base), true);
  assert.equal(netRead(undefined), false);
});
