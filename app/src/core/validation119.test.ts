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

test("F6: staleDays — a date in the future is too old to use (no source); a few minutes of clock skew are fine", () => {
  const today = new Date("2026-11-12T12:00:00Z");
  assert.equal(typeof staleDays("2099-01-01T00:00:00Z", today), "number");
  assert.equal(typeof staleDays("2026-11-12T12:06:00Z", today), "number"); // just over the skew
  assert.equal(staleDays("2026-11-12T12:04:00Z", today), undefined); // inside the skew: the clocks differ a little
  assert.equal(staleDays("2026-11-12T12:00:00Z", today), undefined);
  assert.equal(CLOCK_SKEW_MS, 5 * 60 * 1000);
  assert.ok(staleDays("2099-01-01T00:00:00Z", today)! > FEED_OLD_DAYS - 1);
  // The reason does not invent a number of days for a date that is not in the past.
  assert.match(staleReason(staleDays("2099-01-01T00:00:00Z", today)!), /no readable date, or a date in the future/);
  assert.match(staleReason(staleDays("not a date", today)!), /no readable date/);
  assert.match(staleReason(10), /10 days old/);
});

test("F6: a closed finding dated in the future is left out, as one that cannot be read", () => {
  const today = new Date("2026-11-12T12:00:00Z");
  const row = (updatedAt: string) => ({ cve: "CVE-2026-9301", updatedAt, packages: [{ name: "examplelib", fixed: "2.0.1-1.al2023" }] });
  assert.deepEqual(closedFixed([row("2099-01-01T00:00:00Z")], today), {});
  assert.deepEqual(closedFixed([row("2026-11-12T11:00:00Z")], today), { "examplelib|CVE-2026-9301": ["2.0.1-1.al2023"] });
  assert.deepEqual(closedFixed([row("2026-11-01T00:00:00Z")], today), {}); // 11 days: too old, as before
});

test("newestUpdated: the newest readable updated date; text that is not a date is ignored", () => {
  const xml = `<updates><update><updated date="2026-11-01 08:00:00"/></update><update><updated date="2026-11-09 09:00:00"/></update><update><updated date="soon"/></update></updates>`;
  assert.equal(newestUpdated(xml), "2026-11-09T09:00:00.000Z");
  assert.equal(newestUpdated("<updates></updates>"), undefined);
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

test("F3: a cache with its note loads, and its age is the fetch time in the note", () => {
  const { file } = cache();
  const feed = loadAlas(file, NOW);
  assert.deepEqual(feed?.index["examplelib|CVE-2026-9101"], ["2.0.1-1.al2023"]);
  assert.equal(feed?.fetchedAt, iso(NOW - 3600_000));
  assert.equal(staleDays(feed!.fetchedAt, new Date(NOW)), undefined);
});

test("F3(a): an old feed copied (or touched) so that the file date is now is still old: the age is in the note, not the file time", () => {
  const { file } = cache(feedOf(dayBefore(NOW - 30 * DAY)), { fetchedAt: iso(NOW - 30 * DAY), newest: dayBefore(NOW - 30 * DAY) });
  touch(file, NOW); // a copy, a touch or a restore from backup
  const feed = loadAlas(file, NOW);
  assert.equal(feed?.fetchedAt, iso(NOW - 30 * DAY));
  assert.equal(typeof staleDays(feed!.fetchedAt, new Date(NOW)), "number"); // too old: no source
  const lone = cache(FEED, { note: false }); // only the file copied: no note, no source
  touch(lone.file, NOW);
  assert.equal(loadAlas(lone.file, NOW), null);
});

test("F3(b): a file date of 2099 does not make the feed fresh; a note or feed dated 2099 is no source", () => {
  const a = cache(feedOf(dayBefore(NOW - 30 * DAY)), { fetchedAt: iso(NOW - 30 * DAY), newest: dayBefore(NOW - 30 * DAY) });
  touch(a.file, Date.parse("2099-01-01T00:00:00Z"));
  assert.equal(typeof staleDays(loadAlas(a.file, NOW)!.fetchedAt, new Date(NOW)), "number");
  assert.equal(loadAlas(cache(FEED, { fetchedAt: "2099-01-01T00:00:00Z" }).file, NOW), null); // the note says the future
  const future = FEED.replace("2026-11-09 09:00:00", "2099-01-01 00:00:00");
  assert.equal(loadAlas(cache(future, { newest: "2099-01-01 00:00:00", fetchedAt: iso(NOW) }).file, NOW), null); // the feed says the future
});

test("F3(c): plain XML cut after the first fix (no </updates>) is no source, with the old note or with a note made for the cut file", () => {
  const cut = FEED.slice(0, FEED.indexOf("</updates>"));
  const { file } = cache(FEED, { packed: false });
  writeFileSync(file, cut); // the file changed, the note did not
  assert.equal(loadAlas(file, NOW), null);
  assert.equal(loadAlas(cache(cut, { packed: false }).file, NOW), null); // even with a matching checksum: the feed is not whole
  assert.equal(loadAlas(cache(cut).file, NOW), null); // packed, the same
});

test("F3(d): a planted <update> that is the only entry changes the checksum, so it is no source", () => {
  const { file } = cache();
  writeFileSync(file, gzipSync(`<updates>\n${update("ALAS2023-2026-999", "CVE-2026-9101", "sudo", "1.0.0", "2026-11-09 09:00:00")}</updates>\n`));
  assert.equal(loadAlas(file, NOW), null);
});

test("F3: the note must agree with the feed (newest date), the fetch cannot be older than the newest advisory, and a broken note is no note", () => {
  assert.equal(loadAlas(cache(FEED, { newest: "2026-11-10 09:00:00" }).file, NOW), null); // the note names another newest date
  assert.equal(loadAlas(cache(FEED, { fetchedAt: "2026-11-01T00:00:00Z" }).file, NOW), null); // fetched before the newest advisory existed
  const { file } = cache();
  writeFileSync(alasMetaFile(file), "{not json");
  assert.equal(loadAlas(file, NOW), null);
  writeFileSync(alasMetaFile(file), JSON.stringify({ sha256: "abc", newestUpdated: "2026-11-09 09:00:00", fetchedAt: iso(NOW) }));
  assert.equal(loadAlas(file, NOW), null);
});

test("F3: a cache that changed after it was read is read again (and a clock that moves back makes a fetch time of now a future date)", () => {
  const { file } = cache();
  assert.ok(loadAlas(file, NOW));
  assert.equal(loadAlas(file, NOW - 3 * DAY), null); // the note says "an hour ago", the clock says three days ago: not trusted
  writeFileSync(file, gzipSync("<updates></updates>"));
  assert.equal(loadAlas(file, NOW), null);
});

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

test("F3: an unchanged feed is the same feed the second time", () => {
  const { file } = cache();
  holdTime(file);
  holdTime(alasMetaFile(file));
  const first = loadAlas(file, NOW);
  const second = loadAlas(file, NOW);
  assert.deepEqual(second?.index, first?.index);
  assert.equal(second?.fetchedAt, iso(NOW - 3600_000));
});

test("F3: a shorter feed with the old timestamp is not the previous feed", () => {
  const { file } = cache();
  holdTime(file);
  holdTime(alasMetaFile(file));
  assert.equal(loadAlas(file, NOW)?.index["examplelib|CVE-2026-9101"]?.[0], "2.0.1-1.al2023");
  const next = gzipSync("<updates></updates>");
  assert.ok(next.length < statSync(file).size);
  rewriteAt(file, next);
  assert.equal(loadAlas(file, NOW), null);
});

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

test("F3: a shorter note with the old timestamp is not the previous feed", () => {
  const { file } = cache();
  const note = alasMetaFile(file);
  holdTime(file);
  holdTime(note);
  assert.ok(loadAlas(file, NOW));
  const before = statSync(note).size;
  rewriteAt(note, "{}");
  assert.ok(statSync(note).size < before);
  assert.equal(loadAlas(file, NOW), null);
});

test("F3: a same-length note with the old timestamp is not the previous feed", () => {
  const { file } = cache();
  const note = alasMetaFile(file);
  holdTime(file);
  holdTime(note);
  assert.ok(loadAlas(file, NOW));
  const text = readFileSync(note, "utf8");
  const flipped = text.replace(/"sha256":"([0-9a-f])/, (_m, ch: string) => `"sha256":"${ch === "a" ? "b" : "a"}`);
  assert.notEqual(flipped, text);
  assert.equal(Buffer.byteLength(flipped), Buffer.byteLength(text));
  rewriteAt(note, flipped);
  assert.equal(loadAlas(file, NOW), null);
});

test("F3: a new matching feed and note replace the previous feed", () => {
  const { file } = cache();
  const note = alasMetaFile(file);
  holdTime(file);
  holdTime(note);
  assert.ok(loadAlas(file, NOW)?.index["examplelib|CVE-2026-9101"]);
  const xml = FEED.replace("examplelib", "otherlib");
  const bytes = gzipSync(xml);
  rewriteAt(file, bytes);
  rewriteAt(note, JSON.stringify({ sha256: createHash("sha256").update(bytes).digest("hex"), newestUpdated: "2026-11-09 09:00:00", fetchedAt: iso(NOW - 3600_000) }));
  const again = loadAlas(file, NOW);
  assert.equal(again?.index["otherlib|CVE-2026-9101"]?.[0], "2.0.1-1.al2023");
  assert.equal(again?.index["examplelib|CVE-2026-9101"], undefined);
});

test("F3: the refresh script checks repomd.xml, writes the note, and keeps the old cache on any mismatch", () => {
  const sh = readFileSync(new URL("../../../lab/tools/alas-refresh.sh", import.meta.url), "utf8");
  assert.match(sh, /repodata\/repomd\.xml/);
  assert.match(sh, /does not match the checksum in repomd\.xml\. Cache not changed/);
  assert.match(sh, /"sha256":"%s","newestUpdated":"%s","fetchedAt":"%s"/);
  assert.ok(sh.indexOf("does not match the checksum") < sh.indexOf('mv "$TMP" "$FILE"')); // the check comes before the cache is replaced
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

test("F3(e): an OSV cache whose time is in the future, or newer than its file, is no source", async () => {
  assert.equal(await osvFor(["CVE-2026-9201"], { fetcher: offline, dir: osvCache("2099-01-01T00:00:00Z"), now: NOW }), null);
  assert.equal(await osvFor(["CVE-2026-9201"], { fetcher: offline, dir: osvCache(iso(NOW - 3600_000), NOW - 400 * DAY), now: NOW }), null); // the file is older than the time inside it
  const good = await osvFor(["CVE-2026-9201"], { fetcher: offline, dir: osvCache(iso(NOW - 3600_000)), now: NOW });
  assert.equal(good?.fetchedAt, iso(NOW - 3600_000)); // a real cache still answers when offline
});

test("F3(e): with a network the planted cache is read again from OSV.dev and replaced", async () => {
  const dir = osvCache("2099-01-01T00:00:00Z");
  const answer = (body: unknown) => ({ ok: true, text: async () => JSON.stringify(body) }) as unknown as Response;
  const fetcher = (async (url: string) => (String(url).endsWith("/CVE-2026-9201") ? answer({ id: "CVE-2026-9201", aliases: [GHSA] }) : answer(record))) as unknown as typeof fetch;
  const feed = await osvFor(["CVE-2026-9201"], { fetcher, dir, now: NOW });
  assert.equal(feed?.fetchedAt, iso(NOW));
  assert.equal(JSON.parse(readFileSync(join(dir, "CVE-2026-9201.json"), "utf8")).fetchedAt, iso(NOW));
});

test("F3(e): the Audit tab's OSV cache time ignores a file dated in the future", async () => {
  const dir = osvCache(iso(NOW), Date.parse("2099-01-01T00:00:00Z"));
  assert.equal((await osvStatus({ fetcher: offline, dir, now: NOW })).cachedAt, null);
  const ok = osvCache(iso(NOW - 3600_000), NOW - 3600_000);
  assert.equal((await osvStatus({ fetcher: offline, dir: ok, now: NOW })).cachedAt, iso(NOW - 3600_000));
});

// ---- F4: a GHSA notice retyped as a table ----

test("F6: an OSV feed dated in the future is no source on the pilot page, and the row says why", () => {
  const items = parseAdvisory("CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,x\n", "n.csv").items;
  const future: OsvFeed = { fetchedAt: "2099-01-01T00:00:00Z", index: osvIndexOf({ "CVE-2026-1111": [{ id: GHSA, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] }] }) };
  const match = pilotMatch(items, matchFindings(items, []), inv, undefined, TODAY, future);
  assert.deepEqual(answersFor([{ file: "n.csv", items }], match)[0].rows.map((r) => r.outcome), ["person"]);
  assert.match(match.register![0].reason, /OSV\.dev data has no readable date, or a date in the future/);
});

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

test("F4: a notice that names no GHSA id is still confirmed by the GHSA record, and a GHSA notice by another source", () => {
  assert.deepEqual(outcome("CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,prototype pollution\n"), ["safe"]);
  const other = only(osvIndexOf({ "CVE-2026-1111": [
    { id: GHSA, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] },
    { id: "PYSEC-2026-123", aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.20" }] }] }] },
  ] }));
  assert.deepEqual(outcome(`CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,${GHSA}\n`, "notice.csv", other), ["safe"]);
});

test("F4: when the same row comes in two files, the copy that names a GHSA id keeps the id", () => {
  const plain = parseAdvisory("CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,x\n", "a.csv");
  const named = parseAdvisory(`CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,${GHSA}\n`, "b.csv");
  assert.deepEqual(mergeAdvisories([plain, named]).items[0].ghsa, [GHSA]);
  assert.deepEqual(mergeAdvisories([named, plain]).items[0].ghsa, [GHSA]);
  assert.equal(mergeAdvisories([plain, plain]).items[0].ghsa, undefined);
});

// FUTURE row 34: the same rule for every record id family, not only GHSA.
const PYSEC = "PYSEC-2026-123";
const rec = (id: string, fixed: string) => ({ id, aliases: ["CVE-2026-1111"], affected: [{ package: { ecosystem: "npm", name: "examplejs" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed }] }] }] });
const pysecOnly = only(osvIndexOf({ "CVE-2026-1111": [rec(PYSEC, "4.17.21")] }));
const csv = (title: string) => `CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,${title}\n`;

test("row 34: namedIdsIn finds PYSEC, RUSTSEC, GO and OSV ids in any text, in capitals, and ignores near misses", () => {
  assert.deepEqual(namedIdsIn(`pysec-2026-123, ${PYSEC}, RUSTSEC-2026-0001 go-2026-4321 OSV-2026-77`), [PYSEC, "RUSTSEC-2026-0001", "GO-2026-4321", "OSV-2026-77"]);
  assert.deepEqual(namedIdsIn("PYSEC-26-1, RUSTSEC-2026-1, GO-2026-1, XPYSEC-2026-1, no id"), []);
});

test("row 34: a notice that names a PYSEC id cannot be confirmed by that PYSEC record (title, id column or JSON)", () => {
  assert.deepEqual(outcome(csv(`${PYSEC} pollution`), "notice.csv", pysecOnly), ["person"]);
  assert.deepEqual(outcome(`CVE,Package,Fixed version,Severity,ID\nCVE-2026-1111,examplejs,0.0.1,High,${PYSEC.toLowerCase()}\n`, "notice.csv", pysecOnly), ["person"]);
  assert.deepEqual(outcome(JSON.stringify({ items: [{ cve: "CVE-2026-1111", package: "examplejs", fixed_version: "0.0.1", title: `https://osv.dev/vulnerability/${PYSEC}` }] }), "notice.json", pysecOnly), ["person"]);
});

test("row 34: a different record confirms a notice that names a PYSEC id; a notice that names none is still confirmed by it", () => {
  const both = only(osvIndexOf({ "CVE-2026-1111": [rec(PYSEC, "4.17.21"), rec("PYSEC-2026-124", "4.17.20")] }));
  assert.deepEqual(outcome(csv(PYSEC), "notice.csv", both), ["safe"]);
  assert.deepEqual(outcome(csv("prototype pollution"), "notice.csv", pysecOnly), ["safe"]);
  assert.deepEqual(outcome(csv(`${PYSEC} and ${GHSA}`), "notice.csv", only(osvIndexOf({ "CVE-2026-1111": [rec(PYSEC, "4.17.21"), rec(GHSA, "4.17.21")] }))), ["person"]); // every record it names is the notice
});

test("row 34: a PYSEC id named for another CVE does not block this CVE's record, and a repeat in two files keeps the id", () => {
  const items = parseAdvisory(`CVE,Package,Fixed version,Severity,Title\nCVE-2026-1111,examplejs,0.0.1,High,x\nCVE-2026-2222,otherjs,0.0.1,High,${PYSEC}\n`, "n.csv").items;
  const match = pilotMatch(items, matchFindings(items, []), inv, undefined, TODAY, pysecOnly);
  assert.equal(answersFor([{ file: "n.csv", items }], match)[0].rows.length, 2);
  const plain = parseAdvisory(csv("x"), "a.csv"), named = parseAdvisory(csv(PYSEC), "b.csv");
  assert.deepEqual(mergeAdvisories([plain, named]).items[0].named, [PYSEC]);
  assert.deepEqual(mergeAdvisories([named, plain]).items[0].named, [PYSEC]);
  assert.equal(mergeAdvisories([plain, plain]).items[0].named, undefined);
});
