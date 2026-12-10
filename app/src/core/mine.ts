// Goal AF (#630): your own servers, read-only, and one question: which of them have this CVE? Pure: what AWS said in,
// rows, answers and the page out. A server whose packages were not read is never called "not affected".

import { answerFor, parsePackageList, type PackageList, type Verdict } from "./affected.ts";
import type { AlasFeed } from "./alas.ts";

/** An inventory older than this says what was installed then, not now: something may have been installed since. */
export const INVENTORY_OLD_DAYS = 2;
export const ONLY_READS = "This page only reads. Defense Factory changes nothing on these servers. Nothing was sent.";

/** What AWS said about one server. `inventory`: every page of its AWS:Application list; undefined when it was not read. */
export interface Read {
  name: string;
  power: string;
  info?: { ping: string; platform: string };
  inventory?: { takenAt?: string; entries: unknown[] };
}
/** `list` only when the packages can be answered from; otherwise `why` says what is missing. */
export interface MyServer { name: string; system: string; why: string; list?: PackageList }
export interface Row { server: string; verdict: Verdict; why: string }

export function myServer(s: Read, now = new Date()): MyServer {
  const system = s.info?.platform || "not known";
  const no = (why: string): MyServer => ({ name: s.name, system, why });
  if (s.power !== "running") return no(`The server is ${s.power}.`);
  if (!s.info) return no("Systems Manager does not manage this server, so its packages cannot be read.");
  if (s.info.ping !== "Online") return no("Its Systems Manager agent is not connected.");
  if (!s.inventory) return no("Its software inventory could not be read.");
  if (!s.inventory.entries.length) return no("Systems Manager has no software inventory for it (turn Inventory on).");
  const age = (now.getTime() - Date.parse(s.inventory.takenAt ?? "")) / 86_400_000;
  if (!(age <= INVENTORY_OLD_DAYS && age > -1)) return no(`Its software inventory is older than ${INVENTORY_OLD_DAYS} days, or has no readable date.`);
  const list = parsePackageList(s.name, JSON.stringify({ CaptureTime: s.inventory.takenAt, Entries: s.inventory.entries }));
  if (!list.packages.length) return no("Its software inventory has no package that could be read.");
  return { name: s.name, system, why: "", list };
}

const FIRST: Record<Verdict, number> = { affected: 0, "a person decides": 1, "not affected": 2 };

/** One answer for each server, the affected ones first. */
export function answers(servers: MyServer[], cve: string, fixes: [string, string][] | undefined, advisory?: AlasFeed["advisory"]): Row[] {
  return servers
    .map((s): Row => {
      if (!s.list) return { server: s.name, verdict: "a person decides", why: s.why };
      const a = answerFor(s.list, cve, fixes, advisory);
      return { server: s.name, verdict: a.verdict, why: s.list.takenAt ? `${a.why} (Packages as of ${sgt(s.list.takenAt)}.)` : a.why };
    })
    .sort((a, b) => FIRST[a.verdict] - FIRST[b.verdict] || a.server.localeCompare(b.server));
}

/** Why a request is turned away, or undefined. Only reads, and only from a page of this computer's own address. */
export function turnedAway(method: string | undefined, host: string | undefined, port: number): { status: number; text: string } | undefined {
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return { status: 403, text: "This page answers only on this computer's own address." };
  if (method !== "GET" && method !== "HEAD") return { status: 405, text: ONLY_READS };
  return undefined;
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sgt = (iso: string): string =>
  `${new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Singapore", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} SGT`;

export interface Page {
  readAt: string;
  region: string;
  servers: MyServer[];
  /** More servers were found than one reading covers. */
  note?: string;
  cve?: string;
  rows?: Row[];
  /** Why no answer is given (no advisory file, not a CVE number). */
  refused?: string;
}

const table = (head: string[], rows: string[][]): string =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;

/** The whole page. Every word that came from AWS or from the request is escaped. No script. */
export function html(p: Page): string {
  const unread = p.servers.filter((s) => !s.list).length;
  const count = (v: Verdict): number => p.rows?.filter((r) => r.verdict === v).length ?? 0;
  const answer = p.refused
    ? `<p class="warn">${esc(p.refused)}</p>`
    : p.cve && p.rows
      ? `<h2>${esc(p.cve)}: ${count("affected")} affected, ${count("a person decides")} for a person, ${count("not affected")} not affected</h2>` +
        table(["Server", "Answer", "Why"], p.rows.map((r) => [esc(r.server), `<b class="v${FIRST[r.verdict]}">${r.verdict}</b>`, esc(r.why)]))
      : "";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Your servers — watched, not managed</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #8884;padding:.4rem .6rem;text-align:left;vertical-align:top}
.v0{color:#c0392b}.v1,.warn{color:#b9770e}.v2{color:#1e8449}input,button{font:inherit;padding:.3rem .6rem}</style>
<h1>Your servers</h1>
<p><b>Watched, not managed.</b> This page only reads (Region ${esc(p.region)}), read ${sgt(p.readAt)}. <a href="/?again=1">Read again</a></p>
<form method="get" action="/"><label>CVE number <input name="cve" placeholder="CVE-2024-6387" value="${esc(p.cve ?? "")}" required></label> <button>Which servers?</button></form>
${answer}
<h2>${p.servers.length} servers, ${unread} that cannot be answered for</h2>
${p.note ? `<p class="warn">${esc(p.note)}</p>` : ""}
${table(["Server", "System", "Packages"], p.servers.map((s) => [
    esc(s.name),
    esc(s.system),
    s.list ? `${s.list.packages.length} read${s.list.takenAt ? `, as of ${sgt(s.list.takenAt)}` : ""}` : `<span class="warn">${esc(s.why)}</span>`,
  ]))}
<p>"Not affected" compares installed versions with the versions Amazon Linux 2023 names as fixed. It does not say a flaw can or cannot be exploited, and it does not see libraries inside applications or containers.</p>
`;
}
