// The Notice module (docs/foundation/M2.md, slice 4): a notice, read and matched to the servers, as the old page
// does on sample data. The same core functions in the same order (app/src/backend.ts, sampleBackend.drop):
// a table is read; a picture or a text notice goes to a person. Nothing is written, and nothing runs.
// MOCK only in M2. In the lab the AI reader stays on the old page until M3, when the console has its own sign-in.
import { readdirSync, readFileSync } from 'node:fs';
import type { NoticeFix, NoticeRow, NoticeState } from '../../../contract/notice.ts';
import {
  isTableFile,
  looksBinary,
  MAX_BYTES,
  mergeAdvisories,
  NOT_TEXT_SAMPLE,
  parseAdvisory,
  TEXT_IN_LAB,
} from '../../../../app/src/core/advisory.ts';
import { criticalCves, criticalWhy } from '../../../../app/src/core/critical.ts';
import { countServers, matchAdvisory } from '../../../../app/src/core/match.ts';
import {
  SAMPLE_ADVISORY_CSV,
  SAMPLE_FILE_NAME,
  SAMPLE_SERVERS,
} from '../../../../app/src/core/samplenotice.ts';
import { namedActions, Refusal } from '../../kernel/auth.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import type { ServerModule } from '../../kernel/module.ts';

export const NOTICE_ACTIONS = namedActions({ read: ['notice.read'], write: [] });
export const IN_THE_LAB =
  'In the lab the AI reader stays on the old page until M3, when the console has its own sign-in.';

const STATES: Record<NoticeState, string> = {
  fixes: 'Fixes found',
  nothing: 'Nothing to fix',
  person: 'A person reads it',
};

/** One notice, as the old page reads one file on sample data. */
export function readNotice(name: string, text: string, order = 0): NoticeRow {
  const read = looksBinary(text)
    ? { items: [], problems: [`${name}: ${NOT_TEXT_SAMPLE}`] }
    : isTableFile(name, text)
      ? parseAdvisory(text, name)
      : { items: [], problems: [`${name}: ${TEXT_IN_LAB}`] };
  const result = mergeAdvisories([read]);
  const found = matchAdvisory(result.items, SAMPLE_SERVERS);
  const critical = criticalCves(result.items, new Map());
  const fixes: NoticeFix[] = found.groups.map((g) => ({
    pkg: g.pkg,
    fixedVersion: g.fixedVersion,
    urgency: criticalWhy(g.cves, critical) ? 'urgent' : g.urgency,
    servers: g.servers.length,
    cves: g.cves.join(', '),
    critical: criticalWhy(g.cves, critical),
  }));
  const state: NoticeState =
    !result.items.length && result.problems.length ? 'person' : fixes.length ? 'fixes' : 'nothing';
  return {
    id: name,
    order,
    state,
    stateText: STATES[state],
    items: result.items.length,
    fixes,
    servers: countServers(found.groups),
    notHere: found.notHere,
    problems: result.problems,
  };
}

/** The sample notices: the old page's own example, then the lab's sample notices that are text. */
/** `folder` is a URL that ends in "/", so a checkout path with a space or other escaped letters still works. */
export function sampleNotices(folder = new URL('../../../../lab/scenarios/', import.meta.url)) {
  const names = readdirSync(folder)
    .filter((n) => /(^lab-advisory|-notice)\.(csv|json|txt)$/.test(n))
    .sort();
  return [
    { name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV },
    ...names.map((name) => ({ name, text: readFileSync(new URL(name, folder), 'utf8') })),
  ];
}

const textOf = (raw: unknown): { name: string; text: string } => {
  const { name, text } = (raw ?? {}) as { name?: unknown; text?: unknown };
  if (typeof text !== 'string' || !text.trim()) throw new Refusal(400, 'Paste the text of a notice.');
  if (new TextEncoder().encode(text).length > MAX_BYTES)
    throw new Refusal(413, 'The notice is larger than 256 KB.');
  const file = typeof name === 'string' && /^[\w .-]{1,80}$/.test(name) ? name : 'pasted.csv';
  return { name: file, text };
};

export function noticeModule(): ServerModule {
  return {
    id: 'notice',
    actions: NOTICE_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const rows = live ? [] : sampleNotices().map((f, order) => readNotice(f.name, f.text, order));
      const list: ListDef<NoticeRow> = {
        rev: () => 'sample',
        rows: () => rows,
        id: (row) => row.id,
        sorts: { order: (row) => row.order, name: (row) => row.id, servers: (row) => row.servers },
        defaultSort: { sort: 'order', order: 'asc' },
        filters: { state: (row) => row.stateText },
        search: (rows, q) => rows.filter((row) => row.id.toLowerCase().includes(q.toLowerCase())),
      };
      listRoutes(kit, '/v1/notice/samples', 'notice.read', list);
      // A read with a body: the pasted notice. It changes nothing.
      kit.query('/v1/notice/read', 'notice.read', async (c) => {
        if (live) throw new Refusal(409, IN_THE_LAB);
        const { name, text } = textOf(await c.req.json().catch(() => undefined));
        return c.json(readNotice(name, text));
      });
    },
  };
}
