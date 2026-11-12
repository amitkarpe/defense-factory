// Validation cycle 10 re-test (Issue #146): G1 AWS bumps the RevisionId by itself, G2 the wording, G3 post-releases. Offline: the real core code, no AWS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterRuntimeMove, envCanon, guardRefusal, settingsText, functionSummary, isPlainRelease, osvFixedFor, readFunction, type OsvAnswer, type TrivyFs } from "./functions.ts";
import { comparePep440, parsePep440 } from "./pep440.ts";

// ---- G1, G2: a fake Lambda that behaves like real AWS: every write makes a new revision, and the update becomes Active with yet another one ----
interface FakeFn { handler: string; role: string; envHash: string; revision: string; runtime: string; codeSha: string; arch: string[]; layers: { Arn: string }[]; status: string }
const fake = (): { fn: FakeFn; update: (runtime: string) => string; settle: () => void; stranger: (change: Partial<FakeFn>) => void; read: () => Parameters<typeof afterRuntimeMove>[1]; n: number } => {
  const st = { fn: { handler: "app.handler", role: "arn:role:a", envHash: "h1", revision: "r0", runtime: "python3.8", codeSha: "abcdef123456AAA=", arch: ["x86_64"], layers: [{ Arn: "arn:layer:1" }], status: "Successful" } as FakeFn, n: 0 };
  const bump = () => { st.fn.revision = `r${++st.n}`; };
  return { get fn() { return st.fn; }, get n() { return st.n; },
    update: (runtime) => { st.fn.runtime = runtime; st.fn.status = "InProgress"; bump(); return st.fn.revision; },            // the revision our update returns
    settle: () => { st.fn.status = "Successful"; bump(); },                                                                     // AWS bumps it again when the update is Active
    stranger: (change) => { Object.assign(st.fn, change); bump(); },
    read: () => ({ revision: st.fn.revision, runtime: st.fn.runtime, codeSha: st.fn.codeSha, architectures: st.fn.arch, layers: st.fn.layers, status: st.fn.status, handler: st.fn.handler, role: st.fn.role, envHash: st.fn.envHash }) };
};
const expect = { runtime: "python3.13", codeSha: "abcdef123456", architectures: ["x86_64"], layers: [{ Arn: "arn:layer:1" }], handler: "app.handler", role: "arn:role:a", envHash: "h1" };

test("G1: AWS bumps the revision when the update becomes Active: the post-wait revision is taken, the fix goes on", () => {
  const f = fake();
  const ours = f.update("python3.13");
  f.settle();
  const r = afterRuntimeMove(expect, f.read());
  assert.equal(r.ok, true);
  assert.notEqual(f.read().revision, ours, "the fake did bump the revision during the wait");
  assert.equal(r.ok && r.revision, f.read().revision);
});
test("G1: a real change by someone else during the wait is still refused (runtime, CPU, layers, code, or an update that did not finish)", () => {
  const cases: [string, Partial<FakeFn>, RegExp, boolean][] = [
    ["runtime flipped back", { runtime: "python3.12" }, /changed by someone else/, true],
    ["CPU changed", { arch: ["arm64"] }, /changed by someone else/, true],
    ["layer added", { layers: [{ Arn: "arn:layer:1" }, { Arn: "arn:layer:2" }] }, /changed by someone else/, true],
    ["handler changed", { handler: "other.handler" }, /changed by someone else/, true],
    ["role changed", { role: "arn:role:b" }, /changed by someone else/, true],
    ["environment changed", { envHash: "h2" }, /changed by someone else/, true],
    ["code deployed", { codeSha: "zzzzzz999999BBB=" }, /code was changed by someone else/, true],
    ["update not finished", { status: "Failed" }, /did not finish cleanly/, false],
  ];
  for (const [what, change, re, other] of cases) {
    const f = fake();
    f.update("python3.13"); f.settle(); f.stranger(change);
    const r = afterRuntimeMove(expect, f.read());
    assert.equal(r.ok, false, what);
    if (!r.ok) { assert.match(r.message, re, what); assert.equal(r.changedByOther, other, what); }
  }
  assert.equal(afterRuntimeMove(expect, { ...fake().read(), runtime: "python3.13", revision: undefined, status: "Successful", codeSha: "abcdef123456", layers: expect.layers }).ok, false); // no revision at all
  const x = fake(); x.update("python3.13"); x.settle();
  assert.equal(afterRuntimeMove({ ...expect, architectures: undefined }, x.read()).ok, true); // a missing CPU field is x86_64
});
test("G2: the message says what happened: the runtime moved, the library did not, check again; and it never blames someone else for a revision alone", () => {
  const f = fake(); f.update("python3.13"); f.settle(); f.stranger({ runtime: "python3.12" });
  const r = afterRuntimeMove(expect, f.read());
  assert.ok(!r.ok && /The runtime was moved to python3\.13; the library was not changed\. Check again\./.test(r.message));
  const g = fake(); g.update("python3.13"); g.settle();
  const ok = afterRuntimeMove(expect, g.read());
  assert.equal(ok.ok, true); // a different revision alone is not "someone else"
  const noRev = afterRuntimeMove(expect, { ...g.read(), revision: undefined });
  assert.ok(!noRev.ok && !noRev.changedByOther && !/someone else/.test(noRev.message));
});

// ---- G3: PEP 440 order ----
const silent = (v: string): TrivyFs => ({ SchemaVersion: 2, Results: [{ Packages: [{ Name: "urllib3", Version: v }], Vulnerabilities: [] }] });
const answer = (events: Record<string, string>[]): OsvAnswer => ({ vulns: [{ id: "GHSA-1", affected: [{ package: { name: "urllib3", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events }] }] }] });
const base = { name: "defense-factory-main-fn-a", runtime: "python3.13", codeSha: "abc=", lastModified: "2026-11-12T00:00:00Z" };
const scan = (v: string, events: Record<string, string>[]) => readFunction(base, silent(v), { urllib3: answer(events) });

test("G3: the PEP 440 order", () => {
  const lt = (a: string, b: string) => assert.equal(comparePep440(a, b), -1, `${a} < ${b}`);
  lt("1.0.dev1", "1.0a1"); lt("1.0a1", "1.0b1"); lt("1.0b2", "1.0rc1"); lt("1.0rc1", "1.0"); lt("1.0", "1.0.post1"); lt("1.0.post1", "1.0.post2"); lt("1.0.post1.dev1", "1.0.post1");
  lt("1.0.post1", "1.1.dev1"); lt("2.0", "1!0.5"); lt("1.0.0", "1.0.1");
  assert.equal(comparePep440("1.0", "1.0.0"), 0);
  assert.equal(comparePep440("1.0-1", "1.0.post1"), 0);       // the implicit post spelling
  assert.equal(comparePep440("1.0RC1", "1.0c1"), 0);          // case and the c spelling
  assert.equal(comparePep440("v1.0", "1.0"), 0);
  assert.equal(comparePep440("abc", "1.0"), undefined);       // unreadable: never guessed
  assert.equal(parsePep440("1.0.foo"), undefined);
});
test("G3: 1.0.post1 installed with OSV fix 1.0 is NOT listed (it is above the fix); 1.0rc1 and 1.0.dev1 are still listed", () => {
  const ev: Record<string, string>[] = [{ introduced: "0" }, { fixed: "1.0" }];
  assert.equal(scan("1.0.post1", ev).libs.length, 0);
  assert.equal(scan("1.0", ev).libs.length, 0);
  for (const v of ["1.0rc1", "1.0.dev1", "1.0a1", "0.9"]) { const f = scan(v, ev); assert.equal(f.libs.length, 1, v); assert.equal(f.libs[0].osvFixed, "1.0", v); }
  assert.equal(scan("1.0.post1", [{ introduced: "0" }, { fixed: "1.0.post2" }]).libs.length, 1);        // below a post-release fix: still affected
  assert.equal(scan("1.0.post1", [{ introduced: "1.0.post2" }, { fixed: "2.0" }]).libs.length, 0);      // below introduced: outside
  assert.equal(scan("1.0.post1", [{ introduced: "0" }, { fixed: "1.0.zzz" }]).libs.length, 1);          // an edge that cannot be read: not an all-clear
  assert.equal(osvFixedFor(answer([{ introduced: "0" }, { fixed: "1.0.post2" }, { introduced: "1.0.post1" }, { fixed: "1.0.post3" }]), "urllib3", "1.0.post1").fixed, "1.0.post3");
  assert.equal(scan("1.0+local", ev).libs.length, 1); // a local version is not placed by guess
});

test("Codex round 3: the environment is compared by its text in key order, and the values are never in a message", () => {
  assert.equal(envCanon({ B: "2", A: "1" }), envCanon({ A: "1", B: "2" }));
  assert.notEqual(envCanon({ A: "1" }), envCanon({ A: "2" }));
  assert.equal(envCanon(undefined), envCanon({}));
  const f = fake(); f.update("python3.13"); f.settle(); f.stranger({ envHash: "SECRET-VALUE-HASH" });
  const r = afterRuntimeMove(expect, f.read());
  assert.ok(!r.ok && !/SECRET|h2|VALUE/.test(r.message));
});
test("Codex round 3: numbers above 15 digits are unreadable, so 1.9007199254740992 vs ...93 is never an all-clear (scan to summary)", () => {
  assert.equal(comparePep440("1.9007199254740992", "1.9007199254740993"), undefined);
  assert.equal(isPlainRelease("1.9007199254740993"), false);
  for (const big of ["1.9007199254740993", "1!9007199254740993.0", "1.0rc9007199254740993", "1.0.post9007199254740993", "1.0.dev9007199254740993"]) assert.equal(parsePep440(big), undefined, big);
  // installed and fixed differ by one in the 16th digit: the compare would have said "equal" and dropped the finding.
  const f = scan("1.9007199254740992", [{ introduced: "0" }, { fixed: "1.9007199254740993" }]);
  assert.equal(f.libs.length, 1);
  assert.doesNotMatch(functionSummary([f], 0), /no known vulnerability in either source/);
  const g = scan("1.0", [{ introduced: "1.9007199254740992" }, { fixed: "2.0" }]); // an unreadable edge: not an all-clear either
  assert.equal(g.libs.length, 1);
  assert.equal(scan("1.9007199254740993", [{ introduced: "0" }, { fixed: "1.0" }]).libs.length, 1); // an unreadable installed version
  assert.equal(comparePep440("1.999999999999999", "1.999999999999998"), 1); // 15 digits are exact
});

// ---- Issue #148: the guard before any write compares the settings that the check recorded ----
const hash = (t: string): string => createHash("sha256").update(t).digest("hex");
const cfg: { handler: string; role: string; architectures: string[]; layers: { Arn: string }[]; env: Record<string, string> } = { handler: "app.handler", role: "arn:aws:iam::000000000000:role/r", architectures: ["x86_64"], layers: [{ Arn: "arn:layer:1" }], env: { TOKEN: "s3cr3t-value", MODE: "a" } };
const approved = { codeSha: "abcdef123456", runtime: "python3.8" };
const freshOf = (c: typeof cfg) => ({ codeSha: "abcdef123456AAA=", runtime: "python3.8", settings: hash(settingsText(c)) });
const guard = (c: typeof cfg, recorded: string | undefined = hash(settingsText(cfg))) => { const f = freshOf(c); return guardRefusal(approved, f, recorded, f.settings); };

test("#148: an unchanged function passes the guard", () => assert.equal(guard(cfg), undefined));
test("#148: a changed handler, role or environment value between the check and Approve is refused, with no value in the message", () => {
  const cases: [string, typeof cfg][] = [
    ["handler", { ...cfg, handler: "other.handler" }],
    ["role", { ...cfg, role: "arn:aws:iam::000000000000:role/other" }],
    ["environment value", { ...cfg, env: { ...cfg.env, MODE: "b" } }],
    ["environment variable added", { ...cfg, env: { ...cfg.env, NEW: "x" } }],
    ["environment variable removed", { ...cfg, env: { MODE: "a" } }],
    ["layer", { ...cfg, layers: [] }],
    ["CPU", { ...cfg, architectures: ["arm64"] }],
  ];
  for (const [what, c] of cases) {
    const m = guard(c);
    assert.match(m ?? "", /settings changed since the check\. Check again/, what);
    assert.match(m!, /Nothing was changed/, what);
    assert.doesNotMatch(m!, /s3cr3t|arn:|MODE|TOKEN/, what);
  }
  assert.equal(guard({ ...cfg, env: { MODE: "a", TOKEN: "s3cr3t-value" } }), undefined); // key order does not matter
});
test("#148: a function whose code or runtime changed is refused as before; no recorded settings (bridge restarted) is refused too", () => {
  const f = freshOf(cfg);
  assert.match(guardRefusal(approved, { ...f, codeSha: "zzzzzz999999" }, f.settings, f.settings)!, /not the one that was approved/);
  assert.match(guardRefusal(approved, { ...f, runtime: "python3.12" }, f.settings, f.settings)!, /not the one that was approved/);
  assert.match(guardRefusal(approved, f, undefined, f.settings)!, /No check of this session recorded the settings/);
});
