// What this server is given at start: its mode, its ports and, in LIVE only, the bridge's address.
// The lab's row in lab/labs.json gives the ports, by the same rules as the old page and bridge (labFor).
// DF_CONSOLE_SERVER_PORT and DF_CONSOLE_PORT set the two console ports for a preview.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { labDataDir, labFor, portsOf, type LabTable } from '../../app/src/core/labname.ts';
import type { AuthConfig } from './kernel/auth.ts';
import type { Label } from './kernel/journal.ts';
import { readMode, type Mode } from './kernel/mode.ts';

export interface Config {
  mode: Mode;
  port: number;
  /** The exact Host values this server answers to. */
  hosts: string[];
  /** The exact origins of the console page. */
  origins: string[];
  /** The port of the console page. Its build reads it here, so the page and the server agree. */
  pagePort: number;
  auth: AuthConfig;
  /** The private folder of the database, outside Git. One file for each mode. DF_CONSOLE_DIR sets it. */
  dir: string;
  /** This server's label for an approval: TEST when an agent runs it (DF_APPROVER=test-agent, as in the bridge). */
  label: Label;
}

type EnvVars = Record<string, string | undefined>;
const LABS = new URL('../../lab/labs.json', import.meta.url);

function port(name: string, raw: string | undefined, fromRow: number | undefined): number {
  const n = raw === undefined ? fromRow : Number(raw);
  if (n === undefined) throw new Error(`This lab has no console ports in lab/labs.json. Set ${name}.`);
  if (!Number.isInteger(n) || n < 1024 || n > 65535)
    throw new Error(`${name} must be a port from 1024 to 65535.`);
  return n;
}

export function readConfig(
  env: EnvVars = process.env,
  table: LabTable = JSON.parse(readFileSync(LABS, 'utf8')) as LabTable,
): Config {
  const mode = readMode(env);
  const lab = labFor(table, env);
  const row = Object.hasOwn(table.labs, lab.name) ? table.labs[lab.name] : undefined;
  const server = port('DF_CONSOLE_SERVER_PORT', env.DF_CONSOLE_SERVER_PORT, row?.consoleServer);
  const page = port('DF_CONSOLE_PORT', env.DF_CONSOLE_PORT, row?.console);
  if (server === page) throw new Error('The console page and the console server need two different ports.');
  // A port of the old page or bridge, or of another lab, is not ours, also when it is set by hand.
  const mine = [server, page];
  if ([lab.page, lab.bridge, lab.spare].some((p) => mine.includes(p))) {
    throw new Error(
      `The console ports (${mine.join(', ')}) clash with the page, the bridge or the spare port.`,
    );
  }
  for (const [other, entry] of Object.entries(table.labs)) {
    if (other !== lab.name && portsOf(entry).some((p) => mine.includes(p))) {
      throw new Error(`The console ports (${mine.join(', ')}) clash with the lab "${other}".`);
    }
  }
  const both = (p: number, scheme = ''): string[] => [`${scheme}127.0.0.1:${p}`, `${scheme}localhost:${p}`];
  // A MOCK server is never given the bridge's address.
  const auth: AuthConfig = mode === 'MOCK' ? { mode } : { mode, bridgeUrl: `http://127.0.0.1:${lab.bridge}` };
  // MOCK data is a cache. LIVE data is kept where the bridge keeps the lab's log. A lab that is not the default has its own folder.
  const base = join(homedir(), mode === 'MOCK' ? '.cache' : '.local/share', 'defense-factory');
  const dir = env.DF_CONSOLE_DIR || join(labDataDir(lab, table, base), 'console');
  const label: Label = env.DF_APPROVER === 'test-agent' ? 'TEST' : 'HUMAN';
  return {
    mode,
    port: server,
    hosts: both(server),
    origins: both(page, 'http://'),
    pagePort: page,
    auth,
    dir,
    label,
  };
}
