// Validation cycle 10 (Issue #144): the Functions card. One test per rule. Offline: the real core code, no AWS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resultWord, comparePlain, fixTargets, fixWhat, fnProven, functionOutcome, functionProofOk, functionSummary, isPythonRuntime, lambdaWriteArgs, LIB_NAME, LIMIT, osvFixedFor, pipArgs, pipTarget, readFunction, revisionRefusal, staleAfterRuntimeMove, type FnProof, type FnScan, type OsvAnswer, type TrivyFs } from "./functions.ts";

const base = { name: "defense-factory-main-fn-a", runtime: "python3.13", codeSha: "abc=", lastModified: "2026-11-12T00:00:00Z" };
/** Trivy lists the library as installed and has no finding for it. */
const silent = (v: string): TrivyFs => ({ SchemaVersion: 2, Results: [{ Packages: [{ Name: "urllib3", Version: v }], Vulnerabilities: [] }] });
const answer = (events: Record<string, string>[], extra: Record<string, unknown> = {}): OsvAnswer => ({ vulns: [{ id: "GHSA-1", affected: [{ package: { name: "urllib3", ecosystem: "PyPI" }, ranges: events.length ? [{ type: "ECOSYSTEM", events }] : undefined, ...extra }] }] });
const scan = (v: string, a: OsvAnswer, b = base): FnScan => readFunction(b, silent(v), { urllib3: a });
const ALL_CLEAR = /no known vulnerability in either source/;

// ---- F1: OSV answered, but names no fixed version ----
test("F1: an OSV vulnerability with no fix (introduced only) is a finding, never an all-clear", () => {
  const f = scan("1.26.4", answer([{ introduced: "0" }]));
  assert.equal(f.libs.length, 1);
  assert.equal(f.libs[0].osvFixed, "");
  assert.doesNotMatch(functionSummary([f], 0), ALL_CLEAR);
  assert.match(functionSummary([f], 0), /known vulnerabilities/);
});
test("F1: last_affected only, and a versions list only, are findings; a version above last_affected is not", () => {
  assert.equal(scan("1.26.4", answer([{ introduced: "0" }, { last_affected: "1.26.9" }])).libs.length, 1);
  assert.equal(scan("1.27.0", answer([{ introduced: "0" }, { last_affected: "1.26.9" }])).libs.length, 0); // proven outside the range
  assert.equal(scan("1.26.4", answer([], { versions: ["1.26.3", "1.26.4"] })).libs.length, 1);
  assert.equal(scan("1.26.4", answer([], { versions: ["1.26.3"] })).libs.length, 0);                          // a list that does not name it
  assert.equal(scan("1.26.4", answer([])).libs.length, 1);                                                    // no ranges, no list: cannot be judged, so it is listed
});
test("F1: a range type that cannot be read (GIT) is a finding", () => {
  const a: OsvAnswer = { vulns: [{ id: "GHSA-2", affected: [{ package: { name: "urllib3", ecosystem: "PyPI" }, ranges: [{ type: "GIT", events: [{ introduced: "abc" }, { fixed: "def" }] }] }] }] };
  assert.equal(scan("1.26.4", a).libs.length, 1);
});

// ---- F2: the Codex P1 regression, scan to summary ----
test("F2 (Codex P1): installed 2.0.0rc1, Trivy silent, OSV introduced 0 fixed 2.0.0 is a finding, and the summary is no all-clear", () => {
  const f = scan("2.0.0rc1", answer([{ introduced: "0" }, { fixed: "2.0.0" }]));
  assert.equal(f.libs.length, 1);
  assert.equal(f.libs[0].installed, "2.0.0rc1");
  assert.equal(f.libs[0].osvFixed, ""); // no fixed version is claimed: the order of a pre-release is not guessed
  assert.doesNotMatch(functionSummary([f], 0), ALL_CLEAR);
});
test("F2: pre-, dev, a-, post- and local versions all stay findings; a plain release outside the range does not", () => {
  const a = answer([{ introduced: "0" }, { fixed: "1.0" }]);
  for (const v of ["1.0rc1", "1.0.dev1", "1.0a1", "1.0b2", "1.0.post1", "1.0+local"]) assert.equal(osvFixedFor(a, "urllib3", v).ids.length, 1, v);
  assert.equal(osvFixedFor(a, "urllib3", "1.0").ids.length, 0);
  assert.equal(osvFixedFor(a, "urllib3", "0.9").fixed, "1.0");
});

// ---- F3: pip is told the function's own Python and CPU ----
test("F3: pip gets the runtime's Python and the function's CPU; an unreadable CPU or runtime gives nothing", () => {
  assert.deepEqual(pipTarget("python3.12", ["x86_64"]), { python: "3.12", platform: "manylinux2014_x86_64" });
  assert.deepEqual(pipTarget("python3.13", ["arm64"]), { python: "3.13", platform: "manylinux2014_aarch64" });
  assert.deepEqual(pipTarget("python3.13", undefined), { python: "3.13", platform: "manylinux2014_x86_64" });
  assert.equal(pipTarget("python3.13", ["arm64", "x86_64"]), undefined);
  assert.equal(pipTarget("python3.13", ["riscv"]), undefined);
  const args = pipArgs(pipTarget("python3.12", ["arm64"])!, "/t", ["urllib3"]);
  assert.equal(args[args.indexOf("--python-version") + 1], "3.12");
  assert.ok(args.includes("manylinux2014_aarch64") && !args.includes("manylinux2014_x86_64"));
});

// ---- F4: only a Python function gets a library fix ----
test("F4: a nodejs function with a library finding is not offered a pip fix; a deprecated Python one still moves", () => {
  assert.equal(isPythonRuntime("python3.13"), true);
  assert.equal(isPythonRuntime("nodejs20.x"), false);
  const trivyNpm: TrivyFs = { SchemaVersion: 2, Results: [{ Packages: [{ Name: "colors", Version: "1.4.0" }], Vulnerabilities: [{ VulnerabilityID: "CVE-1", PkgName: "colors", InstalledVersion: "1.4.0", FixedVersion: "1.4.1", Severity: "HIGH" }] }] };
  const node = readFunction({ ...base, name: "defense-factory-main-fn-node", runtime: "nodejs20.x" }, trivyNpm, { colors: null });
  assert.equal(node.libs.length, 1);
  assert.deepEqual(fixTargets([node]), []);
  const old = readFunction({ ...base, runtime: "python3.8" }, silent("2.8.0"), { urllib3: { vulns: [] } });
  assert.deepEqual(fixTargets([old]).map((t) => t.toRuntime), ["python3.13"]);
});

// ---- F5: a change by someone else during the fix is never overwritten ----
test("F5: both writes carry the revision that was read at the guard, and a stale revision is a refusal that overwrote nothing", () => {
  assert.deepEqual(lambdaWriteArgs("runtime", "f", "python3.13", "rev-1").slice(-2), ["--revision-id", "rev-1"]);
  assert.deepEqual(lambdaWriteArgs("code", "f", "/w/new.zip", "rev-2").slice(-2), ["--revision-id", "rev-2"]);
  const r = revisionRefusal("An error occurred (PreconditionFailedException): The RevisionId provided does not match", false)!;
  assert.equal(r.changeStarted, false);
  assert.match(r.message, /nothing of theirs was overwritten/);
  assert.equal(revisionRefusal("PreconditionFailedException", true)!.changeStarted, true); // the runtime was already moved
  assert.equal(revisionRefusal("Throttled", false), undefined);
});

// ---- F6: layers are not scanned, so never an all-clear ----
test("F6: a function with a layer and no finding is not an all-clear, and the limit is stated", () => {
  const f = scan("2.8.0", { vulns: [] }, { ...base, layers: 1 } as typeof base);
  assert.equal(f.layers, 1);
  const s = functionSummary([f], 0);
  assert.doesNotMatch(s, /have a supported runtime and no known|has a supported runtime and no known/);
  assert.match(s, /layer/);
  assert.match(s, /not an all-clear/);
  assert.ok(s.includes(LIMIT));
  assert.match(functionSummary([scan("2.8.0", { vulns: [] })], 0), /has a supported runtime and no known vulnerability/); // control: no layer, all-clear as before
});

// ---- F7: a library name can never be an option ----
test("F7: a name that starts with a dash is refused, and pip gets -- before the names", () => {
  assert.equal(LIB_NAME.test("urllib3"), true);
  assert.equal(LIB_NAME.test("zope.interface"), true);
  for (const bad of ["--pre", "-e", "", "a b", ".hidden"]) assert.equal(LIB_NAME.test(bad), false, bad);
  const args = pipArgs({ python: "3.13", platform: "manylinux2014_x86_64" }, "/t", ["urllib3"]);
  assert.equal(args[args.indexOf("--") + 1], "urllib3");
  assert.ok(args.indexOf("--") > args.indexOf("--target"));
});

// ---- F8: wording ----
test("F8: one library reads 'the 1 library that had a finding is', not 'all 1 library ... are'", () => {
  const proof = (n: number) => ({ results: [{ name: "f", status: "done" as const, note: "" }], functions: [{ name: "f", oldSha: "a", newSha: "b", scanned: true, invoked: true, osvOk: true, left: 0, feed: "",
    libs: Array.from({ length: n }, (_, i) => ({ name: `l${i}`, was: "1", now: "2", inside: "2", trivy: "2", osv: "2", ids: [], state: "fixed" as const })) }] });
  assert.match(functionOutcome(proof(1)), /the 1 library that had a finding is at or above/);
  assert.match(functionOutcome(proof(2)), /all 2 libraries that had a finding are at or above/);
  assert.doesNotMatch(functionOutcome(proof(1)), /all 1/);
});
test("F8: the approve text says the fix can be a major change, says 'Fixed commands', and names a function whose libraries were not scanned", () => {
  const unscanned = { ...readFunction({ ...base, runtime: "python3.8" }, null, {}), error: "x" };
  const t = fixTargets([unscanned]);
  assert.match(fixWhat(t), /could not be scanned: only the runtime moves/);
  assert.match(fixWhat(t), /Fixed commands/);
  assert.doesNotMatch(fixWhat(t), /Fixed AWS commands/);
  const lib = readFunction(base, { SchemaVersion: 2, Results: [{ Packages: [{ Name: "urllib3", Version: "1.26.4" }], Vulnerabilities: [{ VulnerabilityID: "C", PkgName: "urllib3", InstalledVersion: "1.26.4", FixedVersion: "2.8.0", Severity: "HIGH" }] }] }, { urllib3: { vulns: [] } });
  assert.match(fixWhat(fixTargets([lib])), /newest release, which can be a major change/);
});

// ---- Codex review of PR 145 ----
test("Codex P1: 1.0 and 1.0.0 are the same release: a versions list and a range both keep the finding", () => {
  assert.equal(comparePlain("1.0", "1.0.0"), 0);
  assert.equal(comparePlain("1.10", "1.9.0"), 1);
  const listed = scan("1.0", answer([], { versions: ["1.0.0"] }));
  assert.equal(listed.libs.length, 1);
  assert.doesNotMatch(functionSummary([listed], 0), ALL_CLEAR);
  const ranged = scan("1.0", answer([{ introduced: "1.0.0" }, { fixed: "2.0" }]));
  assert.equal(ranged.libs.length, 1);
  assert.doesNotMatch(functionSummary([ranged], 0), ALL_CLEAR);
  assert.equal(scan("1.0.0", answer([], { versions: ["1.0"] })).libs.length, 1);   // the other way round
  assert.equal(scan("1.0", answer([{ introduced: "0" }, { fixed: "1.0.0" }])).libs.length, 0); // at the fixed version (padded): proven outside
  assert.equal(scan("1.0", answer([], { versions: ["1.0rc1", "1.1"] })).libs.length, 0);       // other versions, not this one
});
test("Codex P2: after our runtime move, another writer's configuration-only change stops the fix before the build", () => {
  const expect = { revision: "rev-ours", runtime: "python3.13", codeSha: "abcdef123456", architectures: ["arm64"] };
  const ok = { revision: "rev-ours", runtime: "python3.13", codeSha: "abcdef123456==", architectures: ["arm64"] };
  assert.equal(staleAfterRuntimeMove(expect, ok), undefined);
  assert.match(staleAfterRuntimeMove(expect, { ...ok, revision: "rev-stranger", runtime: "python3.12" })!, /changed by someone else/); // runtime changed back by a stranger: the code hash still matches
  assert.match(staleAfterRuntimeMove(expect, { ...ok, revision: "rev-stranger" })!, /changed by someone else/);                          // any other revision
  assert.match(staleAfterRuntimeMove(expect, { ...ok, revision: undefined })!, /changed by someone else/);
  assert.match(staleAfterRuntimeMove(expect, { ...ok, runtime: "python3.12" })!, /runtime or the CPU/);
  assert.match(staleAfterRuntimeMove(expect, { ...ok, architectures: ["x86_64"] })!, /runtime or the CPU/);
  assert.match(staleAfterRuntimeMove(expect, { ...ok, codeSha: "zzzzzz999999" })!, /code changed/);
  assert.equal(staleAfterRuntimeMove({ ...expect, architectures: undefined }, { ...ok, architectures: ["x86_64"] }), undefined); // a missing field is x86_64
});
const proofFn = (over: Partial<FnProof> = {}): FnProof => ({ name: "f", oldSha: "a", newSha: "b", scanned: true, invoked: true, osvOk: true, left: 0, feed: "",
  runtime: { was: "python3.8", now: "python3.13", inside: "3.13", to: "python3.13", state: "fixed" }, libs: [], ...over });
const done = [{ name: "f", status: "done" as const, note: "" }];
test("Codex P2: a write that went through is not a proven fix: left > 0 or scanned=false is never proofOk and never counted as fixed", () => {
  const clean = { results: done, functions: [proofFn()] };
  assert.equal(fnProven(proofFn()), true);
  assert.equal(functionProofOk(clean), true);
  assert.match(functionOutcome(clean), /^1 of 1 function proven fixed\./);
  const left = { results: done, functions: [proofFn({ left: 1 })] };
  assert.equal(functionProofOk(left), false);
  assert.match(functionOutcome(left), /^0 of 1 function proven fixed \(1 changed, 1 not proven\)\./);
  assert.match(functionOutcome(left), /still listed/);
  const unscanned = { results: done, functions: [proofFn({ scanned: false })] };
  assert.equal(functionProofOk(unscanned), false);
  assert.match(functionOutcome(unscanned), /^0 of 1 function proven fixed \(1 changed, 1 not proven\)\./);
});

test("Codex round 2: the row of a written function says 'fixed' only when its proof passes", () => {
  const r = { name: "f", status: "done" as const, note: "" };
  assert.equal(resultWord(r, proofFn()), "fixed");
  assert.equal(resultWord(r, proofFn({ left: 2 })), "changed, not proven");
  assert.equal(resultWord(r, proofFn({ scanned: false })), "changed, not proven");
  assert.equal(resultWord(r, proofFn({ osvOk: false })), "changed, not proven");
  assert.equal(resultWord(r, undefined), "changed");        // no proof yet (still running): never "fixed"
  assert.equal(resultWord({ ...r, status: "failed" }, undefined), "not fixed");
});
test("Codex round 2: a runtime-only fix whose OSV did not answer is not a whole-function success", () => {
  // Trivy found no library, OSV gave null for one: readFunction says osvOk false and there are no library rows to carry that.
  const after = readFunction(base, silent("1.26.4"), { urllib3: null });
  assert.equal(after.osvOk, false);
  const p = proofFn({ osvOk: after.osvOk, libs: [] });
  assert.equal(fnProven(p), false);
  const proof = { results: done, functions: [p] };
  assert.equal(functionProofOk(proof), false);
  assert.match(functionOutcome(proof), /^0 of 1 function proven fixed \(1 changed, 1 not proven\)\./);
  assert.match(functionOutcome(proof), /libraries are not judged \(the runtime is proven\)/);
  assert.equal(functionProofOk({ results: done, functions: [proofFn({ osvOk: true })] }), true);
});
