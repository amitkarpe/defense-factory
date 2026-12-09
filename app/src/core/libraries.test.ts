import { test } from "node:test";
import assert from "node:assert/strict";
import { librariesFromRun, libraryLines, parseLibraries } from "./libraries.ts";

const ok = (output: string) => librariesFromRun("a", { status: "Success", output });

test("a finding is read with its folder, and the end line must match", () => {
  const r = ok("FOLDER /opt\nLIB CVE-2020-8203 npm lodash 4.17.15 4.17.19 /opt/demo/package-lock.json\nEND 1 0\n");
  assert.ok(r.read);
  assert.deepEqual(r.read && r.findings.map((f) => [f.name, f.version, f.fixed, f.file]), [["lodash", "4.17.15", "4.17.19", "/opt/demo/package-lock.json"]]);
  assert.deepEqual(libraryLines(r, ["CVE-2020-8203"]), ["a: lodash 4.17.15 (npm) in /opt/demo/package-lock.json: CVE-2020-8203 (fixed in 4.17.19)"]);
});

test("a cut, odd or partly missing read is not read, never 'nothing found'", () => {
  for (const text of ["FOLDER /opt\n", "FOLDER /opt\nEND 1 0\n", "LIB CVE-2020-8203 npm lodash 4.17.15 - /opt/x\nEND 0 0\n", "LIB cve npm a 1 - /opt/x\nEND 1 0\n", "LIB CVE-2020-8203 npm a 1 - relative\nEND 1 0\n"])
    assert.equal(parseLibraries(text).ok, false, text);
  assert.equal(librariesFromRun("a", { status: "Failed", output: "" }).read, false);
  assert.equal(librariesFromRun("a", { status: "TimedOut", output: "", error: "x" }).read, false);
});

test("a read with no finding says only what it looked at; a server that gave no answer is not read", () => {
  const none = ok("FOLDER /opt\nEND 0 0\n");
  assert.match(libraryLines(none, ["CVE-2020-8203"])[0], /^a: none of CVE-2020-8203 was found in a library of \/opt\.$/);
  assert.match(libraryLines(ok("END 0 0\n"), ["CVE-2020-8203"])[0], /none exists here/);
  assert.match(libraryLines({ name: "b", read: false, message: "Not read: x" }, [])[0], /^b: Not read/);
  for (const l of libraryLines(none, ["CVE-2020-8203"])) assert.doesNotMatch(l, /\b(safe|exploitable)\b/);
});

test("one library and file with two CVE numbers is one line; no fixed version is said so; a cut list says so", () => {
  const r = ok("FOLDER /srv\nLIB CVE-2020-1111 pip django 2.2.0 2.2.28 /srv/app/requirements.txt\nLIB CVE-2020-2222 pip django 2.2.0 - /srv/app/requirements.txt\nEND 2 1\n");
  const lines = libraryLines(r, []);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /django 2\.2\.0 \(pip\) in \/srv\/app\/requirements\.txt: CVE-2020-1111 \(fixed in 2\.2\.28\), CVE-2020-2222 \(no fixed version known\)/);
  assert.match(lines[1], /left out/);
});
