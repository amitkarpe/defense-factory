// Goal AE (#626): watch only. Servers this product did not set up are READ (Patch Manager's own results) and never
// changed. Pure: AWS's answers in, rows out. A server that cannot be read says why and is never counted as clean.

import { plural } from "./plural.ts";

export interface MissingPatch { name: string; severity: string }
export interface WatchedServer {
  name: string;
  system: string;
  state: "read" | "cannot be read";
  /** Why it cannot be read. Empty for a read server. */
  why: string;
  /** When Patch Manager last looked at this server (ISO). */
  scannedAt?: string;
  missing: MissingPatch[];
}
export interface Watched { readAt: string; servers: WatchedServer[] }

/** The one sentence a person reads when a change is asked for a watched server. The page and the bridge both say it. */
export const watchedRefusal = (name: string): string => `${name} is watched, not managed: Defense Factory did not set this server up, so it changes nothing on it. Nothing was sent.`;

/** What AWS says about one server. `info`: its Systems Manager row. `scan`: its Patch Manager state. */
export interface Seen {
  name: string;
  /** EC2 state: running, stopped, and so on. */
  power: string;
  info?: { ping: string; platform: string };
  /** `open`: how many patches AWS counts as missing, failed or waiting for a restart. */
  scan?: { at: string; open: number };
  /** Those patches. Undefined: the list could not be read. */
  patches?: { title: string; severity: string; state: string }[];
}

/** A patch that is not in force yet: missing (no words), failed, or installed and waiting for a restart. */
const STATE_WORDS: Record<string, string> = { Failed: ", failed to install", InstalledPendingReboot: ", waits for a restart" };

/** A scan older than this says what was missing then, not now. */
export const SCAN_OLD_DAYS = 14;

export function watchedServer(s: Seen, now = new Date()): WatchedServer {
  const base = { name: s.name, system: s.info?.platform || "not known", missing: [] as MissingPatch[] };
  const not = (why: string, scannedAt?: string): WatchedServer => ({ ...base, state: "cannot be read", why, ...(scannedAt ? { scannedAt } : {}) });
  if (s.power !== "running") return not(`The server is ${s.power}.`, s.scan?.at);
  if (!s.info) return not("Systems Manager does not manage this server, so its packages cannot be read.");
  if (s.info.ping !== "Online") return not("Its Systems Manager agent is not answering.", s.scan?.at);
  if (!s.scan) return not("There is no Patch Manager scan on record. Its owner has to run one; the product does not.");
  if (!s.patches) return not("The list of missing patches could not be read.", s.scan.at);
  const ms = now.getTime() - Date.parse(s.scan.at);
  const age = Math.floor(ms / 86_400_000);
  // A date that cannot be read, or one ahead of this clock, is not the day of a reading.
  if (!(ms >= -5 * 60_000 && age <= SCAN_OLD_DAYS)) return not(`The last Patch Manager scan is ${age > 0 ? `${age} days old` : "of an unknown age"}.`, s.scan.at);
  // The count and the list are two answers of AWS. A list shorter than the count would read as less to do.
  if (!(s.patches.length === s.scan.open)) return not("Patch Manager's count and its list of patches do not agree.", s.scan.at);
  // A title is "openssl-libs.x86_64:1:3.5.8-1.amzn2023": the package, then the version Patch Manager would install.
  const missing = s.patches.map((p) => ({ name: `${p.title.replace(/\.(x86_64|aarch64|noarch|i686):/, " ")}${STATE_WORDS[p.state] ?? ""}`, severity: p.severity || "not rated" }));
  return { ...base, state: "read", why: "", scannedAt: s.scan.at, missing };
}

/** The line above the list. A server that cannot be read is named in the count, never folded into "nothing missing". */
export function watchedSummary(w: Pick<Watched, "servers">): string {
  const read = w.servers.filter((s) => s.state === "read");
  const unread = w.servers.length - read.length;
  const behind = read.filter((s) => s.missing.length).length;
  if (!w.servers.length) return "No server outside this product's own setup was found.";
  return `${plural(w.servers.length, "watched server")}: ${behind} with missing patches, ${read.length - behind} with none missing, ${unread} that cannot be read.`;
}

/** Made-up servers for sample data. The names say they are samples. */
export function sampleWatched(now = new Date()): Watched {
  const day = new Date(now.getTime() - 86_400_000).toISOString();
  const lacks = (title: string, severity: string) => ({ title, severity, state: "Missing" });
  const online = { ping: "Online", platform: "Amazon Linux 2023" };
  return {
    readAt: now.toISOString(),
    servers: [
      watchedServer({ name: "sample-billing-1", power: "running", info: online, scan: { at: day, open: 2 }, patches: [lacks("openssl-libs.x86_64:1:3.2.2-1.amzn2023.0.9", "Important"), lacks("sudo.x86_64:0:1.9.15-1.amzn2023.0.5", "Critical")] }, now),
      watchedServer({ name: "sample-intranet-1", power: "running", info: online, scan: { at: day, open: 0 }, patches: [] }, now),
      watchedServer({ name: "sample-old-batch-1", power: "running" }, now),
    ],
  };
}
