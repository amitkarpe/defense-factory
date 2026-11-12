// The monthly image (Goal 7): a fully patched server image, made from lab server a,
// and the proof of one replace or one roll-back. Pure logic. The bridge reads AWS and runs the fixed operations.

import type { Approval } from "./ledger.ts";
import type { PatchState } from "./patching.ts";
import { FLEET_LETTERS } from "./labname.ts";
import { plural } from "./plural.ts";
import { isSampleProof } from "./sample.ts";

/** How the page names the image that the lab stack starts from. This project never changes or deletes it. */
export const BASE = "base image";
/** A server that runs from an image that is not the base image and not one of ours. Never a target. */
export const OTHER = "another image";
export const IMAGE_NAME = /^defense-factory-image-\d{8}-\d{6}$/;
/** The images the page lists and may use: the ones it makes itself (above) and the ones EC2 Image Builder makes (defense-factory-image-ib-<build date>, lab/imagebuilder.yaml). The page only makes names of the first kind. */
export const LISTED_IMAGE_NAME = /^defense-factory-image-(\d{8}-\d{6}|ib-[0-9A-Za-z._-]{1,60})$/;
/** Images are named by the time they were made (UTC): defense-factory-image-20261111-031500. */
export function imageName(now = new Date()): string {
  return `defense-factory-image-${now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}`;
}

/** One image that this project made. Names only: the identifier stays in the bridge. */
export interface LabImage {
  name: string;
  createdAt: string;
  state: "pending" | "available" | "failed";
  /** The server it was made from. */
  builder: string;
  /** Approved patches that were installed on the builder when the image was made. None was missing. */
  installed: number;
  /** Running servers that were started from it. */
  usedBy: string[];
}

/** One server and the image it runs from: an image name, BASE or OTHER. */
export interface ServerImage { server: string; image: string; launched?: string; patch?: PatchState; kernel?: string }

const newestFirst = (a: LabImage, b: LabImage) => b.createdAt.localeCompare(a.createdAt);

/** The newest image that is ready to use. */
export function newestImage(images: LabImage[]): LabImage | undefined {
  return images.filter((i) => i.state === "available").sort(newestFirst)[0];
}

/** Old images: no server runs from them, and they are not the newest ready one. A failed image is always old. */
export function deletable(images: LabImage[]): string[] {
  const newest = newestImage(images)?.name;
  return images.filter((i) => i.state !== "pending" && i.usedBy.length === 0 && i.name !== newest).sort(newestFirst).map((i) => i.name);
}

/** The builder is lab server a. */
export const builderOf = (servers: string[]): string | undefined => servers.find((s) => s.endsWith("-a"));

/** Why an image cannot be made now, or "" when it can. The image must be fully patched: weekly patching comes first. */
export function cannotMake(builder: PatchState | undefined): string {
  if (!builder) return "Lab server a is not running.";
  if (!builder.operation) return "Server a was not scanned yet. Scan it in Weekly patching first.";
  if (builder.missing > 0 || builder.failed > 0) return `Server a misses ${plural(builder.missing + builder.failed, "patch")}. Do the weekly patching first.`;
  return "";
}

/**
 * A replace or roll-back needs every server of the fleet (a to the stack's size) running. A stopped or missing one is not skipped, because the
 * others would change and the fleet would be half done. Returns the plain sentence that refuses, or "" when all are there.
 */
export function missingMembers(fleet: number, running: readonly (string | null)[]): string {
  const missing = FLEET_LETTERS.slice(0, fleet).filter((l) => !running.includes(l));
  if (!missing.length) return "";
  return `${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} not running; start ${missing.length > 1 ? "them" : "it"} or shrink the fleet first. Nothing was changed.`;
}

/** The servers to replace, in order: the builder (server a) goes last. A server on an image that is not ours is never a target. */
export function replaceTargets(servers: ServerImage[], image: string): ServerImage[] {
  const builder = builderOf(servers.map((s) => s.server));
  return servers.filter((s) => s.image !== image && s.image !== OTHER)
    .sort((a, b) => Number(a.server === builder) - Number(b.server === builder) || a.server.localeCompare(b.server));
}

export function imageSummary(servers: ServerImage[], images: LabImage[]): string {
  if (!servers.length) return "No lab server is running.";
  if (images.some((i) => i.state === "pending")) return "An image is being made.";
  const newest = newestImage(images);
  if (!newest) return "No image yet.";
  const behind = servers.filter((s) => s.image !== newest.name).length;
  if (!behind) return `${plural(servers.length, "server")} ${servers.length === 1 ? "runs" : "run"} from the newest image.`;
  return `The newest image is ready. ${plural(behind, "server")} ${behind === 1 ? "does" : "do"} not run from it yet.`;
}

export type ReplaceStatus = "waiting" | "replacing" | "checking" | "replaced" | "failed" | "unknown" | "not-started";
export interface ReplaceResult { server: string; from: string; to: string; status: ReplaceStatus; note: string }

/** The result of one monthly image copy (Goal 32): the record of the type "monthly-image" is made from it. `ok`: the image is available. `online`: the builder was online again. */
export interface ImageMade { image: string; ok: boolean; online: boolean; finishedAt: string }

/** The proof of one approved replace, or of one roll-back: each server's image and patch state before and after. */
export interface ImageProof {
  kind: "replace" | "roll-back";
  /** The image that was approved. On a roll-back: the images from before. */
  image: string;
  results: ReplaceResult[];
  before: ServerImage[];
  after: ServerImage[];
  startedAt: string;
  finishedAt: string;
  approver: string;
  approval: Approval;
  doer: string;
  reviewer: string;
}

/**
 * The health check of a new server, after it is online: what its own patch scan says.
 * A server from the new image must miss nothing and wait for no restart. After a roll-back the old image
 * may miss patches (that is why it is old), so only a failed patch is a problem there.
 */
export function healthProblem(kind: ImageProof["kind"], state: PatchState | undefined): string {
  if (!state?.operation) return "The patch scan of the new server gave no result.";
  if (state.failed > 0) return `${plural(state.failed, "patch")} failed on the new server.`;
  if (kind === "roll-back") return "";
  if (state.missing > 0) return `The new server misses ${plural(state.missing, "patch")}.`;
  if (state.restartPending > 0) return `The new server waits for a restart for ${plural(state.restartPending, "patch")}.`;
  return "";
}

/** The outcome line, for the page and the Audit tab. */
export function imageOutcome(proof: Pick<ImageProof, "kind" | "results"> & { doer?: string }): string {
  const done = proof.results.filter((r) => r.status === "replaced").length;
  const total = proof.results.length;
  const verb = proof.kind === "replace" ? "Replaced" : "Rolled back";
  const sample = isSampleProof(proof) ? " (sample)" : "";
  if (done === total) return `${verb} and checked ${plural(total, "server")}, one at a time${sample}.`;
  const stopped = proof.results.find((r) => r.status === "failed" || r.status === "unknown");
  return `Stopped. ${done} of ${plural(total, "server")} ${proof.kind === "replace" ? "replaced" : "rolled back"}${stopped ? `; ${stopped.server} needs a look` : ""}${sample}.`;
}

/** What a roll-back of this replace would do: every server that may have changed goes back to the image it had. The newest change goes back first. */
export function rollbackTargets(proof: ImageProof | undefined): { server: string; to: string }[] {
  if (!proof || proof.kind !== "replace") return [];
  return proof.results.filter((r) => r.status !== "not-started" && r.status !== "waiting" && r.from !== r.to && r.from !== OTHER)
    .map((r) => ({ server: r.server, to: r.from })).reverse();
}
