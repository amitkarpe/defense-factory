// The product register: what we use, and who patches it. It answers one question for a notice row
// that the scanner has no finding for: is this hosted for us, ours to patch by hand, or not ours at all?
// Pure and bounded: no network, no file system. The file is untrusted input.

export type PatchedBy = "vendor" | "us";

export interface Product {
  name: string;
  /** Other names the same product goes by in notices. */
  also: string[];
  /** Parts of the product that notices name on their own, such as libraries. */
  parts: string[];
  patchedBy: PatchedBy;
  owner: string;
  note: string;
}

export interface Register { products: Product[]; problems: string[] }

/** What the register says about one row. The scanner's "fix" is decided elsewhere, before this is asked. */
export type RegisterOutcome = "hosted" | "person" | "not-ours";
export interface RegisterAnswer { outcome: RegisterOutcome; product?: Product; /** One plain sentence for the page and the record. */ reason: string }

export const MAX_REGISTER_BYTES = 256 * 1024;
export const MAX_PRODUCTS = 500;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._+@/()-]{0,79}$/u;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const names = (value: unknown) => (Array.isArray(value) ? value.slice(0, 20).map((v) => text(v, 80)).filter((v) => NAME.test(v)) : []);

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
    products.push({ name, also: names(r.also), parts: names(r.parts), patchedBy: r.patchedBy, owner: text(r.owner, 80), note: text(r.note, 200) });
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
 */
export function askRegister(nameInNotice: string, register: Register): RegisterAnswer {
  const words = key(nameInNotice);
  let best: { product: Product; length: number } | undefined;
  let tie: Product | undefined;
  for (const product of register.products) {
    for (const candidate of [product.name, ...product.also, ...product.parts]) {
      const k = key(candidate);
      if (!holds(words, k)) continue;
      if (!best || k.length > best.length) { best = { product, length: k.length }; tie = undefined; }
      else if (k.length === best.length && product !== best.product) tie = product;
    }
  }
  if (!best) return { outcome: "not-ours", reason: "It is not in the product register and no server has it." };
  // Two products match equally well: the order of the file must not decide (Codex P1 on PR 36).
  if (tie) return { outcome: "person", product: best.product, reason: `It matches both ${best.product.name} and ${tie.name} in the product register. A person decides which one it is.` };
  const p = best.product;
  const owner = p.owner ? ` Owner: ${p.owner}.` : "";
  return p.patchedBy === "vendor"
    ? { outcome: "hosted", product: p, reason: `${p.name} is hosted. The vendor runs and patches it. No action is needed.${owner}` }
    : { outcome: "person", product: p, reason: `We run ${p.name}, and there is no fixed command for it yet.${owner}` };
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
export function registerRows(notHere: string[], register: Register): RegisterRow[] {
  const rows = new Map<string, RegisterRow>();
  for (const entry of notHere) {
    const { name, cve } = splitEntry(entry);
    const answer = askRegister(name, register);
    const id = `${answer.outcome}|${answer.product?.name ?? key(name)}`;
    let row = rows.get(id);
    if (!row) {
      row = { outcome: answer.outcome, name, names: [], cves: [], reason: answer.reason, ...(answer.product ? { product: answer.product.name, owner: answer.product.owner } : {}) };
      rows.set(id, row);
    }
    if (!row.names.includes(name)) row.names.push(name);
    if (cve && !row.cves.includes(cve)) row.cves.push(cve);
  }
  const order: Record<RegisterOutcome, number> = { person: 0, hosted: 1, "not-ours": 2 };
  return [...rows.values()].sort((a, b) => order[a.outcome] - order[b.outcome] || a.name.localeCompare(b.name));
}
