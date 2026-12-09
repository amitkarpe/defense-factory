// Local exposure (Goal J, milestone 1, Issue #561). Pure: it reads the text of a server's own socket table and says, for each
// listener, the port and whether it listens on all addresses, on this machine only, or on one address.
// It is LOCAL only: firewalls, security groups and routes are not read, so it never says "reachable from the network",
// "safe" or "exploitable". It never changes the call (call rule v1). Goal X (#613) adds the AWS network rules next to it (core/reach.ts). Cut or odd text is refused, never read as "no listener".

import type { NetFacts } from "./reach.ts";

/**
 * Is this text an IPv4 or an IPv6 address? Pure (no node:net: the console page bundles this file, and a browser has no node:net;
 * the live page went blank on that import in the real lab run, Goal J M4). An interface zone is cut off before this is called.
 */
export function isIp(text: string): boolean {
  const v4 = (t: string) => /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(t) && t.split(".").every((n) => Number(n) <= 255);
  if (v4(text)) return true;
  if (!/^[0-9a-fA-F:.]+$/.test(text) || !text.includes(":") || text.includes(":::")) return false;
  const tail = text.slice(text.lastIndexOf(":") + 1);
  // An IPv4 tail counts as two groups.
  const body = tail.includes(".") ? (v4(tail) ? text.slice(0, text.lastIndexOf(":") + 1) + "0:0" : null) : text;
  if (body === null) return false;
  const halves = body.split("::");
  if (halves.length > 2) return false;
  const groups = (h: string) => (h === "" ? [] : h.split(":"));
  const all = halves.flatMap(groups);
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return false;
  return halves.length === 2 ? all.length <= 7 : all.length === 8;
}

export type Scope = "all" | "local" | "address";
export interface Listener {
  proto: "tcp" | "udp";
  port: number;
  /** The address as the socket table prints it, without brackets and with its interface zone (fe80::1%eth0). */
  address: string;
  scope: Scope;
  /** The process name, or "unknown" when the table did not give one. */
  process: string;
  /** The process id the table gave; ownership is by this, never by the name (two "node" processes can belong to different packages). */
  pid?: number;
  /** The package that owns the process, when an OWNER line named it. */
  pkg?: string;
}

/**
 * The document prints the rows of `ss -H -lntup`, then one `OWNER <pid> <package>` line per process id, then `END <n>`
 * where n is the number of socket rows. Without that end line (or with a different n) the read was cut and is refused.
 */
export function parseListeners(text: string): { ok: true; listeners: Listener[] } | { ok: false; message: string } {
  if (typeof text !== "string") return { ok: false, message: "The socket table was not text." };
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] ?? "";
  const end = /^END (\d{1,5})$/.exec(last);
  if (!end) return { ok: false, message: "The socket table has no end line, so it may be cut. Not read." };
  const owners = new Map<number, string>();
  const listeners: Listener[] = [];
  let rows = 0;
  const names = new Map<number, string>();
  for (const line of lines.slice(0, -1)) {
    const o = /^OWNER (\d{1,8}) ([A-Za-z0-9._+-]{1,128})$/.exec(line);
    if (o) {
      // Two different packages for one process id is an ambiguous table: refused, never resolved by order (Codex P2 round 7 on #562).
      if (owners.has(Number(o[1])) && owners.get(Number(o[1])) !== o[2]) return { ok: false, message: "The socket table names two owners for one process. Not read." };
      owners.set(Number(o[1]), o[2]);
      continue;
    }
    const row = parseRow(line);
    if (!row) return { ok: false, message: "A line of the socket table was not understood. Not read." };
    rows++;
    // One process id has one name in one snapshot: a different name for the same id is a mixed or stale table, refused (Codex P2 round 8 on #562).
    for (const l of row) {
      if (l.pid === undefined) continue;
      if (names.has(l.pid) && names.get(l.pid) !== l.process) return { ok: false, message: "The socket table gives one process two names. Not read." };
      names.set(l.pid, l.process);
    }
    listeners.push(...row);
  }
  if (rows !== Number(end[1])) return { ok: false, message: "The socket table has fewer rows than its end line says, so it was cut. Not read." };
  return { ok: true, listeners: listeners.map((l) => (l.pid !== undefined && owners.has(l.pid) ? { ...l, pkg: owners.get(l.pid) } : l)) };
}

// Netid State Recv-Q Send-Q Local:Port Peer:Port [Process]. -H hides the header; the process column is only there for the owner.
function parseRow(line: string): Listener[] | null {
  // Six fixed columns, then the rest is the process column: a process name may hold spaces (Codex P2 round 7 on #562).
  const m = /^(\S+)\s+(\S+)\s+\S+\s+\S+\s+(\S+)\s+\S+(?:\s+(.+))?$/.exec(line);
  if (!m) return null;
  const [, netid, state, local, proc] = m;
  if (netid !== "tcp" && netid !== "udp") return null;
  if (netid === "tcp" ? state !== "LISTEN" : state !== "UNCONN") return null;
  const at = local.lastIndexOf(":");
  if (at < 1) return null;
  const port = Number(local.slice(at + 1));
  if (!/^\d{1,5}$/.test(local.slice(at + 1)) || port < 1 || port > 65535) return null;
  // The interface zone (%eth0) stays in the address, so two interfaces are two bindings; the IP itself is checked and classified without it
  // (Codex P2 round 10 on #562). The brackets go.
  const zone = /%[A-Za-z0-9._-]+$/.exec(local.slice(0, at))?.[0] ?? "";
  const ip = local.slice(0, at - zone.length).replace(/^\[(.*)\]$/, "$1");
  const address = ip + zone;
  // A real address (or the wildcard "*") only: corrupt text is refused, never given a scope (Codex P2 round 3 on #562).
  if (ip !== "*" && !isIp(ip)) return null;
  // The whole process column must be well formed (a cut or corrupted one is refused). A socket shared by several processes lists all of
  // them: one listener for each holder, so no owning package is left out (Codex P2 round 6 on #562).
  // A wildcard bound to one interface (0.0.0.0%eth0) is not "all addresses": it is one named binding (promised in the #562 reply).
  const scope = zone && scopeOf(ip) === "all" ? "address" : scopeOf(ip);
  const base = { proto: netid, port, address, scope } as const;
  if (!proc) return [{ ...base, process: "unknown" }];
  const entry = /\("([^"]{1,64})",pid=(\d{1,8}),fd=\d{1,6}\)/g;
  if (!/^users:\(\("[^"]{1,64}",pid=\d{1,8},fd=\d{1,6}\)(?:,\("[^"]{1,64}",pid=\d{1,8},fd=\d{1,6}\))*\)$/.test(proc)) return null;
  return [...proc.matchAll(entry)].map((m) => ({ ...base, process: m[1], pid: Number(m[2]) }));
}

/** All addresses: 0.0.0.0, ::, *. This machine only: 127.x.x.x, ::1. Anything else is one named address. */
export function scopeOf(address: string): Scope {
  // An IPv4 address carried inside IPv6 (::ffff:0.0.0.0, ::ffff:127.0.0.1) has the scope of its IPv4 part (Codex P2 round 9 on #562).
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(address);
  if (mapped) return scopeOf(mapped[1]);
  if (address === "0.0.0.0" || address === "::" || address === "*") return "all";
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(address) || address === "::1") return "local";
  return "address";
}

const SCOPE_WORDS: Record<Scope, string> = { all: "all addresses", local: "this machine only", address: "one address" };

/** One plain line: "sshd: port 22 (tcp), all addresses". */
export function listenerLine(l: Listener): string {
  return `${l.process}: port ${l.port} (${l.proto}), ${SCOPE_WORDS[l.scope]}${l.scope === "address" ? ` (${l.address})` : ""}`;
}

/** Said next to every exposure line: what was and was not read. */
export const EXPOSURE_LIMITS = "Only the server's own socket table was read. Firewalls and security groups were not, so this is not proof that anyone can reach it.";

/**
 * The listeners of one package: one line for each different (process, protocol, port, scope), and one for each separate address.
 * Nothing is dropped because a wider binding exists (a wildcard on IPv4 says nothing about an IPv6 binding of the same port):
 * the same service on IPv4 and IPv6 with the same scope is one line, and any narrower binding keeps its own line (Codex P2s on #562).
 */
export function listenersOf(all: Listener[], pkg: string): Listener[] {
  const by = new Map<string, Listener>();
  for (const l of all.filter((x) => x.pkg === pkg)) {
    const k = `${l.process}:${l.proto}:${l.port}:${l.scope === "address" ? l.address : l.scope}`;
    if (!by.has(k)) by.set(k, l);
  }
  const rank: Record<Scope, number> = { all: 0, address: 1, local: 2 };
  return [...by.values()].sort((a, b) => a.port - b.port || a.proto.localeCompare(b.proto) || rank[a.scope] - rank[b.scope] || a.address.localeCompare(b.address));
}

/** What one server gave back, as the page reads it. A read that did not finish or did not parse is "not read", never "nothing listens". */
export type ServerExposure =
  // Goal X (#613): `net` holds what the AWS network rules of this server showed, when they were read. It is absent on an older answer.
  | { name: string; read: true; listeners: Listener[]; lines: string[]; net?: NetFacts }
  | { name: string; read: false; message: string };

/** `run` is the answer of the read-only `listeners` command: its status, what it printed and a short reason. */
export function exposureFromRun(name: string, run: { status: string; output: string; error?: string }): ServerExposure {
  if (run.status !== "Success") return { name, read: false, message: `Not read: the listening-sockets read of ${name} did not finish (${run.status}${run.error ? `: ${run.error.slice(0, 160)}` : ""}).` };
  const parsed = parseListeners(run.output);
  if (!parsed.ok) return { name, read: false, message: `Not read: ${parsed.message}` };
  // One line for each (program, protocol, port, scope), as for one package; the same program on IPv4 and IPv6 is one line.
  const lines = [...new Set(parsed.listeners.map(listenerLine))];
  return { name, read: true, listeners: parsed.listeners, lines };
}

/** Listeners whose owning package is not known (no package owns the program, or it is an interpreter whose script is not packaged). A package lookup says how many, so it never claims "no listener" for them. */
export function unownedOf(all: Listener[]): Listener[] {
  return listenersOf(all.filter((l) => l.pkg === undefined).map((l) => ({ ...l, pkg: "" })), "");
}
