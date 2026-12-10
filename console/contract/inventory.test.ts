// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: every bridge route has a console home; a change is a fixed command of the closed bridge list.
// Nothing is lost (docs/foundation/M5.md, decision 6): every route of the bridge (routes.json, which routes.test.ts
// compares with the bridge's code) has a console home before the old page goes. A change is a fixed command of the
// closed bridge list; a read is a console route that reads the same thing. OPEN is what is not done yet: it must
// shrink to nothing before the old page retires (slice 8).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRIDGE_OPERATIONS } from './operations.ts';
import { readJson } from './source.ts';

interface Route {
  method: string;
  path: string;
  owner: string;
}
const routes = readJson<{ routes: Route[] }>('console/contract/routes.json').routes;
const key = (r: Pick<Route, 'method' | 'path'>) => `${r.method} ${r.path}`;
const CONSOLE = new Set(routes.filter((r) => r.owner === 'console').map(key));
const COMMANDS = new Set(Object.values(BRIDGE_OPERATIONS).map((o) => `POST ${o.path}`));

/** A bridge read and the console route that shows the same thing. */
const READS: Record<string, string> = {
  'GET /api/patching': 'GET /v1/operations/patching',
  'GET /api/images': 'GET /v1/operations/images',
  'GET /api/rules': 'GET /v1/operations/rules',
  'GET /api/containers': 'GET /v1/operations/containers',
  'GET /api/functions': 'GET /v1/operations/functions',
  'GET /api/costs': 'GET /v1/operations/costs',
  'GET /api/patching/jobs/:id': 'GET /v1/operations/patching/jobs/:id',
  'GET /api/images/jobs/:id': 'GET /v1/operations/images/jobs/:id',
  'GET /api/rules/jobs/:id': 'GET /v1/operations/rules/jobs/:id',
  'GET /api/containers/jobs/:id': 'GET /v1/operations/containers/jobs/:id',
  'GET /api/functions/jobs/:id': 'GET /v1/operations/functions/jobs/:id',
  'GET /api/costs/jobs/:id': 'GET /v1/operations/costs/jobs/:id',
  'GET /api/runs/:id': 'GET /v1/operations/runs/:id',
  'GET /api/feeds': 'GET /v1/notice/sources',
  // The notice's other inputs (slice 6): the mail folder and a scanned PDF.
  'GET /api/inbox': 'GET /v1/notice/mail',
  'POST /api/inbox/read': 'POST /v1/notice/mail/read',
  'POST /api/scan': 'POST /v1/notice/scan',
  // The ledger, the people list, the servers and the earned record: the console reads the same files (M2, M3).
  'GET /api/ledger': 'GET /v1/audit/entries',
  'GET /api/people': 'GET /v1/people/items',
  'GET /api/servers': 'GET /v1/estate/resources',
  // Goal J (#561): where a server listens (its own socket table), read on the Patching drawer.
  'GET /api/listeners': 'GET /v1/operations/listeners',
  'GET /api/libraries': 'GET /v1/operations/libraries',
  'GET /api/shield/plan': 'GET /v1/operations/shield',
  'GET /api/earned': 'GET /v1/automation/types',
  'GET /api/fleet': 'GET /v1/automation/fleet',
  'GET /api/watched': 'GET /v1/watch/servers',
  'POST /api/watched/change': 'POST /v1/watch/change',
  // The memory file (slice 6): the Audit export writes the same format, of the lines a person selects (all of them).
  'GET /api/memory/export': 'POST /v1/audit/entries/export',
  'GET /api/trail': 'GET /v1/audit/entries/:id/trail',
  // The bridge's health and the AI agent's recent steps, on the Overview.
  'GET /api/health': 'GET /v1/overview/lab',
  'GET /api/agent/events': 'GET /v1/overview/lab',
  // Sign-in (M3): the console's own session asks the bridge.
  'POST /api/signin/me': 'GET /v1/meta',
  'POST /api/signin/password': 'POST /v1/session/password',
  'POST /api/signin/challenge': 'POST /v1/session/challenge',
  'POST /api/signin/verify': 'POST /v1/session/verify',
  'POST /api/signin/enrol-challenge': 'POST /v1/session/enrol-challenge',
  'POST /api/signin/register': 'POST /v1/session/register',
  'POST /api/signin/out': 'POST /v1/session/out',
};

/** Not done yet. Empty since slice 6: every route of the bridge has a home, so the old page can retire (slice 8). */
const OPEN: string[] = [];

test('every bridge route has a console home, or is on the open list', () => {
  const homeless = routes
    .filter((r) => r.owner === 'bridge')
    .map(key)
    .filter((k) => !COMMANDS.has(k) && !(READS[k] && CONSOLE.has(READS[k])))
    .sort();
  assert.deepEqual(homeless, [...OPEN].sort());
});

test('each named console home is a real console route', () => {
  const missing = Object.values(READS).filter((k) => !CONSOLE.has(k));
  assert.deepEqual(missing, []);
});
