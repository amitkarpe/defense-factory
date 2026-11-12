// The pilot inventory (docs/discovery/pilot-plan.md, section 2, option A) for `npm run pilot`.
// The file lives outside Git. Its path comes from the environment variable DF_PILOT_INVENTORY.
// This server hands it to the page on loopback only. It is not a bridge: no AWS call, no model call, no other file.
import { readFileSync, statSync } from "node:fs";
import { alasFor, loadAlas } from "../bridge/alas.ts";
import { osvFor, osvStatus } from "../bridge/osv.ts";

export const PILOT_URL = "/pilot-inventory.json";
/** The Amazon Linux advisories for the CVE numbers of a notice (?cve=A,B). Read from the cache file that lab/tools/alas-refresh.sh makes. */
export const ALAS_URL = "/pilot-alas.json";
/** The OSV.dev data for the CVE numbers of the npm, pip and maven parts of a notice (?cve=A,B). Read-only, no token; cached outside Git. */
export const OSV_URL = "/pilot-osv.json";
/** How fresh the sources are, for the Audit tab: the age of the ALAS cache, and whether OSV.dev answers and how old its cache is. */
export const FEEDS_URL = "/pilot-feeds.json";
const MAX_CVES = 200;
const MAX_OSV_CVES = 40;
export const MAX_PILOT_BYTES = 256 * 1024;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** A connect-style handler. It answers only PILOT_URL, and calls `next` for every other path. */
export function pilotHandler(env = process.env) {
  return async (req, res, next) => {
    const [path, query = ""] = (req.url ?? "").split("?");
    if (path !== PILOT_URL && path !== ALAS_URL && path !== OSV_URL && path !== FEEDS_URL) { next(); return; }
    const send = (status, body, type = "application/json; charset=utf-8") => {
      res.statusCode = status;
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(body);
    };
    const fail = (status, message) => send(status, JSON.stringify({ error: message }));
    if (!LOOPBACK.has(req.socket?.remoteAddress ?? "")) { fail(403, "The pilot inventory is served to this Mac only."); return; }
    if (req.method !== "GET") { fail(405, "Only GET."); return; }
    if (path === ALAS_URL) {
      // No cache file: 404, and the page goes on with no second source (a person checks). Never a download here: the refresh script does that.
      const cves = (new URLSearchParams(query).get("cve") ?? "").split(",").filter((c) => /^CVE-\d{4}-\d{4,7}$/i.test(c)).slice(0, MAX_CVES);
      const feed = loadAlas();
      if (!feed) { fail(404, "No Amazon Linux advisories are cached. Run lab/tools/alas-refresh.sh."); return; }
      send(200, JSON.stringify({ fetchedAt: feed.fetchedAt, ...alasFor(feed, cves) }));
      return;
    }
    if (path === FEEDS_URL) {
      send(200, JSON.stringify({ alas: { fetchedAt: loadAlas()?.fetchedAt ?? null, newestUpdated: loadAlas()?.newestUpdated ?? null }, osv: await osvStatus() }));
      return;
    }
    if (path === OSV_URL) {
      // No answer from OSV.dev and no cache: 404, and the page goes on with no source for those parts (a person checks).
      const cves = (new URLSearchParams(query).get("cve") ?? "").split(",").filter((c) => /^CVE-\d{4}-\d{4,7}$/i.test(c)).slice(0, MAX_OSV_CVES);
      const feed = cves.length ? await osvFor(cves) : null;
      if (!feed) { fail(404, "OSV.dev gave no data and none is cached."); return; }
      send(200, JSON.stringify(feed));
      return;
    }
    const file = env.DF_PILOT_INVENTORY;
    if (!file) { fail(404, "DF_PILOT_INVENTORY is not set."); return; }
    try {
      const info = statSync(file);
      if (!info.isFile()) { fail(422, "DF_PILOT_INVENTORY does not point to a file."); return; }
      if (info.size > MAX_PILOT_BYTES) { fail(413, "The inventory file is larger than 256 KB."); return; }
      send(200, readFileSync(file, "utf8"));
    } catch {
      // The path is not repeated: it may hold a name.
      fail(422, "The file named by DF_PILOT_INVENTORY cannot be read.");
    }
  };
}

/** Vite plugin: serves the inventory in dev and in preview. It stops at start-up when the variable is not set. */
export function pilotPlugin(env = process.env) {
  // Return nothing: Vite takes a returned function for a hook that runs after its own middleware.
  const use = (server) => { server.middlewares.use(pilotHandler(env)); };
  return {
    name: "df-pilot-inventory",
    configResolved() {
      if (!env.DF_PILOT_INVENTORY) throw new Error("Set DF_PILOT_INVENTORY to the path of your pilot inventory file, outside Git. Example: lab/pilot/pilot-inventory.example.json");
    },
    configureServer: use,
    configurePreviewServer: use,
  };
}
