// The lab name for the shell scripts (Goal 19, Issue #73). One source: app/src/core/labname.ts and lab/labs.json.
// No AWS call. Run with node (it strips the types).
//
//   node lab/tools/lab-name.ts shell                 Prints the names and ports of this lab (DF_LAB_NAME) as shell lines.
//   node lab/tools/lab-name.ts may-create < stacks.json   Prints "ok", or the reason this lab may not make its stack (exit 3).
//   node lab/tools/lab-name.ts expired < stacks.json      Prints one line per expired lab stack: "<stack> <lab>" (lab "-" for the legacy stack).
//   node lab/tools/lab-name.ts count < stacks.json        Prints how many lab stacks of this project exist.
//   node lab/tools/lab-name.ts fleet-room <servers> <mine> <quota> < cpus.json   Prints "ok", or why a fleet of that size does not fit the vCPU quota (exit 3).
// stacks.json: the answer of `aws cloudformation describe-stacks --query 'Stacks[].{name:StackName,status:StackStatus,tags:Tags}'`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOCUMENT_KINDS, documentName, expiredStacks, fleetRoom, labFor, LEGACY_STACK, labOfStack, labStacks, mayCreate, type LabTable, type StackRow } from "../../app/src/core/labname.ts";

const here = dirname(fileURLToPath(import.meta.url));
const table = JSON.parse(readFileSync(join(here, "..", "labs.json"), "utf8")) as LabTable;
const stacks = (): StackRow[] => {
  const raw = JSON.parse(readFileSync(0, "utf8") || "[]") as unknown;
  return Array.isArray(raw) ? raw as StackRow[] : [];
};

try {
  const lab = labFor(table, process.env);
  const cmd = process.argv[2];
  if (cmd === "shell") {
    // Every value is checked by labFor (a lab name, a stack name of it, numbers), so the lines are safe to eval.
    const lines: [string, string | number][] = [["LAB", lab.name], ["STACK", lab.stack], ["LEGACY_STACK", LEGACY_STACK], ["PAGE_PORT", lab.page], ["BRIDGE_PORT", lab.bridge], ["SPARE_PORT", lab.spare], ["AI", lab.ai],
      ["SCHEDULE", lab.schedule], ["MAX_STACKS", table.maxStacks], ["TTL_HOURS", table.ttlHours],
      ...DOCUMENT_KINDS.map((k): [string, string] => [`DOC_${k.replace(/-/g, "_").toUpperCase()}`, documentName(lab, k)])];
    for (const [k, v] of lines) console.log(`${k}=${v}`);
  } else if (cmd === "may-create") {
    const r = mayCreate(stacks(), lab, table.maxStacks);
    console.log(r.ok ? "ok" : r.why);
    process.exitCode = r.ok ? 0 : 3;
  } else if (cmd === "expired") {
    const { expired, noTtl } = expiredStacks(stacks());
    for (const r of expired) console.log(`${r.name} ${labOfStack(r) || "-"}`);
    for (const r of noTtl) console.error(`Not deleted: ${r.name} has no TTL tag. A person decides.`);
  } else if (cmd === "fleet-room") {
    // cpus.json: the answer of `describe-instances --query 'Reservations[].Instances[].CpuOptions.[CoreCount,ThreadsPerCore]'`, one [cores, threads] per running server.
    const raw = JSON.parse(readFileSync(0, "utf8") || "null") as unknown;
    // A list of [cores, threads] pairs of positive whole numbers (an empty list: no server runs). Anything else is unreadable and stops the change: it is never counted as 0.
    const pair = (r: unknown): r is [number, number] => Array.isArray(r) && r.length === 2 && r.every((n) => Number.isInteger(n) && n > 0);
    if (!Array.isArray(raw) || !raw.every(pair)) throw new Error("The vCPUs in use could not be read (not a list of [cores, threads] pairs). Nothing was changed.");
    const running = raw.reduce((n: number, r: [number, number]) => n + r[0] * r[1], 0);
    const [want, mine, quota] = process.argv.slice(3).map(Number);
    if (![want, mine, quota, running].every(Number.isFinite)) throw new Error("fleet-room needs the number of servers, how many this lab runs, the quota, and a readable list of vCPUs.");
    const r = fleetRoom(quota, running, mine, want);
    console.log(r.ok ? "ok" : r.why);
    process.exitCode = r.ok ? 0 : 3;
  } else if (cmd === "count") {
    console.log(labStacks(stacks()).length);
  } else {
    console.error("Usage: node lab/tools/lab-name.ts <shell|may-create|expired|count|fleet-room>");
    process.exitCode = 2;
  }
} catch (e) {
  console.error(`STOP: ${(e as Error).message}`);
  process.exitCode = 1;
}
