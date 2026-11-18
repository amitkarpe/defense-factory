// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a fixed version from the notice alone never makes a row safe; it needs a second source and the read-back.
// A row that the scanner is silent about needs a second source before the page calls it safe (Issue #99, R5, manager 12 Nov 2026):
// a fixed version that the notice did not write (scanner finding, register, release-line data) AND the version read back from the server at or above it.
// A fixed version from the notice alone never makes a row safe, even when the read-back is above it. Then a person checks, and the reason says why.
// This is the deterministic side of a lab drop, in the order of bridge/server.ts, with no product register and with one. No lab, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, matchFindings, olderThanAdvisory, type Installed } from "./lab.ts";
import { answerInstalled, answerSilent, answersFor, readBackAgrees } from "./notice.ts";
import { parseRegister, type Register } from "./register.ts";

const canBePackage = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/.test(name);
const register = parseRegister(readFileSync(new URL("../../../lab/scenarios/product-register.json", import.meta.url), "utf8"));
const csv = (fixed: string) => `CVE,Package,Fixed version,Severity,Title\nCVE-2024-3333,openssl-libs,${fixed},High,x\n`;
/** One lab server, online and asked. `have` is what the read-back says about openssl-libs (none: it is not installed). */
const server = (have?: string): Map<string, Installed> => new Map([["lab-a", { kernel: "", packages: new Map(have ? [["openssl-libs", [have]]] : []) }]]);

/** `other` is a fixed version from a source other than the notice (none by default: the scanner is silent). */
function outcomes(fixed: string, now: Map<string, Installed>, reg: Register | null, other: string[] = []) {
  const items = parseAdvisory(csv(fixed), "notice.csv").items; // the scanner is silent: no findings
  const folded = foldBehind(matchFindings(items, []), olderThanAdvisory(items, [], now), items);
  let match = dropAlreadyFixed(folded.match, now);
  if (folded.behind.length) match = { ...match, needsPerson: [...match.needsPerson, ...folded.behind] };
  const fixedOf = (name: string, cve: string) => items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  const agrees = readBackAgrees(now, () => other);
  if (reg) match = { ...match, notHere: [], ...answerSilent(match.notHere, reg, ["lab-a"], now, canBePackage, fixedOf, agrees) };
  else { const i = answerInstalled(match.notHere, ["lab-a"], now, canBePackage, fixedOf, agrees); match = { ...match, notHere: i.left, safe: [...(match.safe ?? []), ...i.safe], unchecked: [...(match.unchecked ?? []), ...i.unchecked], register: [...(match.register ?? []), ...i.register] }; }
  const rows = answersFor([{ file: "notice.csv", items }], match)[0].rows;
  return { rows, kinds: rows.map((r) => r.outcome) };
}

for (const [label, reg] of [["no register", null], ["with a register", register]] as const) {
  test(`${label}: the notice is the only source of the fixed version: a person, even when the read-back is at it or above it`, () => {
    for (const have of ["3.0.8-1", "3.0.9-2"]) {
      const { rows, kinds } = outcomes("3.0.8-1", server(have), reg);
      assert.deepEqual(kinds, ["person"]);
      assert.match(rows[0].appliesTo, /^One source only\. The notice says it is fixed in 3\.0\.8-1, /);
    }
    assert.deepEqual(outcomes("0.0.1", server("3.0.8-1"), reg).kinds, ["person"]); // a notice that lies low
  });

  test(`${label}: a fixed version from another source and a read-back at it, or above it: safe`, () => {
    assert.deepEqual(outcomes("0.0.1", server("3.0.8-1"), reg, ["3.0.8-1"]).kinds, ["safe"]);
    assert.deepEqual(outcomes("0.0.1", server("3.0.9-2"), reg, ["3.0.8-1"]).kinds, ["safe"]);
    // The other source says 3.0.9-1 and the server has 3.0.8-1: not safe, whatever the notice says.
    assert.deepEqual(outcomes("0.0.1", server("3.0.8-1"), reg, ["3.0.9-1"]).kinds, ["person"]);
  });

  test(`${label}: scanner silent and the read-back is below the fixed version: a person, never safe, and the reason says it is older`, () => {
    // The scanner gave no finding, so there is no fix group to start: the row is the person's ("scanner behind"), as before the rule.
    const { rows, kinds } = outcomes("3.0.9-1", server("3.0.8-1"), reg);
    assert.deepEqual(kinds, ["person"]);
    assert.match(rows[0].appliesTo, /older than the advisory's 3\.0\.9-1/);
  });

  test(`${label}: scanner silent and no read-back (the server did not answer, or the package is not installed)`, () => {
    // Not installed on the one server that answered: nothing to fix. With no register the old answer stays; with a register it is not ours.
    assert.deepEqual(outcomes("3.0.8-1", server(), reg).kinds, [reg ? "not-ours" : "safe"]);
    // The server did not answer at all: nothing was read back, so a person checks, with or without a register, even with another source.
    const none = outcomes("3.0.8-1", new Map(), reg, ["3.0.8-1"]);
    assert.deepEqual(none.kinds, ["person"]);
  });

  test(`${label}: scanner silent, installed, and the notice names no fixed version: a person, with the one-source reason`, () => {
    const { rows, kinds } = outcomes("0", server("3.0.8-1"), reg);
    assert.deepEqual(kinds, ["person"]);
    assert.match(rows[0].appliesTo, /^One source only\. The notice names no fixed version, 3\.0\.8-1 is installed, and the scanner shows no finding/);
  });
}

test("readBackAgrees: needs a fixed version from another source; every installed copy must be at or above one; nothing to compare is not agreement", () => {
  const two = new Map<string, Installed>([["a", { kernel: "", packages: new Map([["x", ["2.0-1"]]]) }], ["b", { kernel: "", packages: new Map([["x", ["1.0-1"]]]) }]]);
  assert.equal(readBackAgrees(two, () => ["2.0-1"])("x", "CVE-1"), false); // one copy is below
  assert.equal(readBackAgrees(two, () => ["1.0-1"])("x", "CVE-1"), true);
  assert.equal(readBackAgrees(two, () => ["3.0-1", "1.0-1"])("x", "CVE-1"), true); // at or above one of the named lines
  assert.equal(readBackAgrees(two, () => [])("x", "CVE-1"), false); // no source other than the notice
  assert.equal(readBackAgrees(two, () => ["1.0-1"])("y", "CVE-1"), false); // not installed
});
