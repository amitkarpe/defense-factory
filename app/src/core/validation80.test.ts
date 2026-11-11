// Validation cycle 5 (Issue #80): finding 1 (Medium), on fake data. "Read them" in the mail folder: a forwarded lodash notice,
// a mail with a jq table, and a mail that could not be read. The four jq lines sat under the lodash notice, with no source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { personBySource, type NoticeAnswer } from "./notice.ts";
import type { PersonItem } from "./match.ts";
import type { RegisterRow } from "./register.ts";

const LODASH = "forwarded-notice.eml", TABLE = "Fwd: ünïcode name — table (1).eml › table.csv", GARBAGE = "garbage.eml";
const answers: NoticeAnswer[] = [
  { file: LODASH, rows: [{ outcome: "person", name: "lodash", cves: ["CVE-2021-23337"], appliesTo: "ops-report" }],
    items: [{ cve: "CVE-2021-23337", pkg: "lodash", fixedVersion: "4.17.21", severity: "high" }] },
  { file: TABLE, rows: [{ outcome: "person", name: "jq", cves: ["CVE-2026-11222"], appliesTo: "4 servers" }],
    items: [{ cve: "CVE-2026-11222", pkg: "jq", fixedVersion: "1.7.1-50", severity: "medium" }] },
  { file: GARBAGE, rows: [{ outcome: "person", name: "The whole notice", cves: [], appliesTo: "Could not be read." }], unread: "Could not be read." },
];
const jq = (l: string): PersonItem => ({ server: `defense-factory-lab-${l}`, pkg: "jq", reason: "The scanner shows no finding, but 1.7.1-49 is older than the advisory's.", cves: ["CVE-2026-11222"] });
const people = ["a", "b", "c", "d"].map(jq);
const owned: RegisterRow[] = [{ outcome: "person", name: "lodash", names: ["lodash"], cves: ["CVE-2021-23337"], product: "ops-report", owner: "Development team",
  reason: "ops-report uses lodash 4.17.20. The fixed version of this release line is 4.17.21." }];

test("#80/1: each mail's lines that need a person sit under that mail's name", () => {
  const groups = personBySource(answers, people, owned);
  assert.deepEqual(groups.map((g) => [g.file, g.people.length, g.owned.map((r) => r.product)]), [[LODASH, 0, ["ops-report"]], [TABLE, 4, []]]);
  // The cycle-5 screen: jq was under the lodash notice. Now no jq line is in the lodash mail's group.
  assert.ok(!groups.find((g) => g.file === LODASH)!.people.some((p) => p.pkg === "jq"));
  // Every line is shown once: 4 server lines and 1 register line, as before.
  assert.equal(groups.flatMap((g) => g.people).length, 4);
  assert.equal(groups.flatMap((g) => g.owned).length, 1);
});

test("#80/1: a line that no file names goes last, under no file name; one file gives one group (no heading needed)", () => {
  const other: PersonItem = { server: "defense-factory-lab-a", pkg: "curl", reason: "Older.", cves: [] };
  const groups = personBySource(answers, [...people, other], owned);
  assert.deepEqual(groups.map((g) => g.file), [LODASH, TABLE, ""]);
  assert.deepEqual(groups.at(-1)!.people.map((p) => p.pkg), ["curl"]);
  assert.equal(personBySource([answers[1]], people, []).length, 1);
  assert.equal(personBySource([], people, owned).length, 1); // no answers (sample data): one plain list, as before
  // One package in two mails, each with its own CVE: each line goes under the mail with its CVE.
  const two: NoticeAnswer[] = [
    { file: "old.eml", rows: [], items: [{ cve: "CVE-2020-8203", pkg: "lodash", fixedVersion: "4.17.19", severity: "high" }] },
    { file: "new.eml", rows: [], items: [{ cve: "CVE-2021-23337", pkg: "lodash", fixedVersion: "4.17.21", severity: "high" }] }];
  const l = (cve: string): PersonItem => ({ server: "defense-factory-lab-a", pkg: "lodash", reason: "", cves: [cve] });
  assert.deepEqual(personBySource(two, [l("CVE-2021-23337"), l("CVE-2020-8203")], []).map((g) => [g.file, g.people.map((p) => p.cves[0])]),
    [["old.eml", ["CVE-2020-8203"]], ["new.eml", ["CVE-2021-23337"]]]);
  // A product found by its register name, case-insensitive.
  assert.equal(personBySource([{ file: "x.txt", rows: [{ outcome: "person", name: "OPS-REPORT", cves: [], appliesTo: "" }] }], [], owned)[0].file, "x.txt");
});
