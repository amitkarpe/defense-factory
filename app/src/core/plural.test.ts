// The Audit line said "Install 10 patchs on 2 servers". One helper now makes every count and its word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { plural, plurals } from "./plural.ts";

test("words that end in s, x, z, ch or sh take es; other words take s; one keeps the word", () => {
  assert.equal(`Install ${plural(10, "patch")} on ${plural(2, "server")}`, "Install 10 patches on 2 servers");
  assert.equal(plural(1, "patch"), "1 patch");
  assert.equal(plural(0, "patch"), "0 patches");
  assert.deepEqual(["fix", "box", "bus", "crash", "rule fix", "approved patch"].map(plurals),
    ["fixes", "boxes", "buses", "crashes", "rule fixes", "approved patches"]);
  assert.deepEqual(["server", "leftover", "old image", "roll-back", "CVE", "time"].map((w) => plural(3, w)),
    ["3 servers", "3 leftovers", "3 old images", "3 roll-backs", "3 CVEs", "3 times"]);
});

test("a consonant and y take ies; a vowel and y take s", () => {
  assert.deepEqual(["vulnerable library", "known vulnerability", "day", "key"].map(plurals),
    ["vulnerable libraries", "known vulnerabilities", "days", "keys"]);
});

// Every word that the code gives the helper (a literal in app, console and bridge, and each fix type's unit) has its
// plural written here by a person. A new word fails this test until its plural is added and read ("vulnerabilitys").
const PLURALS: Record<string, string> = {
  CVE: "CVEs", "approved finding": "approved findings", "approved patch": "approved patches", change: "changes",
  day: "days", "failed finding": "failed findings", finding: "findings", fix: "fixes", "fix run": "fix runs",
  function: "functions", hour: "hours", image: "images", "inbound rule": "inbound rules", item: "items",
  "known vulnerability": "known vulnerabilities", "lab server": "lab servers", layer: "layers", leftover: "leftovers",
  line: "lines", "mail file": "mail files", minute: "minutes", "more fix": "more fixes", "new mail": "new mails",
  note: "notes", "old image": "old images", "other function": "other functions", "other repo": "other repos",
  package: "packages", patch: "patches", product: "products", "read-only call": "read-only calls",
  resource: "resources", "roll-back": "roll-backs", row: "rows", rule: "rules", run: "runs",
  "security patch": "security patches", server: "servers", snapshot: "snapshots", thing: "things", time: "times",
  "vulnerable library": "vulnerable libraries",
};

/** The word of each `plural(count, "word")` call, or of each `plurals("word")` call; the count may be any expression. */
function countedWords(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/\bplurals?\(/g)) {
    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")") depth--;
    }
    const inside = text.slice(start, i - 1);
    const w =
      /,\s*["']([^"']+)["']\s*$/.exec(inside) ?? /^\s*["']([^"']+)["']\s*$/.exec(inside);
    if (w) found.push(w[1]);
  }
  return found;
}

test("every word the code counts has a plural a person checked", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { FIX_TYPES } = await import("./earned.ts");
  const root = new URL("../../../", import.meta.url);
  assert.deepEqual(countedWords(`plural(Math.max(1, Math.ceil((a - b) / DAY)), 'day')`), ["day"], "a nested count");
  assert.deepEqual(countedWords(`plurals("fix")`), ["fix"], "one word, with no count");
  assert.deepEqual(countedWords(`plural(1, "patch") + plurals('old image')`), ["patch", "old image"], "both forms");
  const words = new Set(FIX_TYPES.map((t) => t.unit));
  for (const dir of ["app/src", "console/web/src", "console/server", "console/contract", "bridge"]) {
    const files = readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("node_modules") && !f.endsWith(".test.ts"));
    for (const f of files) {
      const text = readFileSync(new URL(`${dir}/${f}`, root), "utf8");
      for (const w of countedWords(text)) words.add(w);
    }
  }
  assert.ok(words.has("server") && words.has("known vulnerability"), "the source is read");
  for (const w of words) {
    assert.ok(Object.hasOwn(PLURALS, w), `"${w}" is counted but has no checked plural: add it to PLURALS`);
    assert.equal(plurals(w), PLURALS[w], w);
  }
});
