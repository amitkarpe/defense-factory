// MOCK only (Goal G, #545): invented exploit intel for the sample notices and the sample patches, so the MOCK console shows every state.
// These numbers are NOT real KEV or EPSS data. LIVE reads the two public feeds through the bridge (bridge/intel.ts).
import type { CveIntel } from "./intel.ts";

const DAY = "2026-11-21";
const scored = (score: number, percentile: number): CveIntel["epss"] => ({ state: "scored", score, percentile, date: DAY });

/** key -> [CISA list (the day added, or null), EPSS score and percentile (or null: no score yet)] */
const TABLE: Record<string, [string | null, [number, number] | null]> = {
  "CVE-2025-38352": ["2025-09-04", [0.31, 0.97]], // the kernel flaw that attackers use
  "CVE-2026-70458": [null, [0.04, 0.88]],
  "CVE-2025-15467": [null, [0.012, 0.74]],
  "CVE-2026-92392": [null, [0.0008, 0.21]],
  "CVE-2025-32462": [null, [0.003, 0.52]],
  "CVE-2026-14457": ["2026-11-02", [0.34, 0.98]], // the later openssl fix of the lab advisory
  "CVE-2023-38545": [null, [0.12, 0.94]],
  "CVE-2023-38546": [null, [0.01, 0.6]],
  "CVE-2022-3602": [null, [0.03, 0.8]],
  "CVE-2022-3786": [null, [0.02, 0.75]],
  "CVE-2020-28500": [null, [0.0009, 0.25]],
  "SAMPLE-CVE-1": [null, [0.27, 0.96]], // sample-openssl, rated critical
  "SAMPLE-CVE-2": ["2026-10-12", [0.58, 0.99]], // sample-kernel
  "SAMPLE-CVE-3": [null, [0.06, 0.85]],
  "SAMPLE-CVE-4": [null, [0.01, 0.7]],
  "SAMPLE-CVE-5": [null, [0.002, 0.45]],
  "SAMPLE-CVE-6": [null, null], // no score yet
};

/** Fixture intel for these keys. A key that is not in the table is "not listed" with a small score: MOCK never says "not read". */
export const sampleIntel = (keys: string[]): CveIntel[] =>
  [...new Set(keys.map((k) => k.toUpperCase()))].map((cve) => {
    const row = TABLE[cve] ?? [null, [0.002, 0.4]];
    return { cve, kev: row[0] ? { state: "listed", since: row[0] } : { state: "not-listed" }, epss: row[1] ? scored(row[1][0], row[1][1]) : { state: "no-score" } };
  });

/** MOCK: invented read times and catalog version, so the page can show how old the evidence is. */
export const SAMPLE_INTEL_SOURCES = {
  kev: { revision: "2026.11.19", readAt: "2026-11-21T22:30:00.000Z", fromCache: false, ok: true },
  epss: { readAt: "2026-11-21T22:30:00.000Z", fromCache: false, ok: true },
};
