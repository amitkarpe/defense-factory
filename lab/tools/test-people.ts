// The test people of a console lab run (Goal 41, M2): lab/e2e.sh. Writes, into the run's
// evidence folder (outside Git): people.json (the bridge's people list: name, role, e-mail), test-people.json (the same
// with a test password each, for the browser tests) and cognito.json (the fake Cognito's client). Prints the fake
// Cognito's settings as shell lines, and one account that is *not* on the people list: the sign-in test proves that
// Cognito alone does not let a person act (Goal 28). The passwords are new test values every run and work only on
// the fake Cognito.
//   node lab/tools/test-people.ts <evidence folder> [--trial]
// --trial (the hand trial of Goal B, lab/hand-trial.sh and lab/try-proof.sh): six simple test people and one test password for all of them.
// The password is never in the repository. It is DF_TRIAL_PASSWORD from the environment, else DF_TRIAL_PASSWORD in the file
// ~/.config/defense-factory/trial.env (outside Git, mode 600), else a random one made here. The fake Cognito has no password rule, so
// nothing is weakened, and the value works only there, never on a real Cognito. The callers print it at the start. A lab run (no
// flag) keeps its three people and a new password each run.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = process.argv[2];
const TRIAL = process.argv.includes('--trial');
if (!dir || dir.startsWith('--')) {
  console.error('Name the evidence folder: node lab/tools/test-people.ts <folder> [--trial]');
  process.exit(2);
}
// Ben asks; Mei decides; Dev gives a critical fix's second approval (the bridge: another manager than the first).
const LAB_PEOPLE = [
  { name: 'Ben Tan', role: 'ops', email: 'ben@example.test' },
  { name: 'Mei Lin', role: 'manager', email: 'mei@example.test' },
  { name: 'Dev Kumar', role: 'manager', email: 'dev@example.test' },
];
// The hand trial: Amit, Deepika and Derek ask; Kishore, Jeremy and Sarwanand decide (the first asks, the first manager approves,
// and a critical fix's second approval is another manager). Fake sign-in only.
/** The one test password of the hand trial: the environment, else the private file outside Git, else a random value. */
function trialPassword(): string {
  const fromEnv = process.env.DF_TRIAL_PASSWORD;
  if (fromEnv) return fromEnv;
  try {
    const line = readFileSync(join(homedir(), '.config', 'defense-factory', 'trial.env'), 'utf8')
      .split('\n')
      .find((l) => /^\s*(export\s+)?DF_TRIAL_PASSWORD=/.test(l));
    const value = line?.replace(/^[^=]*=/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
    if (value) return value;
  } catch {
    // No file: a random password below.
  }
  return `Trial-${randomBytes(6).toString('hex')}`;
}
const TRIAL_PASSWORD = TRIAL ? trialPassword() : '';
// The people go into a single-quoted line that hand-trial.sh sources: a quote or a line break in the password would break it.
if (/['\r\n]/.test(TRIAL_PASSWORD)) {
  console.error("STOP: the test password (DF_TRIAL_PASSWORD) must not contain a single quote ' or a line break.");
  process.exit(2);
}
const TRIAL_PEOPLE = [
  { name: 'Amit', role: 'ops', email: 'amit@example.test' },
  { name: 'Deepika', role: 'ops', email: 'deepika@example.test' },
  { name: 'Derek', role: 'ops', email: 'derek@example.test' },
  { name: 'Kishore', role: 'manager', email: 'kishore@example.test' },
  { name: 'Jeremy', role: 'manager', email: 'jeremy@example.test' },
  { name: 'Sarwanand', role: 'manager', email: 'sarwanand@example.test' },
];
const PEOPLE = TRIAL ? TRIAL_PEOPLE : LAB_PEOPLE;
// A Cognito account that is not on the people list: e2e/lab/signin-password.spec.ts proves it is refused.
const STRANGER = { email: 'stranger@example.test', password: `Lab-stranger-${randomBytes(9).toString('hex')}` };
const people = PEOPLE.map((p) => ({ ...p, password: `Lab-test-${randomBytes(9).toString('hex')}` }));
if (TRIAL) for (const p of people) p.password = TRIAL_PASSWORD;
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
