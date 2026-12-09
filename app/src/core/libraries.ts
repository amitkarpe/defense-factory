// Libraries inside apps (Goal Z, #616). Pure: it reads the text that the read-only `libraries` command printed for one server (Trivy, open
// source, run over a short list of app folders) and says which asked CVE numbers were found in a library, in which folder. It never says
// a verdict on whether a flaw can be used. A server that did not answer is "not read"; a read that found nothing in the listed folders says only that.

/** The folders the command looks in. Others are not looked at; the page says so. */
export const LIBRARY_FOLDERS = ["/opt", "/srv", "/var/www", "/usr/local/lib/node_modules"] as const;

export interface LibFinding {
  cve: string;
  /** The kind of library: npm, pip, jar, gomod, and so on, as Trivy names it. */
  kind: string;
  name: string;
  version: string;
  /** The first fixed version, or "" when none is known. */
  fixed: string;
  /** The file Trivy read it from (a lock file, a pom, a jar), with its folder. */
  file: string;
}

export type ServerLibraries =
  | { name: string; read: true; findings: LibFinding[]; folders: string[]; truncated: boolean }
  | { name: string; read: false; message: string };

const CVE = /^CVE-\d{4}-\d{4,7}$/;
const WORD = /^[A-Za-z0-9._@+:~-]{1,128}$/;
const FILE = /^\/[A-Za-z0-9._@+:~/-]{1,300}$/;

/**
 * The command prints `FOLDER <path>` for each folder it scanned, `LIB <cve> <kind> <name> <version> <fixed|-> <file>` for each finding of
 * an asked CVE (all of them when none was asked, at most 200), and last `END <n> <more>`: n is the number of LIB lines, more is 1 when
 * rows were left out. Without the end line, or with another count, the read was cut and is refused.
 */
export function parseLibraries(text: string): { ok: true; findings: LibFinding[]; folders: string[]; truncated: boolean } | { ok: false; message: string } {
  if (typeof text !== "string") return { ok: false, message: "The library read was not text." };
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const end = /^END (\d{1,5}) ([01])$/.exec(lines[lines.length - 1] ?? "");
  if (!end) return { ok: false, message: "The library read has no end line, so it may be cut. Not read." };
  const findings: LibFinding[] = [];
  const folders: string[] = [];
  for (const line of lines.slice(0, -1)) {
    const f = /^FOLDER (\/\S{1,200})$/.exec(line);
    if (f) { folders.push(f[1]); continue; }
    const p = line.split(" ");
    if (p[0] !== "LIB" || p.length !== 7 || !CVE.test(p[1]) || !WORD.test(p[2]) || !WORD.test(p[3]) || !WORD.test(p[4]) || !(p[5] === "-" || WORD.test(p[5])) || !FILE.test(p[6]))
      return { ok: false, message: "A line of the library read was not understood. Not read." };
    findings.push({ cve: p[1], kind: p[2], name: p[3], version: p[4], fixed: p[5] === "-" ? "" : p[5], file: p[6] });
  }
  if (findings.length !== Number(end[1])) return { ok: false, message: "The library read has fewer lines than its end line says, so it was cut. Not read." };
  return { ok: true, findings, folders, truncated: end[2] === "1" };
}

/** `run` is the answer of the read-only `libraries` command. */
export function librariesFromRun(name: string, run: { status: string; output: string; error?: string }): ServerLibraries {
  if (run.status !== "Success") return { name, read: false, message: `Not read: the library read of ${name} did not finish (${run.status}${run.error ? `: ${run.error.slice(0, 160)}` : ""}).` };
  const parsed = parseLibraries(run.output);
  if (!parsed.ok) return { name, read: false, message: `Not read: ${parsed.message}` };
  return { name, read: true, findings: parsed.findings, folders: parsed.folders, truncated: parsed.truncated };
}

/** Said next to the lines: what was and was not looked at. */
export const LIBRARY_LIMITS = "Only the listed app folders were read: lock and package files, and what is installed there (node_modules, jars, Python packages). Libraries built into a program, jars inside jars and folders that are not listed are not seen. A read can run out of time on a server that has never been scanned: ask again. This is not proof that a flaw can be used.";

/** One plain line for a finding: "lodash 4.17.15 (npm) in /opt/demo/package-lock.json: CVE-2020-8203, fixed in 4.17.19". */
export const libraryLine = (f: LibFinding): string => `${f.name} ${f.version} (${f.kind}) in ${f.file}: ${f.cve}${f.fixed ? `, fixed in ${f.fixed}` : ", no fixed version known"}`;

/** The same library and file found for several CVE numbers is one line with its CVE numbers. */
export function libraryLines(s: ServerLibraries, asked: string[]): string[] {
  if (!s.read) return [`${s.name}: ${s.message}`];
  if (!s.findings.length)
    return [`${s.name}: none of ${asked.length ? asked.join(", ") : "the findings"} was found in a library of ${s.folders.length ? s.folders.join(", ") : "the listed folders (none exists here)"}.`];
  const by = new Map<string, LibFinding[]>();
  for (const f of s.findings) by.set(`${f.file}|${f.name}|${f.version}`, [...(by.get(`${f.file}|${f.name}|${f.version}`) ?? []), f]);
  // Each CVE number has its own fixed version: the line names them one by one, never one version for all.
  return [...by.values()].map((g) => `${s.name}: ${g[0].name} ${g[0].version} (${g[0].kind}) in ${g[0].file}: ${g.map((f) => `${f.cve}${f.fixed ? ` (fixed in ${f.fixed})` : " (no fixed version known)"}`).join(", ")}`)
    .concat(s.truncated ? [`${s.name}: more findings were left out of this list.`] : []);
}
