// Safety rule (docs/TESTING.md): Never an all-clear for what cannot be read. Here: a re-check that is empty, partial or missing a resource never turns a rule card all-clear.
// Validation cycle 8 (Issue #129): the rule card must never turn all-clear because a re-check was empty, partial or missing a resource.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FIX, TLS_LIMIT, countRules, fixCountText, fixOffers, fixTargets, mergeCheck, personGroups, readProwler, ruleFixWhat, ruleOutcome, ruleProofOk, ruleRows, ruleSummary, withoutFix,
  type RuleFixResult } from "./rules.ts";
import { isOurTlsPolicy, TLS_POLICY } from "../../../bridge/aws.ts";

const record = (rule: string, status: "PASS" | "FAIL" | "MANUAL", name: string, labels = OURS) => ({
  metadata: { event_code: rule }, status_code: status, severity: "Medium", finding_info: { title: `${rule} title` },
  resources: [{ name, type: "AwsS3Bucket", group: { name: "s3" }, labels, data: { metadata: { name } } }],
});
const OURS = ["owner:amit", "project:defense-factory", "Lab:worker1"];
const A = "defense-factory-worker1-sample-a-1a2b3c", B = "defense-factory-worker1-sample-b-1a2b3c";
const [BPA, TLS, VER] = ["s3_bucket_level_public_access_block", "s3_bucket_secure_transport_policy", "s3_bucket_object_versioning"];
const full = readProwler([record(BPA, "FAIL", A), record(TLS, "FAIL", A), record(VER, "FAIL", A), record(VER, "FAIL", B), record(BPA, "PASS", B), record(TLS, "PASS", B)], "worker1");
const RULES = [BPA, TLS, VER];
const read = (items: unknown[]) => readProwler(items, "worker1");
const ok = (items: unknown[]) => read(items);

test("F1: an EMPTY re-check keeps every failed finding, marked not seen; the card is never all-clear", () => {
  const merged = mergeCheck(full, [], RULES);
  assert.equal(countRules(merged).fail, 4);
  assert.equal(countRules(merged).unseen, 4);
  assert.ok(merged.filter((f) => f.status === "FAIL").every((f) => f.unseen));
  assert.deepEqual(fixTargets(merged), []);                       // no fix is offered on a finding that was not seen again
  assert.equal(fixOffers(merged).length, 0);
  assert.ok(personGroups(merged).length > 0);                      // it is on the list for a person: the card is not clean
  assert.deepEqual(personGroups(merged).map((g) => g.unseen).sort(), [1, 1, 2]);
  assert.match(ruleSummary(countRules(merged)), /4 failed findings/);
  assert.match(ruleSummary(countRules(merged)), /4 findings were not seen in the re-check/);
});

test("F1: a PARTIAL re-check keeps what it does not list; what it lists replaces the old row", () => {
  const merged = mergeCheck(full, ok([record(BPA, "PASS", A)]), RULES);
  const state = (rule: string, name: string) => merged.find((f) => f.rule === rule && f.ref === name);
  assert.equal(state(BPA, A)?.status, "PASS");
  assert.equal(state(BPA, A)?.unseen, undefined);
  assert.equal(state(TLS, A)?.status, "FAIL");
  assert.equal(state(TLS, A)?.unseen, true);
  assert.equal(state(VER, A)?.unseen, true);
  assert.equal(state(VER, B)?.unseen, true);
  assert.equal(countRules(merged).fail, 3);
});

test("F1: ONE missing resource stays FAIL and not seen; the others pass", () => {
  const merged = mergeCheck(full, ok([record(BPA, "PASS", A), record(TLS, "PASS", A), record(VER, "PASS", A)]), RULES);
  assert.equal(countRules(merged).fail, 1);
  const left = merged.filter((f) => f.status === "FAIL");
  assert.equal(left[0].ref, B);
  assert.equal(left[0].unseen, true);
  assert.equal(left[0].rule, VER);
  assert.equal(fixTargets(merged).length, 0);
  assert.equal(personGroups(merged)[0].rule, VER);
});

test("F1: a full re-check that lists everything leaves no unseen finding and no failed one", () => {
  const merged = mergeCheck(full, ok([record(BPA, "PASS", A), record(TLS, "PASS", A), record(VER, "PASS", A), record(VER, "PASS", B)]), RULES);
  assert.equal(countRules(merged).fail, 0);
  assert.ok(merged.every((f) => !f.unseen));
  assert.equal(personGroups(merged).length, 0);
});

test("F1: a rule that was not re-checked is left as it was; a finding of another resource is kept too", () => {
  const other = read([record("iam_root_mfa_enabled", "FAIL", "root", ["owner:someone"])]);
  const merged = mergeCheck([...full, ...other], [], [VER]);
  assert.equal(merged.filter((f) => f.rule === "iam_root_mfa_enabled").length, 1);
  assert.equal(merged.filter((f) => f.rule === BPA && f.unseen).length, 0);
});

test("F2: when the re-check lists a resource twice, FAIL wins over PASS, in either order", () => {
  for (const rows of [[record(VER, "FAIL", A), record(VER, "PASS", A)], [record(VER, "PASS", A), record(VER, "FAIL", A)]]) {
    const merged = mergeCheck(full, ok([...rows, record(VER, "PASS", B), record(BPA, "PASS", A), record(TLS, "PASS", A)]), RULES);
    assert.equal(merged.filter((f) => f.rule === VER && f.ref === A).length, 1);
    assert.equal(merged.find((f) => f.rule === VER && f.ref === A)?.status, "FAIL");
    const rowsOut = ruleRows(full, ok([...rows, record(VER, "PASS", B)]), fixTargets(full));
    assert.equal(rowsOut.find((r) => r.rule === VER && r.resource.includes("sample-a"))?.after, "FAIL");
  }
  // MANUAL is stricter than PASS.
  const manual = ruleRows(full, ok([record(VER, "PASS", A), record(VER, "MANUAL", A)]), fixTargets(full));
  assert.equal(manual.find((r) => r.rule === VER && r.resource.includes("sample-a"))?.after, "manual");
});

test("F3: the read-back accepts only the policy this bridge writes", () => {
  assert.equal(isOurTlsPolicy(TLS_POLICY(A), A), true);
  assert.equal(isOurTlsPolicy(JSON.stringify(JSON.parse(TLS_POLICY(A)), null, 2), A), true);          // spaces do not matter
  assert.equal(isOurTlsPolicy(TLS_POLICY(B), A), false);                                                // another bucket's policy
  const more = JSON.parse(TLS_POLICY(A)); more.Statement.push({ Sid: "Other", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${A}/*` });
  assert.equal(isOurTlsPolicy(JSON.stringify(more), A), false);                                         // ours plus another statement
  assert.equal(isOurTlsPolicy(JSON.stringify({ Statement: [{ Sid: "Theirs", Effect: "Allow" }] }), A), false);
  assert.equal(isOurTlsPolicy("not json", A), false);
});

test("F3: the limit is in plain words on the card, in the Audit line, and the fix note", () => {
  assert.match(TLS_LIMIT, /S3 cannot add a policy only when there is none/);
  assert.ok(FIX["bucket-tls"].note.includes(TLS_LIMIT));
  const t = fixTargets(full);
  assert.ok(ruleFixWhat(t).includes(TLS_LIMIT));
  assert.ok(!ruleFixWhat(t.filter((x) => x.fix !== "bucket-tls")).includes("Limit"));
});

test("F4: one count for one approval, the same on the button, the Audit line and the proof", () => {
  const t = fixTargets(full);                                      // 3 kinds of fix, 4 changes, 2 buckets
  assert.equal(t.length, 4);
  const count = fixCountText(t.length, t.map((x) => x.resource));
  assert.equal(count, "4 fixes on 2 resources");
  assert.ok(ruleFixWhat(t).includes(count));
  const results: RuleFixResult[] = t.map((x) => ({ fix: x.fix, resource: x.resource, status: "fixed", note: "" }));
  const rows = ruleRows(full, ok([record(BPA, "PASS", A), record(TLS, "PASS", A), record(VER, "PASS", A), record(VER, "PASS", B)]), t);
  assert.ok(ruleOutcome({ results, rows }).startsWith(`${count} made.`));
  // The button counts the same way: the targets of each offer, the resources once.
  const offers = fixOffers(full);
  assert.equal(fixCountText(offers.reduce((n, o) => n + o.targets.length, 0), offers.flatMap((o) => o.targets)), count);
});

test("F5: a bucket that already has a policy gets no HTTPS-only offer; it is listed for a person; the other fixes stay", () => {
  const cut = withoutFix(full, "bucket-tls", new Set([A]));
  assert.ok(!fixTargets(cut).some((t) => t.fix === "bucket-tls"));
  assert.ok(fixTargets(cut).some((t) => t.fix === "block-public"));
  assert.equal(fixTargets(cut).length, 3);
  assert.deepEqual(personGroups(cut).map((g) => g.rule), [TLS]);
  // The set of another bucket is not touched.
  assert.equal(fixTargets(withoutFix(full, "bucket-tls", new Set([B]))).length, 4);
});

test("F6: an outcome that is not all passing never says no failed finding is left", () => {
  const t = fixTargets(full);
  const results: RuleFixResult[] = t.map((x) => ({ fix: x.fix, resource: x.resource, status: "fixed", note: "" }));
  const empty = ruleRows(full, [], t);                              // an empty re-check
  const text = ruleOutcome({ results, rows: empty });
  assert.equal(ruleProofOk({ results, rows: empty }), false);
  assert.match(text, /0 of 4 approved findings pass now\./);
  assert.match(text, /4 findings were not seen in the new check: not proven yet, check again\./);
  assert.doesNotMatch(text, /No failed finding is left/);
  // A MANUAL row was listed by Prowler: it is not "not listed any more".
  const manual = ruleRows(full, ok([record(BPA, "PASS", A), record(TLS, "PASS", A), record(VER, "MANUAL", A), record(VER, "PASS", B)]), t);
  assert.equal(manual.find((r) => r.rule === VER && r.resource.includes("sample-a"))?.after, "manual");
  assert.match(ruleOutcome({ results, rows: manual }), /1 finding is listed by Prowler for a person to look at: not proven\./);
  assert.doesNotMatch(ruleOutcome({ results, rows: manual }), /not seen in the new check/);
  // A proof where everything passes still says so.
  const pass = ruleRows(full, ok([record(BPA, "PASS", A), record(TLS, "PASS", A), record(VER, "PASS", A), record(VER, "PASS", B)]), t);
  assert.match(ruleOutcome({ results, rows: pass }), /No failed finding is left on this project's resources\./);
});

test("F6: a refused fix does not stop the others, so the head says what was made and what was not", () => {
  const t = fixTargets(full);
  const results: RuleFixResult[] = t.map((x, i) => ({ fix: x.fix, resource: x.resource, status: i === 1 ? "failed" : "fixed", note: "" }));
  assert.match(ruleOutcome({ results, rows: [] }), /^3 of 4 fixes on 2 resources made\./);
  const stopped: RuleFixResult[] = t.map((x, i) => ({ fix: x.fix, resource: x.resource, status: i === 0 ? "unknown" : "not-started", note: "" }));
  assert.match(ruleOutcome({ results: stopped, rows: [] }), /^Stopped\. 0 of 4 fixes on 2 resources made\./);
});

test("F7: sample data says sample account, not lab account", () => {
  const c = countRules(full);
  assert.match(ruleSummary(c), /in the lab account/);
  assert.match(ruleSummary(c, true), /in the sample account/);
  assert.doesNotMatch(ruleSummary(c, true), /lab/);
});
