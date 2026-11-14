// Goal 19 (Issue #73): parallel labs, one stack per worker. Names, filters and guardrails, on fake data only (no AWS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { documentName, expiredStacks, isOwn, labDataDir, labFor, labOfStack, labSession, labStacks, mayCreate, ownStackFilter, ownTagFilters, ownTagQuery,
  fleetRoom, lettersOf, serverLetter, serverName, type LabTable, type StackRow } from "./labname.ts";
import { CHECK_DOCUMENT, readEvents } from "./trail.ts";
import { findWaste } from "./costs.ts";
import { readProwler } from "./rules.ts";

const table = JSON.parse(readFileSync(new URL("../../../lab/labs.json", import.meta.url), "utf8")) as LabTable;
const worker1 = labFor(table, {}), validator = labFor(table, { DF_LAB_NAME: "validator" });

test("#73/1: the table: worker1 is the default, four labs, each with two ports of its own", () => {
  assert.equal(table.default, "worker1");
  assert.equal(table.maxStacks, 4);
  assert.equal(table.ttlHours, 3);
  const ports = Object.values(table.labs).flatMap((l) => [l.page, l.bridge, l.bridge + 1]);
  assert.equal(new Set(ports).size, ports.length, "no two labs share a port (the spare port included)");
  assert.deepEqual([worker1.page, worker1.bridge, worker1.spare], [4400, 4401, 4402]);
  assert.deepEqual([validator.page, validator.bridge], [4410, 4411]);
});

test("#73/1: DF_LAB_NAME sets the stack, the servers, the commands, the schedule and the tag", () => {
  assert.equal(worker1.stack, "defense-factory-lab-worker1");
  assert.equal(validator.stack, "defense-factory-lab-validator");
  assert.equal(serverName(validator, "c"), "defense-factory-lab-validator-c");
  assert.equal(documentName(worker1, "update-packages"), "defense-factory-lab-worker1-update-packages");
  assert.equal(documentName(validator, "scan-now"), "defense-factory-lab-validator-scan-now");
  assert.equal(validator.schedule, "defense-factory-lab-validator-weekly-patch-scan");
  assert.deepEqual(validator.tag, { Key: "Lab", Value: "validator" });
});

test("#73/1: a bad or unknown lab name is refused; an unknown name works with both ports", () => {
  assert.throws(() => labFor(table, { DF_LAB_NAME: "Worker1" }), /not a lab name/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "a" }), /not a lab name/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "worker-1" }), /not a lab name/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "x; rm -rf" }), /not a lab name/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak" }), /not in lab\/labs.json/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4440" }), /not in lab\/labs.json/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "constructor" }), /not in lab\/labs.json/); // a key of every object, not a lab
  const soak = labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4440", DF_BRIDGE_PORT: "4441" });
  assert.deepEqual([soak.stack, soak.page, soak.bridge, soak.spare], ["defense-factory-lab-soak", 4440, 4441, 4442]);
  // A port given by hand wins over the table (the memory move test starts a second bridge on the spare port).
  assert.equal(labFor(table, { DF_BRIDGE_PORT: "4402" }).bridge, 4402);
  assert.throws(() => labFor(table, { DF_PAGE_PORT: "80" }), /Not a port/);
  assert.throws(() => labFor(table, { DF_PAGE_PORT: "4401" }), /three different ports/);
  assert.throws(() => labFor(table, { DF_PAGE_PORT: "4402" }), /three different ports/); // the page on the spare port
  // A port of another lab in the table is refused, also for a name with ports given by hand (worker1 holds 4400 now).
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4400", DF_BRIDGE_PORT: "4405" }), /clash with the lab "worker1"/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4450", DF_BRIDGE_PORT: "4409" }), /clash with the lab "validator"/); // its spare 4410
  assert.throws(() => labFor(table, { DF_LAB_NAME: "validator", DF_BRIDGE_PORT: "4421" }), /clash with the lab "fixer"/);
  // The ports of the new console (Foundation M1) are reserved too: another lab's, and this lab's own.
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4417", DF_BRIDGE_PORT: "4450" }), /clash with the lab "validator"/);
  assert.throws(() => labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4450", DF_BRIDGE_PORT: "4427" }), /clash with the lab "fixer"/); // its spare would be fixer's console server
  assert.throws(() => labFor(table, { DF_BRIDGE_PORT: "4407" }), /clash with its own console ports/);
});

test("#73/1: a query keeps to this lab: its own servers, its own stack tag, its own Lab tag", () => {
  assert.equal(serverLetter(worker1, "defense-factory-lab-worker1-a"), "a");
  assert.equal(serverLetter(worker1, "defense-factory-lab-worker1-d"), "d");
  assert.equal(serverLetter(worker1, "defense-factory-lab-validator-a"), null); // another lab's server
  assert.equal(serverLetter(worker1, "defense-factory-lab-a"), null); // the server of the time before Goal 19
  assert.equal(serverLetter(worker1, "defense-factory-lab-worker1-h"), "h"); // Goal 33: a fleet of up to eight
  assert.equal(serverLetter(worker1, "defense-factory-lab-worker1-i"), null);
  assert.equal(serverLetter(worker1, "defense-factory-lab-worker1-ab"), null);
  assert.equal(ownStackFilter(validator), "Name=tag:aws:cloudformation:stack-name,Values=defense-factory-lab-validator");
  assert.deepEqual(ownTagFilters(validator, "before-fix"), ["Name=tag:project,Values=defense-factory", "Name=tag:Lab,Values=validator", "Name=tag:purpose,Values=before-fix"]);
  assert.equal(ownTagQuery(worker1), "Tags[?Key=='project' && Value=='defense-factory'] && Tags[?Key=='Lab' && Value=='worker1']");
  const tags = (lab?: string) => [{ Key: "project", Value: "defense-factory" }, ...(lab ? [{ Key: "Lab", Value: lab }] : [])];
  assert.equal(isOwn(tags("worker1"), worker1), true);
  assert.equal(isOwn(tags("validator"), worker1), false);
  assert.equal(isOwn(tags(), worker1), false);
  assert.equal(isOwn([{ Key: "Lab", Value: "worker1" }], worker1), false); // another project with the same Lab tag
  assert.equal(isOwn(tags("validator")), true); // with no lab: the project tag alone, as before
});

test("#73/1: the log and the AWS session name of each lab are its own", () => {
  assert.equal(labDataDir(worker1, table, "/h/.local/share/defense-factory"), "/h/.local/share/defense-factory"); // the owner's log stays where it is
  assert.equal(labDataDir(validator, table, "/h/.local/share/defense-factory"), "/h/.local/share/defense-factory/labs/validator");
  assert.equal(labSession("test-agent-as-Sample-Manager", validator), "test-agent-as-Sample-Manager@validator");
  const long = labSession("x".repeat(80), validator);
  assert.equal(long.length, 64);
  assert.ok(long.endsWith("@validator"));
  assert.match(long, /^[\w+=,.@-]+$/); // what AWS accepts in a session name
});

test("#73/1: the check commands of every lab count as reads in AWS's own record; an update command never does", () => {
  for (const d of ["defense-factory-lab-worker1-check-packages", "defense-factory-lab-validator-scan-now", "defense-factory-check-packages"]) assert.match(d, CHECK_DOCUMENT);
  for (const d of ["defense-factory-lab-worker1-update-packages", "defense-factory-lab-worker1-undo-update", "other-check-packages", "defense-factory-lab-Bad-scan-now"]) assert.doesNotMatch(d, CHECK_DOCUMENT);
  const send = (doc: string) => ({ CloudTrailEvent: JSON.stringify({ eventTime: "2026-11-11T00:00:00Z", eventName: "SendCommand", eventSource: "ssm.amazonaws.com", readOnly: false,
    userIdentity: { type: "AssumedRole", arn: "arn:aws:sts::1:assumed-role/defense-factory-bridge/s@validator" }, requestParameters: { documentName: doc } }) });
  const r = readEvents([send(documentName(validator, "check-packages")), send(documentName(validator, "update-packages"))], "defense-factory-bridge", "s@validator");
  assert.deepEqual([r.writes.map((w) => w.detail), r.reads], [["defense-factory-lab-validator-update-packages"], 1]);
});

test("#73/1: the cost card and the rule card of one lab never offer to change another lab's resources", () => {
  const t = (lab: string) => [{ Key: "project", Value: "defense-factory" }, { Key: "Lab", Value: lab }, { Key: "Name", Value: `${lab}-leftover` }];
  const raw = { volumes: [{ id: "vol-1", state: "available", size: 1, type: "gp3", created: "2026-11-11T00:00:00Z", tags: t("worker1") }, { id: "vol-2", state: "available", size: 1, type: "gp3", created: "2026-11-11T00:00:00Z", tags: t("validator") }],
    snapshots: [], servers: [], addresses: [], images: [] };
  assert.deepEqual(findWaste(raw, new Date("2026-11-11T01:00:00Z"), "worker1").map((w) => [w.ref, w.ours, w.can]), [["vol-1", true, true], ["vol-2", false, false]]);
  assert.deepEqual(findWaste(raw).map((w) => w.can), [true, true]); // with no lab: the project tag, as in sample mode
  const finding = (labels: string[]) => ({ metadata: { event_code: "ec2_securitygroup_allow_ingress_from_internet_to_tcp_port_3389" }, status_code: "FAIL", severity: "High",
    resources: [{ type: "AwsEc2SecurityGroup", name: "sg", labels, data: { metadata: { id: "sg-0123456789abcdef0" } } }] });
  const read = readProwler([finding(["project:defense-factory", "Lab:worker1"]), finding(["project:defense-factory", "Lab:validator"])], "worker1");
  assert.deepEqual(read.map((f) => [f.ours, !!f.fix]), [[true, true], [false, false]]);
});

const tagged = (tags: Record<string, string>) => Object.entries(tags).map(([Key, Value]) => ({ Key, Value }));
const row = (name: string, status = "CREATE_COMPLETE", tags: Record<string, string> = { project: "defense-factory", TTL: "2026-11-11T13:00:00Z" }): StackRow => ({ name, status, tags: tagged(tags) });

test("#73/2: only this project's lab stacks count; a 5th lab stack is refused, and so is a second stack of one lab", () => {
  const rows = [row("defense-factory-lab-worker1"), row("defense-factory-lab-validator"), row("defense-factory-agent"), row("defense-factory-kb"),
    row("someone-else-lab-x"), row("defense-factory-lab-fixer", "DELETE_COMPLETE"), row("defense-factory-lab-main", "CREATE_COMPLETE", { project: "other" })];
  assert.deepEqual(labStacks(rows).map((r) => r.name), ["defense-factory-lab-worker1", "defense-factory-lab-validator"]);
  assert.equal(labOfStack(row(worker1.stack)), "worker1");
  assert.equal(labOfStack(row("defense-factory-lab")), ""); // the legacy stack
  assert.equal(labOfStack(row("defense-factory-agent")), null);
  assert.equal(labOfStack(row("defense-factory-lab-Bad")), null);
  const fixer = labFor(table, { DF_LAB_NAME: "fixer" }), main = labFor(table, { DF_LAB_NAME: "main" });
  assert.deepEqual(mayCreate(rows, fixer, 4), { ok: true, why: "" });
  assert.match(mayCreate(rows, worker1, 4).why, /already exists/);
  const four = [...rows, row("defense-factory-lab-fixer"), row("defense-factory-lab")];
  const fifth = mayCreate(four, main, 4);
  assert.equal(fifth.ok, false);
  assert.match(fifth.why, /already holds 4 lab stacks .*the most is 4/);
});

test("#73/2: the janitor deletes expired lab stacks of this project only; no TTL, busy, or another project: left alone", () => {
  const now = new Date("2026-11-11T14:00:00Z");
  const rows = [
    row("defense-factory-lab-worker1", "CREATE_COMPLETE", { project: "defense-factory", TTL: "2026-11-11T13:00:00Z" }), // over
    row("defense-factory-lab-validator", "UPDATE_COMPLETE", { project: "defense-factory", TTL: "2026-11-11T16:00:00Z" }), // not yet
    row("defense-factory-lab", "CREATE_COMPLETE", { project: "defense-factory", ttl: "2026-11-11T09:00:00Z" }), // the legacy stack, its lower-case ttl
    row("defense-factory-lab-fixer", "CREATE_COMPLETE", { project: "defense-factory" }), // no TTL: a person decides
    row("defense-factory-lab-main", "DELETE_IN_PROGRESS", { project: "defense-factory", TTL: "2026-11-11T01:00:00Z" }), // already going
    row("defense-factory-agent", "CREATE_COMPLETE", { project: "defense-factory", ttl: "2026-01-01T00:00:00Z" }), // not a lab stack
    row("defense-factory-lab-x9", "CREATE_COMPLETE", { project: "other", TTL: "2026-11-11T01:00:00Z" }), // another project's
  ];
  const { expired, noTtl } = expiredStacks(rows, now);
  assert.deepEqual(expired.map((r) => r.name), ["defense-factory-lab-worker1", "defense-factory-lab"]);
  assert.deepEqual(noTtl.map((r) => r.name), ["defense-factory-lab-fixer"]);
  assert.deepEqual(expiredStacks(rows, new Date("2026-11-11T12:00:00Z")).expired.map((r) => r.name), ["defense-factory-lab"]);
});

test("Goal 33: a fleet is two, four, six or eight servers, and it must fit the account's vCPU quota", () => {
  assert.deepEqual(lettersOf(6), ["a", "b", "c", "d", "e", "f"]);
  assert.equal(serverName(worker1, "h"), "defense-factory-lab-worker1-h");
  // The lab account has a quota of 16 vCPUs. This lab runs 2 servers (4 vCPUs); 6 servers need 8 more.
  assert.deepEqual(fleetRoom(16, 4, 2, 6), { ok: true, why: "" });
  // Another lab runs 6 vCPUs too: 4 + 6 + 8 = 18 > 16, and the refusal names the numbers.
  const no = fleetRoom(16, 10, 2, 8);
  assert.equal(no.ok, false);
  assert.match(no.why, /quota is 16; 10 are in use\. 6 more servers need 12, so only 3 more fit/);
  assert.equal(fleetRoom(16, 16, 8, 8).ok, true); // a fleet that is already there needs no new room
  assert.equal(fleetRoom(16, 0, 0, 3).ok, false); // three is not a fleet size
  assert.equal(fleetRoom(16, 40, 2, 4).ok, false); // already over the quota (other work): never "fits"
  // The validator's Low on PR 192: a negative or fractional count never gives "ok".
  for (const [q, r, m, w] of [[16, 4, -2, 6], [16, 4, 1.5, 4], [16, -4, 2, 4], [16, 4, 2, 4.5], [16.5, 4, 2, 4], [-16, 4, 2, 4]]) assert.equal(fleetRoom(q, r, m, w).ok, false, JSON.stringify([q, r, m, w]));
});

test("#213: a quota of 0 or less is no room, and a count that is not a whole number is refused with a plain message", () => {
  // No vCPU quota is no room at all, even for a fleet that is already at its size (this used to answer "fits").
  const none = fleetRoom(0, 0, 2, 2);
  assert.equal(none.ok, false);
  assert.match(none.why, /quota must be a whole number of 1 or more, not 0/);
  // A quota that is 0, negative, fractional or not a number is refused, and the message names the quota.
  for (const q of [0, -1, -16, 16.5, NaN, Infinity]) {
    const got = fleetRoom(q, 0, 0, 2);
    assert.equal(got.ok, false, `quota ${q}`);
    assert.match(got.why, /quota/, `quota ${q}`);
  }
  // A negative or fractional `mine` or `running` is a mistake, never room.
  for (const [r, m] of [[4, -2], [4, 1.5], [-4, 2], [1.5, 2], [NaN, 1], [1, NaN]]) {
    const got = fleetRoom(16, r, m, 4);
    assert.equal(got.ok, false, JSON.stringify([r, m]));
    assert.match(got.why, /whole numbers from 0/, JSON.stringify([r, m]));
  }
  // Valid input behaves exactly as before.
  assert.deepEqual(fleetRoom(16, 4, 2, 6), { ok: true, why: "" });
  assert.equal(fleetRoom(16, 16, 8, 8).ok, true);
});
