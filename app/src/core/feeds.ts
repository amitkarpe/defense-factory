// How fresh each source of the fixed version is (Goal 20 phase B M5, Issue #99): the lines for the Audit tab.
// Pure: the facts come from the bridge or the pilot server, the words are made here. A source that is old or cannot be read is a PROBLEM line:
// the rows that needed it go to a person, and the line says why.

import { FEED_OLD_DAYS, feedStaleDays, staleDays, staleReason } from "./alas.ts";
import { osvStaleReason } from "./osv.ts";

/** What a server knows about a source. `null` means there is none (no cache file, nothing cached). */
export interface FeedFacts {
  /** Amazon Linux advisories: the time the cache file was made. */
  alas?: { fetchedAt: string | null; newestUpdated?: string | null };
  /** OSV.dev: can it be reached now, and when was the newest record cached. */
  osv?: { reachable: boolean; cachedAt: string | null };
  /** Amazon Inspector's closed findings: did the last ask work (null: not asked yet). Lab only. */
  inspector?: { ok: boolean | null; at?: string };
}

export interface FeedLine { id: "alas" | "osv" | "inspector"; text: string; problem: boolean }

const DAY_MS = 24 * 3600 * 1000;
const date = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });
const time = (iso: string): string => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Singapore" }) + " SGT";
const age = (iso: string, today: Date): string => {
  const days = Math.floor((today.getTime() - Date.parse(iso)) / DAY_MS);
  return days <= 0 ? "today" : days === 1 ? "1 day old" : `${days} days old`;
};

/** One line per source that the server reports. A source that works says its age; one that is old or cannot be read says what happens to the rows. */
export function feedLines(facts: FeedFacts, today = new Date()): FeedLine[] {
  const out: FeedLine[] = [];
  if (facts.alas) {
    const at = facts.alas.fetchedAt, old = at ? feedStaleDays({ fetchedAt: at, newestUpdated: facts.alas.newestUpdated }, today) : undefined;
    out.push(!at ? { id: "alas", problem: true, text: "Amazon Linux advisories (ALAS): no cache. Rows that need it go to a person. Run lab/tools/alas-refresh.sh." }
      : old !== undefined ? { id: "alas", problem: true, text: `Amazon Linux advisories (ALAS): cache from ${date(at)}. ${staleReason(old, staleDays(at, today) === undefined)} Not used until then.` }
      : { id: "alas", problem: false, text: `Amazon Linux advisories (ALAS): cache from ${date(at)} (${age(at, today)}).` });
  }
  if (facts.osv) {
    const { reachable, cachedAt } = facts.osv, old = cachedAt ? staleDays(cachedAt, today) : undefined;
    const cache = !cachedAt ? "nothing cached yet" : `cache from ${date(cachedAt)} (${age(cachedAt, today)})`;
    out.push(reachable ? { id: "osv", problem: false, text: `OSV.dev (npm, pip, maven parts): reachable, ${cache}.` }
      : !cachedAt ? { id: "osv", problem: true, text: "OSV.dev (npm, pip, maven parts): cannot be reached and nothing is cached. Those parts go to a person." }
      : old !== undefined ? { id: "osv", problem: true, text: `OSV.dev (npm, pip, maven parts): cannot be reached. ${osvStaleReason(old)} Not used.` }
      : { id: "osv", problem: true, text: `OSV.dev (npm, pip, maven parts): cannot be reached, using the ${cache}. It is used until it is ${FEED_OLD_DAYS} days old.` });
  }
  if (facts.inspector) {
    const { ok, at } = facts.inspector;
    out.push(ok === null ? { id: "inspector", problem: false, text: "Amazon Inspector closed findings: asked with each notice, not asked yet." }
      : ok ? { id: "inspector", problem: false, text: `Amazon Inspector closed findings: read${at ? ` at ${time(at)}` : ""}.` }
      : { id: "inspector", problem: true, text: `Amazon Inspector closed findings: could not be read${at ? ` at ${time(at)}` : ""}. Rows that need it go to a person.` });
  }
  return out;
}
