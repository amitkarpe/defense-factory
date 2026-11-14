// The Audit module (docs/foundation/M1.md, section 5.1): the log of every drop and every decision, as a list.
// It reads, and it has no command (a memory import is a fixed change of the Operations module, M5 slice 6). The old Audit tab and the bridge's route stay as they are.
// The fold, the search, the names on a line and the export are the old page's own functions, from app/src/core.
import type { LedgerEntry, Proof } from '../../../../app/src/core/ledger.ts';
import { makeExport, namesOn, searchLog } from '../../../../app/src/core/transfer.ts';
import { listRoutes, selected, type ListDef } from '../../kernel/list.ts';
import { HIDDEN_ERROR, READER, Refusal, type Actor } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { AUDIT_ACTIONS } from './actions.ts';
import { followLog, LEDGER_REV_SQL, LEDGER_SQL } from './ledger.ts';
import { mockExport, mockSource } from './mock.ts';
import { fileSource, logFile, storedSource, type Source } from './source.ts';

/** A note that is not an error (the scanner's words, the AI agent's summary), hidden from a signed-out reader. */
export const HIDDEN_NOTE = 'Sign in to read this note.';

/** A CVE number as an advisory writes it: CVE-2026-1234 or longer. Anything else is not a number to show. */
const CVE = /^CVE-\d{4}-\d{4,}$/;
/** A file as a person names it: no folder, no space, short. A path is not a file name. */
const FILE_NAME = /^[\w-][\w.-]{0,119}$/;
const isCve = (v: unknown): v is string => typeof v === 'string' && CVE.test(v);
const isFileName = (v: unknown): v is string =>
  typeof v === 'string' && FILE_NAME.test(v) && !v.includes('..');

/**
 * The proof that a signed-out reader sees (G41 M2.1, as #277): built from a short list of safe fields (counts, states,
 * server and package names, CVE numbers, times, the approvers' names), never by masking a copy. A value that an
 * import may hold in one of those fields is checked too, not copied: a file name stays a file name, a CVE number stays
 * a CVE number, an approval stays one of the two states, and a transaction stays a number (#286). Every text that can
 * hold a value of this Mac (a failed note, the scanner's note, the AI agent's summary, why a fix was critical, what
 * was left out, the batches) is gone or says HIDDEN_ERROR or HIDDEN_NOTE. A field added to Proof later stays hidden.
 */
function readerProof(p: Proof): Proof {
  return {
    plan: {
      createdAt: p.plan.createdAt,
      files: p.plan.files.filter(isFileName),
      targets: [],
      digest: p.plan.digest,
    },
    results: p.results.map((r) => ({
      server: r.server,
      pkg: r.pkg,
      fixedVersion: r.fixedVersion,
      ...(r.cves ? { cves: r.cves.filter(isCve) } : {}),
      status: r.status,
      checks: r.checks,
      note: r.status === 'fixed' ? '' : HIDDEN_ERROR,
    })),
    finishedAt: p.finishedAt,
    openItems: p.openItems.map(() => HIDDEN_ERROR),
    ...(p.mode ? { mode: p.mode } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    ...(p.approver ? { approver: p.approver } : {}),
    ...(p.secondApprover ? { secondApprover: p.secondApprover } : {}),
    ...(p.doer ? { doer: p.doer } : {}),
    ...(p.reviewer ? { reviewer: p.reviewer } : {}),
    ...(p.critical ? { critical: { why: [], receivedAt: p.critical.receivedAt } } : {}),
    ...(p.scanner ? { scanner: { state: p.scanner.state, at: p.scanner.at, note: HIDDEN_NOTE } } : {}),
    ...(p.summary ? { summary: HIDDEN_NOTE } : {}),
    ...(p.undo
      ? {
          undo: p.undo.map((u) => ({
            server: u.server,
            pkg: u.pkg,
            transaction:
              typeof u.transaction === 'number' && Number.isFinite(u.transaction) ? u.transaction : 0,
            state: u.state,
            packages: [],
            note: HIDDEN_ERROR,
          })),
        }
      : {}),
  };
}

/** A line as this person may see it: a signed-out reader gets the reader's proof; anybody else the line as it is. */
export function forViewer(entry: LedgerEntry, actor: Actor): LedgerEntry {
  return actor.role === READER.role && entry.proof ? { ...entry, proof: readerProof(entry.proof) } : entry;
}

/**
 * The log as a list. Its rows are the fold's rows, newest first. The kernel breaks a tie of a sort by the
 * row's place in the source, so lines with the same time stay in the order of the file, as in the old page.
 */
export function auditList(source: Source): ListDef<LedgerEntry> {
  return {
    rev: (read) => source.rev(read),
    rows: (read) => source.entries(read),
    id: (entry) => entry.id,
    sorts: { at: (entry) => entry.at, kind: (entry) => entry.kind, who: (entry) => entry.who },
    defaultSort: { sort: 'at', order: 'desc' },
    // `who`: the person who wrote the line and the people who approved it. Each of them finds it.
    filters: { kind: (entry) => entry.kind, who: namesOn },
    search: (rows, q) => searchLog(rows as LedgerEntry[], q),
    show: forViewer,
  };
}

/**
 * `env`: DF_LEDGER_FILE and DF_LAB_NAME, read in LIVE only. A MOCK server never looks for the lab's log.
 * M3 slice 3: the LIVE console follows the log. The bridge stays its only writer; each new state of the file goes
 * into the database with the slice 2 import, which is repeat-safe. The pages read the database.
 */
export function auditModule(env: Record<string, string | undefined> = process.env): ServerModule {
  let seen = '';
  return {
    id: 'audit',
    actions: AUDIT_ACTIONS,
    migrations: [LEDGER_SQL, LEDGER_REV_SQL],
    follow: (commit) => {
      const file = fileSource(logFile(env));
      const rev = file.rev();
      if (rev === seen) return;
      const text = rev === 'none' ? null : file.text();
      const done = commit((tx) => followLog(tx, text));
      // The count only: a line of the log may name a person.
      if (done.damaged)
        console.error(`Audit: ${done.damaged} damaged lines in the log. Nothing was removed.`);
      seen = rev;
    },
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const list = auditList(live ? storedSource() : mockSource());
      listRoutes(kit, '/v1/audit/entries', 'audit.read', list);
      // The selected lines as one file. LIVE: the old page's own format. MOCK: a format that the old import refuses.
      kit.query('/v1/audit/entries/export', 'audit.export', async (c) => {
        // The same reader's view as the list: a selected line is not a way around it.
        const rows = (await selected(c, list)).rows.map((row) => forViewer(row, c.var.actor));
        return c.json(live ? makeExport(rows) : mockExport(rows));
      });
      // AWS's own record of one line (CloudTrail, the bridge's /api/trail). LIVE only: sample lines ran nowhere.
      kit.get('/v1/audit/entries/:id/trail', 'audit.trail', async (c) => {
        if (!live || !c.var.bridge)
          throw new Refusal(409, 'Sample data: these lines ran nowhere, so AWS has no record.');
        return c.json(await c.var.bridge.trail(c.req.param('id') ?? ''));
      });
    },
  };
}
