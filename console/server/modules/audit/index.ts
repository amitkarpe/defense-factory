// The Audit module (docs/foundation/M1.md, section 5.1): the log of every drop and every decision, as a list.
// It reads, and it has no command (a memory import is a fixed change of the Operations module, M5 slice 6). The old Audit tab and the bridge's route stay as they are.
// The fold, the search, the names on a line and the export are the old page's own functions, from app/src/core.
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { makeExport, namesOn, searchLog } from '../../../../app/src/core/transfer.ts';
import { listRoutes, selected, type ListDef } from '../../kernel/list.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { AUDIT_ACTIONS } from './actions.ts';
import { followLog, LEDGER_REV_SQL, LEDGER_SQL } from './ledger.ts';
import { mockExport, mockSource } from './mock.ts';
import { fileSource, logFile, storedSource, type Source } from './source.ts';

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
        const { rows } = await selected(c, list);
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
