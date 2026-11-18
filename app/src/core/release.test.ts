// Safety rule (docs/TESTING.md): a release notice is read from its first sentence only, a date is not a version, and a version older than every fixed line is not known.
// Cut down from the full file: only the cases that no browser step or other test reaches.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedIn, verdictFor } from "./release.ts";

const gitlab = `Subject: GitLab critical security release - please upgrade now

GitLab has released versions 16.7.2, 16.6.4 and 16.5.6 for GitLab Community
Edition (CE) and Enterprise Edition (EE).

These versions fix CVE-2023-7028. Severity: critical.

Affected: all self-managed GitLab instances on versions 16.1 to 16.7.1.`;

test("the fixed versions of each release line come from the sentence of the first one only", () => {
  assert.deepEqual(fixedIn(gitlab, "16.7.2"), ["16.7.2", "16.6.4", "16.5.6"]);
  assert.deepEqual(fixedIn("Fixed in Docker Engine v27.1.1, v26.1.5, v25.0.6 and v23.0.15. Versions up to 27.1.0 are affected.", "27.1.1"), ["27.1.1", "26.1.5", "25.0.6", "23.0.15"]);
  assert.deepEqual(fixedIn("Upgrade lodash to 4.17.21 or later.", "4.17.21"), ["4.17.21"]);
  assert.deepEqual(fixedIn("No version here.", "0"), []);
  assert.deepEqual(fixedIn("Fixed in 7.0.6.\n\nAffected: 7.0.0 to 7.0.5.", "7.0.6"), ["7.0.6"]);
});

test("older than every fixed line is not known; between two lines with no fix of its own is affected", () => {
  assert.equal(verdictFor("15.11.0", ["16.7.2", "16.6.4", "16.5.6"]).state, "unknown");
  const docker = verdictFor("24.0.9", ["27.1.1", "26.1.5", "25.0.6", "23.0.15"]);
  assert.deepEqual(docker, { state: "affected", fixed: "25.0.6", why: "This release line has no fixed version in the notice. The next fixed version is 25.0.6." });
});

test("a date in the same sentence is not a fixed version", () => {
  assert.deepEqual(fixedIn("GitLab fixed 16.5.6 on 2024.11.05.", "16.5.6"), ["16.5.6"]);
});

