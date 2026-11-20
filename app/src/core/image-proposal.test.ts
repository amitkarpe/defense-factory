import test from "node:test";
import assert from "node:assert/strict";
import { proposalFile, proposalName, proposalPath, proposalSetText, safeToken } from "./image-proposal.ts";
import type { FixProposal } from "./image-fix.ts";

const bump: FixProposal = { kind: "base-bump", reason: "r", source: { repo: "lab-images", tag: "a-old" }, candidate: { repo: "df-candidates", tag: "a-old-on-2023.12.20261109.0" }, packages: [] };
const pkg: FixProposal = { kind: "package-upgrade", reason: "r", source: { repo: "lab-images", tag: "a-old" }, candidate: { repo: "df-candidates", tag: "a-old-fix-5a3c1e9d" }, packages: [{ name: "openssl-libs", to: "1:3.0.8-1.amzn2023" }, { name: "zlib; rm -rf /", to: "1" }] };

test("a base bump names both images, says nobody pushed, and is one text file", () => {
  const f = proposalFile(bump, "SAMPLE", "2023.12.20261109.0", "Better: 11 to 1");
  assert.equal(f.name, "lab-images__a-old__base-bump.md");
  assert.match(f.text, /did NOT push this/);
  assert.match(f.text, /SAMPLE data: invented/);
  assert.match(f.text, /lab-images:a-old/);
  assert.match(f.text, /df-candidates:a-old-on-2023\.12\.20261109\.0/);
  assert.match(f.text, /Better: 11 to 1/);
});

test("a finding can never put a command into the line a person copies", () => {
  const f = proposalFile(pkg, "LAB", "2023.12.20261109.0");
  assert.match(f.text, /RUN dnf upgrade -y openssl-libs-1:3\.0\.8-1\.amzn2023\n/);
  assert.doesNotMatch(f.text, /rm -rf/);
  assert.equal(safeToken("zlib; rm -rf /"), null);
  const onlyBad = proposalFile({ ...pkg, packages: [{ name: "$(id)", to: "1" }] }, "LAB", "x");
  assert.match(onlyBad.text, /No library name or version in the finding was safe/);
  assert.doesNotMatch(onlyBad.text, /RUN /);
});

test("no proposal for 'none'", () => {
  assert.throws(() => proposalFile({ ...bump, kind: "none" }, "SAMPLE", "x"), /no proposal/);
});

test("the path stays inside the folder: a name with a slash, a dot-dot or a odd character is refused", () => {
  assert.equal(proposalPath("/data/proposals", "a.md"), "/data/proposals/a.md");
  for (const bad of ["../a.md", "a/b.md", "/etc/passwd.md", ".hidden.md", "a.sh", "a b.md", ""]) assert.throws(() => proposalPath("/data/proposals", bad), /not allowed/, bad);
  const odd = proposalName({ ...bump, source: { repo: "x/../y", tag: "t a" } });
  assert.equal(odd, "x_.._y__t_a__base-bump.md");
  assert.equal(proposalPath("/d", odd), "/d/x_.._y__t_a__base-bump.md");
});

test("the set text is the same for the same list in any order", () => {
  const a = { tag: "a", kind: "base-bump", candidate: "r:a-on-1" }, b = { tag: "b", kind: "package-upgrade", candidate: "r:b-fix-1" };
  assert.equal(proposalSetText([a, b]), proposalSetText([b, a]));
  assert.notEqual(proposalSetText([a]), proposalSetText([a, b]));
});

test("a very long tag still gives a name that ends in .md and is allowed", () => {
  const p = { kind: "package-upgrade", reason: "r", source: { repo: "defense-factory-mylab-images", tag: "a".repeat(120) }, candidate: { repo: "r", tag: "t" }, packages: [] } as const;
  const name = proposalName(p as never);
  assert.ok(name.endsWith(".md") && name.length <= 160);
  assert.doesNotThrow(() => proposalPath("/x", name));
});
