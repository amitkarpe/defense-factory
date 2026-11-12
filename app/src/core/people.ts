// The people who act on this page (Goal 8): a short local list, and each person picks their own name.
// There is no sign-in and no secret. A name on a proof says which name was picked on this Mac;
// it does not prove who sat there. Pure: no network, no file system.

export type Role = "ops" | "manager";
/** `email` (Goal 28): the address this person signs in with by password; optional, and lower case. It is how Cognito's answer finds the person on this list. */
export interface Person { name: string; role: Role; email?: string }

export const ROLE_LABEL: Record<Role, string> = { ops: "Ops engineer", manager: "Manager" };
/** "Asha Rao (Ops engineer)": how a person is written in the log and on a proof. */
export const showPerson = (p: Person): string => `${p.name} (${ROLE_LABEL[p.role]})`;

export const MAX_PEOPLE = 50;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,120}\.[^\s@.]{2,}$/;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} .'-]{0,58}[\p{L}\p{N}.]$/u;

/** Reads the people list: `{ "people": [{ "name": "…", "role": "ops" | "manager" }] }`. A bad row is left out and named. */
export function readPeople(data: unknown): { people: Person[]; problems: string[] } {
  const rows = Array.isArray(data) ? data : (data as { people?: unknown } | null)?.people;
  if (!Array.isArray(rows)) return { people: [], problems: ["The people list must be a list of names with a role."] };
  const people: Person[] = [], problems: string[] = [];
  const seen = new Set<string>(), seenMail = new Set<string>();
  for (const [i, row] of rows.slice(0, MAX_PEOPLE).entries()) {
    const name = String((row as { name?: unknown } | null)?.name ?? "").trim().replace(/\s+/g, " ");
    const role = String((row as { role?: unknown } | null)?.role ?? "").trim().toLowerCase();
    if (!NAME.test(name)) { problems.push(`Row ${i + 1}: the name cannot be read.`); continue; }
    if (role !== "ops" && role !== "manager") { problems.push(`Row ${i + 1} (${name}): the role must be "ops" or "manager".`); continue; }
    if (seen.has(name.toLowerCase())) { problems.push(`Row ${i + 1} (${name}): this name is on the list twice.`); continue; }
    const rawMail = (row as { email?: unknown } | null)?.email;
    const email = rawMail === undefined || rawMail === null || rawMail === "" ? "" : String(rawMail).trim().toLowerCase();
    if (email && !EMAIL.test(email)) { problems.push(`Row ${i + 1} (${name}): the e-mail cannot be read.`); continue; }
    if (email && seenMail.has(email)) { problems.push(`Row ${i + 1} (${name}): this e-mail is on the list twice.`); continue; }
    seen.add(name.toLowerCase());
    if (email) seenMail.add(email);
    people.push(email ? { name, role, email } : { name, role });
  }
  if (rows.length > MAX_PEOPLE) problems.push(`Only the first ${MAX_PEOPLE} people were read.`);
  return { people, problems };
}

/** The person with this e-mail (lower case), or undefined. */
export const findByEmail = (people: Person[], email: string): Person | undefined => (email ? people.find((p) => p.email === email.trim().toLowerCase()) : undefined);

export const findPerson = (people: Person[], name: string): Person | undefined => people.find((p) => p.name === name.trim());

/** The managers who may give the second approval after `first`: every manager except the first approver. */
export const managersFor = (people: Person[], first: string): Person[] => people.filter((p) => p.role === "manager" && p.name !== first);

/** Why `second` cannot give the management approval after `first`, or "" when they can. */
export function secondProblem(people: Person[], first: string, second: string): string {
  const who = findPerson(people, second);
  if (!who) return "Pick the manager's name from the people list.";
  if (who.role !== "manager") return "The second approval must come from a manager.";
  if (who.name === first.trim()) return "The second approval must come from another person than the first approval.";
  return "";
}
