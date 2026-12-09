// The Notice module (docs/foundation/M2.md, slice 4): a notice, read and matched to the servers, as the old page
// does on sample data. The same core functions in the same order (app/src/backend.ts, sampleBackend.drop):
// a table is read; a picture or a text notice goes to a person. Nothing is written, and nothing runs.
// MOCK: the sample servers. LIVE (M3 slice 4): the bridge reads and matches it, read-only (no log line, no fix starts).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  NoticeFix,
  NoticeNeed,
  NoticeRow,
  NoticeSources,
  NoticeState,
  NoticeWatch,
} from '../../../contract/notice.ts';
import { FILES_TOO_LARGE, MAX_FILES, MAX_FILES_BYTES, TOO_MANY_FILES } from '../../../contract/notice.ts';
export { FILES_TOO_LARGE, MAX_FILES, MAX_FILES_BYTES, TOO_MANY_FILES } from '../../../contract/notice.ts';
import {
  isTableFile,
  looksBinary,
  MAX_BYTES,
  mergeAdvisories,
  NOT_TEXT_SAMPLE,
  parseAdvisory,
  TEXT_IN_LAB,
} from '../../../../app/src/core/advisory.ts';
import { clockFor, criticalCves, criticalWhy } from '../../../../app/src/core/critical.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import {
  countServers,
  matchAdvisory,
  type FixGroup,
  type Handled,
  type MatchResult,
  type PersonItem,
} from '../../../../app/src/core/match.ts';
import {
  SAMPLE_ADVISORY_CSV,
  SAMPLE_FILE_NAME,
  SAMPLE_SERVERS,
} from '../../../../app/src/core/samplenotice.ts';
import { isScan, matchScan, SCAN_ALONE, SCANNER_SOURCE } from '../../../../app/src/core/oss.ts';
import { MAX_EML_BYTES, parseMail } from '../../../../app/src/core/eml.ts';
import { isXlsx, xlsxToCsv } from '../../../../app/src/core/xlsx.ts';
import type { Bridge } from '../../kernel/bridge.ts';
import { MAX_BODY } from '../../kernel/http.ts';
import { namedActions, READER, Refusal } from '../../kernel/auth.ts';
import { MAIL_NAME, type MailPart, type MailRead, type MailFolder } from '../../../contract/notice.ts';
import { callFor, groupCall, type CallAnswer } from '../../../../app/src/core/call.ts';
import { intelOfCves, readIntelList, type CveIntel } from '../../../../app/src/core/intel.ts';
import { leftOut, leftOutWords, ratingRank, riskFirst } from '../../../../app/src/core/risk.ts';
import { sampleIntel } from '../../../../app/src/core/intelsample.ts';
import { answersFor, countOutcomes, replyFor, type NoticeAnswer } from '../../../../app/src/core/notice.ts';
import { sampleHandled } from '../../../../app/src/core/memory.ts';
import { pilotMatch } from '../../../../app/src/core/pilot.ts';
import { splitEntry } from '../../../../app/src/core/register.ts';
import type { Inventory } from '../../../../app/src/core/inventory.ts';
import { PILOT_HIDDEN, pilotFeeds, pilotInfo, pilotInventory, pilotSources } from './pilot.ts';
import { BY_AI, checkAiUsage, type AiExplanation } from '../../../contract/explain.ts';
import { checkParts } from '../../../../app/src/core/sources.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import { sampleLog } from '../operations/api.ts';
import type { OperationCommand, ServerModule } from '../../kernel/module.ts';
import { noticeVerdict, VERDICT_WORDS } from '../../../contract/review.ts';
import { logSource, type Source } from '../audit/api.ts';

// `notice.match` asks the bridge, which may spend AI tokens: a signed-in person only. The reply of a notice reads
// the log only, but it is a person's page too (Goal 42, M1 slice 1.1).
export const NOTICE_ACTIONS = namedActions({
  read: ['notice.read'],
  write: ['notice.match', 'notice.reply', 'notice.explain', 'notice.note', 'notice.keep'],
});
export const IN_LIVE = 'In LIVE the AI reader reads it through the bridge. Sign in, then read it.';
export const IN_MOCK = 'MOCK reads the notice on the sample servers.';

const STATES: Record<NoticeState, string> = {
  fixes: 'Fixes found',
  nothing: 'Nothing to fix',
  person: 'A person reads it',
};

/** At most this many no-fix findings are listed on a row; the rest are counted in `watchTotal`. */
const WATCH_MAX = 50;

const rowOf = (
  name: string,
  order: number,
  items: number,
  groups: FixGroup[],
  notHere: string[],
  problems: string[],
  person: string[],
  critical: (g: FixGroup) => string,
  intelOf: (cves: string[]) => CveIntel[],
  needs: PersonItem[] = [],
): NoticeRow => {
  const fixes: NoticeFix[] = groups.map((g) => {
    const intel = intelOf(g.cves);
    const call = groupCall(g, intel);
    return {
      pkg: g.pkg,
      fixedVersion: g.fixedVersion,
      urgency: critical(g) ? 'urgent' : g.urgency,
      servers: g.servers.length,
      on: g.servers.map((s) => s.name),
      ...(g.restart ? { restart: true as const } : {}),
      cves: g.cves.join(', '),
      critical: critical(g),
      intel,
      ...(call ? { call } : {}),
    };
  });
  // Goal H (#551): a finding with no fixed version gets the call "No fix yet: watch", most severe first. It is never a patch to apply.
  // An unknown rating counts as High (the call rule never defers it), so it sorts with High.
  const byName = needs
    .filter((p) => p.noFix)
    .sort(
      (a, b) =>
        ratingRank(a.severity) - ratingRank(b.severity) ||
        a.pkg.localeCompare(b.pkg) ||
        a.server.localeCompare(b.server),
    );
  // Goal R (#605): the list is cut at WATCH_MAX, so what attackers are known to use comes before the rating.
  const watchIntel = intelOf([...new Set(byName.flatMap((p) => p.cves))]);
  const unfixed = riskFirst(
    byName,
    (p) => p.cves,
    watchIntel,
    (p) => ratingRank(p.severity),
  );
  const watch: NoticeWatch[] = unfixed.slice(0, WATCH_MAX).map((p) => {
    const intel = intelOf(p.cves);
    const severity = p.severity ?? 'unknown';
    return {
      pkg: p.pkg,
      server: p.server,
      cves: p.cves.join(', '),
      severity,
      intel,
      call: callFor({
        affected: 'yes',
        hasFix: false,
        severity: severity === 'unknown' ? '' : severity,
        intel,
      }) as CallAnswer,
    };
  });
  const state: NoticeState =
    (!items && problems.length) || (!fixes.length && person.length)
      ? 'person'
      : fixes.length
        ? 'fixes'
        : 'nothing';
  return {
    id: name,
    order,
    state,
    stateText: STATES[state],
    items,
    fixes,
    servers: countServers(groups),
    notHere,
    problems,
    person,
    ...(watch.length
      ? {
          watch,
          ...(unfixed.length > watch.length
            ? {
                watchTotal: unfixed.length,
                watchLeft: leftOutWords(leftOut(unfixed.slice(WATCH_MAX), (p) => p.cves, watchIntel)),
              }
            : {}),
        }
      : {}),
  };
};

/** The CVE numbers of a register row, as the old page wrote them: "CVE-1", or "2 CVEs". */
const cveText = (cves: string[]): string => {
  const known = cves.filter((cve) => /^CVE-\d{4}-\d{4,}$/i.test(cve));
  return known.length ? ` (${known.length === 1 ? known[0] : `${known.length} CVEs`})` : '';
};

/**
 * What a person must check, as the old page's own list of what a fix leaves open: a server's package, a register
 * row that needs a person (with its CVE numbers, as the old page's "person source" line showed them), and a row that
 * no server answered for.
 */
const personOf = (match: MatchResult): string[] => [
  ...(match.needsPerson ?? []).map((p) => `${p.server}: ${p.pkg}. ${p.reason}`),
  ...(match.register ?? [])
    .filter((r) => r.outcome === 'person')
    .map((r) => `${productName(r.product ?? r.name)}${cveText(r.cves)}. ${r.reason}`),
  ...(match.unchecked ?? []).map((u) => `${u}. Could not be checked, because no lab server answered.`),
];

/** At most this many products that need a person are listed with a card; the rest are counted in `needsTotal`. */
const NEEDS_MAX = 30;

/** Goal S (#606): the lines of `personOf` by product, so each product gets a card, an owner and an answer. A name that
 * may not be shown (a path, a very long name) gets no card: under a shared stand-in word, the answer of one product
 * would show on another. Its line stays in `person`, and the page counts it in `needsTotal`. */
export const needsOf = (match: MatchResult): Pick<NoticeRow, 'needs' | 'needsTotal'> => {
  const rows = new Map<string, NoticeNeed>();
  const unnamed = new Set<string>();
  const add = (name: string, cves: string[], why: string, on?: string) => {
    const id = name.toLowerCase();
    if (plain(name, '') !== name) return void unnamed.add(id);
    const row = rows.get(id) ?? rows.set(id, { name, cves: [], why }).get(id)!;
    const known = cves.map((c) => c.toUpperCase()).filter((c) => /^CVE-\d{4}-\d{4,7}$/.test(c));
    row.cves = [...new Set([...row.cves, ...known])];
    if (on) row.on = [...new Set([...(row.on ?? []), on])];
  };
  // A finding with no fixed version is not here: it has its own line in `watch`.
  for (const p of match.needsPerson ?? [])
    if (!p.noFix) add(p.pkg, p.cves, `${p.server}: ${p.reason}`, p.server);
  for (const r of match.register ?? [])
    if (r.outcome === 'person') add(r.product ?? r.name, r.cves ?? [], r.reason);
  for (const u of match.unchecked ?? []) {
    const { name, cve } = splitEntry(u);
    add(name, cve ? [cve] : [], 'Could not be checked, because no lab server answered.');
  }
  const needs = [...rows.values()].slice(0, NEEDS_MAX);
  const total = rows.size + unnamed.size;
  return { ...(needs.length ? { needs } : {}), ...(total > needs.length ? { needsTotal: total } : {}) };
};

/** A day, in Singapore time: the day of an earlier proof, as a plain day. */
const dayOf = (iso: string | undefined): string => {
  const at = Date.parse(iso ?? '');
  return Number.isNaN(at) ? '' : new Date(at + 8 * 3600_000).toISOString().slice(0, 10);
};

/** A name as a line of the drawer may show it. A notice writes its own package names, so a path is not a name. */
const plain = (name: string, fallback: string): string =>
  /^[^\u0000-\u001f/\\]{1,120}$/.test(name) ? name : fallback;

/** A product name as a line of the drawer may show it: a plain name, or "a product" when it could hold a path. */
const productName = (name: string): string => plain(name, 'a product');

/** One row of a match ("name (CVE-…)"): its plain name and its CVE number, and nothing else of the notice. */
const cveLine = (entry: string): string => {
  const { name, cve } = splitEntry(entry);
  return `${plain(name, 'A row with no plain name')}${cve ? ` (${cve})` : ''}`;
};

/** One "handled before" line. Sample adds who gave the approval and what the fix ended in, from its log line. */
const handledText = (name: string, cves: string[], on: string, day: string, by = '', result = ''): string =>
  `${name}${cves.length ? ` (${cves.join(', ')})` : ''}${on}: handled before${day ? ` on ${day}` : ''}${by ? `, by ${plain(by, 'a person')}` : ''}${result ? `: ${plain(result, '')}` : ''}.`.replace(
    /\.\.$/,
    '.',
  );

/** Sample: the lines of what earlier sample fixes handled, from the sample log. */
const sampleHandledLines = (handled: Handled[] | undefined): string[] =>
  (handled ?? []).map((h) =>
    handledText(
      plain(h.pkg, 'A row with no plain name'),
      h.cves.filter((c) => /^CVE-\d{4}-\d{4,}$/i.test(c)),
      ` on ${h.servers.length} server${h.servers.length === 1 ? '' : 's'}`,
      dayOf(h.at),
      h.by,
      // The first sentence only: the line of the run also names what was skipped, and that is not about this fix.
      h.result?.split('. ')[0],
    ),
  );

/** The rows that were handled before, one line each: the package, its CVE numbers, and the day of that proof. */
const handledLines = (answers: NoticeAnswer[], before: Handled[] | undefined): string[] => {
  const days = new Map<string, string>();
  for (const h of before ?? []) days.set(h.entryId, dayOf(h.at));
  const fixed = (r: { name: string; entryId?: string }): Handled | undefined =>
    before?.find((h) => h.entryId === r.entryId) ??
    before?.find((h) => h.pkg.toLowerCase() === r.name.toLowerCase());
  return answers.flatMap((a) =>
    a.rows
      .filter((r) => r.outcome === 'handled')
      .map((r) => {
        const day =
          days.get(r.entryId ?? '') ??
          dayOf(before?.find((h) => h.pkg.toLowerCase() === r.name.toLowerCase())?.at);
        const cves = r.cves.filter((c) => /^CVE-\d{4}-\d{4,}$/i.test(c));
        // The servers of that fix, as the old review card counted them ("on 2 servers"), and the day of its proof.
        const servers = fixed(r)?.servers.length ?? 0;
        const on = servers ? ` on ${servers} server${servers === 1 ? '' : 's'}` : '';
        return handledText(plain(r.name, 'A row with no plain name'), cves, on, day);
      }),
  );
};

/** LIVE: the bridge's answer (read-only /api/match) as a row. A server that a person must check is a problem to read. */
export function fromBridge(name: string, answer: unknown): NoticeRow {
  const a = answer as {
    itemCount?: number;
    problems?: string[];
    match?: MatchResult;
    agent?: string;
    answers?: NoticeAnswer[];
    intel?: unknown;
    coverage?: unknown;
  };
  const match = a.match ?? { groups: [], needsPerson: [], notHere: [] };
  const answers = Array.isArray(a.answers) ? a.answers : [];
  // LIVE (Goal 41, slice 2.4b): a notice that no reader could read is one item for a person, as the old page's line
  // said ("<file>: A person reads it"). Fixed words, never the agent's own text, and a plain file name only.
  const unread = answers
    .filter((ans) => ans.unread)
    .map((ans) => `${plain(ans.file, 'A notice')}: A person reads it.`);
  const row = rowOf(
    name,
    0,
    a.itemCount ?? 0,
    match.groups,
    match.notHere,
    a.problems ?? [],
    [...personOf(match), ...unread],
    (g) => g.critical ?? '',
    (cves) => intelOfCves(cves, readIntelList(a.intel)),
    match.needsPerson ?? [],
  );
  // Goal 41, slice 2.2: the four answers, "handled before" and "the same notice as", as the old review card showed them.
  // Only counts and the lines built from names, CVE numbers and days: no free text and no path of the notice.
  const n = countOutcomes(answers);
  const handled = handledLines(answers, match.handled);
  const same = answers.find((ans) => ans.sameAs)?.sameAs;
  const sameDay = dayOf(same?.at);
  const sameAs = same
    ? `Read as the same advice as ${plain(same.file, 'an earlier notice')}${sameDay ? ` (${sameDay})` : ''}. Its items were checked again.`
    : '';
  // Goal 41, slice 2.2b: the hosted, not-ours, second-source and unchecked rows, as the old review card showed them.
  // Names, CVE numbers and "confirmed before" only: no reason, no free text and no path of the notice.
  const register = (match.register ?? []).flatMap((r) =>
    r.outcome === 'safe'
      ? []
      : [
          {
            outcome: r.outcome,
            name: productName(r.product ?? r.name),
            cves: (r.cves ?? []).filter((cve) => /^CVE-\d{4}-\d{4,}$/i.test(cve)),
            before: !!r.before,
          },
        ],
  );
  const safeBecause = match.safeBecause ?? {};
  const safe = [
    ...Object.entries(safeBecause).map(([cve, why]) => `${cve}: ${why}`),
    ...(match.safe ?? [])
      .filter((entry) => {
        const { cve } = splitEntry(entry);
        return !cve || !(cve in safeBecause);
      })
      .map(cveLine),
  ];
  const unchecked = (match.unchecked ?? []).map(cveLine);
  // Goal 41, slice 2.4c: a product we run at or above the fixed version of the notice is "no action", as the old page's
  // own box said. A plain name, its CVE numbers and the register's sentence: no reason of the notice and no path.
  const current = (match.current ?? []).map((r) => ({
    name: productName(r.product ?? r.name),
    cves: (r.cves ?? []).filter((cve) => /^CVE-\d{4}-\d{4,}$/i.test(cve)),
    reason: r.reason,
  }));
  return {
    ...row,
    ...needsOf(match),
    ...(a.agent ? { agent: a.agent } : {}),
    // Goal 41, slice 2.2f: the scanner may not be finished with a server, as the old page said in its needs-a-person box.
    ...(match.scannerBehind ? { behind: true } : {}),
    ...(Array.isArray(a.answers)
      ? { answers: { fix: n.fix, hosted: n.hosted, notOurs: n['not-ours'], person: n.person } }
      : {}),
    ...(handled.length ? { handled } : {}),
    ...(sameAs ? { sameAs } : {}),
    ...(typeof a.coverage === 'string' && a.coverage ? { coverage: a.coverage.slice(0, 600) } : {}),
    ...(register.length ? { register } : {}),
    ...(safe.length ? { safe } : {}),
    ...(unchecked.length ? { unchecked } : {}),
    ...(current.length ? { current } : {}),
  };
}

/** MOCK: sample facts. LIVE: the bridge's facts, as they are. */
const SAMPLE_SOURCES: NoticeSources = {
  alas: { fetchedAt: '2026-11-13T00:00:00.000Z', newestUpdated: '2026-11-12T09:30:00.000Z' },
  inspector: { ok: true, at: '2026-11-13T00:05:00.000Z' },
};

/** A file as sample data reads it: a table only. */
const readTable = (name: string, text: string) =>
  looksBinary(text)
    ? { items: [], problems: [`${name}: ${NOT_TEXT_SAMPLE}`] }
    : isTableFile(name, text)
      ? parseAdvisory(text, name)
      : { items: [], problems: [`${name}: ${TEXT_IN_LAB}`] };

export const SCAN_SOURCE_LINE = `${SCANNER_SOURCE} scan, not a notice file.`;

/**
 * A scan answer (the lines of `scan-oss`) read as a notice: each finding becomes a row, and the same groups as a notice's
 * are made from it. A scan that failed or was cut short is refused with the scan reader's own words, never read as "no finding".
 */
function readScan(name: string, text: string, order: number): NoticeRow {
  try {
    const { items, match, coverage } = matchScan(text);
    const critical = criticalCves(items, new Map());
    return {
      ...rowOf(
        name,
        order,
        items.length,
        match.groups,
        match.notHere,
        [],
        personOf(match),
        (g) => criticalWhy(g.cves, critical),
        sampleIntel,
        match.needsPerson,
      ),
      source: SCAN_SOURCE_LINE,
      coverage,
      ...needsOf(match),
    };
  } catch (e) {
    return {
      ...rowOf(
        name,
        order,
        0,
        [],
        [],
        [`${name}: ${(e as Error).message}`],
        [],
        () => '',
        () => [],
      ),
      source: SCAN_SOURCE_LINE,
    };
  }
}

/** One notice, as the old page reads one file on sample data. */
export function readNotice(name: string, text: string, order = 0, sampleLog: LedgerEntry[] = []): NoticeRow {
  if (isScan(text)) return readScan(name, text, order);
  const read = readTable(name, text);
  const result = mergeAdvisories([read]);
  // Memory (Goal 41 on sample data): what an earlier sample fix confirmed stays off the list, as in LIVE. The servers
  // that are still open keep their group; what was handled shows as a line with its day, its approver and its end.
  const found = sampleHandled(matchAdvisory(result.items, SAMPLE_SERVERS), sampleLog);
  const critical = criticalCves(result.items, new Map());
  const handled = sampleHandledLines(found.handled);
  const row = rowOf(
    name,
    order,
    result.items.length,
    found.groups,
    found.notHere,
    result.problems,
    personOf(found),
    (g) => criticalWhy(g.cves, critical),
    sampleIntel,
  );
  return { ...row, ...needsOf(found), ...(handled.length ? { handled } : {}) };
}

/**
 * MOCK: two sample rows carry what only pilot mode and LIVE fill, so the list shows those lines in Sample too: one
 * "handled before" line and the four answers. Fixed sample facts; they are not read from the file.
 */
const SAMPLE_EXTRAS: Record<string, Partial<NoticeRow>> = {
  'earned-vim-notice.csv': {
    handled: ['vim-minimal (CVE-2026-73077): handled before on 2026-11-10.'], // no server count: no sample server has vim-minimal now
  },
  'fleet-batches-notice.csv': { answers: { fix: 0, hosted: 0, notOurs: 1, person: 0 } },
};

/**
 * Pilot mode (Goal 41): one notice on the person's inventory, as the old pilot page read it (backend.ts, sampleBackend
 * with a pilot): the inventory is the one source of what is installed and of the register; a row that nothing can
 * answer goes to a person. Every row gets one of the four answers. An inventory that cannot be read refuses the notice.
 */
export async function readPilot(
  name: string,
  text: string,
  inv: Inventory,
  reader = false,
): Promise<NoticeRow> {
  // A signed-out reader gets fixed words: a line of the file can hold a value of the file itself.
  if (!inv.servers.length) throw new Refusal(409, reader ? PILOT_HIDDEN : inv.problems.join(' '));
  const read = readTable(name, text);
  const result = mergeAdvisories([read]);
  const { alas, osv } = await pilotSources(result.items, inv);
  const found = pilotMatch(
    result.items,
    matchAdvisory(result.items, inv.servers),
    inv,
    alas,
    new Date(),
    osv,
  );
  const critical = criticalCves(result.items, new Map());
  const unread = read.items.length
    ? {}
    : { unread: result.problems.find((p) => p.startsWith(`${name}:`)) ?? `${name}: no row could be read.` };
  const n = countOutcomes(answersFor([{ file: name, items: read.items, ...unread }], found));
  const row = rowOf(
    name,
    0,
    result.items.length,
    found.groups,
    found.notHere,
    result.problems,
    personOf(found),
    (g) => criticalWhy(g.cves, critical),
    (cves) => intelOfCves(cves, new Map()), // pilot mode reads no feed: the intel is "not read", never a guess
  );
  return {
    ...row,
    ...needsOf(found),
    answers: { fix: n.fix, hosted: n.hosted, notOurs: n['not-ours'], person: n.person },
    safe: Object.entries(found.safeBecause ?? {}).map(([cve, why]) => `${cve}: ${why}`),
    fromFile: true,
  };
}

/** The sample notices: the old page's own example, then the lab's sample notices that are text. */
/** `folder` is a URL that ends in "/", so a checkout path with a space or other escaped letters still works. A file
 * name is read by its path: a `#` or `?` in a name would be a URL fragment or query if it were joined as a URL. */
export function sampleNotices(folder = new URL('../../../../lab/scenarios/', import.meta.url)) {
  const names = readdirSync(folder)
    .filter((n) => /(^lab-advisory|-notice)\.(csv|json|txt)$/.test(n))
    .sort();
  const path = fileURLToPath(folder);
  return [
    { name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV },
    ...names.map((name) => ({ name, text: readFileSync(join(path, name), 'utf8') })),
  ];
}

/**
 * The bridge picks its reader from the name's extension, so a name is cleaned, never replaced: each character outside
 * [\w .-] becomes `_`, the name is cut to 80 characters, and the extension stays (`Notice (1).txt` -> `Notice _1_.txt`).
 */
const nameOf = (raw: unknown): string => {
  const name = (raw as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || !name.trim()) return 'pasted.csv';
  const ext = /\.(txt|eml|csv|json|xlsx)$/i.exec(name)?.[0] ?? '';
  const base = name.slice(0, name.length - ext.length).replace(/[^\w .-]/g, '_');
  return `${base.slice(0, 80 - ext.length)}${ext}`;
};

const fileOf = (raw: unknown): { name: string; text: string } => {
  const { text } = (raw ?? {}) as { text?: unknown };
  if (typeof text !== 'string' || !text.trim()) throw new Refusal(400, 'Paste the text of a notice.');
  return { name: nameOf(raw), text };
};

const textOf = (raw: unknown): { name: string; text: string } => {
  const file = fileOf(raw);
  if (new TextEncoder().encode(file.text).length > MAX_BYTES)
    throw new Refusal(413, 'The notice is larger than 256 KB.');
  return file;
};

/**
 * The read body: the old one-file shape, or `{ files: [...] }` for several. A multi-file read holds ten files and
 * 1 MB of text in all; over a limit is one fixed sentence, so no text of a file reaches the answer.
 */
const filesOf = (raw: unknown): { files: { name: string; text: string }[]; many: boolean } => {
  const body = (raw ?? {}) as { files?: unknown };
  if (body.files === undefined) return { files: [textOf(raw)], many: false };
  if (!Array.isArray(body.files)) throw new Refusal(400, 'Send the files as a list.');
  if (!body.files.length) throw new Refusal(400, 'Paste the text of a notice.');
  if (body.files.length > MAX_FILES) throw new Refusal(400, TOO_MANY_FILES);
  const files = body.files.map(fileOf);
  const bytes = files.reduce((n, f) => n + new TextEncoder().encode(f.text).length, 0);
  if (bytes > MAX_FILES_BYTES) throw new Refusal(400, FILES_TOO_LARGE);
  return { files, many: true };
};

/** A scanned PDF, as base64: at most 5 MB, as the bridge reads it. */
const MAX_SCAN = Math.ceil((5 * 1024 * 1024 * 4) / 3) + 4;
const LAB_MAC = 'Sample data: the mail folder and the scan reader are on the lab Mac.';
const named = (raw: unknown): string => {
  const name = (raw as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || !MAIL_NAME.test(name)) throw new Refusal(400, 'Name a mail file.');
  return name;
};
const textOfScan = async (bridge: Bridge, name: string, data: string): Promise<string> => {
  const r = (await bridge.scan(name, data)) as { text?: unknown };
  return typeof r.text === 'string' ? r.text : '';
};
/** One mail of the folder, read the old page's way (core/eml.ts): its words, and each attachment as text. A scan
 * (PDF) is read by the bridge, on its Mac. A part that cannot be read is named in `problems`. */
async function readMail(bridge: Bridge, name: string): Promise<MailRead> {
  const { data } = (await bridge.inboxRead(name)) as { data?: unknown };
  if (typeof data !== 'string' || data.length > (MAX_EML_BYTES * 4) / 3 + 4)
    throw new Refusal(503, 'The bridge did not send the mail.');
  const mail = parseMail(Buffer.from(data, 'base64'));
  const parts: MailPart[] = mail.text.trim()
    ? [{ name: `${name.replace(/\.eml$/i, '')}.txt`, text: mail.text }]
    : [];
  const problems: string[] = [];
  for (const file of mail.files) {
    try {
      const bytes = file.bytes;
      const text = /\.pdf$/i.test(file.name)
        ? await textOfScan(bridge, file.name, Buffer.from(bytes).toString('base64'))
        : isXlsx(file)
          ? await xlsxToCsv(bytes.slice().buffer)
          : new TextDecoder().decode(bytes);
      if (text.trim())
        parts.push({ name: file.name.replace(/\.xlsx$/i, '.csv').replace(/\.pdf$/i, '.txt'), text });
      else problems.push(`${file.name}: no text in it.`);
    } catch (e) {
      problems.push(`${file.name}: ${e instanceof Error ? e.message : 'it could not be read.'}`);
    }
  }
  return {
    name,
    subject: mail.subject,
    from: mail.from,
    date: mail.date,
    parts,
    skipped: mail.skipped,
    problems,
  };
}

/**
 * The reply page's answer (Goal 42, M1 slice 1.1): the old page's own `replyFor` and `clockFor`, on the same log.
 * Null when the notice is not in the log. `now` is the page's clock, so the page and a test see the same time.
 */
export function replyAnswer(entries: LedgerEntry[], dropId: string, file: string, now = new Date()) {
  const reply = replyFor(entries, dropId, file);
  return reply ? { reply, clock: clockFor(entries, dropId, file, now) } : null;
}

const ANSWER_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Goal Q (#594): a person saves one Explain answer as a note. Only the bridge's own copy is saved: the page sends its
 * name, never words. LIVE only: the sample page has no AI answer. */
const saveNote: OperationCommand<{ answerId: string }> = {
  kind: 'operation',
  action: 'notice.note',
  approve: 'notice.keep',
  modes: ['LIVE'],
  operation: 'note-save',
  readOnly: true,
  input(raw) {
    const id = (raw as { answerId?: unknown } | null)?.answerId;
    if (typeof id !== 'string' || !ANSWER_ID.test(id)) throw new Refusal(400, 'Name the answer to save.');
    return { answerId: id };
  },
  target: (input) => `note:${input.answerId}`,
};

/** `source`: the log to read. Without it, the same source as the Audit module (MOCK: the generated lines). */
export function noticeModule(source?: Source): ServerModule {
  return {
    id: 'notice',
    actions: NOTICE_ACTIONS,
    commands: [saveNote],
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const log = source ?? logSource(kit.mode);
      // Pilot mode (MOCK only): the person brings the notices, so the invented sample notices are not listed.
      const pilot = !live && !!process.env.DF_PILOT_INVENTORY;
      const rows =
        live || pilot
          ? []
          : sampleNotices().map((f, order) => ({
              ...readNotice(f.name, f.text, order),
              ...SAMPLE_EXTRAS[f.name],
            }));
      // LIVE: the notices read in this console's run, newest first (a notice read again replaces its row). Memory only:
      // the bridge's read changes nothing, so there is no log line to list; a restart of the console empties it.
      const readLive = new Map<string, NoticeRow>();
      let readCount = 0;
      const list: ListDef<NoticeRow> = {
        rev: () => (live ? `read-${readCount}` : 'sample'),
        rows: () => (live ? [...readLive.values()] : rows),
        id: (row) => row.id,
        sorts: { order: (row) => row.order, name: (row) => row.id, servers: (row) => row.servers },
        defaultSort: { sort: 'order', order: 'asc' },
        filters: {
          state: (row) => row.stateText,
          review: (row) => VERDICT_WORDS[noticeVerdict(row)],
        },
        search: (rows, q) => rows.filter((row) => row.id.toLowerCase().includes(q.toLowerCase())),
      };
      listRoutes(kit, '/v1/notice/samples', 'notice.read', list);
      // The reply for the sender of one notice (Goal 42, M1 slice 1.1): a read of the log, like the Audit list.
      // A person only (a notice's rows may name a server and a proof), and `now` is the page's own clock.
      kit.get('/v1/notice/reply', 'notice.reply', (c) => {
        const dropId = c.req.query('drop') ?? '';
        const file = c.req.query('file') ?? '';
        const asked = c.req.query('now');
        const now = asked && !Number.isNaN(Date.parse(asked)) ? new Date(asked) : new Date();
        const answer = replyAnswer(log.entries(c.var.read), dropId, file, now);
        if (!answer) throw new Refusal(404, 'This notice is not in the log.');
        return c.json(answer);
      });
      // A read with a body: the pasted notice, or several chosen files. It changes nothing.
      kit.query(
        '/v1/notice/read',
        'notice.read',
        async (c) => {
          if (live) throw new Refusal(409, IN_LIVE);
          const { files, many } = filesOf(await c.req.json().catch(() => undefined));
          // A scan answer is read alone (the record of it is): never offer a Record that is sure to fail.
          if (files.length > 1 && files.some((f) => isScan(f.text))) throw new Refusal(400, SCAN_ALONE);
          const inv = pilot ? pilotInventory() : null;
          const reader = c.var.actor.role === READER.role;
          const rows: NoticeRow[] = [];
          for (const [order, f] of files.entries())
            rows.push(
              inv
                ? await readPilot(f.name, f.text, inv, reader)
                : readNotice(f.name, f.text, order, sampleLog()),
            );
          // The old one-file body still gives one row; the files body gives one row per file.
          return c.json(many ? rows : rows[0]);
        },
        2 * MAX_BODY,
      );
      // Pilot mode: the inventory's label and the lines of the file that were not used. Null when it is off.
      kit.get('/v1/notice/pilot', 'notice.read', (c) => {
        const inv = pilot ? pilotInventory() : null;
        return c.json(inv ? pilotInfo(inv, c.var.actor.role === READER.role) : null);
      });
      // LIVE: the bridge reads it (the AI reader for free text) and matches it to the lab's servers. Read-only.
      // Several files go in one match call: the bridge merges them, so the row answers for the set.
      kit.query(
        '/v1/notice/match',
        'notice.match',
        async (c) => {
          if (!live || !c.var.bridge) throw new Refusal(409, IN_MOCK);
          const { files } = filesOf(await c.req.json().catch(() => undefined));
          const name = files.map((f) => f.name).join(', ');
          // The bridge reads a scan answer alone with the scan reader: the row names its source as a Sample scan does.
          const scan = files.length === 1 && isScan(files[0].text);
          const row: NoticeRow = {
            ...fromBridge(name, await c.var.bridge.match(files)),
            ...(scan ? { source: SCAN_SOURCE_LINE } : {}),
          };
          // The list shows what was read, with its state (Goal N, item 7). Newest first: a smaller order sorts first.
          readCount += 1;
          readLive.delete(row.id);
          readLive.set(row.id, { ...row, order: -readCount });
          return c.json(row);
        },
        2 * MAX_BODY,
      );
      // Goal F (#467): the AI reader explains one row. The page sends the row's fixed facts; the bridge checks them again, asks
      // the reader (no tool, no question) and answers with the text and the trace id. The console makes no AWS call here.
      kit.query('/v1/notice/explain', 'notice.explain', async (c) => {
        if (!live || !c.var.bridge) throw new Refusal(409, IN_MOCK);
        const { facts } = ((await c.req.json().catch(() => undefined)) ?? {}) as { facts?: unknown };
        if (!facts || typeof facts !== 'object') throw new Refusal(400, 'Send the facts of one row.');
        const started = Date.now();
        const r = (await c.var.bridge.post('notice-explain', { facts })) as Partial<AiExplanation>;
        const seconds = (Date.now() - started) / 1000;
        // Only lines with a source get through (app/src/core/sources.ts): a line with none is dropped here again.
        const parts = r.by === BY_AI ? checkParts(r.parts) : [];
        if (!parts.length) throw new Refusal(503, 'The AI reader gave no usable answer.');
        const trace = typeof r.trace === 'string' && /^[0-9a-f]{32}$/.test(r.trace) ? r.trace : '';
        const usage = checkAiUsage(r.usage, seconds);
        const answerId = typeof r.answerId === 'string' && ANSWER_ID.test(r.answerId) ? r.answerId : '';
        return c.json({
          by: BY_AI,
          parts,
          trace,
          ...(usage ? { usage } : {}),
          ...(answerId ? { answerId } : {}),
        } satisfies AiExplanation);
      });
      // The mail folder on the bridge's Mac (Goal 18): the mails that wait, by name only.
      kit.get('/v1/notice/mail', 'notice.match', async (c) => {
        if (!live || !c.var.bridge)
          return c.json({
            files: [],
            waiting: 0,
            tooBig: [],
            mailbox: false,
            words: LAB_MAC,
          } satisfies MailFolder);
        const r = (await c.var.bridge.inbox()) as Partial<MailFolder>;
        const files = (Array.isArray(r.files) ? r.files : []).filter(
          (f) => typeof f?.name === 'string' && MAIL_NAME.test(f.name),
        );
        return c.json({
          files: files.map((f) => ({ name: f.name, bytes: Number(f.bytes) || 0, at: String(f.at ?? '') })),
          waiting: Number(r.waiting) || 0,
          tooBig: Array.isArray(r.tooBig) ? r.tooBig.filter((n) => typeof n === 'string') : [],
          mailbox: r.mailbox === true,
          words: '',
        } satisfies MailFolder);
      });
      kit.query('/v1/notice/mail/read', 'notice.match', async (c) => {
        const name = named(await c.req.json().catch(() => undefined));
        if (!live || !c.var.bridge) throw new Refusal(409, LAB_MAC);
        return c.json(await readMail(c.var.bridge, name));
      });
      // A scanned PDF: the bridge reads its text on its Mac. It reads only.
      kit.query(
        '/v1/notice/scan',
        'notice.match',
        async (c) => {
          const { name, data } = ((await c.req.json().catch(() => undefined)) ?? {}) as Record<
            string,
            unknown
          >;
          if (!live || !c.var.bridge) throw new Refusal(409, LAB_MAC);
          if (typeof data !== 'string' || !data || data.length > MAX_SCAN)
            throw new Refusal(413, 'The scan is larger than 5 MB.');
          const file = typeof name === 'string' && /^[\w .()-]{1,120}\.pdf$/i.test(name) ? name : 'scan.pdf';
          return c.json({
            name: file.replace(/\.pdf$/i, '.txt'),
            text: await textOfScan(c.var.bridge, file, data),
          });
        },
        7 * MAX_BODY,
      );
      kit.get('/v1/notice/sources', 'notice.read', async (c) => {
        if (pilot) return c.json(await pilotFeeds());
        if (!live || !c.var.bridge) return c.json(SAMPLE_SOURCES);
        const f = (await c.var.bridge.feeds()) as Partial<NoticeSources>;
        return c.json({
          alas: { fetchedAt: f.alas?.fetchedAt ?? null, newestUpdated: f.alas?.newestUpdated ?? null },
          inspector: { ok: f.inspector?.ok ?? null, ...(f.inspector?.at ? { at: f.inspector.at } : {}) },
        } satisfies NoticeSources);
      });
    },
  };
}
