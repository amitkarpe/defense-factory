// Safety rule (docs/TESTING.md): Own resource only: a bad lab name is refused and a lab never touches another lab.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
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


test("#475: lab2 and amit are rows with the AI off, no other lab is, and an ai value that is not on or off is refused", () => {
  assert.equal(labFor(table, { DF_LAB_NAME: "lab2" }).ai, "off");
  assert.equal(labFor(table, { DF_LAB_NAME: "amit" }).ai, "off");
  for (const name of Object.keys(table.labs).filter((n) => n !== "lab2" && n !== "amit")) assert.equal(labFor(table, { DF_LAB_NAME: name }).ai, "on", name);
  // A lab that is not in the table, with its own ports, has the AI on: only a row can switch it off. No variable does.
  assert.equal(labFor(table, { DF_LAB_NAME: "soak", DF_PAGE_PORT: "4480", DF_BRIDGE_PORT: "4481", DF_AI: "off" }).ai, "on");
  const bad = { ...table, labs: { ...table.labs, soak: { page: 4480, bridge: 4481, ai: "maybe" as never } } };
  assert.throws(() => labFor(bad, { DF_LAB_NAME: "soak" }), /ai/);
});
