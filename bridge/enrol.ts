// Gives one person a one-time code to register a passkey (Goal 27, Issue #151). Run it on this Mac, at the keyboard:
//   node bridge/enrol.ts "Asha Rao"
// The code works once, for ten minutes, for that name only. Only its hash is stored. It is not a password: it lets
// the person register a passkey, and the passkey is what signs them in after that.
import { loadPeople } from "./people.ts";
import { PASSKEY_FILE, makeInvite } from "./signin.ts";
import { findPerson } from "../app/src/core/people.ts";

const name = process.argv.slice(2).join(" ").trim();
const list = await loadPeople();
const person = findPerson(list.people, name);
if (!person) {
  console.error(name ? `"${name}" is not on the people list.` : 'Usage: node bridge/enrol.ts "Name on the people list"');
  console.error(list.people.length ? `Names: ${list.people.map((p) => p.name).join(", ")}` : "The people list is empty or cannot be read.");
  process.exit(1);
}
let code: string;
try { code = await makeInvite(person.name); }
catch (e) { console.error(`No code was made: ${(e as Error).message}`); process.exit(1); }
console.log(`One-time code for ${person.name} (valid 10 minutes, works once):\n\n  ${code}\n`);
console.log(`On the page, open it as http://localhost:<port>, pick this name, choose "Register a passkey" and type the code.`);
console.log(`Passkeys are kept in ${PASSKEY_FILE.replace(process.env.HOME ?? "~", "~")} (public keys only).`);
