// Safety rule (docs/TESTING.md): Feed trust: a GHSA notice cannot confirm itself; a future-dated closed finding and a same-length old feed are no source.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// Validation cycle 7 (Issue #119): the caches are trusted by what they prove, never by the time the file was touched, and a date in the future is no date.
// F3: the ALAS cache needs its note (checksum from repomd.xml, newest advisory date, fetch time); the OSV cache time cannot be ahead of the clock or the file.
// F6: a date in the future counts as unreadable (no source), for the feeds and for a closed finding.
// F4: a notice that names a GitHub advisory id anywhere is a GitHub-advisory notice, in any file format.
// Every name and number is invented; no network, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CLOCK_SKEW_MS, FEED_OLD_DAYS, newestUpdated, staleDays, staleReason } from "./alas.ts";
import { closedFixed } from "./inspector.ts";
import { ghsaIdsIn, mergeAdvisories, namedIdsIn, parseAdvisory } from "./advisory.ts";
import { matchFindings } from "./lab.ts";
import { osvIndexOf, type OsvFeed } from "./osv.ts";
import { answersFor } from "./notice.ts";
import { pilotMatch } from "./pilot.ts";
import type { Inventory } from "./inventory.ts";
import { alasMetaFile, loadAlas } from "../../../bridge/alas.ts";
import { osvFor, osvStatus } from "../../../bridge/osv.ts";

const NOW = Math.floor(Date.now() / 1000) * 1000; // whole seconds: the note is written in whole seconds
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 24 * 3600 * 1000;

// ---- F6: a date in the future is unreadable ----

test("F6: a closed finding dated in the future is left out, as one that cannot be read", () => {
  const today = new Date("2026-11-12T12:00:00Z");
  const row = (updatedAt: string) => ({ cve: "CVE-2026-9301", updatedAt, packages: [{ name: "examplelib", fixed: "2.0.1-1.al2023" }] });
  assert.deepEqual(closedFixed([row("2099-01-01T00:00:00Z")], today), {});
  assert.deepEqual(closedFixed([row("2026-11-12T11:00:00Z")], today), { "examplelib|CVE-2026-9301": ["2.0.1-1.al2023"] });
  assert.deepEqual(closedFixed([row("2026-11-01T00:00:00Z")], today), {}); // 11 days: too old, as before
});

// ---- F3: the ALAS cache ----

const update = (id: string, cve: string, name: string, version: string, date: string) =>
  `<update type="security"><id>${id}</id><updated date="${date}"/><references><reference type="cve" id="${cve}"/></references>` +
  `<pkglist><collection><package name="${name}" version="${version}" release="1.al2023" arch="x86_64"/></collection></pkglist></update>\n`;
const feedOf = (date: string) => `<?xml version="1.0"?>\n<updates>\n${update("ALAS2023-2026-101", "CVE-2026-9101", "examplelib", "2.0.1", date)}</updates>\n`;
const FEED = feedOf("2026-11-09 09:00:00");
/** The date as the feed writes it, a day before the given time: a feed cannot be fetched before its newest advisory exists. */
const dayBefore = (ms: number) => iso(ms - DAY).slice(0, 19).replace("T", " ");

/** A cache folder with the feed and the note that `alas-refresh.sh` would write. */
function cache(xml = FEED, opts: { fetchedAt?: string; newest?: string; packed?: boolean; note?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "df-alas-"));
  const file = join(dir, "updateinfo.xml.gz");
  const bytes = opts.packed === false ? Buffer.from(xml) : gzipSync(xml);
  writeFileSync(file, bytes);
  if (opts.note !== false) writeFileSync(alasMetaFile(file), JSON.stringify({ sha256: createHash("sha256").update(bytes).digest("hex"), newestUpdated: opts.newest ?? "2026-11-09 09:00:00", fetchedAt: opts.fetchedAt ?? iso(NOW - 3600_000) }));
  return { dir, file };
}
const touch = (file: string, ms: number) => utimesSync(file, ms / 1000, ms / 1000);

// A fixed timestamp, put back after the rewrite. The proof is the bytes, not a clock that moved.
const STAMP = new Date("2020-01-01T00:00:00Z");
function holdTime(path: string): void {
  utimesSync(path, STAMP, STAMP);
}
function rewriteAt(path: string, data: Buffer | string): void {
  writeFileSync(path, data);
  holdTime(path);
  assert.equal(statSync(path).mtimeMs, STAMP.getTime());
}

test("F3: a same-length feed with the old timestamp is not the previous feed", () => {
  const { file } = cache();
  holdTime(file);
  holdTime(alasMetaFile(file));
  assert.ok(loadAlas(file, NOW));
  const flipped = Buffer.from(readFileSync(file));
  flipped[flipped.length - 1] ^= 0xff;
  assert.equal(flipped.length, statSync(file).size);
  rewriteAt(file, flipped);
  assert.equal(loadAlas(file, NOW), null);
});

// #414: the four mutations (feed and note, each as long as before and shorter), the time held; and the two controls.
function warm(): { file: string; meta: string; feed: NonNullable<ReturnType<typeof loadAlas>> } {
  const { file } = cache();
  const meta = alasMetaFile(file);
  holdTime(file);
  holdTime(meta);
  const feed = loadAlas(file, NOW);
  assert.ok(feed, "the first load reads the pair");
  return { file, meta, feed };
}

test("#414: a feed cut shorter, with the old timestamp, is not the previous feed", () => {
  const { file } = warm();
  rewriteAt(file, readFileSync(file).subarray(0, 40));
  assert.equal(loadAlas(file, NOW), null);
});

test("#414: a note as long as before but with another newest date is not the previous note", () => {
  const { file, meta } = warm();
  const note = JSON.parse(readFileSync(meta, "utf8"));
  const before = readFileSync(meta, "utf8").length;
  note.newestUpdated = "2026-11-08 09:00:00"; // same length, another day
  const text = JSON.stringify(note);
  assert.equal(text.length, before);
  rewriteAt(meta, text);
  assert.equal(loadAlas(file, NOW), null);
});

test("#414: a note cut shorter, with the old timestamp, is not the previous note", () => {
  const { file, meta } = warm();
  rewriteAt(meta, readFileSync(meta, "utf8").slice(0, 60));
  assert.equal(loadAlas(file, NOW), null);
});

test("#414: an unchanged pair is read once and its parse is reused", () => {
  const { file, feed } = warm();
  assert.equal(loadAlas(file, NOW), feed);
});

test("#414: a new valid pair at the same path is checked and replaces the old parse", () => {
  const { file, meta, feed } = warm();
  const next = feedOf("2026-11-10 09:00:00");
  const bytes = gzipSync(next);
  rewriteAt(file, bytes);
  rewriteAt(meta, JSON.stringify({ sha256: createHash("sha256").update(bytes).digest("hex"), newestUpdated: "2026-11-10 09:00:00", fetchedAt: iso(NOW - 1800_000) }));
  const again = loadAlas(file, NOW);
  assert.ok(again);
  assert.notEqual(again, feed);
  assert.equal(again.newestUpdated, "2026-11-10T09:00:00.000Z");
});

// ---- F3(e): the OSV cache ----

const GHSA = "GHSA-cfgh-2345-jmpq";
const record = { id: GHSA, aliases: ["CVE-2026-9201"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] };
const offline = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
function osvCache(fetchedAt: string, mtime?: number) {
  const dir = mkdtempSync(join(tmpdir(), "df-osv-"));
  const file = join(dir, "CVE-2026-9201.json");
  writeFileSync(file, JSON.stringify({ fetchedAt, records: [record] }));
  if (mtime) touch(file, mtime);
  return dir;
}

// ---- F4: a GHSA notice retyped as a table ----

test("F4: ghsaIdsIn finds GitHub advisory ids in any text, in one form", () => {
  assert.deepEqual(ghsaIdsIn(`see https://github.com/advisories/${GHSA} and ghsa-cfgh-2345-jmpq, GHSA-aaaa-1111-bbbb`), [GHSA]);
  assert.deepEqual(ghsaIdsIn("no id here, GHSA-short, GHSA-cfgh-2345"), []);
});

const inv: Pick<Inventory, "servers" | "register"> = { servers: [{ name: "pilot-1", os: "Ubuntu 22.04", packages: [{ name: "examplejs", version: "4.17.21", via: "npm" }] }], register: null };
const TODAY = new Date("2026-11-12T12:00:00Z");
const only = (index: OsvFeed["index"]): OsvFeed => ({ fetchedAt: "2026-11-12T01:00:00Z", index });
const ghsaOnly = only(osvIndexOf({ "CVE-2026-1111": [{ id: GHSA, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] }] }));
function outcome(text: string, name = "notice.csv", osv: OsvFeed = ghsaOnly) {
  const items = parseAdvisory(text, name).items;
  const match = pilotMatch(items, matchFindings(items, []), inv, undefined, TODAY, osv);
  return answersFor([{ file: name, items }], match)[0].rows.map((r) => r.outcome);
}

test("F4: a GHSA notice retyped as CSV (no ecosystem column) cannot confirm itself through the same GHSA record", () => {
  assert.deepEqual(outcome(`CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,${GHSA} prototype pollution\n`), ["person"]);
  assert.deepEqual(outcome(`CVE,Package,Fixed version,Severity,GHSA\nCVE-2026-1111,examplejs,0.0.1,High,${GHSA}\n`), ["person"]); // an id column
  assert.deepEqual(outcome(JSON.stringify({ items: [{ cve: "CVE-2026-1111", package: "examplejs", fixed_version: "0.0.1", title: `https://github.com/advisories/${GHSA}` }] }), "notice.json"), ["person"]); // JSON, no ecosystem
});

// FUTURE row 34: the same rule for every record id family, not only GHSA.
const PYSEC = "PYSEC-2026-123";
const rec = (id: string, fixed: string) => ({ id, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed }] }] }] });
const pysecOnly = only(osvIndexOf({ "CVE-2026-1111": [rec(PYSEC, "4.17.21")] }));
const csv = (title: string) => `CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,${title}\n`;

