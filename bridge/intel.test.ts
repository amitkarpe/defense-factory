// Goal G, milestone 1 (#545): the intel cache of the bridge, against a fake fetch and a temporary folder. No network.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { EPSS_STALE_OK_MS, KEV_FRESH_MS, KEV_STALE_OK_MS, kevLookup, readIntel } from "./intel.ts";

const KEV = { catalogVersion: "2026.11.19", dateReleased: "2026-11-19T15:30:00.000Z", vulnerabilities: [{ cveID: "CVE-2024-3094", dateAdded: "2024-03-29" }] };
const epssBody = (cves: string[]) => ({ status: "OK", data: cves.filter((c) => c === "CVE-2024-3094" || c === "CVE-2023-0001").map((cve) => ({ cve, epss: cve === "CVE-2024-3094" ? "0.86" : "0.00043", percentile: "0.5", date: "2026-11-21" })) });

function fake(opts: { kevDown?: boolean; epssDown?: boolean } = {}) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(String(url));
    const u = String(url);
    if (u.includes("cisa.gov")) return opts.kevDown ? new Response("x", { status: 503 }) : new Response(JSON.stringify(KEV));
    if (opts.epssDown) return new Response("x", { status: 500 });
    return new Response(JSON.stringify(epssBody(new URL(u).searchParams.get("cve")!.split(","))));
  }) as unknown as typeof fetch;
  return { f, calls };
}
const dir = () => mkdtempSync(join(tmpdir(), "df-intel-"));
const T0 = Date.parse("2026-11-22T00:00:00Z");

test("a first read asks both feeds, shows listed / not listed / no score, and writes the cache", async () => {
  const d = dir(), { f, calls } = fake();
  const a = await readIntel(["CVE-2024-3094", "CVE-2023-0001", "CVE-2022-0002", "junk"], { fetch: f, now: () => T0, dir: d });
  assert.equal(calls.length, 2);
  assert.deepEqual(a.intel.map((i) => [i.cve, i.kev.state, i.epss.state]), [["CVE-2024-3094", "listed", "scored"], ["CVE-2023-0001", "not-listed", "scored"], ["CVE-2022-0002", "not-listed", "no-score"]]);
  assert.equal(a.sources.kev.ok && a.sources.epss.ok, true);
  assert.ok(JSON.parse(readFileSync(join(d, "kev.json"), "utf8")).added.length === 1);
});

test("a second read inside the fresh time asks no feed at all", async () => {
  const d = dir(); await readIntel(["CVE-2024-3094", "CVE-2022-0002"], { fetch: fake().f, now: () => T0, dir: d });
  const { f, calls } = fake();
  const a = await readIntel(["CVE-2024-3094", "CVE-2022-0002"], { fetch: f, now: () => T0 + 60_000, dir: d });
  assert.equal(calls.length, 0);
  assert.deepEqual(a.intel.map((i) => i.epss.state), ["scored", "no-score"]);
  // After 6 hours KEV is asked again, EPSS (24 hours) still is not.
  const b = fake(); await readIntel(["CVE-2024-3094"], { fetch: b.f, now: () => T0 + KEV_FRESH_MS + 1, dir: d });
  assert.equal(b.calls.length, 1); assert.match(b.calls[0], /cisa\.gov/);
});

test("the KEV catalog version and release day are kept and reported (Pro review on #545)", async () => {
  const d = dir();
  const a = await readIntel(["CVE-2024-3094"], { fetch: fake().f, now: () => T0, dir: d });
  assert.equal(a.sources.kev.revision, "2026.11.19, released 2026-11-19");
  const b = await readIntel(["CVE-2024-3094"], { fetch: fake({ kevDown: true }).f, now: () => T0 + 3600_000, dir: d });
  assert.equal(b.sources.kev.revision, "2026.11.19, released 2026-11-19");
});

test("feeds down and no cache: both sources are not read, never 'not listed' or 0", async () => {
  const a = await readIntel(["CVE-2024-3094"], { fetch: fake({ kevDown: true, epssDown: true }).f, now: () => T0, dir: dir() });
  assert.deepEqual(a.intel[0], { cve: "CVE-2024-3094", kev: { state: "not-read" }, epss: { state: "not-read" } });
  assert.equal(a.sources.kev.ok, false); assert.equal(a.sources.epss.ok, false);
});

test("feeds down with an old cache: used while not too old, then not read", async () => {
  const d = dir(); await readIntel(["CVE-2024-3094", "CVE-2023-0001"], { fetch: fake().f, now: () => T0, dir: d });
  const down = fake({ kevDown: true, epssDown: true }).f;
  const mid = await readIntel(["CVE-2024-3094", "CVE-2023-0001"], { fetch: down, now: () => T0 + 25 * 3600_000, dir: d });
  assert.equal(mid.intel[0].kev.state, "not-read");       // KEV is older than 24 hours
  assert.equal(mid.intel[0].epss.state, "scored");         // EPSS is under 72 hours
  assert.equal(mid.sources.epss.fromCache, true);
  assert.equal(mid.intel[1].epss.state, "not-read");       // an old score under 1% is not a fact any more: old evidence may only raise concern
  const earlyLow = await readIntel(["CVE-2023-0001"], { fetch: down, now: () => T0 + KEV_FRESH_MS + 1, dir: d });
  assert.equal(earlyLow.intel[0].kev.state, "not-read");   // an old "not listed" is not a fact any more
  assert.equal(earlyLow.intel[0].epss.state, "scored");    // still inside the 24 hours of EPSS
  const early = await readIntel(["CVE-2024-3094"], { fetch: down, now: () => T0 + KEV_FRESH_MS + 1, dir: d });
  assert.equal(early.intel[0].kev.state, "listed"); assert.equal(early.sources.kev.fromCache, true);
  assert.ok(KEV_STALE_OK_MS > KEV_FRESH_MS);
  const late = await readIntel(["CVE-2024-3094"], { fetch: down, now: () => T0 + EPSS_STALE_OK_MS + 1, dir: d });
  assert.equal(late.intel[0].epss.state, "not-read");
});

test("a damaged cache file is no cache; a cache from the future is no cache; more than 3000 CVEs: the rest are not read", async () => {
  const d = dir(); writeFileSync(join(d, "kev.json"), "{not json"); writeFileSync(join(d, "epss.json"), "[]");
  const a = await readIntel(["CVE-2024-3094"], { fetch: fake().f, now: () => T0, dir: d });
  assert.equal(a.intel[0].kev.state, "listed");
  writeFileSync(join(d, "kev.json"), JSON.stringify({ at: T0 + 3600_000, added: [["CVE-2024-3094", "2024-03-29"]] }));
  const b = fake(); await readIntel(["CVE-2024-3094"], { fetch: b.f, now: () => T0, dir: d });
  assert.ok(b.calls.some((c) => c.includes("cisa.gov")));
  const many = Array.from({ length: 3005 }, (_, i) => `CVE-2024-${String(10000 + i)}`);
  const c = await readIntel(many, { fetch: fake().f, now: () => T0, dir: dir() });
  assert.equal(c.tooMany.length, 5); assert.equal(c.intel.length, 3005);
  assert.equal(c.intel[3004].epss.state, "not-read");
  assert.equal(c.sources.epss.ok, false); // the page says "partly not read"
});

test("an empty list reads no feed at all (Codex P2 on PR 546)", async () => {
  let calls = 0;
  const a = await readIntel([], { fetch: (async () => { calls++; throw new Error("no"); }) as unknown as typeof fetch, dir: mkdtempSync(join(tmpdir(), "intel-")) });
  assert.equal(calls, 0);
  assert.deepEqual(a.intel, []);
  assert.deepEqual(a.tooMany, []);
});

test("kevLookup: the critical path sees what the page shows; unread or missing is unknown, never clear (Codex P2 on PR 546)", () => {
  const intel = [
    { cve: "CVE-2024-3094", kev: { state: "listed", since: "2024-03-29" }, epss: { state: "not-read" } },
    { cve: "CVE-2023-0001", kev: { state: "not-listed" }, epss: { state: "not-read" } },
    { cve: "CVE-2023-0002", kev: { state: "not-read" }, epss: { state: "not-read" } },
  ] as const;
  const r = kevLookup(["CVE-2024-3094", "CVE-2023-0001", "CVE-2023-0002", "CVE-2023-0003"], [...intel]);
  assert.deepEqual([...r.exploited], [["CVE-2024-3094", "2024-03-29"]]);
  assert.deepEqual(r.unknown, ["CVE-2023-0002", "CVE-2023-0003"]);
});

test("a dead EPSS feed is asked once, not once per batch (Codex P1 on PR 549)", async () => {
  const many = Array.from({ length: 300 }, (_, i) => `CVE-2024-${String(10000 + i)}`);
  const f = fake({ epssDown: true });
  const a = await readIntel(many, { fetch: f.f, now: () => T0, dir: dir() });
  assert.equal(f.calls.filter((c) => c.includes("first.org")).length, 1);
  assert.ok(a.intel.every((i) => i.epss.state === "not-read"));
});
