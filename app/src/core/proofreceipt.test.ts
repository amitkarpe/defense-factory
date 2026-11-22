// Goal L, milestone 1 (#569). One table over the fixtures of docs/contracts/pf-receipt/fixtures/.
// Required by Issue #569 (acceptance criteria "Contract and fixtures" and "Binding": Pro's nine cases plus the refusals). It guards the safety rules
// "the parser refuses what it cannot read", "never an all-clear for what cannot be read" (missing KEV or EPSS stays unknown) and
// "nothing that is not ours is touched" (a proof about another server, account, version or digest never binds to this asset).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { bindReceipt, parseReceipt, parseReceiptText, receiptLine, type Asset } from "./proofreceipt.ts";

const dir = new URL("../../../docs/contracts/pf-receipt/fixtures/", import.meta.url);
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));

test("the fixture set has Pro's nine cases and the refusals", () => assert.ok(fixtures.length >= 20));
for (const f of fixtures) {
  test(`fixture ${f.name}`, () => {
    const p = parseReceipt(f.receipt);
    if (f.expect.parse === "refused") {
      assert.equal(p.ok, false);
      if (!p.ok) assert.match(p.message, /^Receipt not read: /);
      return;
    }
    assert.equal(p.ok, true);
    if (!p.ok) return;
    const b = bindReceipt(p.receipt, f.asset as Asset);
    assert.equal(b.binding, f.expect.binding);
    assert.equal(b.historical, f.expect.historical);
    if (b.binding === "this-asset") assert.match(receiptLine(p.receipt, b), /^PF proof observed 2026-11-20/);
  });
}
test("a missing KEV or EPSS stays missing: it is not turned into 'not listed' or 0", () => {
  const f = fixtures.find((x) => x.name === "02-missing-kev");
  const p = parseReceipt(f.receipt);
  assert.ok(p.ok && p.receipt.kev === undefined);
  const g = parseReceipt(fixtures.find((x) => x.name === "01-missing-epss").receipt);
  assert.ok(g.ok && g.receipt.epss === null);
});
test("cut text is refused, never read as a receipt", () => {
  const whole = JSON.stringify(fixtures[0].receipt);
  assert.equal(parseReceiptText(whole).ok, true);
  assert.equal(parseReceiptText(whole.slice(0, -5)).ok, false);
  assert.equal(parseReceiptText("x".repeat(70_000)).ok, false);
});
test("proofreceipt.ts imports no node: module (the page bundles it)", () => {
  assert.doesNotMatch(readFileSync(new URL("./proofreceipt.ts", import.meta.url), "utf8"), /from ["']node:/);
});
test("a time without a zone, or an hour or day that does not exist, is refused; a plain day is read", () => {
  const base = fixtures[0].receipt;
  for (const bad of ["2026-02-30T04:00:00Z", "2026-13-01T04:00:00Z", "2026-11-20T25:00:00Z", "2026-11-20T04:00:00", "2026-11-20T04:00:00+25:00", "2026-11-20"])
    assert.equal(parseReceipt({ ...base, observedAt: bad }).ok, false, bad);
  assert.equal(parseReceipt({ ...base, observedAt: "2028-02-29T04:00:00.5+08:00" }).ok, true);
  assert.equal(parseReceipt({ ...base, epssDay: "2026-11-19" }).ok, true);
  for (const bad of ["yesterday", "2026-02-30", "2026-11-19T04:00:00Z"]) assert.equal(parseReceipt({ ...base, epssDay: bad }).ok, false, bad);
  assert.equal(parseReceipt({ ...base, remediation: { state: "fixed", at: "2026-11-20" } }).ok, false);
});
