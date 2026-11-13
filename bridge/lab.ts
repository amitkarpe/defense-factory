// The lab this bridge works in (Goal 19, Issue #73): DF_LAB_NAME, default worker1, from lab/labs.json.
// The bridge reads, changes and deletes only what belongs to this lab: its own stack and the tag Lab=<name>.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { labFor, type LabTable } from "../app/src/core/labname.ts";

const table = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "lab", "labs.json"), "utf8")) as LabTable;

export const LAB = labFor(table, process.env);
/** The port of this lab's new console page (M3 slice 1): a passkey may also come from it. DF_CONSOLE_PORT wins. */
export const CONSOLE_PAGE: number | undefined = Number(process.env.DF_CONSOLE_PORT) || (Object.hasOwn(table.labs, LAB.name) ? table.labs[LAB.name].console : undefined);
/** The default lab's name (worker1): its bridge keeps the owner's log folder. */
export const DEFAULT_LAB = table.default;
