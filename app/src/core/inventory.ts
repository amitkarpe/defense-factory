// The pilot inventory (docs/discovery/pilot-plan.md, section 2, option A): a small table that a person brings,
// so that sample mode can answer the four questions about real notices without any AWS call, bridge or AI reader.
// Pure: the text comes in, a checked inventory or a list of problems comes out. The file lives outside Git.

import type { Server } from "./match.ts";
import { parseRegister, type Register } from "./register.ts";

export const MAX_INVENTORY_BYTES = 8 * 1024 * 1024;
export const MAX_INVENTORY_SERVERS = 200;
export const MAX_INVENTORY_PACKAGES = 5000;

export interface Inventory {
  servers: Server[];
  /** The product register inside the inventory. Null when the file has none: nothing is then called "hosted" or "not ours". */
  register: Register | null;
  /** What was not usable, in plain words. Shown on the page. */
  problems: string[];
}

const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._+@/:()-]{0,79}$/u;
const PACKAGE = /^[A-Za-z0-9][A-Za-z0-9._+:@/-]{0,79}$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+:~^-]{0,59}$/;
const VIA = ["npm", "pip", "maven"] as const;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Reads the pilot inventory. The shape: { "servers": [{ "name", "os", "packages": [{ "name", "version", "via" }] }], "register": { "products": [...] } }.
 * A line that cannot be used is dropped and named. A file with no usable server is not an inventory: `servers` is empty and the
 * caller must refuse the drop, because an empty inventory would call every package "not ours".
 */
export function parseInventory(raw: string): Inventory {
  const fail = (problem: string): Inventory => ({ servers: [], register: null, problems: [problem] });
  if (raw.length > MAX_INVENTORY_BYTES) return fail("The inventory file is larger than 8 MB.");
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return fail("The inventory file is not valid JSON."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return fail("The inventory file must be a JSON object with a \"servers\" list.");
  const root = data as { servers?: unknown; register?: unknown };
  if (!Array.isArray(root.servers)) return fail("The inventory file has no \"servers\" list.");

  const problems: string[] = [];
  const servers: Server[] = [];
  const names = new Set<string>();
  for (const [i, row] of root.servers.slice(0, MAX_INVENTORY_SERVERS).entries()) {
    const r = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const name = text(r.name, 80);
    if (!NAME.test(name)) { problems.push(`Server ${i + 1}: the name is missing or not usable. It is left out.`); continue; }
    if (names.has(name.toLowerCase())) { problems.push(`${name}: listed twice. The first line is used.`); continue; }
    names.add(name.toLowerCase());
    const packages: Server["packages"] = [];
    const have = new Set<string>();
    const list = Array.isArray(r.packages) ? r.packages : [];
    if (!Array.isArray(r.packages)) problems.push(`${name}: it has no "packages" list. It counts as having no packages.`);
    for (const p of list.slice(0, MAX_INVENTORY_PACKAGES)) {
      const q = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
      const pkg = text(q.name, 80), version = text(q.version, 60);
      if (!PACKAGE.test(pkg) || !VERSION.test(version)) { problems.push(`${name}: a package line has no usable name or version. It is left out.`); continue; }
      // One line for one package on one server: with two versions, which one counts would be a guess.
      if (have.has(pkg.toLowerCase())) { problems.push(`${name}: ${pkg} is listed twice. The first line is used.`); continue; }
      have.add(pkg.toLowerCase());
      const via = VIA.find((v) => v === q.via);
      packages.push({ name: pkg, version, ...(via ? { via } : {}) });
    }
    if (list.length > MAX_INVENTORY_PACKAGES) problems.push(`${name}: only the first ${MAX_INVENTORY_PACKAGES} packages were read.`);
    servers.push({ name, os: text(r.os, 60) || "unknown", packages });
  }
  if (root.servers.length > MAX_INVENTORY_SERVERS) problems.push(`Only the first ${MAX_INVENTORY_SERVERS} servers were read.`);
  if (!servers.length) return { servers: [], register: null, problems: [...problems, "The inventory file has no usable server."] };

  let register: Register | null = null;
  if (root.register !== undefined) {
    const parsed = parseRegister(JSON.stringify(root.register));
    problems.push(...parsed.problems.map((p) => `Register: ${p}`));
    register = parsed.products.length ? parsed : null;
  }
  return { servers, register, problems };
}

/** What the page says about a loaded inventory. */
export function inventoryLabel(inv: Pick<Inventory, "servers" | "register">): string {
  const s = inv.servers.length, p = inv.register?.products.length ?? 0;
  return `Pilot inventory: ${s} ${s === 1 ? "server" : "servers"}, ${p} register ${p === 1 ? "entry" : "entries"}`;
}
