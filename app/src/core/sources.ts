// Goal F (#467), milestone 3: "Why, next step, and sources". Every sentence the AI panel shows names where it comes from:
// a field of the row ("row field: packages"), or a line of the documents ("document: <file>"). A sentence with no source is NOT shown.
// Pure: no network, no model. The bridge (bridge/server.ts explainRow) calls `explainParts`.
//
//   What      built by this code from the row's own fields (a fixed template, like Next step): no free words of the AI can carry a row-field source;
//   Why       the quote that the reader's own check found word for word in the passage it retrieved, with the file it came from. The AI's own
//             sentence is never shown;
//   Next step sentences built from the row's own fields (a package and its fixed version, a line left for a person).

/** One sentence and where it comes from. */
export interface Sourced {
  text: string;
  source: string;
}

/** One labelled part of the AI panel. */
export interface SourcedPart {
  label: "What" | "Why" | "Next step";
  lines: Sourced[];
}

export const PART_LABELS = ["What", "Why", "Next step"] as const;
export const ROW_FIELD = "row field: ";
export const DOCUMENT = "document: ";

const LINE_MAX = 400;
const SOURCE_MAX = 200;
const PER_PART = 5;

type Facts = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const packagesOf = (facts: Facts): Facts[] => list(facts.packages).filter((p): p is Facts => !!p && typeof p === "object");
const clip = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
// A long list (CVE numbers) is cut at the last whole item, never in the middle of one: "CVE-2025-1, …", not "CVE-2025-1, C".
const clipList = (s: string, n: number) => {
  const t = clip(s, 100000);
  if (t.length <= n) return t;
  const cut = t.slice(0, n), at = cut.lastIndexOf(", ");
  return at > 0 ? `${cut.slice(0, at)}, …` : cut;
};

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const needs = (n: number) => (n === 1 ? "needs" : "need");

/** What the row is, from its own fields only; each clause only when its field is there. */
export function whatLines(facts: Facts): Sourced[] {
  const out: Sourced[] = [];
  const name = clip(str(facts.name), 120), state = clip(str(facts.state), 80);
  if (name && state) out.push({ text: `${name}: ${state}.`, source: `${ROW_FIELD}name, state` });
  const rows = Number(facts.rows_read), need = facts.servers_needing_fix === null ? NaN : Number(facts.servers_needing_fix);
  if (Number.isInteger(rows) && rows >= 0 && Number.isInteger(need) && need >= 0) out.push({ text: `${plural(rows, "row")} read; ${plural(need, "server")} ${needs(need)} a fix.`, source: `${ROW_FIELD}rows_read, servers_needing_fix` });
  for (const p of packagesOf(facts)) {
    const pkg = clip(str(p.package), 80), version = clip(str(p.fixed_version), 60), cves = clipList(str(p.cves), 80), n = Number(p.servers);
    if (pkg && version && Number.isInteger(n) && n > 0) out.push({ text: `${pkg}${cves ? ` (${cves})` : ""} is fixed in ${version}; ${plural(n, "server")} ${needs(n)} it.`, source: `${ROW_FIELD}packages` });
  }
  const absent = list(facts.not_on_any_server).filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => clip(x, 80));
  if (absent.length) out.push({ text: `Not on any server: ${absent.join(", ")}.`, source: `${ROW_FIELD}not_on_any_server` });
  return out.slice(0, PER_PART);
}

/** The fixed question of the document search, from one package of the row; null when the package name is not a plain name. */
export function docQuestion(facts: Facts): string | null {
  const pkg = str(packagesOf(facts)[0]?.package);
  return /^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/.test(pkg) ? `What does the advice say about updating the package ${pkg}?` : null;
}

/**
 * The one document sentence, from the reader's DOCS answer: found, a quote, a file name. The reader already checked that the quote is in the
 * passage it retrieved and took the file from that passage (dfg38 reader_api checkCitation). The text shown IS the quote; the AI's own
 * sentence (`answer`) is never shown. A missing field drops the sentence.
 */
export function docLine(answer: unknown): Sourced | null {
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
  const a = answer as Facts;
  const quote = clip(str(a.quote), LINE_MAX), file = clip(str(a.source), 120);
  if (a.found !== true || (quote.match(/\p{L}/gu) ?? []).length < 10 || !/^[\w][\w .\-/]{0,119}$/.test(file)) return null;
  return { text: quote, source: `${DOCUMENT}${file}` };
}

/** What a person can do next, from the row's own fields only. */
export function nextSteps(facts: Facts): Sourced[] {
  const out: Sourced[] = [];
  for (const p of packagesOf(facts)) {
    const pkg = str(p.package), version = str(p.fixed_version), n = Number(p.servers);
    if (pkg && version && Number.isInteger(n) && n > 0)
      out.push({ text: `Update ${pkg} to ${version} on ${n} server${n === 1 ? "" : "s"}.`, source: `${ROW_FIELD}packages` });
  }
  for (const line of list(facts.for_a_person)) if (typeof line === "string" && line.trim()) out.push({ text: clip(`A person checks: ${line}`, LINE_MAX), source: `${ROW_FIELD}for_a_person` });
  return out.slice(0, PER_PART);
}

/** The parts of the panel. A part with no sentence is not there; a line with no source cannot be built. */
export function explainParts(input: { doc?: unknown; facts: Facts }): SourcedPart[] {
  const doc = docLine(input.doc);
  const parts: SourcedPart[] = [
    { label: "What", lines: whatLines(input.facts) },
    { label: "Why", lines: doc ? [doc] : [] },
    { label: "Next step", lines: nextSteps(input.facts) },
  ];
  return parts.filter((p) => p.lines.length > 0);
}

/** The shape the console accepts back from the bridge: known labels, short lines, a source on every line. Anything else is dropped. */
export function checkParts(value: unknown): SourcedPart[] {
  if (!Array.isArray(value)) return [];
  const out: SourcedPart[] = [];
  for (const raw of value.slice(0, PART_LABELS.length)) {
    const p = raw as Partial<SourcedPart> | null;
    if (!p || !(PART_LABELS as readonly unknown[]).includes(p.label) || !Array.isArray(p.lines)) continue;
    const lines: Sourced[] = [];
    for (const l of p.lines.slice(0, PER_PART)) {
      const t = l as Partial<Sourced> | null;
      if (t && typeof t.text === "string" && typeof t.source === "string" && t.text.trim() && t.source.trim() && t.text.length <= LINE_MAX && t.source.length <= SOURCE_MAX)
        lines.push({ text: t.text, source: t.source });
    }
    if (lines.length) out.push({ label: p.label as SourcedPart["label"], lines });
  }
  return out;
}
