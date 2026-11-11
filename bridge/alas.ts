// Reads the cached Amazon Linux 2023 security advisories (ALAS) from a file outside Git (Goal 20 phase B, Issue #99, FUTURE row 32).
// The file is made by `lab/tools/alas-refresh.sh`: the public updateinfo feed of Amazon Linux 2023, read-only, no AWS account.
// A missing, empty or unreadable file is no source: the answer stays with a person. This file never fetches anything.

import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { parseAlas, type AlasFeed } from "../app/src/core/alas.ts";

/** The cache file. DF_ALAS_FILE overrides it. */
export const alasFile = (env: NodeJS.ProcessEnv = process.env): string => env.DF_ALAS_FILE || join(homedir(), ".AGENTS-temp", "defense-factory", "alas", "updateinfo.xml.gz");

/** The feed is about 2 MB packed and 20 MB open. A file far over that is not this feed. */
const MAX_PACKED = 64 * 1024 * 1024;

/** The open feed is about 20 MB. A file that opens far beyond that is not this feed (a bomb): no source. */
const MAX_OPEN = 256 * 1024 * 1024;

let cached: { file: string; mtime: number; feed: AlasFeed } | null = null;

/** The cached feed (the index and when the file was made), or null when there is none. Parsed again only when the file changed. */
export function loadAlas(file = alasFile()): AlasFeed | null {
  try {
    if (!existsSync(file)) return null;
    const info = statSync(file);
    if (!info.isFile() || info.size === 0 || info.size > MAX_PACKED) return null;
    if (cached && cached.file === file && cached.mtime === info.mtimeMs) return cached.feed;
    const raw = readFileSync(file);
    const xml = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw, { maxOutputLength: MAX_OPEN }) : raw).toString("utf8");
    if (!xml.includes("<updates")) return null;
    const feed: AlasFeed = { ...parseAlas(xml), fetchedAt: new Date(info.mtimeMs).toISOString() };
    cached = { file, mtime: info.mtimeMs, feed };
    return feed;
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
