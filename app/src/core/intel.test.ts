// Goal G, milestone 1 (#545): the exploit intel of a CVE number. Pure; the feeds are fixtures. A source that was not read is never "not listed" or 0.
import assert from "node:assert/strict";
import test from "node:test";
import { cleanCves, cvesOf, dayText, epssPercent, epssText, epssUrl, intelFor, intelLine, kevText, parseEpss, parseKev, readIntelList, intelOfCves, intelSummary, intelAgeLine, EPSS_BATCH } from "./intel.ts";

const EPSS = { status: "OK", "status-code": 200, total: 2, data: [
  { cve: "CVE-2024-3094", epss: "0.86", percentile: "0.9941", date: "2026-11-21" },
  { cve: "CVE-2023-0001", epss: "0.00043", percentile: "0.0991", date: "2026-11-21" },
] };
const KEV = { vulnerabilities: [{ cveID: "CVE-2024-3094", dateAdded: "2024-03-29" }, { cveID: "CVE-2021-44228", dateAdded: "2021-12-10" }] };

test("cleanCves keeps valid, different CVE numbers in capitals", () => {
  assert.deepEqual(cleanCves(["cve-2024-1111", "CVE-2024-1111", " CVE-2023-22 ", "CVE-2023-2222", "not a cve", 5, null]), ["CVE-2024-1111", "CVE-2023-2222"]);
  assert.deepEqual(cvesOf("CVE-2024-3094, cve-2021-44228 and CVE-1-2"), ["CVE-2024-3094", "CVE-2021-44228"]);
  assert.equal(epssUrl(["CVE-2024-3094", "CVE-2021-44228"]), "https://api.first.org/data/v1/epss?cve=CVE-2024-3094,CVE-2021-44228");
  assert.ok(EPSS_BATCH <= 100);
});

test("parseEpss reads the answer of FIRST; a malformed answer throws (not read), never 0", () => {
  const m = parseEpss(EPSS);
  assert.deepEqual(m.get("CVE-2024-3094"), { score: 0.86, percentile: 0.9941, date: "2026-11-21" });
  assert.equal(m.get("CVE-2023-0001")?.score, 0.00043);
  for (const bad of [null, {}, { status: "ERROR", data: [] }, { status: "OK" }, { status: "OK", data: [{ cve: "x", epss: "1", percentile: "1", date: "2026-11-21" }] },
    { status: "OK", data: [{ cve: "CVE-2024-1111", epss: "1.5", percentile: "0.5", date: "2026-11-21" }] },
    { status: "OK", data: [{ cve: "CVE-2024-1111", epss: "0.5", percentile: "0.5", date: "yesterday" }] },
    { status: "OK", data: [{ cve: "CVE-2024-1111", epss: "abc", percentile: "0.5", date: "2026-11-21" }] }]) {
    assert.throws(() => parseEpss(bad), /EPSS/);
  }
  assert.equal(parseEpss({ status: "OK", data: [] }).size, 0); // FIRST knows none of them: every asked CVE is "no score"
});

test("parseKev reads the CISA list and throws on an empty or malformed one", () => {
  assert.equal(parseKev(KEV).get("CVE-2021-44228"), "2021-12-10");
  assert.throws(() => parseKev({ vulnerabilities: [] }), /CISA/);
  assert.throws(() => parseKev({}), /CISA/);
});

test("intelFor: listed, not listed, scored, no score, and each source not read", () => {
  const kev = parseKev(KEV), epss = parseEpss(EPSS);
  const asked = new Set(["CVE-2024-3094", "CVE-2023-0001", "CVE-2024-9999"]);
  const [a, b, c] = intelFor(["CVE-2024-3094", "CVE-2023-0001", "CVE-2024-9999"], kev, epss, asked);
  assert.deepEqual(a.kev, { state: "listed", since: "2024-03-29" });
  assert.equal(a.epss.state, "scored");
  assert.deepEqual(b.kev, { state: "not-listed" });
  assert.deepEqual(c.epss, { state: "no-score" }); // asked, FIRST has none
  // KEV not read: never "not listed".
  assert.deepEqual(intelFor(["CVE-2023-0001"], null, epss, asked)[0].kev, { state: "not-read" });
  // EPSS not read, or never asked for this CVE: never "no score" and never 0.
  assert.deepEqual(intelFor(["CVE-2023-0001"], kev, null, null)[0].epss, { state: "not-read" });
  assert.deepEqual(intelFor(["CVE-2023-0001"], kev, epss, new Set())[0].epss, { state: "not-read" });
});

test("the words: day, percent, and the three states of each source", () => {
  assert.equal(dayText("2024-03-29"), "29 Mar 2024");
  assert.equal(epssPercent(0.86), "86%");
  assert.equal(epssPercent(0.00043), "<0.1%");
  assert.equal(epssPercent(0.0123), "1.2%");
  assert.equal(epssPercent(0), "0%");
  assert.equal(kevText({ state: "listed", since: "2024-03-29" }), "On the CISA list since 29 Mar 2024");
  assert.equal(kevText({ state: "not-listed" }), "Not on the CISA list");
  assert.equal(kevText({ state: "not-read" }), "CISA list not read");
  assert.equal(epssText({ state: "scored", score: 0.86, percentile: 0.9941, date: "2026-11-21" }), "EPSS 86% (percentile 99, 21 Nov 2026)");
  assert.equal(epssText({ state: "no-score" }), "EPSS: no score yet");
  assert.equal(epssText({ state: "not-read" }), "EPSS not read");
  assert.equal(intelLine({ cve: "CVE-2023-0001", kev: { state: "not-listed" }, epss: { state: "not-read" } }), "CVE-2023-0001: Not on the CISA list; EPSS not read.");
});

test("an intel list from the bridge is read with care", () => {
  const by = readIntelList([
    { cve: "cve-2025-1111", kev: { state: "listed", since: "2025-09-04" }, epss: { state: "scored", score: 0.4, percentile: 0.97, date: "2026-11-21" } },
    { cve: "CVE-2025-2222", kev: { state: "bogus" }, epss: { state: "scored", score: 7, percentile: 0.5, date: "2026-11-21" } },
    { cve: "bad key!", kev: { state: "not-listed" }, epss: { state: "no-score" } },
  ]);
  assert.equal(by.size, 2);
  assert.deepEqual(by.get("CVE-2025-2222"), { cve: "CVE-2025-2222", kev: { state: "not-read" }, epss: { state: "not-read" } });
  assert.deepEqual(readIntelList("nope"), new Map());
  const got = intelOfCves(["CVE-2025-1111", "CVE-2025-3333"], by);
  assert.equal(got[0].kev.state, "listed");
  assert.deepEqual(got[1], { cve: "CVE-2025-3333", kev: { state: "not-read" }, epss: { state: "not-read" } });
});
test("the summary never turns an unread source into a good answer", () => {
  assert.equal(intelSummary([]), "");
  assert.equal(intelSummary([{ cve: "CVE-2025-3333", kev: { state: "not-read" }, epss: { state: "not-read" } }]), "CISA list not read · EPSS not read");
  assert.equal(intelSummary([{ cve: "CVE-2025-1", kev: { state: "not-listed" }, epss: { state: "no-score" } }]), "Not on the CISA list · EPSS: no score yet");
  const two = [{ cve: "CVE-2025-1", kev: { state: "listed", since: "2025-09-04" }, epss: { state: "scored", score: 0.43, percentile: 0.98, date: "2026-11-21" } },
    { cve: "CVE-2025-2", kev: { state: "not-listed" }, epss: { state: "scored", score: 0.02, percentile: 0.7, date: "2026-11-21" } }] as const;
  assert.equal(intelSummary([...two]), "On the CISA list (1 of 2) · EPSS 43% (highest)");
  // A listed CVE next to one that was never checked: the count must not look complete (Codex P2 on PR 546).
  const mixedKev = intelSummary([two[0], { cve: "CVE-2025-9", kev: { state: "not-read" }, epss: { state: "not-read" } }]);
  assert.match(mixedKev, /^On the CISA list \(1 of 2; 1 not read\)/);
});

test("the summary of a mixed fix says how many CVEs were not read (Codex P2 on PR 546)", () => {
  const mixed = [{ cve: "CVE-2025-1", kev: { state: "not-listed" }, epss: { state: "scored", score: 0.43, percentile: 0.98, date: "2026-11-21" } },
    { cve: "CVE-2025-2", kev: { state: "not-listed" }, epss: { state: "not-read" } }] as const;
  assert.equal(intelSummary([...mixed]), "Not on the CISA list · EPSS 43% (highest of those read; 1 not read)");
});

test("old evidence may only raise concern: an old 'not listed' or an old score under 1% is not read", () => {
  const kev = new Map([["CVE-2025-1", "2025-09-04"]]);
  const epss = new Map([["CVE-2025-1", { score: 0.4, percentile: 0.9, date: "2026-11-19" }], ["CVE-2025-2", { score: 0.003, percentile: 0.3, date: "2026-11-19" }], ["CVE-2025-3", { score: 0.02, percentile: 0.6, date: "2026-11-19" }]]);
  const got = intelFor(["CVE-2025-1", "CVE-2025-2", "CVE-2025-3"], kev, epss, new Set(["CVE-2025-1", "CVE-2025-2", "CVE-2025-3"]), { kev: true, epss: new Set(["CVE-2025-1", "CVE-2025-2", "CVE-2025-3"]) });
  assert.equal(got[0].kev.state, "listed");
  assert.equal(got[1].kev.state, "not-read");
  assert.equal(got[0].epss.state, "scored");
  assert.equal(got[1].epss.state, "not-read");
  assert.equal(got[2].epss.state, "scored");
});

test("intelAgeLine says what was read, when, and from where; nothing is never a green line", () => {
  assert.equal(intelAgeLine(undefined), "Exploit intel: not read.");
  const line = intelAgeLine({ kev: { revision: "2026.11.19", readAt: "2026-11-22T01:20:00.000Z", fromCache: true, ok: true }, epss: { readAt: "2026-11-22T01:20:00.000Z", fromCache: false, ok: false } });
  assert.equal(line, "Exploit intel: CISA list 2026.11.19 read 22 Nov 2026 01:20 UTC (from cache); EPSS read 22 Nov 2026 01:20 UTC, partly not read.");
  assert.match(intelAgeLine({ kev: { readAt: null, fromCache: false, ok: false }, epss: { readAt: null, fromCache: false, ok: false } }), /CISA list not read; EPSS not read/);
});

test("intelAgeLine: a source with nothing read (no CVE numbers) says not read, never read", () => {
  assert.match(intelAgeLine({ kev: { readAt: null, fromCache: false, ok: true }, epss: { readAt: null, fromCache: false, ok: true } }), /CISA list not read; EPSS not read/);
});
