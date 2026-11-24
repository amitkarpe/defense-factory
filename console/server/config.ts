// What this server is given at start: its mode, its ports and, in LIVE only, the bridge's address.
// The lab's row in lab/labs.json gives the ports, by the same rules as the bridge (labFor). The page is the lab's
// page port (M5 slice 7); the server is the row's consoleServer.
// DF_CONSOLE_SERVER_PORT and DF_CONSOLE_PORT set the two console ports for a preview.
// DF_CONSOLE_NAME gives the console one more name on this Mac, for example df.localhost (MOCK) or live.df.localhost (LIVE).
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
  /** LIVE only: the bridges this console talks to, by target name. The first is the default. DF_TARGETS="lab=main,amit=amit" maps a
   * target name to its lab row in lab/labs.json (so to its bridge port). No setting: one target, this lab. */
  targets: { name: string; bridgeUrl: string }[];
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

function targetsOf(
  raw: string | undefined,
  table: LabTable,
  mode: Mode,
  labName: string,
  labBridge: number,
): Config['targets'] {
  if (mode === 'MOCK') {
    if (raw !== undefined) throw new Error('DF_TARGETS is for LIVE only: a MOCK server has no bridge.');
    return [];
  }
  if (!raw) return [{ name: labName, bridgeUrl: `http://127.0.0.1:${labBridge}` }];
  const out: Config['targets'] = [];
  for (const pair of raw.split(',')) {
    const [name, row, ...extra] = pair.split('=').map((s) => s.trim());
    if (!/^[a-z][a-z0-9-]{0,19}$/.test(name ?? '') || !row || extra.length)
      throw new Error('DF_TARGETS must look like lab=main,amit=amit (target name = lab row).');
    if (out.some((t) => t.name === name)) throw new Error(`DF_TARGETS names "${name}" twice.`);
    if (!Object.hasOwn(table.labs, row)) throw new Error(`DF_TARGETS: no lab row "${row}" in lab/labs.json.`);
    out.push({ name, bridgeUrl: `http://127.0.0.1:${table.labs[row].bridge}` });
  }
  return out;
}

export function readConfig(
  env: EnvVars = process.env,
  table: LabTable = JSON.parse(readFileSync(LABS, 'utf8')) as LabTable,
): Config {
  const mode = readMode(env);
  const lab = labFor(table, env);
  const row = Object.hasOwn(table.labs, lab.name) ? table.labs[lab.name] : undefined;
  const server = port('DF_CONSOLE_SERVER_PORT', env.DF_CONSOLE_SERVER_PORT, row?.consoleServer);
  // M5 slice 7, the switch: the console's page is the lab's page, on the lab's page port (DF_PAGE_PORT wins).
  const page = port('DF_CONSOLE_PORT', env.DF_CONSOLE_PORT, lab.page);
  if (server === page) throw new Error('The console page and the console server need two different ports.');
  // The bridge's ports, or a port of another lab, are not ours, also when they are set by hand.
  const mine = [server, page];
  if ([lab.bridge, lab.spare].some((p) => mine.includes(p)) || server === lab.page) {
    throw new Error(
      `The console ports (${mine.join(', ')}) clash with the bridge, its spare port or the page.`,
    );
  }
  for (const [other, entry] of Object.entries(table.labs)) {
    if (other !== lab.name && portsOf(entry).some((p) => mine.includes(p))) {
      throw new Error(`The console ports (${mine.join(', ')}) clash with the lab "${other}".`);
    }
  }
  // One more name for this console (Goal N, #577: the page is opened as a name, never as a port). Only a name under .localhost
  // (a browser sends it to this Mac): one or more labels, for example df.localhost or live.df.localhost. MOCK and LIVE.
  const name = env.DF_CONSOLE_NAME;
  if (name !== undefined && !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+localhost$/.test(name))
    throw new Error(
      'DF_CONSOLE_NAME must be one name under .localhost, for example df.localhost or live.df.localhost.',
    );
  const both = (p: number, scheme = ''): string[] =>
    ['127.0.0.1', 'localhost', ...(name === undefined ? [] : [name])].map((host) => `${scheme}${host}:${p}`);
  const targets = targetsOf(env.DF_TARGETS, table, mode, lab.name, lab.bridge);
  // A MOCK server is never given the bridge's address.
  const auth: AuthConfig = mode === 'MOCK' ? { mode } : { mode, bridgeUrl: targets[0].bridgeUrl };
  // MOCK data is a cache. LIVE data is kept where the bridge keeps the lab's log. A lab that is not the default has its own folder.
  const base = join(homedir(), mode === 'MOCK' ? '.cache' : '.local/share', 'defense-factory');
  // Pilot mode (Goal 41) is sample data on a person's inventory: there is no bridge, so it is MOCK only.
  if (env.DF_PILOT_INVENTORY && mode !== 'MOCK')
    throw new Error('DF_PILOT_INVENTORY is for MOCK only: pilot mode has no bridge.');
  const dir = env.DF_CONSOLE_DIR || join(labDataDir(lab, table, base), 'console');
  const label: Label = env.DF_APPROVER === 'test-agent' ? 'TEST' : 'HUMAN';
  return {
    mode,
    port: server,
    hosts: both(server),
    // A preview behind the shared front door (local-hub, port 80) is opened as http://<name>, with no port: allow that origin too.
    origins: [...both(page, 'http://'), ...(name === undefined ? [] : [`http://${name}`])],
    pagePort: page,
    auth,
    targets,
    dir,
    label,
  };
}
