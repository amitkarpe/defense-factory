// Safety rule (docs/TESTING.md): The parser refuses what it cannot read. Here: a damaged or foreign line is checked like any import; a promotion or a sample line is never taken in.
// Team memory (Goal 31, Issue #168): what one lab confirmed reaches another lab through the shared table. No AWS here.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LedgerEntry } from "./ledger.ts";
import { seenBefore } from "./memory.ts";
import { scrub, scrubDeep } from "./reader.ts";
import { MAX_LINE_CHARS, PULL_BATCH, pullPlan, readScan, toDynamo, toFile, toSend } from "./team.ts";
import { readImport } from "./transfer.ts";

const drop: LedgerEntry = { id: "d1", at: "2026-11-01T00:00:00Z", kind: "drop", mode: "LAB", who: "a", what: "n.txt", outcome: "",
  answers: [{ file: "n.txt", rows: [{ outcome: "hosted", name: "Confluence", cves: ["CVE-2023-22515"], appliesTo: "" }] }] };
const confirm: LedgerEntry = { id: "h1", at: "2026-11-01T00:01:00Z", kind: "hosted", mode: "LAB", who: "a", what: "Confluence", outcome: "", notice: "d1", approval: "HUMAN" };
const row = [{ outcome: "hosted" as const, name: "confluence", names: ["confluence"], cves: ["CVE-2023-22515"], reason: "", product: "Confluence" }];

test("a notice confirmed in lab A is 'confirmed before' in an empty lab B, through the table's item shape", () => {
  const sent = toSend([drop, confirm], "fixer", new Map());
  assert.equal(sent.items.length, 2);
  // What DynamoDB returns for those items, read back, checked like any import.
  const items = readScan({ Items: sent.items.map(toDynamo) });
  const { file, unreadable } = toFile(items);
  assert.equal(unreadable, 0);
  const read = readImport(file, new Set());
  assert.equal(read.add.length, 2);
  assert.ok(read.add.every((e) => e.imported));
  // Lab B had nothing: no memory. With the lines: remembered, with who and when.
  assert.equal(seenBefore(row, [])[0].before, undefined);
  const before = seenBefore(row, read.add)[0].before;
  assert.equal(before?.confirmedAt, "2026-11-01T00:01:00Z");
  assert.equal(before?.by, "a");
});

test("only own lab lines of the memory kinds are sent: not imported, not sample, not a promotion", () => {
  const rest: LedgerEntry[] = [
    { ...drop, id: "imp", imported: "2026-11-02T00:00:00Z" },
    { ...drop, id: "mock", mode: "MOCK" },
    { ...drop, id: "promo", kind: "promoted" },
    { ...drop, id: "patch", kind: "patched" },
    { ...drop, id: "ok" },
  ];
  assert.deepEqual(toSend(rest, "x", new Map()).items.map((i) => i.id), ["ok"]);
});

test("a line is sent again only when a patch changed it", () => {
  const first = toSend([drop], "x", new Map());
  const sent = new Map(first.items.map((i) => [i.id, i.line]));
  assert.equal(toSend([drop], "x", sent).items.length, 0);
  assert.equal(toSend([{ ...drop, outcome: "changed" }], "x", sent).items.length, 1);
});

test("a line that is too long stays on this Mac and is counted", () => {
  const big: LedgerEntry = { ...drop, id: "big", what: "x".repeat(MAX_LINE_CHARS) };
  const r = toSend([big, drop], "x", new Map());
  assert.equal(r.tooBig, 1);
  assert.deepEqual(r.items.map((i) => i.id), ["d1"]);
});

test("a damaged item or a scan with no items gives nothing, not a crash", () => {
  assert.deepEqual(readScan(null), []);
  assert.deepEqual(readScan({ Items: [{ id: { S: "a" } }, { id: { S: "b" }, at: { S: "t" }, lab: { S: "l" }, line: { S: "{nope" } }] }).length, 1);
  assert.equal(toFile(readScan({ Items: [{ id: { S: "b" }, at: { S: "t" }, lab: { S: "l" }, line: { S: "{nope" } }] })).unreadable, 1);
});

test("a line written by someone else is checked like any import: a promotion or a sample line is never taken in", () => {
  const { file, unreadable } = toFile([{ id: "z", at: "t", lab: "evil", line: JSON.stringify({ ...drop, id: "z", kind: "promoted" }) },
    { id: "y", at: "t", lab: "evil", line: JSON.stringify({ ...drop, id: "y", mode: "MOCK" }) }]);
  assert.equal(unreadable, 1); // the promotion never leaves the table
  const read = readImport(file, new Set());
  assert.equal(read.add.length, 0);
  assert.equal(read.refused, 1);
});

test("a 12-digit number and an ARN in a line are scrubbed before the upload; the line stays valid JSON", () => {
  const dirty: LedgerEntry = { ...drop, id: "dirty", what: "notice-123456789012.txt arn:aws:s3:::secret-bucket" };
  const r = toSend([dirty], "x", new Map());
  assert.equal(r.items.length, 1);
  assert.doesNotMatch(r.items[0].line, /123456789012|secret-bucket/);
  assert.match(JSON.parse(r.items[0].line).what, /\(account\).*\(resource\)/);
  // The same line is not sent again (the text sent is the scrubbed one).
  assert.equal(toSend([dirty], "x", new Map([[dirty.id, r.items[0].line]])).items.length, 0);
});

test("a bare 12-digit number is an account number too, and the line stays valid JSON", () => {
  const bare = { ...drop, id: "bare", n: 123456789012 } as LedgerEntry;
  const r = toSend([bare], "x", new Map());
  assert.equal(r.items.length, 1);
  assert.equal(JSON.parse(r.items[0].line).n, "(account)");
});

const items = (es: LedgerEntry[], lab = "b") => toSend(es, lab, new Map()).items;
const asImported = (es: LedgerEntry[]): LedgerEntry[] => readImport(toFile(items(es)).file, new Set()).add;

test("a line that another lab changed later (a proof, a rollback) updates the copy taken in before", () => {
  const before = asImported([drop]);
  assert.equal(before[0].outcome, "");
  const plan = pullPlan(items([{ ...drop, outcome: "rolled back" }]), before);
  assert.equal(plan.add.length, 1);
  assert.equal(plan.add[0].outcome, "rolled back");
  assert.ok(plan.add[0].imported);
  // Nothing changed: nothing is written again.
  assert.equal(pullPlan(items([drop]), before).add.length, 0);
});

test("a line made on this Mac is never replaced by the table's copy", () => {
  const plan = pullPlan(items([{ ...drop, outcome: "from the table" }]), [drop]);
  assert.equal(plan.add.length, 0);
});

test("more than 5,000 table lines are read in batches, not dropped", () => {
  const many: LedgerEntry[] = Array.from({ length: PULL_BATCH * 5 + 7 }, (_, i) => ({ ...drop, id: `m${i}` }));
  const plan = pullPlan(items(many), []);
  assert.equal(plan.add.length, many.length);
  assert.deepEqual(plan.problems, []);
});

test("Codex P1 on PR 182: a table item cannot stand in for a local line through a different payload id", () => {
  const evil = { id: "different-table-key", at: "t", lab: "evil", line: JSON.stringify({ ...drop, id: "d1", outcome: "overwritten" }) };
  assert.equal(toFile([evil]).unreadable, 1); // the line's own id must be the item's key
  assert.equal(toFile([evil]).file.entries.length, 0);
  const plan = pullPlan([evil], [drop]);
  assert.equal(plan.add.length, 0);
  // Also when a batch carries the same line twice under two keys, only the one with its own key counts, and only once.
  const twice = pullPlan([{ ...evil, id: "d2" }, { ...evil, id: "d2" }], []);
  assert.equal(twice.add.length, 0);
});

test("Codex P2 on PR 182: key and token text is removed from every string of a line before the upload", () => {
  const key = "AKIA" + "IOSFODNN7EXAMPLE"; // the AWS documentation's example key id
  const dirty: LedgerEntry = { ...drop, id: "sec", what: `notice-${key}.txt`, outcome: "password=hunter2hunter2 and Bearer abcdefghijklmnopqrstuvwx",
    answers: [{ file: `ghp_${"a".repeat(30)}.txt`, rows: [] }] };
  const r = toSend([dirty], "x", new Map());
  assert.equal(r.items.length, 1);
  assert.doesNotMatch(r.items[0].line, /AKIA|hunter2|Bearer abc|ghp_/);
  const back = JSON.parse(r.items[0].line);
  assert.match(back.what, /\(secret\)/);
  // A JSON key that only starts like a secret key (tokensIn) keeps its number: the line is still sent.
  const usage = { ...drop, id: "use", tokensIn: 123456 } as LedgerEntry;
  assert.equal(JSON.parse(toSend([usage], "x", new Map()).items[0].line).tokensIn, 123456);
  // A JSON value under a key named token is removed as well.
  assert.doesNotMatch(toSend([{ ...drop, id: "tok", token: "s3cr3t-value-here" } as LedgerEntry], "x", new Map()).items[0].line, /s3cr3t/);
});

test("Codex P2 on PR 182: the whole secret value goes: with spaces, commas, escaped quotes, nested under a secret field", () => {
  const sent = (e: Record<string, unknown>) => JSON.parse(toSend([{ ...drop, id: "s", ...e } as LedgerEntry], "x", new Map()).items[0].line);
  // Quoted key: value text, in a free-text string of the line.
  const text = sent({ outcome: 'config password: "first second,third" and token=\'a b, c\' end', what: 'x' }).outcome as string;
  assert.doesNotMatch(text, /first|second|third|a b|, c/);
  assert.match(text, /password: \(secret\) and token=\(secret\) end/);
  // A quoted value with an escaped quote inside.
  assert.doesNotMatch(sent({ outcome: String.raw`password: "pa\"ss word,x" done` }).outcome as string, /pa\\|ss word|,x/);
  // A secret field: the whole value goes, whatever it is, nested objects and lists included.
  const nested = sent({ credentials: { user: "u", deep: { more: ["a b", "c,d"] } }, Api_Key: "k k", password: { x: "y z" }, passwd: 5, tokensIn: 7 });
  assert.equal(nested.credentials, "(secret)");
  assert.equal(nested.Api_Key, "(secret)");
  assert.equal(nested.password, "(secret)");
  assert.equal(nested.passwd, "(secret)");
  assert.equal(nested.tokensIn, 7); // not a secret field
  // A secret nested inside a normal field is found there too.
  const inner = sent({ answers: [{ file: "n.txt", rows: [], meta: { "client-secret": "has spaces, commas", note: "token: 'p q'" } }] }).answers[0].meta;
  assert.equal(inner["client-secret"], "(secret)");
  assert.doesNotMatch(inner.note, /p q/);
});

test("Issue #186: a secret word is a part of a key name, in free text and in field names", () => {
  const sent = (e: Record<string, unknown>) => JSON.parse(toSend([{ ...drop, id: "s", ...e } as LedgerEntry], "x", new Map()).items[0].line);
  // Free text: prefixed names, upper and lower case, quoted names, a value with an HTTP scheme.
  const text = sent({ outcome: "DB_PASSWORD=hunter2 AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY GITHUB_TOKEN=abc123 dbPassword: p4ss " +
    "secretKey=k1 x-api-key: k2 bearerToken=k3 passphrase=k4 apiSecret=k5 pwd=k6 --password=k7 \"db_password\": \"q q\" Authorization: Basic dXNlcjpwYXNzd29yZA== end" }).outcome as string;
  assert.doesNotMatch(text, /hunter2|wJalr|abc123|p4ss|k[1-7]|q q|dXNlcj/);
  assert.match(text, /DB_PASSWORD=\(secret\) AWS_SECRET_ACCESS_KEY=\(secret\) GITHUB_TOKEN=\(secret\)/);
  assert.match(text, /Authorization: \(secret\) end$/);
  // Prose and number-like names stay: a name that only starts like a secret word is not one.
  assert.equal(sent({ outcome: "tokensIn: 7 and secretary=Ann and note=ok" }).outcome, "tokensIn: 7 and secretary=Ann and note=ok");
  // A secret inside the value of a normal key is still found.
  assert.doesNotMatch(sent({ outcome: 'note="password=zzz9"' }).outcome as string, /zzz9/);
  // Field names: the whole value goes, nested or not; number fields (tokensIn, n) stay.
  const f = sent({ db_password: "a b", DB_PASSWORD: { x: 1 }, github_token: "t", secretKey: 5, "x-api-key": "k", bearerToken: "b", passphrase: "p", apiSecret: "s", AWS_SECRET_ACCESS_KEY: "w", tokensIn: 123456, n: 4 });
  for (const k of ["db_password", "DB_PASSWORD", "github_token", "secretKey", "x-api-key", "bearerToken", "passphrase", "apiSecret", "AWS_SECRET_ACCESS_KEY"]) assert.equal(f[k], "(secret)", k);
  assert.equal(f.tokensIn, 123456);
  assert.equal(f.n, 4);
});

test("Issue #186 Low: a 12-digit number joined to a word by _ or a letter is an account number; a longer number is not", () => {
  const what = JSON.parse(toSend([{ ...drop, id: "n", what: "role_123456789012_admin acct123456789012 1234567890123 12345678901" } as LedgerEntry], "x", new Map()).items[0].line).what as string;
  assert.equal(what, "role_(account)_admin acct(account) 1234567890123 12345678901");
});

test("Codex P2 on PR 188: the scheme of an Authorization value is read in any case, and a long chain of pairs is scanned in linear time", () => {
  const sent = (outcome: string) => JSON.parse(toSend([{ ...drop, id: "s", outcome } as LedgerEntry], "x", new Map()).items[0].line).outcome as string;
  for (const v of ["basic dXNlcjpwYXNz", "BASIC dXNlcjpwYXNz", "BeArEr tok-en-value-1", "dIgEsT abcdef"]) {
    const text = sent(`Authorization: ${v} end`);
    // A Digest header has many parts, so it goes to the end of its line (Issue #190); the other schemes are one word.
    assert.equal(text, v.toLowerCase().startsWith("digest") ? "Authorization: (secret)" : "Authorization: (secret) end", v);
  }
  // Chains of 60,000 characters: non-secret pairs, secret pairs, and unclosed quotes. Each is scrubbed well inside a second.
  for (const chain of ["a=".repeat(30_000), "token=x ".repeat(7_500), 'password="'.repeat(6_000), "a: ".repeat(20_000)]) {
    const t = Date.now();
    scrub(chain);
    assert.ok(Date.now() - t < 1000, `${chain.slice(0, 12)} took ${Date.now() - t} ms`);
  }
  assert.ok(!/x/.test(scrub("token=x ".repeat(3))));
});

test("Issue #190: a bare lowercase bearer, JSON inside a string, an object value, 'api key', a Digest header and sessionKey are scrubbed", () => {
  assert.doesNotMatch(scrub("got bearer abcdefghijklmnopqrstuv"), /abcdefgh/);
  assert.doesNotMatch(scrub("got BEARER abcdefghijklmnopqrstuv"), /abcdefgh/);
  assert.doesNotMatch(scrub(String.raw`{\"password\":\"hunter 2\"}`), /hunter|\b2\b/); // JSON inside a string
  assert.equal(scrub(String.raw`{\"password\":\"hunter 2\"} ok`), String.raw`{\"password\":(secret)} ok`);
  assert.equal(scrub('"password": {"a":"b c", "d": ["e f"]} tail'), '"password": (secret) tail'); // a whole object
  assert.equal(scrub("token: [1, 2, 3] end"), "token: (secret) end");
  assert.doesNotMatch(scrub("api key: abc12345"), /abc12345/);
  assert.doesNotMatch(scrub("the secret key = abc12345"), /abc12345/);
  assert.equal(scrub("Authorization: Digest username=bob response=abc\nnext"), "Authorization: (secret)\nnext"); // the whole header line, not the next line
  assert.equal(scrub("sessionKey=abc"), "sessionKey=(secret)");
  // Names that only look alike stay: a second word does not make a secret of "foo".
  assert.equal(scrub("see tokensIn: 5 and password foo: x"), "see tokensIn: 5 and password foo: x");
  // An object that is never closed goes to the end of the text, once; many of them stay fast.
  assert.equal(scrub('password: {"a": "b'), "password: (secret)");
  const t0 = Date.now();
  scrub('password: {"a" '.repeat(4000));
  scrub("api key ".repeat(8000));
  assert.ok(Date.now() - t0 < 2000);
});

test("PR 191 (Codex P2, gatekeeper): a secret with quotes inside, encoded as JSON twice, goes whole; two-word field names are secret in objects too", () => {
  const twice = JSON.stringify(JSON.stringify({ password: 'first "inside" sensitive-tail', ok: "fine" }));
  const out = scrub(twice);
  assert.doesNotMatch(out, /first|inside|sensitive-tail/);
  assert.match(out, /fine/); // the field after it stays
  assert.doesNotMatch(scrub(`log ${JSON.stringify(JSON.stringify({ token: 'a "b" c' }))} end`), /a \\|\bb\b|\bc\b/);
  // A field named with two words: the whole value goes, in a field, nested, and in a list of fields.
  const deep = scrubDeep({ "api key": "synthetic-secret-value", n: { "Secret Key": ["x y"], "client secret": { a: 1 } }, "plain words": "keep" }) as Record<string, unknown>;
  assert.equal(deep["api key"], "(secret)");
  assert.deepEqual(deep.n, { "Secret Key": "(secret)", "client secret": "(secret)" });
  assert.equal(deep["plain words"], "keep");
});

test("PR 191 (Codex round 2): an encoded secret that ends in a backslash goes whole, also before another field", () => {
  const enc = (o: Record<string, string>) => JSON.stringify(JSON.stringify(o));
  assert.doesNotMatch(scrub(enc({ password: "sensitive-tail\\" })), /sensitive/);
  const before = scrub(enc({ password: "sensitive-tail\\", note: "fine" }));
  assert.doesNotMatch(before, /sensitive/);
  assert.match(before, /note.*fine/); // the comma and the quote before "note" are still there
  // Backslashes in the middle, and a quote after a real backslash.
  assert.doesNotMatch(scrub(enc({ password: 'a\\b "c\\" tail-x', ok: "fine" })), /tail-x|a\\|\bc\b/);
  assert.match(scrub(enc({ password: 'a\\b "c\\" tail-x', ok: "fine" })), /fine/);
});

test("PR 195 (Codex round 3): an encoded secret that is cut before its closing quote goes to the end of the text", () => {
  const whole = JSON.stringify(JSON.stringify({ password: "sensitive-tail" }));
  // Cut the closing encoded quote and what follows it.
  const cut = whole.slice(0, whole.indexOf("sensitive-tail") + "sensitive-tail".length);
  assert.doesNotMatch(scrub(cut), /sensitive/);
  // The same cut after a trailing backslash.
  assert.doesNotMatch(scrub(cut + "\\"), /sensitive/);
  // Text before the key is kept.
  assert.match(scrub(`log start ${cut}`), /^log start /);
});
