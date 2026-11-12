// Issue #178 (Goal 37): every resource the lab creates carries the 7 required tags: project, owner, environment, purpose, TTL, Name, created.
// This reads the lab scripts and the bridge's AWS code (text only, no AWS): every create call with tags (--tags, --tag-specifications, --tagging) must name all 7 keys.
// Keys are case sensitive (TTL, not ttl). A tag list kept in a variable (tags="...") is read where it is used.
//   node lab/tools/check-tags.ts            checks the real files; exit 1 and the list of gaps when one is missing
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED = ["project", "owner", "environment", "purpose", "TTL", "Name", "created"] as const;
const FLAGS = /--tags\b|--tag-specifications\b|--tagging\b/;
// A change of tags on a resource that exists already is not a create: it copies the tags the server has.
const NOT_A_CREATE = /\bcreate-tags\b/;

/** Joins a line that ends with a backslash to the next one. Returns each statement with its first line number. */
function statements(text: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    let t = lines[i];
    const start = i + 1;
    while (/\\\s*$/.test(t) && i + 1 < lines.length) { i++; t = t.replace(/\\\s*$/, " ") + lines[i].trim(); }
    out.push({ line: start, text: t });
  }
  return out;
}

// A key is Key=name, name=value, or "name": (a JSON map, also with escaped quotes inside a shell string: \\"name\\":).
const has = (text: string, key: string) => new RegExp(`(^|[\\s,{:"'\\[(])(Key=)?${key}\\\\?"?(=|,|:)`).test(text);
const TS_TAGS = /const tags = Object\.entries\(\{([\s\S]*?)\}\)/g; // the tag list of a create call in TypeScript
const isCall = (text: string) => FLAGS.test(text) && !NOT_A_CREATE.test(text) && /(Key=|=|:)/.test(text.replace(FLAGS, ""));

/** The gaps: one string per create call that lacks a key. `name` is the file's name for the message. */
export function gaps(name: string, source: string): string[] {
  const out: string[] = [];
  if (name.endsWith(".ts")) { // the bridge keeps a tag list in a const, then hands it to the create call
    for (const m of source.matchAll(TS_TAGS)) {
      const missing = REQUIRED.filter((k) => !has(m[1], k));
      if (missing.length) out.push(`${name}:${source.slice(0, m.index).split("\n").length}: missing ${missing.join(", ")}`);
    }
    return out;
  }
  const vars = new Map<string, string>(); // the last `tags="..."` line seen, by variable name
  for (const s of statements(source)) {
    const assign = s.text.match(/^\s*(?:local\s+)?(\w*tags)="(.*)"\s*$/);
    if (assign) { vars.set(assign[1], assign[2]); continue; }
    if (!isCall(s.text)) continue;
    let text = s.text;
    for (const [v, val] of vars) text = text.split(`$${v}`).join(val).split(`\${${v}}`).join(val);
    const missing = REQUIRED.filter((k) => !has(text, k));
    if (missing.length) out.push(`${name}:${s.line}: missing ${missing.join(", ")}`);
  }
  return out;
}

export const FILES = ["lab/lab.sh", "lab/agent.sh", "lab/kb.sh", "lab/bridge-role.sh", "bridge/aws.ts"];
/** How many tag calls a file has: a check that finds none would pass for nothing. */
export const countCalls = (name: string, source: string): number => name.endsWith(".ts") ? [...source.matchAll(TS_TAGS)].length : statements(source).filter((s) => isCall(s.text)).length;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  let bad: string[] = [];
  let calls = 0;
  for (const f of FILES) {
    const src = readFileSync(join(root, f), "utf8");
    bad = bad.concat(gaps(f, src));
    calls += countCalls(f, src);
  }
  if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
  console.log(`ok - ${calls} create calls with tags carry ${REQUIRED.join(", ")}`);
}
