// Goal F (#467), milestone 3: "Why, next step, and sources". Every sentence the AI panel shows names where it comes from:
// a field of the row ("row field: packages"), or a line of the documents ("document: <file>"). A sentence with no source is NOT shown.
// Pure: no network, no model. The bridge (bridge/server.ts explainRow) calls `explainParts`; the reader never writes a source itself.
//
//   What      the reader's two sentences, each kept only if it names a field of THIS row, and carries no CVE number or version that
//             is not in this row (words from another row, or made up, are dropped);
//   Why       one sentence from the knowledge base (task DOCS), only with a quote that the reader's own check found word for word in
//             the passage it retrieved; the source is the file it came from, and the quote is kept;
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
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/** The sentences, split after every full stop, question mark or exclamation mark that is followed by a space, whatever letter comes next. A version like 8.4.0 stays whole (its dots have no space after them). */
export function sentencesOf(text: string): string[] {
  return clip(text, 2000)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const CVE = /\bCVE-\d{4}-\d{4,7}\b/gi;
const VERSION = /\b\d+\.\d+(?:\.\d+)*(?:[-+~:][\w.+~:]*)?/g;
const cveTokens = (text: string): string[] => (text.match(CVE) ?? []).map((m) => m.toUpperCase());
const versionTokens = (text: string): string[] => (text.match(VERSION) ?? []).map((m) => m.replace(/[.]+$/, ""));
/** The exact CVE numbers and versions of this row (whole tokens, never pieces of a longer one). A version also counts without its release suffix: 8.4.0-1.el9 gives 8.4.0. */
function knownTokens(facts: Facts): { cves: Set<string>; versions: Set<string> } {
  const text = norm(JSON.stringify(facts));
  const versions = new Set<string>();
  for (const v of versionTokens(text)) { versions.add(v); versions.add(v.split(/[-+~:]/)[0]); }
  return { cves: new Set(cveTokens(text)), versions };
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "2 servers" or "two servers": the count beside its noun. */
const counted = (s: string, n: number, noun: string): boolean =>
  new RegExp(`(^|[^0-9.])(${n}${NUMBER_WORDS[n] ? `|${NUMBER_WORDS[n]}` : ""}) ${noun}s?\\b`).test(s);

/**
 * The fields of this row that a sentence names, as "row field: packages, name"; null when it names none, or when it holds a
 * CVE number or a version that is not in this row (the words of another row, or made up).
 */
export function sourceOf(sentence: string, facts: Facts): string | null {
  const s = norm(sentence);
  const known = knownTokens(facts);
  for (const m of cveTokens(s)) if (!known.cves.has(m)) return null;
  for (const m of versionTokens(s)) if (!known.versions.has(m)) return null;
  const word = (term: string) => term.length >= 2 && new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(s);
  const fields: string[] = [];
  const name = norm(str(facts.name));
  if (name && s.includes(name)) fields.push("name");
  const state = norm(str(facts.state));
  if (state && s.includes(state)) fields.push("state");
  if (packagesOf(facts).some((p) => word(norm(str(p.package))) || (norm(str(p.fixed_version)).length > 1 && s.includes(norm(str(p.fixed_version)))) || cveTokens(s).some((c) => cveTokens(str(p.cves)).includes(c)))) fields.push("packages");
  const rows = Number(facts.rows_read), need = Number(facts.servers_needing_fix);
  if (Number.isInteger(rows) && counted(s, rows, "row")) fields.push("rows_read");
  if (Number.isInteger(need) && counted(s, need, "server")) fields.push("servers_needing_fix");
  if (list(facts.not_on_any_server).some((x) => typeof x === "string" && word(norm(x)))) fields.push("not_on_any_server");
  if (list(facts.for_a_person).some((x) => typeof x === "string" && x.length > 0 && s.includes(norm(x))) || (list(facts.for_a_person).length > 0 && /\ba person\b/.test(s))) fields.push("for_a_person");
  return fields.length ? ROW_FIELD + fields.join(", ") : null;
}

/** The reader's summary, sentence by sentence: only the sentences that have a source stay. */
export function sourcedSummary(summary: unknown, facts: Facts): Sourced[] {
  const out: Sourced[] = [];
  for (const sentence of sentencesOf(typeof summary === "string" ? summary : "")) {
    const source = sourceOf(sentence, facts);
    if (source) out.push({ text: clip(sentence, LINE_MAX), source });
  }
  return out.slice(0, PER_PART);
}

/** The fixed question of the document search, from one package of the row; null when the package name is not a plain name. */
export function docQuestion(facts: Facts): string | null {
  const pkg = str(packagesOf(facts)[0]?.package);
  return /^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/.test(pkg) ? `What does the advice say about updating the package ${pkg}?` : null;
}

/**
 * The one document sentence, from the reader's DOCS answer: found, an answer, a quote, a file name. The reader already checked that the
 * quote is in the passage it retrieved (dfg38 reader_api checkCitation); a missing field here drops the sentence.
 */
export function docLine(answer: unknown): Sourced | null {
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
  const a = answer as Facts;
  const text = clip(str(a.answer), LINE_MAX), file = clip(str(a.source), 120), quote = clip(str(a.quote), 160);
  if (a.found !== true || !text || (quote.match(/\p{L}/gu) ?? []).length < 10 || !/^[\w][\w .\-/]{0,119}$/.test(file)) return null;
  return { text, source: clip(`${DOCUMENT}${file}, “${quote}”`, SOURCE_MAX) };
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
export function explainParts(input: { summary: unknown; doc?: unknown; facts: Facts }): SourcedPart[] {
  const doc = docLine(input.doc);
  const parts: SourcedPart[] = [
    { label: "What", lines: sourcedSummary(input.summary, input.facts) },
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
