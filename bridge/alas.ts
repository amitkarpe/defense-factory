// Reads the cached Amazon Linux 2023 security advisories (ALAS) from a file outside Git (Goal 20 phase B, Issue #99, FUTURE row 32).
// The file is made by `lab/tools/alas-refresh.sh`: the public updateinfo feed of Amazon Linux 2023, read-only, no AWS account.
// A missing, empty or unreadable file is no source: the answer stays with a person. This file never fetches anything.

import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { parseUpdateinfo, type AlasIndex } from "../app/src/core/alas.ts";

/** The cache file. DF_ALAS_FILE overrides it. */
export const alasFile = (env: NodeJS.ProcessEnv = process.env): string => env.DF_ALAS_FILE || join(homedir(), ".AGENTS-temp", "defense-factory", "alas", "updateinfo.xml.gz");

/** The feed is about 2 MB packed and 20 MB open. A file far over that is not this feed. */
const MAX_PACKED = 64 * 1024 * 1024;

let cached: { file: string; mtime: number; index: AlasIndex } | null = null;

/** The index of the cached feed, or null when there is none. Parsed again only when the file changed. */
export function loadAlas(file = alasFile()): AlasIndex | null {
  try {
    if (!existsSync(file)) return null;
    const info = statSync(file);
    if (!info.isFile() || info.size === 0 || info.size > MAX_PACKED) return null;
    if (cached && cached.file === file && cached.mtime === info.mtimeMs) return cached.index;
    const raw = readFileSync(file);
    const xml = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8");
    if (!xml.includes("<updates")) return null;
    const index = parseUpdateinfo(xml);
    cached = { file, mtime: info.mtimeMs, index };
    return index;
  } catch {
    return null;
  }
}

/** Only the entries for these CVE numbers: small enough to send to the pilot page. */
export function alasFor(index: AlasIndex, cves: string[]): AlasIndex {
  const want = new Set(cves.map((c) => c.toUpperCase()));
  return Object.fromEntries(Object.entries(index).filter(([key]) => want.has(key.slice(key.lastIndexOf("|") + 1))));
}
