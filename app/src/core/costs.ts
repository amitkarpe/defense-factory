// Cost and tidy-up (Goal 10): what costs money for nothing in the lab account, in dollars, and the tidy-up of
// this project's own leftovers. Pure logic. The bridge reads AWS and runs the two fixed delete operations.

import { isOwn } from "./labname.ts";
import type { Approval } from "./ledger.ts";
import { plural } from "./plural.ts";
import { isSampleProof } from "./sample.ts";

/** List prices for ap-southeast-1, in USD, from the AWS Price List API (read 11 Nov 2026). An estimate, not a bill. */
export const PRICE = {
  disk: { gp3: 0.096, gp2: 0.12 } as Record<string, number>,
  /** For a disk type that is not in the list. */
  diskOther: 0.1,
  /** Per GiB-month of snapshot data. AWS bills only the blocks that changed, so the full size is the most it can cost. */
  snapshot: 0.05,
  /** A public IPv4 address, per month (USD 0.005 an hour, 730 hours). */
  address: 3.65,
};

export type WasteKind = "disk" | "snapshot" | "stopped-server" | "address" | "old-image";
/** An image this old is likely forgotten. Its snapshots still cost. */
export const OLD_IMAGE_DAYS = 90;
export interface Tag { Key: string; Value: string }
export interface RawVolume { id: string; state: string; size: number; type: string; created: string; tags?: Tag[] | null }
export interface RawSnapshot { id: string; size: number; start: string; tags?: Tag[] | null }
export interface RawServer { id: string; state: string; launched: string; tags?: Tag[] | null; volumes?: string[] | null }
export interface RawAddress { id: string; associated: boolean; tags?: Tag[] | null }
export interface RawImage { id: string; name?: string | null; created?: string | null; snapshots?: (string | null)[] | null; tags?: Tag[] | null }
export interface RawCosts { volumes: RawVolume[]; snapshots: RawSnapshot[]; servers: RawServer[]; addresses: RawAddress[]; images: RawImage[] }

/** One thing that costs money and looks unused. `ref` names the resource for a delete; it stays in the bridge. */
export interface Waste {
  kind: WasteKind;
  /** The Name tag, when there is one. Never an identifier. */
  name: string;
  size?: number;
  type?: string;
  created?: string;
  /** USD a month. For a snapshot: the most it can cost. */
  monthly: number;
  upTo: boolean;
  /** True when the resource carries this project's tag. */
  ours: boolean;
  /** True when the page can delete it after Approve: ours, and a disk or a snapshot. */
  can: boolean;
  ref: string;
}

const tag = (tags: Tag[] | null | undefined, key: string) => tags?.find((t) => t.Key === key)?.Value ?? "";
/** Ours: this project's tag, and in the lab also this lab's tag (Goal 19), so one lab never deletes another lab's leftover. */
const isOursIn = (lab?: string) => (tags: Tag[] | null | undefined) => isOwn(tags, lab ? { name: lab } : undefined);
const cents = (n: number) => Math.round(n * 100) / 100;
const diskCost = (v: { size: number; type: string }) => cents(v.size * (PRICE.disk[v.type] ?? PRICE.diskOther));
const LABEL: Record<WasteKind, string> = { disk: "A disk that no server uses", snapshot: "A snapshot that no image uses", "stopped-server": "A stopped server that still pays for its disks", address: "A public address that nothing uses",
  "old-image": "An image older than 90 days, and its snapshots" };
export const wasteLabel = (kind: WasteKind) => LABEL[kind];

/**
 * What looks unused: a disk with no server, a snapshot with no image, a stopped server (its disks still cost), a public address with no use,
 * an image older than 90 days (its snapshots still cost).
 * Only a disk or a snapshot with this project's tag can be deleted here. Everything else is a list for a person.
 */
export function findWaste(raw: RawCosts, now = new Date(), lab?: string): Waste[] {
  const isOurs = isOursIn(lab);
  const out: Waste[] = [];
  const named = (tags: Tag[] | null | undefined, kind: WasteKind) => tag(tags, "Name") || (kind === "disk" ? "a disk with no name" : kind === "snapshot" ? "a snapshot with no name" : kind === "address" ? "an address with no name" : kind === "old-image" ? "an image with no name" : "a server with no name");
  for (const v of raw.volumes) {
    if (v.state !== "available") continue;
    out.push({ kind: "disk", name: named(v.tags, "disk"), size: v.size, type: v.type, created: v.created, monthly: diskCost(v), upTo: false, ours: isOurs(v.tags), can: isOurs(v.tags), ref: v.id });
  }
  const inImage = new Set(raw.images.flatMap((i) => i.snapshots ?? []).filter(Boolean));
  for (const s of raw.snapshots) {
    if (inImage.has(s.id)) continue;
    out.push({ kind: "snapshot", name: named(s.tags, "snapshot"), size: s.size, created: s.start, monthly: cents(s.size * PRICE.snapshot), upTo: true, ours: isOurs(s.tags), can: isOurs(s.tags), ref: s.id });
  }
  const sizeOf = new Map(raw.volumes.map((v) => [v.id, v]));
  for (const i of raw.servers) {
    if (i.state !== "stopped") continue;
    const disks = (i.volumes ?? []).map((id) => sizeOf.get(id)).filter((v): v is RawVolume => !!v);
    out.push({ kind: "stopped-server", name: named(i.tags, "stopped-server"), size: disks.reduce((n, v) => n + v.size, 0), created: i.launched,
      monthly: cents(disks.reduce((n, v) => n + diskCost(v), 0)), upTo: false, ours: isOurs(i.tags), can: false, ref: i.id });
  }
  for (const a of raw.addresses) {
    if (a.associated) continue;
    out.push({ kind: "address", name: named(a.tags, "address"), monthly: PRICE.address, upTo: false, ours: isOurs(a.tags), can: false, ref: a.id });
  }
  const snapSize = new Map(raw.snapshots.map((s) => [s.id, s.size]));
  for (const i of raw.images) {
    if (!i.created || Number.isNaN(Date.parse(i.created)) || now.getTime() - Date.parse(i.created) < OLD_IMAGE_DAYS * 24 * 3600 * 1000) continue;
    const size = (i.snapshots ?? []).reduce((n: number, id) => n + (id ? snapSize.get(id) ?? 0 : 0), 0);
    out.push({ kind: "old-image", name: tag(i.tags, "Name") || i.name || named(i.tags, "old-image"), size, created: i.created, monthly: cents(size * PRICE.snapshot), upTo: true, ours: isOurs(i.tags), can: false, ref: i.id });
  }
  return out.sort((a, b) => Number(b.can) - Number(a.can) || b.monthly - a.monthly || a.name.localeCompare(b.name));
}

/** How many resources of each kind miss the owner tag or the project tag. Such a resource has no owner to ask. */
export function tagGaps(raw: RawCosts): { kind: string; missing: number; of: number }[] {
  const gap = (tags: Tag[] | null | undefined) => !(tag(tags, "owner") && tag(tags, "project"));
  return [
    { kind: "servers", rows: raw.servers }, { kind: "disks", rows: raw.volumes }, { kind: "snapshots", rows: raw.snapshots }, { kind: "images", rows: raw.images },
  ].map(({ kind, rows }) => ({ kind, missing: rows.filter((r) => gap(r.tags)).length, of: rows.length }));
}

export const usd = (n: number) => `USD ${n.toFixed(2)}`;
export const monthly = (list: Waste[]) => cents(list.reduce((n, w) => n + w.monthly, 0));

/** One line for the page and the Audit tab. */
export function wasteSummary(list: Waste[]): string {
  if (!list.length) return "Nothing looks unused. No money goes to leftovers.";
  const mine = list.filter((w) => w.can);
  return `Up to ${usd(monthly(list))} a month goes to ${plural(list.length, "thing")} that ${list.length === 1 ? "looks" : "look"} unused. `
    + (mine.length ? `${plural(mine.length, "leftover")} of this project can be deleted here: ${usd(monthly(mine))} a month.` : "None of them is a leftover of this project.");
}

/** The leftovers the page can delete: this project's own. Disks first, then snapshots. */
export const tidyTargets = (list: Waste[]): Waste[] => list.filter((w) => w.can).sort((a, b) => a.kind.localeCompare(b.kind) || a.ref.localeCompare(b.ref));
/** A short text that names the exact set. Approve covers this set and nothing else. */
export const tidySetText = (targets: Waste[]): string => targets.map((w) => `${w.kind}|${w.ref}`).sort().join("\n");

export type TidyStatus = "waiting" | "deleting" | "deleted" | "failed" | "unknown" | "not-started";
export interface TidyResult { kind: WasteKind; name: string; size?: number; monthly: number; status: TidyStatus; note: string }

/** The proof of one approved tidy-up: what was deleted, what AWS says after, and the money saved each month. */
export interface TidyProof {
  results: TidyResult[];
  /** Read back from AWS after the deletes: how many of the approved leftovers are still there. */
  left: number;
  startedAt: string;
  finishedAt: string;
  approver: string;
  approval: Approval;
  doer: string;
  reviewer: string;
}

export const saved = (proof: Pick<TidyProof, "results">) => cents(proof.results.filter((r) => r.status === "deleted").reduce((n, r) => n + r.monthly, 0));
export const tidyProofOk = (proof: Pick<TidyProof, "results" | "left">) => proof.results.every((r) => r.status === "deleted") && proof.left === 0;

/** On sample data the headline says "(sample)" and not "AWS read back": nothing was read from AWS. */
export function tidyOutcome(proof: Pick<TidyProof, "results" | "left"> & { doer?: string }): string {
  const done = proof.results.filter((r) => r.status === "deleted").length, total = proof.results.length;
  const head = done === total ? `${plural(total, "leftover")} deleted` : `Stopped. ${done} of ${plural(total, "leftover")} deleted`;
  const sample = isSampleProof(proof);
  return `${head}${sample ? " (sample)" : ""}. ${sample ? "Read back" : "AWS read back"}: ${proof.left === 0 ? "all of them are gone" : `${proof.left} still there`}. Saves up to ${usd(saved(proof))} a month.`;
}
