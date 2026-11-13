// The Audit line said "Install 10 patchs on 2 servers". One helper now makes every count and its word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { plural, plurals } from "./plural.ts";

test("words that end in s, x, z, ch or sh take es; other words take s; one keeps the word", () => {
  assert.equal(`Install ${plural(10, "patch")} on ${plural(2, "server")}`, "Install 10 patches on 2 servers");
  assert.equal(plural(1, "patch"), "1 patch");
  assert.equal(plural(0, "patch"), "0 patches");
  assert.deepEqual(["fix", "box", "bus", "crash", "rule fix", "approved patch"].map(plurals),
    ["fixes", "boxes", "buses", "crashes", "rule fixes", "approved patches"]);
  assert.deepEqual(["server", "leftover", "old image", "roll-back", "CVE", "time"].map((w) => plural(3, w)),
    ["3 servers", "3 leftovers", "3 old images", "3 roll-backs", "3 CVEs", "3 times"]);
});

test("a consonant and y take ies; a vowel and y take s", () => {
  assert.deepEqual(["vulnerable library", "known vulnerability", "day", "key"].map(plurals),
    ["vulnerable libraries", "known vulnerabilities", "days", "keys"]);
});
