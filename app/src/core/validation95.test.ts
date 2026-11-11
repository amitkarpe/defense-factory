// Issue #95 (threat model R7): every word of the Packages parameter of the two package documents
// must start with a letter or digit, so no option such as --allowerasing reaches dnf or rpm.
// The test reads the pattern from lab/servers.yaml, so the file stays the one source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const yaml = readFileSync(new URL("../../../lab/servers.yaml", import.meta.url), "utf8");

/** The allowedPattern of the Packages parameter in the named SSM document, read from the text. */
function packagesPattern(documentName: string): RegExp {
  // Since Goal 19 (parallel labs) a document is named after its stack: Name: !Sub "${AWS::StackName}-update-packages".
  const at = yaml.indexOf(`Name: !Sub "\${AWS::StackName}-${documentName.replace("defense-factory-", "")}"\n`);
  assert.ok(at >= 0, `document ${documentName} is in lab/servers.yaml`);
  const rest = yaml.slice(at);
  const next = rest.indexOf("\n  Type: ", 1);
  const block = rest.slice(0, next > 0 ? next : undefined);
  const params = block.slice(block.indexOf("Packages:"));
  const m = /allowedPattern:\s*"([^"\n]+)"/.exec(params);
  assert.ok(m, `${documentName} has a Packages allowedPattern`);
  return new RegExp(m[1]);
}

const NAMES = ["defense-factory-update-packages", "defense-factory-check-packages"];

for (const name of NAMES) {
  test(`#95: ${name} accepts real package names`, () => {
    const re = packagesPattern(name);
    for (const ok of ["openssl-libs", "python3.11", "libstdc++", "curl", "openssl-libs curl python3.11 libstdc++", "glibc-2.34_1"]) {
      assert.ok(re.test(ok), `accepts "${ok}"`);
    }
  });

  test(`#95: ${name} rejects options, separators and substitutions`, () => {
    const re = packagesPattern(name);
    for (const bad of [
      "--allowerasing", "-y", "curl --allowerasing", "curl -y", "curl  -y", "curl --releasever=1",
      "a;b", "a b;c", "$(id)", "curl $(id)", "`id`", "a|b", "a&b", "a\nb", "a'b", 'a"b', "a%b", "", " ", "curl ", " curl", "a  b",
    ]) {
      assert.ok(!re.test(bad), `rejects ${JSON.stringify(bad)}`);
    }
  });

  test(`#95: ${name} allows 40 names and no more`, () => {
    const re = packagesPattern(name);
    const list = (n: number) => Array.from({ length: n }, (_, i) => `pkg${i}`).join(" ");
    assert.ok(re.test(list(40)), "40 names pass");
    assert.ok(!re.test(list(41)), "41 names fail");
  });

  test(`#95: ${name} keeps the bridge's length limit for one name (81 characters)`, () => {
    const re = packagesPattern(name);
    assert.ok(re.test("a".repeat(81)), "81 characters pass");
    assert.ok(!re.test("a".repeat(82)), "82 characters fail");
    assert.ok(!re.test(`curl ${"a".repeat(82)}`), "82 characters fail in a later word");
  });
}
