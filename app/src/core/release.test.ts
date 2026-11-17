// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a version that is not known is never current.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRelease, fixedIn, releaseOf, verdictFor } from "./release.ts";

const gitlab = `Subject: GitLab critical security release - please upgrade now

GitLab has released versions 16.7.2, 16.6.4 and 16.5.6 for GitLab Community
Edition (CE) and Enterprise Edition (EE).

These versions fix CVE-2023-7028. Severity: critical.

Affected: all self-managed GitLab instances on versions 16.1 to 16.7.1.`;

test("a version as numbers; the order of versions", () => {
  assert.deepEqual(releaseOf("16.5.3-ee"), [16, 5, 3]);
  assert.deepEqual(releaseOf("v7.0.4"), [7, 0, 4]);
  assert.equal(releaseOf("latest"), null);
  assert.equal(compareRelease([4, 17, 20], [4, 17, 21]), -1);
  assert.equal(compareRelease([16, 10, 0], [16, 9, 9]), 1);
  assert.equal(compareRelease([7, 0], [7, 0, 0]), 0);
});

test("the fixed versions of each release line come from the sentence of the first one only", () => {
  assert.deepEqual(fixedIn(gitlab, "16.7.2"), ["16.7.2", "16.6.4", "16.5.6"]);
  assert.deepEqual(fixedIn("Fixed in Docker Engine v27.1.1, v26.1.5, v25.0.6 and v23.0.15. Versions up to 27.1.0 are affected.", "27.1.1"), ["27.1.1", "26.1.5", "25.0.6", "23.0.15"]);
  assert.deepEqual(fixedIn("Upgrade lodash to 4.17.21 or later.", "4.17.21"), ["4.17.21"]);
  assert.deepEqual(fixedIn("No version here.", "0"), []);
  assert.deepEqual(fixedIn("Fixed in 7.0.6.\n\nAffected: 7.0.0 to 7.0.5.", "7.0.6"), ["7.0.6"]);
});

test("our release line has a fixed version: below it is affected, at or above it is current", () => {
  const fixed = ["16.7.2", "16.6.4", "16.5.6"];
  assert.deepEqual(verdictFor("16.5.3", fixed), { state: "affected", fixed: "16.5.6", why: "The fixed version of this release line is 16.5.6." });
  assert.equal(verdictFor("16.6.4", fixed).state, "current");
  assert.equal(verdictFor("16.7.9-ee", fixed).state, "current");
});

test("above every fixed version is current; one fixed version and we are below it is affected", () => {
  assert.equal(verdictFor("17.0.1", ["16.7.2", "16.6.4", "16.5.6"]).state, "current");
  assert.deepEqual(verdictFor("4.17.20", ["4.17.21"]), { state: "affected", fixed: "4.17.21", why: "The fixed version of this release line is 4.17.21." });
  assert.deepEqual(verdictFor("3.10.1", ["4.17.21"]), { state: "affected", fixed: "4.17.21", why: "The fixed version is 4.17.21." });
  assert.equal(verdictFor("4.18.0", ["4.17.21"]).state, "current");
});

test("older than every fixed line is not known; between two lines with no fix of its own is affected", () => {
  assert.equal(verdictFor("15.11.0", ["16.7.2", "16.6.4", "16.5.6"]).state, "unknown");
  const docker = verdictFor("24.0.9", ["27.1.1", "26.1.5", "25.0.6", "23.0.15"]);
  assert.deepEqual(docker, { state: "affected", fixed: "25.0.6", why: "This release line has no fixed version in the notice. The next fixed version is 25.0.6." });
});

test("no version in the register, or no fixed version in the notice, is not known", () => {
  assert.equal(verdictFor("", ["16.7.2"]).state, "unknown");
  assert.equal(verdictFor("16.5.3", []).state, "unknown");
  assert.equal(verdictFor("16.5.3", ["0"]).state, "unknown");
});

import { readFileSync } from "node:fs";
import { askRegister, parseRegister } from "./register.ts";
import { answerSilent, answersFor } from "./notice.ts";

const register = parseRegister(readFileSync(new URL("../../../lab/scenarios/product-register.json", import.meta.url), "utf8"));

test("the sample register reads the version we run, also of a part", () => {
  assert.deepEqual(register.problems, []);
  assert.equal(register.products.find((p) => p.name === "GitLab")?.version, "16.5.3");
  assert.deepEqual(register.products.find((p) => p.name === "ops-report")?.partVersions, { lodash: "4.17.20" });
  assert.match(parseRegister('{"products":[{"name":"X","patchedBy":"us","version":"latest"}]}').problems[0], /"latest" is not a version number/);
});

test("the four product kinds: GitLab, Docker and an npm part are below the fixed version; MongoDB is current", () => {
  const gitlab = askRegister("gitlab", register, ["16.7.2", "16.6.4", "16.5.6"]);
  assert.equal(gitlab.outcome, "person");
  assert.equal(gitlab.reason, "We run GitLab 16.5.3. The fixed version of this release line is 16.5.6. An update is needed, and there is no fixed command for it yet. Owner: Platform team.");
  const docker = askRegister("docker-engine", register, ["27.1.1", "26.1.5", "25.0.6", "23.0.15"]);
  assert.equal(docker.outcome, "person");
  assert.match(docker.reason, /^We run Docker Engine 24\.0\.9\. This release line has no fixed version in the notice\. The next fixed version is 25\.0\.6\./);
  const npm = askRegister("lodash", register, ["4.17.21"]);
  assert.equal(npm.reason, "ops-report uses lodash 4.17.20. The fixed version of this release line is 4.17.21. An update is needed, and there is no fixed command for it yet. Owner: Development team.");
  const mongo = askRegister("mongodb-server", register, ["7.0.6", "6.0.14", "5.0.25", "4.4.29"]);
  assert.equal(mongo.outcome, "safe");
  assert.equal(mongo.reason, "We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line. No action is needed. Owner: Data platform team.");
});

test("with no fixed version from the notice the answer is as before; a hosted product needs no version", () => {
  assert.equal(askRegister("gitlab", register).reason, "We run GitLab, and there is no fixed command for it yet. Owner: Platform team.");
  assert.equal(askRegister("tableau cloud", register, ["2024.1.2"]).outcome, "hosted");
});

test("a current product is its own list, and its notice row says 'safe' with the reason", () => {
  const fixed = new Map([["mongodb-server|CVE-2024-1351", ["7.0.6", "6.0.14"]], ["gitlab|CVE-2023-7028", ["16.7.2", "16.6.4", "16.5.6"]]]);
  const silent = answerSilent(["mongodb-server (CVE-2024-1351)", "gitlab (CVE-2023-7028)"], register, ["lab-a"], new Map([["lab-a", { packages: new Map(), kernel: "" } as never]]), () => true,
    (name, cve) => fixed.get(`${name}|${cve}`) ?? []);
  assert.deepEqual(silent.current.map((r) => r.product), ["MongoDB"]);
  assert.deepEqual(silent.register.map((r) => [r.product, r.outcome]), [["GitLab", "person"]]);
  const item = (cve: string, pkg: string) => ({ cve, pkg, fixedVersion: "0", severity: "high" as const, title: "", source: "n.txt" });
  const rows = answersFor([{ file: "n.txt", items: [item("CVE-2024-1351", "mongodb-server"), item("CVE-2023-7028", "gitlab")] }],
    { groups: [], needsPerson: [], notHere: [], register: silent.register, current: silent.current })[0].rows;
  assert.deepEqual(rows.map((r) => [r.outcome, r.name]), [["person", "GitLab"], ["safe", "MongoDB"]]);
  assert.match(rows[1].appliesTo, /^We run MongoDB 7\.0\.8\./);
});

test("a date in the same sentence is not a fixed version", () => {
  assert.deepEqual(fixedIn("GitLab fixed 16.5.6 on 2024.11.05.", "16.5.6"), ["16.5.6"]);
});

test("a prerelease is never called current: a person checks", () => {
  assert.equal(verdictFor("7.0.6-rc1", ["7.0.6"]).state, "unknown");
  assert.equal(verdictFor("7.0.7", ["7.0.6"]).state, "current");
});
