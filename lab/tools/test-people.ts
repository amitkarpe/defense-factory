// The test people of a console lab run (Goal 41, M2): lab/e2e.sh with DF_E2E_PAGE=console. Writes, into the run's
// evidence folder (outside Git): people.json (the bridge's people list: name, role, e-mail), test-people.json (the same
// with a test password each, for the browser tests) and cognito.json (the fake Cognito's client). Prints the fake
// Cognito's settings as shell lines, and one account that is *not* on the people list: the sign-in test proves that
// Cognito alone does not let a person act (Goal 28). The passwords are new test values every run and work only on
// the fake Cognito.
//   node lab/tools/test-people.ts <evidence folder>
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Name the evidence folder: node lab/tools/test-people.ts <folder>');
  process.exit(2);
}
// Ben asks; Mei decides; Dev gives a critical fix's second approval (the bridge: another manager than the first).
const PEOPLE = [
  { name: 'Ben Tan', role: 'ops', email: 'ben@example.test' },
  { name: 'Mei Lin', role: 'manager', email: 'mei@example.test' },
  { name: 'Dev Kumar', role: 'manager', email: 'dev@example.test' },
];
// A Cognito account that is not on the people list: e2e/lab/signin-password.spec.ts proves it is refused.
const STRANGER = { email: 'stranger@example.test', password: `Lab-stranger-${randomBytes(9).toString('hex')}` };
const people = PEOPLE.map((p) => ({ ...p, password: `Lab-test-${randomBytes(9).toString('hex')}` }));
const client = `labtest${randomBytes(6).toString('hex')}`;
writeFileSync(join(dir, 'people.json'), JSON.stringify({ people: PEOPLE }, null, 1));
writeFileSync(join(dir, 'test-people.json'), JSON.stringify({ people }, null, 1), { mode: 0o600 });
writeFileSync(join(dir, 'cognito.json'), JSON.stringify({ clientId: client, region: 'ap-southeast-1' }));
const users = Object.fromEntries([
  ...people.map((p) => [p.email, p.password]),
  [STRANGER.email, STRANGER.password],
]);
console.log(`export FAKE_COGNITO_CLIENT='${client}'`);
console.log(`export FAKE_COGNITO_USERS='${JSON.stringify(users)}'`);
console.log(`export DF_E2E_STRANGER='${STRANGER.email}:${STRANGER.password}'`);
