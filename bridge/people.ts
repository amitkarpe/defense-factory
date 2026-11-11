// The people list (Goal 8): who may act on the page, by name. A small local file, outside Git.
// It is read again for every request, so a change needs no restart. There is no sign-in and no secret.

import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { readPeople, type Person } from "../app/src/core/people.ts";

export const PEOPLE_FILE = process.env.DF_PEOPLE_FILE ?? `${homedir()}/.config/defense-factory/people.json`;
const MAX_BYTES = 64 * 1024;

export interface People {
  /** True when the file exists. Without it the page works as before: one unnamed operator, and one approval for every fix. */
  file: boolean;
  people: Person[];
  problems: string[];
}

export async function loadPeople(): Promise<People> {
  let text: string;
  try {
    if ((await stat(PEOPLE_FILE)).size > MAX_BYTES) return { file: true, people: [], problems: ["The people list is larger than 64 KB. It was not read."] };
    text = await readFile(PEOPLE_FILE, "utf8");
  } catch { return { file: false, people: [], problems: [] }; }
  try { return { file: true, ...readPeople(JSON.parse(text)) }; } catch { return { file: true, people: [], problems: ["The people list is not valid JSON."] }; }
}
