// Goal F, milestone 2 (#467): the facts of ONE notice row that the bridge may send to the AI reader. Pure.
// The console builds them from the row's own fields (console/contract/explain.ts `aiFacts`); the bridge checks them again here, so a
// caller cannot send anything else: a fixed list of keys, short text, no tool, no free question. Every string is masked (outbound.ts).
import { maskOutbound } from "./outbound.ts";

const TEXT_MAX = 200;
const LIST_MAX = 40;
const NUMBER_MAX = 100_000;
const KEYS = ["kind", "name", "state", "rows_read", "servers_needing_fix", "servers_fixed", "packages", "not_on_any_server", "for_a_person"] as const;
/** The kinds of row the reader may be asked about (M6): a notice row, a scanner finding, a fleet row. The kind is in the facts, never free text. */
export const EXPLAIN_KINDS = ["notice row", "scanner finding", "fleet row"] as const;
const PACKAGE_KEYS = ["package", "fixed_version", "cves", "servers"] as const;

const text = (v: unknown): string | null => (typeof v === "string" && v.length <= TEXT_MAX * 2 ? maskOutbound(v.replace(/[\u0000-\u001f\u007f]/g, " ").trim()).slice(0, TEXT_MAX) : null);
const whole = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= NUMBER_MAX ? v : null);
const texts = (v: unknown): string[] | null => {
  if (!Array.isArray(v) || v.length > LIST_MAX) return null;
  const out = v.map(text);
  return out.every((t): t is string => t !== null) ? out : null;
};
const exactKeys = (o: object, allowed: readonly string[]) => Object.keys(o).every((k) => allowed.includes(k));

/** The checked facts of one row (a notice row, a scanner finding or a fleet row), or null when anything is not exactly the fixed shape. */
export function checkExplainFacts(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || !exactKeys(value, KEYS)) return null;
  const v = value as Record<string, unknown>;
  const name = text(v.name), state = text(v.state);
  // An unscanned server (a fleet row) has no fix count yet: null says so, and no "0 servers need a fix" is made from it.
  const unknownNeed = v.kind === "fleet row" && v.servers_needing_fix === null;
  const rows = whole(v.rows_read), need = whole(v.servers_needing_fix), fixed = whole(v.servers_fixed);
  const notHere = texts(v.not_on_any_server), person = texts(v.for_a_person);
  const kind = EXPLAIN_KINDS.find((k) => k === v.kind);
  if (kind === undefined || name === null || state === null || rows === null || (need === null && !unknownNeed) || fixed === null || notHere === null || person === null) return null;
  if (!Array.isArray(v.packages) || v.packages.length > LIST_MAX) return null;
  const packages: Record<string, unknown>[] = [];
  for (const p of v.packages) {
    if (!p || typeof p !== "object" || Array.isArray(p) || !exactKeys(p, PACKAGE_KEYS)) return null;
    const q = p as Record<string, unknown>;
    const pkg = text(q.package), ver = text(q.fixed_version), cves = text(q.cves), servers = whole(q.servers);
    if (pkg === null || ver === null || cves === null || servers === null) return null;
    packages.push({ package: pkg, fixed_version: ver, cves, servers });
  }
  return { kind, name, state, rows_read: rows, servers_needing_fix: need, servers_fixed: fixed, packages, not_on_any_server: notHere, for_a_person: person };
}

/** What the reader's two sentences may be: plain text, one short paragraph. Anything else is "no usable answer". */
export function explainText(summary: unknown): string {
  return typeof summary === "string" ? summary.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 400) : "";
}
