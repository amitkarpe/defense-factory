// The names of the lab a lab test runs in (Goal 19): lab/e2e.sh exports DF_LAB_NAME and DF_LAB_STACK. Default: the lab worker1.
import { readFileSync } from "node:fs";
import { documentName, labFor, labSession, serverName, type ServerLetter } from "../src/core/labname.ts";

const lab = labFor(JSON.parse(readFileSync(new URL("../../lab/labs.json", import.meta.url), "utf8")), process.env);
export const STACK = lab.stack;
/** defense-factory-lab-worker1-a … -h */
export const server = (letter: ServerLetter) => serverName(lab, letter);
/** The AWS session name of a person in this lab: "test-agent@worker1". */
export const session = (name: string) => labSession(name, lab);
/** The fixed update command of this lab's stack. */
export const UPDATE = documentName(lab, "update-packages");
