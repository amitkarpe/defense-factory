import { test } from "node:test";
import assert from "node:assert/strict";
import { answerFor, fixesByCve, parsePackageList } from "./affected.ts";

const fixes = fixesByCve({ "openssl|CVE-2026-1": ["1:3.0.8-1.amzn2023.0.14"], "openssl-libs|CVE-2026-1": ["1:3.0.8-1.amzn2023.0.14"], "kernel|CVE-2026-2": ["6.1.90-1.amzn2023"] });
const al = (lines: string[]) => parsePackageList("web-1", `${lines.join("\n")}\nbash-5.2.15-1.amzn2023.0.2.x86_64\nglibc-2.34-52.amzn2023.0.11.x86_64\nsystem-release-2023.7.20250512-0.amzn2023.noarch\n`);

test("the list shapes are read: rpm -qa, rpm with a format, dpkg-query, and Systems Manager inventory", () => {
  const plain = parsePackageList("a", "openssl-libs-3.0.8-1.amzn2023.0.13.x86_64\ngpg-pubkey-d832c631-6515c85e\n");
  assert.deepEqual([plain.packages, plain.unread], [[{ name: "openssl-libs", version: "3.0.8-1.amzn2023.0.13" }], []]);
  const formatted = parsePackageList("a", "openssl-libs\t1\t3.0.8-1.amzn2023.0.13\nkernel\t(none)\t6.1.90-1.amzn2023\n");
  assert.equal(formatted.os, "Amazon Linux 2023");
  assert.equal(formatted.packages.length, 2);
  const deb = parsePackageList("a", "openssl\t3.0.2-0ubuntu1.18\nlibssl3:amd64\t3.0.2-0ubuntu1.18\n");
  assert.deepEqual([deb.os, deb.kind, deb.packages[1].name], ["Debian or Ubuntu", "dpkg", "libssl3"]);
  const ssm = parsePackageList("a", JSON.stringify({ Entries: [{ Name: "openssl", Version: "3.0.8", Release: "1.amzn2023.0.13" }] }));
  assert.deepEqual([ssm.os, ssm.packages[0].version, ssm.unread.length], ["Amazon Linux 2023", "3.0.8-1.amzn2023.0.13", 0]);
});

test("a line that cannot be read is listed, and then nothing is called not affected on its account", () => {
  const list = al(["this is not a package line at all"]);
  assert.equal(list.unread.length, 1);
  assert.match(list.unread[0], /^line 1: this is not/);
  assert.equal(answerFor(list, "CVE-2026-1", fixes.get("CVE-2026-1")).verdict, "a person decides");
  assert.equal(parsePackageList("a", JSON.stringify({ Entries: [], NextToken: "x" })).unread.length, 1);
});

test("affected, not affected, and a person decides", () => {
  const one = (lines: string[], cve = "CVE-2026-1") => answerFor(al(lines), cve, fixes.get(cve), { "openssl|CVE-2026-1": "ALAS2023-2026-100" });
  const old = one(["openssl-3.0.8-1.amzn2023.0.13.x86_64"]);
  assert.equal(old.verdict, "affected");
  assert.match(old.why, /openssl 3\.0\.8-1\.amzn2023\.0\.13 is older than 1:3\.0\.8-1\.amzn2023\.0\.14 \(ALAS2023-2026-100\)/);
  assert.equal(one(["openssl-3.0.8-1.amzn2023.0.14.x86_64"]).verdict, "not affected");
  assert.equal(one([]).verdict, "not affected");
  assert.equal(one(["kernel-6.1.80-1.amzn2023.x86_64", "kernel-6.1.90-1.amzn2023.x86_64"], "CVE-2026-2").verdict, "a person decides");
  assert.equal(one(["kernel-6.1.80-1.amzn2023.x86_64"], "CVE-2026-2").verdict, "affected");
  assert.equal(one([], "CVE-2026-9").verdict, "a person decides");
  const newer = one(["openssl-3.5.8-1.amzn2023.0.3.x86_64"]);
  assert.deepEqual([newer.verdict, /newer version line/.test(newer.why)], ["not affected", true]);
  // A newer major version has no fix of its own in the advisory: a higher number is not proof.
  assert.equal(one(["openssl-4.0.0-1.amzn2023.x86_64"]).verdict, "a person decides");
  // A list that was filtered or cut: a package that is not in it may still be installed.
  const cut = answerFor(parsePackageList("a", "bash-5.2.15-1.amzn2023.0.2.x86_64\n"), "CVE-2026-1", fixes.get("CVE-2026-1"));
  assert.deepEqual([cut.verdict, /does not look whole/.test(cut.why)], ["a person decides", true]);
  // With the epoch in the list, rpm's own order is used.
  const exact = (epoch: string) => answerFor(al([`openssl\t${epoch}\t3.5.8-1.amzn2023.0.3`]), "CVE-2026-1", fixes.get("CVE-2026-1")).verdict;
  assert.deepEqual([exact("1"), exact("(none)")], ["not affected", "a person decides"]);
  // kernel-tools of the 6.12 line against a fix of the 6.1 line with epoch 1: a higher number, but not proof.
  const lines = fixesByCve({ "kernel-tools|CVE-2026-3": ["1:6.1.186-228.amzn2023"] }).get("CVE-2026-3");
  assert.equal(answerFor(al(["kernel-tools-6.12.25-32.101.amzn2023.x86_64"]), "CVE-2026-3", lines).verdict, "a person decides");
  assert.equal(answerFor(al(["kernel-tools-6.1.190-1.amzn2023.x86_64"]), "CVE-2026-3", lines).verdict, "not affected");
  assert.equal(answerFor(parsePackageList("d", "openssl\t3.0.2\n"), "CVE-2026-1", fixes.get("CVE-2026-1")).verdict, "a person decides");
});
