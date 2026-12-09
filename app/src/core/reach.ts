// Goal X (#613): what AWS network rules show about one listening port. Pure: it takes the facts that were read (security groups, the
// subnet's network access list, the route, the public address) and says one of four things. It never says "exploitable" or "safe":
// a rule that lets traffic in is not proof that anyone can attack the program, and a rule that blocks IPv4 says nothing about a firewall
// on the server, a load balancer or IPv6. A fact that was not read is named, and the answer is "not known", never "open" or "blocked".
import type { Listener } from "./exposure.ts";

/** One inbound security-group rule for one source (AWS lists one row for each source). `from` and `to` are null for "every port". */
export interface SgRule {
  id: string;
  group: string;
  proto: string;
  from: number | null;
  to: number | null;
  source: { kind: "v4" | "v6" | "group" | "list"; value: string };
}
/** One inbound entry of a network access list. */
export interface NaclEntry { num: number; action: "allow" | "deny"; proto: string; from: number | null; to: number | null; cidr: string }

/** The network facts of one server. `null` means the fact was not read. */
export interface NetFacts {
  groups: string[];
  rules: SgRule[] | null;
  publicIp: boolean | null;
  /** "internet": the default route goes to an internet gateway. "partial": only a narrower range does. "none": no route to a gateway. */
  route: "internet" | "partial" | "none" | null;
  nacl: NaclEntry[] | null;
}

export type ReachState = "open" | "limited" | "blocked" | "not-known";
export interface Reach { state: ReachState; text: string }

/** Said next to every network line: what was and was not read. */
export const REACH_LIMITS =
  "Only AWS network rules were read (security groups, the subnet's route and network access list, the public address) for IPv4. A firewall on the server, a load balancer, a web firewall, IPv6 and the way back were not. This does not say whether the program can be attacked.";

const PROTO: Record<string, string> = { "6": "tcp", "17": "udp", "1": "icmp", "-1": "all" };
const protoOf = (p: string): string => PROTO[p] ?? p.toLowerCase();
const protoMatches = (rule: string, proto: string): boolean => protoOf(rule) === "all" || protoOf(rule) === proto;
const portMatches = (from: number | null, to: number | null, port: number): boolean => from === null || to === null || (from <= port && port <= to);
const INTERNET = "0.0.0.0/0";

/**
 * The first entry (lowest number) of the access list that covers the whole internet for this port. `partial` is a lower-numbered entry for a
 * narrower range that also covers the port: it decides for some addresses only, so the whole-internet answer is not worked out then.
 */
function naclFor(entries: NaclEntry[], proto: string, port: number): { entry?: NaclEntry; partial?: NaclEntry } {
  const hits = [...entries].sort((a, b) => a.num - b.num).filter((e) => protoMatches(e.proto, proto) && portMatches(e.from, e.to, port));
  const at = hits.findIndex((e) => e.cidr === INTERNET);
  return at < 0 ? {} : { entry: hits[at], partial: hits.slice(0, at)[0] };
}

/** Was any network fact read for this server? A server whose every read failed has none, and the page must not say that rules were read. */
export const netRead = (f: NetFacts | undefined): boolean => !!f && (!!f.rules || !!f.route || !!f.nacl || f.publicIp !== null);

/** A range so wide (a /7 or wider) that a few of them together can cover the whole internet. */
const veryWide = (cidr: string): boolean => cidr !== INTERNET && Number(cidr.split("/")[1] ?? 32) <= 7;

/** What the network rules show for one listener, for IPv4. */
export function reachOf(l: Pick<Listener, "proto" | "port" | "scope">, f: NetFacts): Reach {
  const what = `${l.proto} ${l.port}`;
  if (l.scope === "local") return { state: "blocked", text: `${what} listens on this machine only, so a network rule is not what keeps it out.` };
  if (!f.rules) return { state: "not-known", text: `Not known for ${what}: the security group rules were not read.` };
  const match = f.rules.filter((r) => protoMatches(r.proto, l.proto) && portMatches(r.from, r.to, l.port));
  const v4 = match.filter((r) => r.source.kind !== "v6");
  if (!v4.length) return { state: "blocked", text: `No inbound rule of ${f.groups.join(", ") || "the server's security groups"} allows ${what} from IPv4 addresses.` };
  const wide = v4.filter((r) => r.source.kind === "v4" && r.source.value === INTERNET);
  if (!wide.length) {
    const broad = v4.find((r) => r.source.kind === "v4" && veryWide(r.source.value));
    if (broad) return { state: "not-known", text: `Not known for ${what}: rule ${broad.id} allows ${broad.source.value}, a range so wide that the rules together may cover the whole internet.` };
    // A prefix list can hold the whole internet and its entries are not read: not known, never "not the whole internet".
    const list = v4.find((r) => r.source.kind === "list");
    if (list) return { state: "not-known", text: `Not known for ${what}: rule ${list.id} allows a prefix list, and its entries were not read.` };
    const who = [...new Set(v4.map((r) => r.source.value))].join(", ");
    return { state: "limited", text: `Only ${who} may reach ${what}: rule ${v4.map((r) => r.id).join(", ")}. Not the whole internet.` };
  }
  const rule = wide[0].id;
  if (f.publicIp === null) return { state: "not-known", text: `Not known for ${what}: rule ${rule} allows the whole internet, but whether the server has a public address was not read.` };
  if (!f.publicIp) return { state: "blocked", text: `The server has no public IPv4 address, although rule ${rule} allows the whole internet to ${what}.` };
  if (f.route === null) return { state: "not-known", text: `Not known for ${what}: rule ${rule} allows the whole internet, but the subnet's route was not read.` };
  if (f.route === "partial") return { state: "not-known", text: `Not known for ${what}: rule ${rule} allows the whole internet, but the subnet routes only part of it to an internet gateway.` };
  if (f.route === "none") return { state: "blocked", text: `The subnet has no route to an internet gateway, although rule ${rule} allows the whole internet to ${what}.` };
  if (!f.nacl) return { state: "not-known", text: `Not known for ${what}: rule ${rule} allows the whole internet, but the network access list was not read.` };
  const { entry: acl, partial } = naclFor(f.nacl, l.proto, l.port);
  if (!acl) return { state: "not-known", text: `Not known for ${what}: no entry of the network access list covers it.` };
  if (partial) return { state: "not-known", text: `Not known for ${what}: access list rule ${partial.num} covers only part of the internet, so the whole-internet answer is not worked out.` };
  if (acl.action === "deny") return { state: "blocked", text: `Network access list rule ${acl.num} denies ${what}, although rule ${rule} allows the whole internet.` };
  return { state: "open", text: `The network rules let the whole internet reach ${what}: rule ${rule} allows 0.0.0.0/0, the subnet routes to an internet gateway, access list rule ${acl.num} allows it.` };
}

// ---------- reading what AWS says ----------

/** The AWS answers, as the CLI prints them (only the fields that are read). */
export interface RawNet {
  instance: { publicIp: string | null; subnet: string; groups: string[] } | null;
  rules: { SecurityGroupRules?: { SecurityGroupRuleId?: string; GroupId?: string; IsEgress?: boolean; IpProtocol?: string; FromPort?: number; ToPort?: number;
    CidrIpv4?: string; CidrIpv6?: string; PrefixListId?: string; ReferencedGroupInfo?: { GroupId?: string } }[] } | null;
  acls: { NetworkAcls?: { Entries?: { CidrBlock?: string; Egress?: boolean; PortRange?: { From?: number; To?: number }; Protocol?: string; RuleAction?: string; RuleNumber?: number }[];
    Associations?: { SubnetId?: string }[] }[] } | null;
  routes: { RouteTables?: { Routes?: { DestinationCidrBlock?: string; GatewayId?: string; State?: string }[]; Associations?: { SubnetId?: string; Main?: boolean }[] }[] } | null;
}

/** Turns what AWS said into facts. Anything that is absent or odd stays "not read" (null): it is never taken as "no rule". */
export function netFactsFrom(raw: RawNet): NetFacts {
  const inst = raw.instance;
  const groups = inst?.groups ?? [];
  const list = raw.rules?.SecurityGroupRules;
  let rules: SgRule[] | null = null;
  if (Array.isArray(list) && groups.length) {
    rules = [];
    for (const r of list) {
      if (r.IsEgress !== false || !r.GroupId || !groups.includes(r.GroupId) || typeof r.IpProtocol !== "string") continue;
      const all = r.IpProtocol === "-1";
      const source = r.CidrIpv4 ? { kind: "v4" as const, value: r.CidrIpv4 } : r.CidrIpv6 ? { kind: "v6" as const, value: r.CidrIpv6 }
        : r.ReferencedGroupInfo?.GroupId ? { kind: "group" as const, value: "another security group" } : r.PrefixListId ? { kind: "list" as const, value: "a prefix list" } : null;
      if (!source || typeof r.SecurityGroupRuleId !== "string") { rules = null; break; }
      rules.push({ id: r.SecurityGroupRuleId, group: r.GroupId, proto: r.IpProtocol, from: all || r.FromPort === undefined || r.FromPort < 0 ? null : r.FromPort,
        to: all || r.ToPort === undefined || r.ToPort < 0 ? null : r.ToPort, source });
    }
  }
  const subnet = inst?.subnet ?? "";
  const acl = (raw.acls?.NetworkAcls ?? []).find((a) => (a.Associations ?? []).some((x) => x.SubnetId === subnet));
  const nacl: NaclEntry[] | null = acl?.Entries
    ? acl.Entries.filter((e) => e.Egress === false && typeof e.RuleNumber === "number" && typeof e.CidrBlock === "string" && typeof e.Protocol === "string" && (e.RuleAction === "allow" || e.RuleAction === "deny"))
      .map((e) => ({ num: e.RuleNumber as number, action: e.RuleAction as "allow" | "deny", proto: e.Protocol as string,
        from: e.PortRange?.From ?? null, to: e.PortRange?.To ?? null, cidr: e.CidrBlock as string }))
    : null;
  const tables = raw.routes?.RouteTables;
  let route: NetFacts["route"] = null;
  if (Array.isArray(tables) && subnet) {
    const table = tables.find((t) => (t.Associations ?? []).some((x) => x.SubnetId === subnet)) ?? tables.find((t) => (t.Associations ?? []).some((x) => x.Main));
    if (table?.Routes) {
      const out = table.Routes.filter((r) => r.State === "active" && /^igw-/.test(r.GatewayId ?? ""));
      route = out.some((r) => r.DestinationCidrBlock === INTERNET) ? "internet" : out.length ? "partial" : "none";
    }
  }
  return { groups, rules, publicIp: inst ? !!inst.publicIp : null, route, nacl };
}

/** One line group for each listener of a package on one server (what the network rules show), in the order the listeners come. */
export function reachLines(listeners: readonly Pick<Listener, "proto" | "port" | "scope">[], f: NetFacts): Reach[] {
  const seen = new Set<string>();
  return listeners.filter((l) => !seen.has(`${l.proto}:${l.port}:${l.scope}`) && !!seen.add(`${l.proto}:${l.port}:${l.scope}`)).map((l) => reachOf(l, f));
}
