// Parallel labs (Goal 19, Issue #73): one lab stack per worker. Pure logic, used by the lab scripts (through
// lab/tools/lab-name.ts), the bridge and the browser tests. The table of names and ports is lab/labs.json.

export const PROJECT = "defense-factory";
/** Every lab stack is named this, then the lab name: defense-factory-lab-worker1. */
export const STACK_PREFIX = "defense-factory-lab-";
/** The one stack of the time before Goal 19. The janitor still knows it, so it is never left behind. */
export const LEGACY_STACK = "defense-factory-lab";
/** A lab name: a small letter first, then small letters and digits, 2 to 12 in all. It goes into AWS names and tags. */
export const LAB_NAME = /^[a-z][a-z0-9]{1,11}$/;

export interface LabEntry { page: number; bridge: number }
export interface LabTable { default: string; maxStacks: number; ttlHours: number; labs: Record<string, LabEntry> }

/** The fixed Systems Manager commands of one stack. Each stack has its own, so two labs never share one. */
export const DOCUMENT_KINDS = ["update-packages", "check-packages", "undo-update", "health", "scan-now"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface Lab {
  /** worker1, validator, fixer, main, … */
  name: string;
  /** defense-factory-lab-worker1 */
  stack: string;
  /** The port of the page, the bridge, and a spare one (a second bridge in the memory move test). */
  page: number;
  bridge: number;
  spare: number;
  /** The weekly patch scan of this stack. */
  schedule: string;
  /** The tag Lab=<name> that each resource of this lab carries. */
  tag: { Key: "Lab"; Value: string };
}

const port = (v: string | undefined): number | undefined => {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1024 || n > 65534) throw new Error(`Not a port: ${v}`);
  return n;
};

/**
 * The lab of this worker, from DF_LAB_NAME (default: the table's default, worker1). A name in the table brings its ports.
 * Another valid name works only with both DF_PAGE_PORT and DF_BRIDGE_PORT, so two labs never pick the same port by chance.
 * DF_PAGE_PORT and DF_BRIDGE_PORT also override the ports of a known name.
 */
export function labFor(table: LabTable, env: Record<string, string | undefined>): Lab {
  const name = env.DF_LAB_NAME || table.default;
  if (!LAB_NAME.test(name)) throw new Error(`DF_LAB_NAME "${name}" is not a lab name: a small letter first, then small letters and digits, 2 to 12 in all.`);
  const known = Object.hasOwn(table.labs, name) ? table.labs[name] : undefined;
  const page = port(env.DF_PAGE_PORT) ?? known?.page, bridge = port(env.DF_BRIDGE_PORT) ?? known?.bridge;
  if (page === undefined || bridge === undefined) throw new Error(`The lab "${name}" is not in lab/labs.json. Add it there, or set DF_PAGE_PORT and DF_BRIDGE_PORT.`);
  if (new Set([page, bridge, bridge + 1]).size < 3) throw new Error("The page, the bridge and the spare port (the bridge + 1) need three different ports.");
  // A port of another lab in the table is that lab's, also when this lab sets its ports itself.
  for (const [other, e] of Object.entries(table.labs)) {
    if (other === name) continue;
    const taken = [e.page, e.bridge, e.bridge + 1];
    if ([page, bridge, bridge + 1].some((p) => taken.includes(p))) throw new Error(`The ports of "${name}" clash with the lab "${other}" (${taken.join(", ")}).`);
  }
  const stack = `${STACK_PREFIX}${name}`;
  return { name, stack, page, bridge, spare: bridge + 1, schedule: `${stack}-weekly-patch-scan`, tag: { Key: "Lab", Value: name } };
}

/**
 * Where a bridge of this lab keeps its log and its last checks. The default lab keeps the owner's folder as before Goal 19,
 * so no history moves; another lab gets a folder of its own, so two bridges on one Mac never write the same file.
 */
export const labDataDir = (lab: Pick<Lab, "name">, table: Pick<LabTable, "default">, base: string): string =>
  lab.name === table.default ? base : `${base}/labs/${lab.name}`;

/**
 * The AWS session name of a person in this lab (at most 64 characters): "test-agent-as-Sample-Manager@validator".
 * Two labs work as the same bridge role at the same time, so the lab is part of the name: AWS's own record of one lab
 * never shows the other lab's calls.
 */
export function labSession(session: string, lab: Pick<Lab, "name">): string {
  const tail = `@${lab.name}`;
  return `${session.slice(0, 64 - tail.length)}${tail}`;
}

/** The name of one fixed command of this lab's stack: defense-factory-lab-worker1-update-packages. */
export const documentName = (lab: Pick<Lab, "stack">, kind: DocumentKind): string => `${lab.stack}-${kind}`;

/** A server of this lab is named after its stack: defense-factory-lab-worker1-a … -d. */
export const serverName = (lab: Pick<Lab, "stack">, letter: "a" | "b" | "c" | "d"): string => `${lab.stack}-${letter}`;

/** The letter of a server of this lab, or null for any other name (another lab's server, or something else). */
export function serverLetter(lab: Pick<Lab, "stack">, server: string): "a" | "b" | "c" | "d" | null {
  if (!server.startsWith(`${lab.stack}-`)) return null;
  const rest = server.slice(lab.stack.length + 1);
  return rest === "a" || rest === "b" || rest === "c" || rest === "d" ? rest : null;
}

/** The AWS filter that keeps a query to this lab's own servers: the stack tag that CloudFormation puts on them. */
export const ownStackFilter = (lab: Pick<Lab, "stack">): string => `Name=tag:aws:cloudformation:stack-name,Values=${lab.stack}`;

/** The AWS filters for resources that the bridge or the scripts make outside the stack (images, snapshots, leftovers). */
export const ownTagFilters = (lab: Pick<Lab, "name">, purpose: string): string[] =>
  [`Name=tag:project,Values=${PROJECT}`, `Name=tag:Lab,Values=${lab.name}`, `Name=tag:purpose,Values=${purpose}`];

/** A JMESPath test for "this project's and this lab's", for a `--query` on a resource with `Tags`. */
export const ownTagQuery = (lab: Pick<Lab, "name">): string =>
  `Tags[?Key=='project' && Value=='${PROJECT}'] && Tags[?Key=='Lab' && Value=='${lab.name}']`;

type Tags = { Key?: string; Value?: string }[] | Record<string, string> | null | undefined;
const tagOf = (tags: Tags, key: string): string => {
  if (!tags) return "";
  if (Array.isArray(tags)) return tags.find((t) => t.Key === key)?.Value ?? "";
  return Object.hasOwn(tags, key) ? tags[key] : "";
};

/**
 * True when a resource is this project's and this lab's. With no lab (the page's pure logic in sample mode, or old callers),
 * the project tag alone counts, as before Goal 19.
 */
export function isOwn(tags: Tags, lab?: Pick<Lab, "name">): boolean {
  if (tagOf(tags, "project") !== PROJECT) return false;
  return !lab || tagOf(tags, "Lab") === lab.name;
}

/** The tags of a new stack: Owner, Lab and TTL (Goal 19), next to the tags the project had before. */
export function stackTags(lab: Pick<Lab, "name">, owner: string, ttlHours: number, now = new Date()): Record<string, string> {
  return { Owner: owner, Lab: lab.name, TTL: new Date(now.getTime() + ttlHours * 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z") };
}

// ---------- the guardrails: at most four stacks, and the janitor ----------

/** One CloudFormation stack, as `describe-stacks` lists it. */
export interface StackRow { name: string; status: string; tags: Tags }

/** The lab name of a lab stack of this project, "" for the legacy stack, null for any other stack. */
export function labOfStack(row: StackRow): string | null {
  if (tagOf(row.tags, "project") !== PROJECT) return null;
  if (row.name === LEGACY_STACK) return "";
  if (!row.name.startsWith(STACK_PREFIX)) return null;
  const name = row.name.slice(STACK_PREFIX.length);
  return LAB_NAME.test(name) ? name : null;
}

/** The lab stacks of this project that exist now. A stack that is fully deleted does not count. */
export const labStacks = (rows: StackRow[]): StackRow[] => rows.filter((r) => labOfStack(r) !== null && r.status !== "DELETE_COMPLETE");

/** May this lab make its stack? No when its stack is already there, or when the account already holds the most lab stacks. */
export function mayCreate(rows: StackRow[], lab: Pick<Lab, "stack">, maxStacks: number): { ok: boolean; why: string } {
  const live = labStacks(rows);
  const mine = live.find((r) => r.name === lab.stack);
  if (mine) return { ok: false, why: `Stack ${lab.stack} already exists (${mine.status}). Run 'status', or 'down' first.` };
  if (live.length >= maxStacks) return { ok: false, why: `The lab account already holds ${live.length} lab stacks (${live.map((r) => r.name).join(", ")}); the most is ${maxStacks}. Run 'janitor', or ask the owner of one to run 'down'.` };
  return { ok: true, why: "" };
}

/** When a stack's time is over: its TTL tag (Goal 19), or the lower-case ttl tag of the stacks before it. NaN when it has none. */
export function ttlOf(row: StackRow): number {
  return Date.parse(tagOf(row.tags, "TTL") || tagOf(row.tags, "ttl"));
}

/**
 * The stacks the janitor deletes: lab stacks of this project whose time is over. A stack with no readable time is
 * never deleted by the janitor (it is listed, for a person). Another project's stack is never in the list.
 */
export function expiredStacks(rows: StackRow[], now = new Date()): { expired: StackRow[]; noTtl: StackRow[] } {
  // A stack that AWS is busy with (made, changed or deleted right now) is left alone; the next run sees it again.
  const live = labStacks(rows).filter((r) => !/_IN_PROGRESS$/.test(r.status));
  return {
    expired: live.filter((r) => ttlOf(r) <= now.getTime()),
    noTtl: live.filter((r) => Number.isNaN(ttlOf(r))),
  };
}
