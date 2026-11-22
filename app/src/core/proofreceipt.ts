// A PF proof receipt, version 1 (Goal L, milestone 1, Issue #569). Pure, no node: module (the console page bundles it).
// CONTEXT, NEVER A CALL: nothing here returns a call or a recommendation, and nothing here can change Patch now / Plan / Defer,
// the Goal 8 clock, a deferral or an Approve. The parser refuses what it cannot read; the binder says "this asset" only on an
// exact identity (a proof about another image, server or version is never shown against this asset).
// Contract and provenance: docs/contracts/pf-receipt/CONTRACT.md. No PF code is used.

export type Proof = "positive" | "negative" | "inconclusive";
export type RemediationState = "fixed" | "not-fixed" | "unknown";
export type ReceiptTarget =
  | { kind: "server"; account: string; region: string; name: string; package?: string; version?: string }
  | { kind: "image"; repository: string; digest: string };
export interface Receipt {
  version: 1;
  source: { product: "PF"; repository: string; commit: string };
  cves: string[];
  target: ReceiptTarget;
  observedAt: string;
  proof: Proof;
  remediation: { state: RemediationState; at?: string };
  evidenceRef: string;
  /** Carried as given. Absent means unknown: it is never read as "not listed" or as 0. */
  kev?: "yes" | "no" | "unknown";
  kevRevision?: string;
  epss?: number | null;
  epssDay?: string;
}

/** The most text of a receipt file that is read. */
export const RECEIPT_MAX_CHARS = 64 * 1024;
export const RECEIPT_NOTE = "A proof receipt is context from another product. It is not a call: it changes no call, no clock, no deferral and no Approve.";

type Parsed = { ok: true; receipt: Receipt } | { ok: false; message: string };
const no = (what: string): Parsed => ({ ok: false, message: `Receipt not read: ${what}` });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 200): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
/** A real calendar day (Date.parse alone would accept 2026-02-30 and move it to March). */
const day = (v: unknown): v is string => {
  const m = typeof v === "string" ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
};
/** A real RFC 3339 date-time with a zone: a day alone is not a time. */
const time = (v: unknown): v is string => {
  const m = typeof v === "string" ? /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|[+-](\d\d):(\d\d))$/.exec(v) : null;
  if (!m || !day(m[1])) return false;
  return Number(m[2]) < 24 && Number(m[3]) < 60 && Number(m[4]) < 60 && (m[5] === undefined || (Number(m[5]) < 24 && Number(m[6]) < 60));
};

export function parseReceiptText(raw: string): Parsed {
  if (typeof raw !== "string" || raw.length > RECEIPT_MAX_CHARS) return no("the file is too large.");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return no("it is not complete JSON, so it may be cut.");
  }
  return parseReceipt(value);
}

export function parseReceipt(v: unknown): Parsed {
  if (!isObj(v)) return no("it is not an object.");
  if (v.version !== 1) return no("the version is not 1.");
  const s = v.source;
  if (!isObj(s) || s.product !== "PF" || !text(s.repository) || !text(s.commit)) return no("the source (product PF, repository, commit) is missing or wrong.");
  const cves = v.cves;
  if (!Array.isArray(cves) || cves.length < 1 || cves.length > 50 || !cves.every((c) => typeof c === "string" && /^CVE-\d{4}-\d{4,7}$/i.test(c)) || new Set(cves.map((c) => (c as string).toUpperCase())).size !== cves.length)
    return no("the CVE list is empty, too long, repeated or has a wrong number.");
  const t = v.target;
  if (!isObj(t)) return no("it has no target identity.");
  let target: ReceiptTarget;
  if (t.kind === "server") {
    if (!text(t.account, 64) || !text(t.region, 64) || !text(t.name, 128)) return no("a server target needs account, region and name.");
    if ((t.package !== undefined && !text(t.package)) || (t.version !== undefined && !text(t.version))) return no("the package or version of the target is not text.");
    target = { kind: "server", account: t.account, region: t.region, name: t.name, ...(t.package !== undefined ? { package: t.package as string } : {}), ...(t.version !== undefined ? { version: t.version as string } : {}) };
  } else if (t.kind === "image") {
    if (!text(t.repository, 300)) return no("an image target needs a repository.");
    if (typeof t.digest !== "string" || !/^sha256:[0-9a-f]{64}$/.test(t.digest)) return no("an image target needs a sha256 digest, and a tag is not an identity.");
    target = { kind: "image", repository: t.repository, digest: t.digest };
  } else return no("the target is neither a server nor an image.");
  if (!time(v.observedAt)) return no("the observation time is not a time.");
  if (v.proof !== "positive" && v.proof !== "negative" && v.proof !== "inconclusive") return no("the proof is not positive, negative or inconclusive.");
  const r = v.remediation;
  if (!isObj(r) || (r.state !== "fixed" && r.state !== "not-fixed" && r.state !== "unknown")) return no("the remediation state is missing or wrong.");
  if (r.at !== undefined && !time(r.at)) return no("the remediation time is not a time.");
  // A positive proof observed AFTER the claimed fix contradicts "fixed": refused, never shown as history.
  if (v.proof === "positive" && r.state === "fixed" && typeof r.at === "string" && Date.parse(r.at) < Date.parse(v.observedAt)) return no("a positive proof was observed after the claimed fix.");
  if (!text(v.evidenceRef, 300)) return no("it names no evidence.");
  if (v.kev !== undefined && v.kev !== "yes" && v.kev !== "no" && v.kev !== "unknown") return no("KEV is not yes, no or unknown.");
  if (v.kevRevision !== undefined && !text(v.kevRevision)) return no("the KEV revision is not text.");
  if (v.epss !== undefined && v.epss !== null && !(typeof v.epss === "number" && v.epss >= 0 && v.epss <= 1)) return no("EPSS is not null or a number from 0 to 1.");
  if (v.epssDay !== undefined && !day(v.epssDay)) return no("the EPSS day is not a day.");
  return {
    ok: true,
    receipt: {
      version: 1,
      source: { product: "PF", repository: s.repository, commit: s.commit },
      cves: (cves as string[]).map((c) => c.toUpperCase()),
      target,
      observedAt: v.observedAt,
      proof: v.proof,
      remediation: { state: r.state, ...(r.at !== undefined ? { at: r.at as string } : {}) },
      evidenceRef: v.evidenceRef,
      ...(v.kev !== undefined ? { kev: v.kev } : {}),
      ...(v.kevRevision !== undefined ? { kevRevision: v.kevRevision as string } : {}),
      ...(v.epss !== undefined ? { epss: v.epss as number | null } : {}),
      ...(v.epssDay !== undefined ? { epssDay: v.epssDay as string } : {}),
    },
  };
}

/** The asset a person is looking at. A server's package version is given only when it is known. */
export type Asset =
  | { kind: "server"; account: string; region: string; name: string; package?: string; version?: string }
  | { kind: "image"; repository: string; digest: string };
export type Binding = "this-asset" | "different-target" | "not-enough";
export interface Bound {
  binding: Binding;
  reason: string;
  /** A proof of a flaw that was fixed since: shown as history, never as a current finding. */
  historical: boolean;
}

/** Exact identity or nothing. It returns no call and no recommendation, by its type. */
export function bindReceipt(receipt: Receipt, asset: Asset): Bound {
  const historical = receipt.remediation.state === "fixed";
  const out = (binding: Binding, reason: string): Bound => ({ binding, reason, historical: binding === "this-asset" && historical });
  const t = receipt.target;
  if (t.kind !== asset.kind) return out("different-target", "The receipt is about a different kind of asset.");
  if (t.kind === "image" && asset.kind === "image") {
    if (t.repository !== asset.repository) return out("different-target", "The receipt is about another image repository.");
    if (t.digest !== asset.digest) return out("different-target", "The receipt is about another digest of this image.");
    return out("this-asset", "Same repository and same digest.");
  }
  if (t.kind === "server" && asset.kind === "server") {
    if (t.account !== asset.account || t.region !== asset.region) return out("different-target", "The receipt is about a server in another account or region.");
    if (t.name !== asset.name) return out("different-target", "The receipt is about another server.");
    // Each optional field the receipt names is compared by itself. A definite difference wins; a named field that the asset cannot tell is "not enough".
    const named: [string | undefined, string | undefined][] = [[t.package, asset.package], [t.version, asset.version]];
    if (named.some(([want, have]) => want !== undefined && have !== undefined && want !== have))
      return out("different-target", "The receipt is about another package or version than the one on this server now.");
    if (named.some(([want, have]) => want !== undefined && have === undefined))
      return out("not-enough", "The receipt names a package or version that this server's record does not give here.");
    return out("this-asset", "Same account, region and server name.");
  }
  return out("not-enough", "The asset could not be compared.");
}

const PROOF_WORDS: Record<Proof, string> = { positive: "the flaw was shown to work", negative: "the flaw was not shown to work", inconclusive: "the probe did not settle it" };
const FIX_WORDS: Record<RemediationState, string> = { fixed: "fixed since", "not-fixed": "not fixed", unknown: "fix state not known" };
/** One plain line for a receipt that binds to this asset. */
export function receiptLine(r: Receipt, b: Bound): string {
  return `PF proof observed ${r.observedAt.slice(0, 10)} (${r.cves.join(", ")}): ${PROOF_WORDS[r.proof]}; ${FIX_WORDS[r.remediation.state]}${b.historical ? " (history, not a current finding)" : ""}.`;
}
