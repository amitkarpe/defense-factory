// The notice's own words beside a "hosted" or "not ours" row (threat model R5, step 2).
// The reader shapes the rows. A person who confirms "no action" with one click should see the lines of the notice that the row comes from,
// and should see it plainly when the notice does not hold the name at all. Pure: no network, no file system.

export interface SourceFile { name: string; text: string }
export interface SourceLine { file: string; line: string }

/** The most lines shown for one row, and the most characters of one line. */
export const MAX_SOURCE_LINES = 3;
export const MAX_SOURCE_CHARS = 240;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** One line for the page: control characters and runs of spaces become one space, and a long line is cut with "…". */
const tidy = (line: string) => {
  const text = line.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, " ").replace(/\s+/g, " ").trim();
  return text.length > MAX_SOURCE_CHARS ? `${text.slice(0, MAX_SOURCE_CHARS - 1)}…` : text;
};

/**
 * The lines of the dropped files that hold one of the CVE numbers or one of the names of a row, whole words, any case.
 * Lines with a CVE number come first, because a name alone ("log4j") is weaker proof. Names shorter than 3 characters are not searched.
 * An empty list means: the notice does not hold this name or number. The page says so, and a person reads the notice.
 */
export function sourceLines(files: SourceFile[], names: string[], cves: string[]): SourceLine[] {
  const cveRe = cves.length ? new RegExp(cves.map(escape).join("|"), "i") : null;
  const words = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 3))];
  const nameRe = words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu") : null;
  const byCve: SourceLine[] = [], byName: SourceLine[] = [];
  for (const f of files) {
    for (const raw of f.text.split(/\r\n|\r|\n/)) {
      if (!raw.trim()) continue;
      if (cveRe?.test(raw)) byCve.push({ file: f.name, line: tidy(raw) });
      else if (nameRe?.test(raw)) byName.push({ file: f.name, line: tidy(raw) });
    }
  }
  const seen = new Set<string>();
  return [...byCve, ...byName].filter((l) => { const k = `${l.file}|${l.line}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, MAX_SOURCE_LINES);
}
