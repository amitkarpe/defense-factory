// Goal Y (#619): the shield's words, its read of a server's answer, and the list that the lab template and the bridge share.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SHIELD_SERVICES, isShieldService, parseShieldRead, restoreParams, ruleText, shieldHolds, shieldOffered, shieldOutcome, shieldSteps, shieldWhat,
  type ServiceState, type ShieldProof, type StepStatus } from "./shield.ts";

const up: ServiceState = { name: "httpd", active: "active", enabled: "enabled", ports: ["tcp:8080"] };
const rule = { groupName: "grp", proto: "tcp" as const, from: 8080, to: 8080, cidr: "192.0.2.0/24", description: "demo" };

test("the answer of the read-only command is read; cut or odd text is refused, never read as stopped", () => {
  const ok = parseShieldRead("SHIELD httpd active enabled tcp:8080,tcp:8080\nALL tcp:22,tcp:8080\nEND\n");
  assert.deepEqual(ok, { ok: true, state: up, anyPorts: ["tcp:22", "tcp:8080"] });
  assert.deepEqual(parseShieldRead("SHIELD nginx inactive disabled -\nALL -\nEND"), { ok: true, state: { name: "nginx", active: "inactive", enabled: "disabled", ports: [] }, anyPorts: [] });
  for (const bad of ["SHIELD httpd active enabled tcp:8080\nALL -", "", "END", "SHIELD httpd active enabled -\nEND", "SHIELD sshd active enabled -\nALL -\nEND", "SHIELD httpd running enabled -\nALL -\nEND",
    "SHIELD httpd active enabled tcp:99999\nALL -\nEND", "SHIELD httpd active enabled tcp:80 extra\nALL -\nEND", "SHIELD httpd active enabled http:80\nALL -\nEND", "SHIELD httpd active enabled -\nALL http:80\nEND"]) {
    assert.equal(parseShieldRead(bad).ok, false, bad);
  }
});

test("the list never holds the remote shell, the Systems Manager agent or this project's own agent", () => {
  for (const never of ["sshd", "amazon-ssm-agent", "defense-factory", "network", "systemd-resolved", "chronyd"]) assert.equal(isShieldService(never), false, never);
  assert.equal(isShieldService("httpd"), true);
});

test("the lab template lists exactly the services of the bridge, for both commands", () => {
  const yaml = readFileSync(new URL("../../../lab/servers.yaml", import.meta.url), "utf8");
  const lists = [...yaml.matchAll(/^\s+allowedValues: (\[[^\]]*"df-shield-demo"[^\]]*\])$/gm)].map((m) => JSON.parse(m[1]) as string[]);
  assert.equal(lists.length, 2);
  for (const l of lists) assert.deepEqual([...l].sort(), [...SHIELD_SERVICES].sort());
});

test("the change in words, and the rule without any identifier", () => {
  assert.equal(ruleText(rule), "tcp 8080 from 192.0.2.0/24");
  assert.equal(ruleText({ ...rule, to: 8090 }), "tcp 8080-8090 from 192.0.2.0/24");
  assert.equal(shieldWhat({ server: "a", service: up, rule }), "Shield a: stop and disable httpd and remove the inbound rule tcp 8080 from 192.0.2.0/24");
  assert.equal(shieldWhat({ server: "a", service: { ...up, enabled: "disabled" } }), "Shield a: stop and disable httpd (it does not start at boot)");
  assert.equal(shieldWhat({ server: "a", rule, sharedBy: 2 }), "Shield a: remove the inbound rule tcp 8080 from 192.0.2.0/24 (the group is used by 2 servers, so it changes all of them)");
  assert.equal(shieldWhat({ server: "a", rule, sharedBy: 1 }), "Shield a: remove the inbound rule tcp 8080 from 192.0.2.0/24");
  assert.equal(shieldOffered({}), false);
  assert.equal(shieldOffered({ service: { ...up, active: "inactive" } }), false);
  assert.equal(shieldOffered({ service: up }), true);
  assert.equal(shieldOffered({ rule }), true);
});

const STOPPED: ServiceState = { ...up, active: "inactive", enabled: "disabled", ports: [] };
type Did = { service: StepStatus; rule: StepStatus };
const proofOf = (over: Partial<ShieldProof> = {}, did: Did = { service: "done", rule: "done" }, now: ServiceState | null = STOPPED, gone: boolean | undefined = true): ShieldProof => {
  const base = { service: up, rule };
  return { server: "a", steps: shieldSteps(base, { service: now ?? undefined, ruleGone: gone }, did), service: { was: up, ...(now ? { now } : {}) }, rule: { ...rule, ...(gone === undefined ? {} : { gone }) },
    listenerGone: true, dryRunAt: "t0", startedAt: "t1", finishedAt: "t2", approver: "Maya", doer: "d", reviewer: "r", undo: { state: "offered" }, ...over };
};

test("a shield holds only when every step is done and the read-back agrees; it always says 'not fixed'", () => {
  const good = proofOf();
  assert.equal(shieldHolds(good), true);
  assert.match(shieldOutcome(good), /^Shielded, not fixed\. stop and disable httpd; remove the inbound rule tcp 8080 from 192\.0\.2\.0\/24\. The read-back agrees and no listener is left\. The flaw is still in the package\. It can be undone\.$/);
  // The server still says it runs: not shown to hold, whatever the command said.
  assert.equal(shieldHolds(proofOf({}, { service: "done", rule: "done" }, { ...up })), false);
  // Still enabled at boot, or not read back at all.
  assert.equal(shieldHolds(proofOf({}, { service: "done", rule: "done" }, { ...up, active: "inactive" })), false);
  assert.equal(shieldHolds(proofOf({}, { service: "done", rule: "done" }, null)), false);
  // The rule is still there, or the read of it failed.
  assert.equal(shieldHolds(proofOf({}, { service: "done", rule: "done" }, null, false)), false);
  assert.equal(shieldHolds(proofOf({ listenerGone: false })), false);
  // A step with no clear answer, or not started.
  const unknown = proofOf({}, { service: "unknown", rule: "not-started" });
  assert.equal(shieldHolds(unknown), false);
  assert.match(shieldOutcome(unknown), /^Not shielded, or not shown to hold\. .*result not known.*not started\. Look at the proof; it can be undone\.$/);
  assert.doesNotMatch(shieldOutcome(unknown), /^Shielded/);
});

test("the undo restores only what was recorded", () => {
  assert.deepEqual(restoreParams(up), { wasActive: "yes", wasEnabled: "enabled" });
  assert.deepEqual(restoreParams({ ...up, active: "inactive", enabled: "disabled" }), { wasActive: "no", wasEnabled: "disabled" });
  assert.deepEqual(restoreParams({ ...up, enabled: "static" }), { wasActive: "yes", wasEnabled: "none" });
});
