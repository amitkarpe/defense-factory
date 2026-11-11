// The product register: what we use, and who patches it. It answers one question for a notice row
// that the scanner has no finding for: is this hosted for us, ours to patch by hand, or not ours at all?
// Pure and bounded: no network, no file system. The file is untrusted input.

import { verdictFor } from "./release.ts";

export type PatchedBy = "vendor" | "us";

export interface Product {
  name: string;
  /** Other names the same product goes by in notices. */
  also: string[];
  /** Parts of the product that notices name on their own, such as libraries. */
  parts: string[];
  /** The version we run, as a person wrote it in the register (Goal 18). Absent: not known. */
  version?: string;
  /** The version of a part that we use: "lodash" -> "4.17.20". */
  partVersions?: Record<string, string>;
  patchedBy: PatchedBy;
  owner: string;
  note: string;
}

export interface Register { products: Product[]; problems: string[] }

/** What the register says about one row. The scanner's "fix" is decided elsewhere, before this is asked. */
export type RegisterOutcome = "hosted" | "person" | "not-ours" | "safe";
export interface RegisterAnswer { outcome: RegisterOutcome; product?: Product; /** One plain sentence for the page and the record. */ reason: string }

export const MAX_REGISTER_BYTES = 256 * 1024;
export const MAX_PRODUCTS = 500;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._+@/()-]{0,79}$/u;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const names = (value: unknown) => (Array.isArray(value) ? value.slice(0, 20).map((v) => text(v, 80)).filter((v) => NAME.test(v)) : []);
const VERSION = /^v?\d+(\.\d+){0,3}[A-Za-z0-9.+~_-]{0,20}$/;
const version = (value: unknown) => { const v = text(value, 40); return VERSION.test(v) ? v : ""; };
/** Parts as names, or as { name, version } when the register says which version we use. */
function parts(value: unknown): { names: string[]; versions: Record<string, string> } {
  const out = { names: [] as string[], versions: {} as Record<string, string> };
  for (const p of Array.isArray(value) ? value.slice(0, 20) : []) {
    const name = text(typeof p === "string" ? p : (p as { name?: unknown } | null)?.name, 80);
    if (!NAME.test(name)) continue;
    out.names.push(name);
    const v = typeof p === "string" ? "" : version((p as { version?: unknown }).version);
    if (v) out.versions[name] = v;
  }
  return out;
}

/** Reads the register file. A line that cannot be used is skipped and reported; it never stops the rest. */
export function parseRegister(raw: string): Register {
  if (raw.length > MAX_REGISTER_BYTES) return { products: [], problems: ["The product register is larger than 256 KB."] };
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { products: [], problems: ["The product register is not valid JSON."] }; }
  const list = (data as { products?: unknown } | null)?.products;
  if (!Array.isArray(list)) return { products: [], problems: ["The product register has no \"products\" list."] };
  const products: Product[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, row] of list.slice(0, MAX_PRODUCTS).entries()) {
    const r = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const name = text(r.name, 80);
    if (!NAME.test(name)) { problems.push(`Line ${i + 1}: the name is missing or not usable.`); continue; }
    if (r.patchedBy !== "vendor" && r.patchedBy !== "us") { problems.push(`${name}: "patchedBy" must be "vendor" or "us".`); continue; }
    if (seen.has(key(name))) { problems.push(`${name}: listed twice. The first line is used.`); continue; }
    seen.add(key(name));
    const part = parts(r.parts), ours = version(r.version);
    if (r.version !== undefined && !ours) problems.push(`${name}: the version "${text(r.version, 40)}" is not a version number. It is not used.`);
    products.push({ name, also: names(r.also), parts: part.names, patchedBy: r.patchedBy, owner: text(r.owner, 80), note: text(r.note, 200),
      ...(ours ? { version: ours } : {}), ...(Object.keys(part.versions).length ? { partVersions: part.versions } : {}) });
  }
  if (list.length > MAX_PRODUCTS) problems.push(`Only the first ${MAX_PRODUCTS} products were read.`);
  return { products, problems };
}

/** A name as plain words: lower case, anything that is not a letter or digit becomes a space. */
function key(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** True when `words` holds `name` as whole words: "citrix netscaler adc" holds "netscaler", not "net". */
const holds = (words: string, name: string) => name !== "" && ` ${words} `.includes(` ${name} `);

/**
 * What the register says about a product or package name from a notice.
 * The longest matching name wins, so "GitLab Runner" is not taken for "GitLab" when both are listed.
 * `fixed` holds the fixed versions that the notice names, one for each release line (Goal 18). With them, and with the
 * version we run in the register, the answer says if we are below the fixed version or not.
 */
export function askRegister(nameInNotice: string, register: Register, fixed: string[] = []): RegisterAnswer {
  const words = key(nameInNotice);
  let best: { product: Product; length: number; part?: string } | undefined;
  let tie: Product | undefined;
  for (const product of register.products) {
    for (const candidate of [product.name, ...product.also, ...product.parts]) {
      const k = key(candidate);
      if (!holds(words, k)) continue;
      if (!best || k.length > best.length) { best = { product, length: k.length, ...(product.parts.includes(candidate) ? { part: candidate } : {}) }; tie = undefined; }
      else if (k.length === best.length && product !== best.product) tie = product;
    }
  }
  if (!best) return { outcome: "not-ours", reason: "It is not in the product register and no server has it." };
  // Two products match equally well: the order of the file must not decide (Codex P1 on PR 36).
  if (tie) return { outcome: "person", product: best.product, reason: `It matches both ${best.product.name} and ${tie.name} in the product register. A person decides which one it is.` };
  const p = best.product;
  const owner = p.owner ? ` Owner: ${p.owner}.` : "";
  if (p.patchedBy === "vendor") return { outcome: "hosted", product: p, reason: `${p.name} is hosted. The vendor runs and patches it. No action is needed.${owner}` };
  // The version we run, from the register: of the product, or of the part that the notice names.
  const ours = best.part ? p.partVersions?.[best.part] : p.version;
  const what = best.part ? `${p.name} uses ${best.part} ${ours}` : `We run ${p.name} ${ours}`;
  if (ours && fixed.length) {
    const verdict = verdictFor(ours, fixed);
    if (verdict.state === "current") return { outcome: "safe", product: p, reason: `${what}. ${verdict.why} No action is needed.${owner}` };
    if (verdict.state === "affected") return { outcome: "person", product: p, reason: `${what}. ${verdict.why} An update is needed, and there is no fixed command for it yet.${owner}` };
    return { outcome: "person", product: p, reason: `${what}. ${verdict.why} A person checks.${owner}` };
  }
  return { outcome: "person", product: p, reason: `We run ${p.name}, and there is no fixed command for it yet.${owner}` };
}

/** One line of the answer for the rows the scanner is silent about. It names no server, so nothing can be sent for it. */
export interface RegisterRow {
  outcome: RegisterOutcome;
  /** The product or package name as the notice gave it (the first one, when several rows name one product). */
  name: string;
  /** Every name the notice used for this line. */
  names: string[];
  cves: string[];
  /** The register line that matched. Absent for "not-ours". */
  product?: string;
  owner?: string;
  reason: string;
  /** Set by the memory: an earlier notice had this CVE with the same outcome. */
  before?: Before;
}

/** What the log already knows about a row: an earlier notice, and for "hosted" and "not ours" the person's confirm. */
export interface Before {
  /** The log line of the earlier drop, its file, and when it was received. */
  dropId: string; file: string; at: string;
  /** For "hosted" and "not ours": when a person confirmed it, and who. Absent for "needs a person": that stays open. */
  confirmedAt?: string; by?: string;
}

/** "name (CVE-…)" taken apart. The CVE part may be absent. */
export function splitEntry(entry: string): { name: string; cve: string } {
  const m = /^(.*?)(?: \((CVE-\d{4}-\d{4,7})\))?$/.exec(entry);
  return { name: (m?.[1] ?? entry).trim(), cve: m?.[2] ?? "" };
}

/**
 * Answers the rows that no server has an open finding for. `notHere` is the list from the scanner match,
 * each entry "name (CVE-…)". Rows of the same product with the same outcome become one line.
 */
export function registerRows(notHere: string[], register: Register, fixedOf?: (name: string, cve: string) => string[]): RegisterRow[] {
  const rows = new Map<string, RegisterRow>();
  for (const entry of notHere) {
    const { name, cve } = splitEntry(entry);
    const answer = askRegister(name, register, fixedOf?.(name, cve) ?? []);
    // Rows with another reason (another fixed version, another part) stay apart.
    const id = `${answer.outcome}|${answer.product?.name ?? key(name)}|${answer.reason}`;
    let row = rows.get(id);
    if (!row) {
      row = { outcome: answer.outcome, name, names: [], cves: [], reason: answer.reason, ...(answer.product ? { product: answer.product.name, owner: answer.product.owner } : {}) };
      rows.set(id, row);
    }
    if (!row.names.includes(name)) row.names.push(name);
    if (cve && !row.cves.includes(cve)) row.cves.push(cve);
  }
  const order: Record<RegisterOutcome, number> = { person: 0, hosted: 1, "not-ours": 2, safe: 3 };
  return [...rows.values()].sort((a, b) => order[a.outcome] - order[b.outcome] || a.name.localeCompare(b.name));
}
