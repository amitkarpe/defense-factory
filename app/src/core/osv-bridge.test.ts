// The OSV.dev reader of the bridge (bridge/osv.ts): read-only GETs, a cache of a day, the stale cache as a fallback. A fake fetch; no network.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { osvFor } from "../../../bridge/osv.ts";

const GHSA = "GHSA-cfgh-2345-jmpq";
const record = { id: GHSA, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] };
const answer = (body: unknown | null) => ({ ok: body !== null, text: async () => JSON.stringify(body) }) as unknown as Response;
function fake(calls: string[], down = false): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    calls.push(String(url));
    assert.equal(init?.method ?? "GET", "GET"); // read-only
    assert.equal(JSON.stringify(init?.headers ?? {}).toLowerCase().includes("authorization"), false); // no token
    if (down) throw new Error("offline");
    if (String(url).endsWith("/CVE-2026-1111")) return answer({ id: "CVE-2026-1111", aliases: [GHSA, "EVIL-1"] });
    if (String(url).endsWith(`/${GHSA}`)) return answer(record);
    return answer(null);
  }) as typeof fetch;
}

test("osvFor reads the alias records, only valid ids, caches them, and a cache of a day is not fetched again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "df-osv-")), calls: string[] = [];
  const now = Date.now(); // the cache time must not be newer than the file that holds it, so the clock here is the real one
  const feed = await osvFor(["CVE-2026-1111", "bad", "cve-2026-1111"], { fetcher: fake(calls), dir, now });
  assert.deepEqual(feed?.index["npm|examplejs|CVE-2026-1111"], [{ fixed: "4.17.21", id: GHSA }]);
  assert.equal(feed?.fetchedAt, new Date(now).toISOString());
  assert.deepEqual(calls.map((c) => c.split("/").pop()), ["CVE-2026-1111", GHSA]); // EVIL-1 is not an id we use: never asked
  assert.equal(JSON.parse(readFileSync(join(dir, "CVE-2026-1111.json"), "utf8")).records.length, 1);
  const again: string[] = [];
  await osvFor(["CVE-2026-1111"], { fetcher: fake(again), dir, now: now + 3600_000 });
  assert.deepEqual(again, []);
});

test("osvFor with no network: an older cache still answers (with its own date, so the page can call it old); no cache is no source", async () => {
  const dir = mkdtempSync(join(tmpdir(), "df-osv-"));
  writeFileSync(join(dir, "CVE-2026-1111.json"), JSON.stringify({ fetchedAt: "2026-11-01T00:00:00.000Z", records: [record] }));
  const feed = await osvFor(["CVE-2026-1111"], { fetcher: fake([], true), dir, now: Date.parse("2026-11-12T00:00:00Z") });
  assert.equal(feed?.fetchedAt, "2026-11-01T00:00:00.000Z");
  assert.equal(feed?.index["npm|examplejs|CVE-2026-1111"]?.length, 1);
  assert.equal(await osvFor(["CVE-2026-1111"], { fetcher: fake([], true), dir: mkdtempSync(join(tmpdir(), "df-osv-")) }), null);
});
