// Goal 34 (Issue #165, FUTURE row 33): a feed that Amazon itself has not changed for over 14 days is old, even when it was fetched today.
// The fetch time keeps its 7 days. Every date is invented; no network, no AWS.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { FEED_QUIET_DAYS, feedReason, feedStaleDays, quietDays } from "./alas.ts";
import { feedLines } from "./feeds.ts";
import { alasFor, alasMetaFile, loadAlas } from "../../../bridge/alas.ts";

const TODAY = new Date("2026-11-12T12:00:00Z");
const DAY = 24 * 3600 * 1000;
const at = (daysAgo: number) => new Date(TODAY.getTime() - daysAgo * DAY).toISOString();

test("quietDays: fine up to 14 days, a minute over is old, an unreadable or future date is old, no date is no second age", () => {
  assert.equal(FEED_QUIET_DAYS, 14);
  assert.equal(quietDays(at(8), TODAY), undefined); // the longest quiet gap of the real feed in half a year
  assert.equal(quietDays(at(14), TODAY), undefined);
  assert.equal(quietDays(new Date(TODAY.getTime() - 14 * DAY - 60_000).toISOString(), TODAY), 14);
  assert.equal(quietDays(at(30), TODAY), 30);
  assert.equal(quietDays("not a date", TODAY), Infinity);
  assert.equal(quietDays("2099-01-01T00:00:00Z", TODAY), Infinity);
  assert.equal(quietDays(undefined, TODAY), undefined); // an older answer without the date: the fetch time alone
  assert.equal(quietDays(null, TODAY), undefined);
});

test("feedStaleDays: fetched today but its newest advisory is 20 days old is old; the fetch time still counts at 7 days", () => {
  assert.equal(feedStaleDays({ fetchedAt: at(0), newestUpdated: at(20) }, TODAY), 20);
  assert.equal(feedStaleDays({ fetchedAt: at(0), newestUpdated: at(8) }, TODAY), undefined);
  assert.equal(feedStaleDays({ fetchedAt: at(10), newestUpdated: at(10) }, TODAY), 10); // the fetch time is the first to fail
  assert.equal(feedStaleDays({ fetchedAt: at(0) }, TODAY), undefined);
});

test("feed lines: a quiet feed is a problem line, a feed that is only a quiet week is not", () => {
  const quiet = feedLines({ alas: { fetchedAt: at(0), newestUpdated: at(20) } }, TODAY).find((l) => l.id === "alas")!;
  assert.equal(quiet.problem, true);
  assert.match(quiet.text, /20 days old.*Not used until then/);
  const week = feedLines({ alas: { fetchedAt: at(0), newestUpdated: at(8) } }, TODAY).find((l) => l.id === "alas")!;
  assert.equal(week.problem, false);
});

test("the wording says which age is old: the fetch time, or only the newest advisory (Issue #181 L5)", () => {
  assert.match(feedLines({ alas: { fetchedAt: at(10), newestUpdated: at(10) } }, TODAY).find((l) => l.id === "alas")!.text, /Amazon feed is 10 days old/);
  const quiet = feedLines({ alas: { fetchedAt: at(0), newestUpdated: at(20) } }, TODAY).find((l) => l.id === "alas")!.text;
  assert.match(quiet, /fetched in time, but its newest advisory is 20 days old/);
  assert.doesNotMatch(quiet, /Amazon feed is 20 days old/);
  assert.match(feedReason({ fetchedAt: at(0) }, TODAY)(20), /newest advisory is 20 days old/);
  assert.match(feedReason({ fetchedAt: at(10) }, TODAY)(10), /^Amazon feed is 10 days old/);
});

test("the cache loads with its newest date, and the answer for the page carries it", () => {
  const now = Math.floor(Date.now() / 1000) * 1000;
  const xml = `<?xml version="1.0"?>\n<updates>\n<update type="security"><id>ALAS2023-2026-101</id><updated date="2026-11-09 09:00:00"/><references><reference type="cve" id="CVE-2026-9101"/></references>` +
    `<pkglist><collection><package name="examplelib" version="2.0.1" release="1.al2023" arch="x86_64"/></collection></pkglist></update>\n</updates>\n`;
  const bytes = gzipSync(xml), dir = mkdtempSync(join(tmpdir(), "df-feedage-")), file = join(dir, "updateinfo.xml.gz");
  writeFileSync(file, bytes);
  writeFileSync(alasMetaFile(file), JSON.stringify({ sha256: createHash("sha256").update(bytes).digest("hex"), newestUpdated: "2026-11-09 09:00:00", fetchedAt: new Date(now - 3600_000).toISOString() }));
  const feed = loadAlas(file, now);
  assert.equal(feed?.newestUpdated, "2026-11-09T09:00:00.000Z");
  assert.equal(alasFor(feed!, ["CVE-2026-9101"]).newestUpdated, "2026-11-09T09:00:00.000Z");
});
