// The lab this bridge works in (Goal 19, Issue #73): DF_LAB_NAME, default worker1, from lab/labs.json.
// The bridge reads, changes and deletes only what belongs to this lab: its own stack and the tag Lab=<name>.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { labFor, type LabTable } from "../app/src/core/labname.ts";

const table = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "lab", "labs.json"), "utf8")) as LabTable;

export const LAB = labFor(table, process.env);
/** The default lab's name (worker1): its bridge keeps the owner's log folder. */
export const DEFAULT_LAB = table.default;
