// Reads the cached Amazon Linux 2023 security advisories (ALAS) from a file outside Git (Goal 20 phase B, Issue #99, FUTURE row 32).
// The file is made by `lab/tools/alas-refresh.sh`: the public updateinfo feed of Amazon Linux 2023, read-only, no AWS account.
// The script also writes a small note next to it (`<file>.meta.json`): the checksum that it checked against the Amazon repository's own list
// (`repomd.xml`), the newest `updated` date inside the feed, and when it fetched. This file loads the feed ONLY when the file still has that checksum,
// is a whole feed, and the dates make sense. The age of the feed is the fetch time in the note, never the time the file was last touched
// (a copy, a `touch` or a restore from backup changes that, and must not make an old feed look new).
// A missing, empty, changed or unreadable file is no source: the answer stays with a person. This file never fetches anything.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { inFuture, isoOf, newestUpdated, parseAlas, type AlasFeed } from "../app/src/core/alas.ts";

/** The cache file. DF_ALAS_FILE overrides it. */
export const alasFile = (env: NodeJS.ProcessEnv = process.env): string => env.DF_ALAS_FILE || join(homedir(), ".AGENTS-temp", "defense-factory", "alas", "updateinfo.xml.gz");

/** The note next to the cache file. */
export const alasMetaFile = (file: string): string => `${file}.meta.json`;

/** What `alas-refresh.sh` writes: the sha256 of the packed file (checked against repomd.xml), the newest `updated` date in the feed, and the time of the fetch. */
export interface AlasMeta { sha256: string; newestUpdated: string; fetchedAt: string }

/** The feed is about 2 MB packed and 20 MB open. A file far over that is not this feed. */
const MAX_PACKED = 64 * 1024 * 1024;

/** The open feed is about 20 MB. A file that opens far beyond that is not this feed (a bomb): no source. */
const MAX_OPEN = 256 * 1024 * 1024;

const iso = (text: unknown): string | undefined => {
  const t = typeof text === "string" ? Date.parse(text) : NaN;
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

/** The note, or null when it is missing or not a note. */
function readMeta(file: string): AlasMeta | null {
  try {
    const m = JSON.parse(readFileSync(alasMetaFile(file), "utf8")) as Partial<AlasMeta>;
    const newest = typeof m.newestUpdated === "string" ? isoOf(m.newestUpdated) : undefined, fetchedAt = iso(m.fetchedAt);
    return typeof m.sha256 === "string" && /^[0-9a-f]{64}$/i.test(m.sha256) && newest && fetchedAt ? { sha256: m.sha256.toLowerCase(), newestUpdated: newest, fetchedAt } : null;
  } catch { return null; }
}

/** What was proven when the file was read. The clock is not part of it: it is checked on every call. */
interface Checked { file: string; mtime: number; metaMtime: number; feed: AlasFeed; newest: string }
let cached: Checked | null = null;

/**
 * The cached feed (the index and when it was fetched), or null when there is none or it cannot be trusted:
 * no note, a file whose checksum is not the note's, a feed that is cut or has a different newest date than the note, or a date in the future.
 * Parsed again only when the file or the note changed.
 */
export function loadAlas(file = alasFile(), now = Date.now()): AlasFeed | null {
  try {
    if (!existsSync(file)) return null;
    const info = statSync(file);
    if (!info.isFile() || info.size === 0 || info.size > MAX_PACKED) return null;
    const metaInfo = statSync(alasMetaFile(file));
    if (!(cached && cached.file === file && cached.mtime === info.mtimeMs && cached.metaMtime === metaInfo.mtimeMs)) {
      const meta = readMeta(file);
      if (!meta) return null;
      const raw = readFileSync(file);
      if (createHash("sha256").update(raw).digest("hex") !== meta.sha256) return null;
      const xml = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw, { maxOutputLength: MAX_OPEN }) : raw).toString("utf8");
      // A whole feed has both tags; the checksum already says it is the file that Amazon listed, this says it is not cut.
      if (!xml.includes("<updates") || !xml.trimEnd().endsWith("</updates>")) return null;
      const newest = newestUpdated(xml);
      if (!newest || newest !== meta.newestUpdated) return null;
      // The fetch cannot be older than the newest advisory it holds (a little skew is allowed).
      if (Date.parse(meta.fetchedAt) < Date.parse(newest) - 5 * 60 * 1000) return null;
      cached = { file, mtime: info.mtimeMs, metaMtime: metaInfo.mtimeMs, feed: { ...parseAlas(xml), fetchedAt: meta.fetchedAt }, newest };
    }
    // The clock part, every time: no date of the feed may be ahead of now.
    if (inFuture(cached.feed.fetchedAt, new Date(now)) || inFuture(cached.newest, new Date(now))) return null;
    return cached.feed;
  } catch {
    return null;
  }
}

/** Only the entries for these CVE numbers: small enough to send to the pilot page. */
export function alasFor(feed: AlasFeed, cves: string[]): Pick<AlasFeed, "index" | "advisory"> {
  const want = new Set(cves.map((c) => c.toUpperCase()));
  const only = <T>(all: Record<string, T> | undefined): Record<string, T> =>
    Object.fromEntries(Object.entries(all ?? {}).filter(([key]) => want.has(key.slice(key.lastIndexOf("|") + 1))));
  return { index: only(feed.index), advisory: only(feed.advisory) };
}
