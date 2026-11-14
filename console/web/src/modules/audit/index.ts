// The Audit page: the lines of the log, newest first. The same lines, order, filters and search as the Audit
// tab of the old page (docs/foundation/M1.md, section 5.1); the server does all of it. M5 slice 6: AWS's record of a
// line, and a memory import that a manager approves.
import {
  NO_APPROVAL,
  whoShown,
  type EntryKind,
  type LedgerEntry,
} from '../../../../../app/src/core/ledger.ts';
import type { ListPage, PageModule } from '../../kernel/module.ts';
import { DownloadIcon, LogIcon, SourcesIcon, time, type Tone } from '../../kernel/ui/index.ts';
import type { Trail } from '../../../../../app/src/core/trail.ts';
import { ImportTool } from './ImportTool.tsx';
import { approvalWords, proofFields } from './proof.ts';

/** A change that was done is green. A change that was refused or taken back is amber. A read is plain. */
const TONES: Partial<Record<EntryKind, Tone>> = {
  approved: 'ok',
  patched: 'ok',
  'image-replace': 'ok',
  'rule-fix': 'ok',
  'container-fix': 'ok',
  'function-fix': 'ok',
  tidied: 'ok',
  declined: 'warn',
  rollback: 'warn',
  'image-rollback': 'warn',
  demoted: 'warn',
};

interface ExportFile {
  format: string;
  exportedAt: string;
  entries: unknown[];
}

const audit: ListPage<LedgerEntry> = {
  kind: 'list',
  group: 'main',
  path: '/audit',
  Tools: ImportTool,
  title: 'Audit',
  icon: LogIcon,
  source: '/v1/audit/entries',
  noun: ['line', 'lines'],
  id: (e) => e.id,
  columns: [
    { id: 'at', title: 'Time', width: 'medium', value: (e) => e.at, kind: 'time', sort: 'at', first: 'desc' },
    {
      id: 'kind',
      title: 'Kind',
      width: 'medium',
      value: (e) => e.kind,
      kind: 'badge',
      tone: (e) => TONES[e.kind] ?? 'plain',
      sort: 'kind',
    },
    { id: 'what', title: 'What', width: 'fill', value: (e) => e.what, opens: true },
    { id: 'outcome', title: 'Outcome', width: 'wide', value: (e) => e.outcome },
    { id: 'who', title: 'Who', width: 'medium', value: whoShown, sort: 'who' },
  ],
  defaultSort: { sort: 'at', order: 'desc' },
  filters: [
    { id: 'kind', title: 'Kind' },
    { id: 'who', title: 'Who' },
  ],
  search: 'Search the log',
  detail: (e) => ({
    title: e.what,
    about: e.outcome,
    fields: [
      { label: 'Time', value: time(e.at) },
      { label: 'Kind', value: e.kind },
      { label: 'Who', value: whoShown(e) },
      { label: 'Mode', value: e.mode },
      // A dropped file or a check carries no approval, so the page does not name one.
      ...(NO_APPROVAL.has(e.kind) || !e.approval
        ? []
        : [{ label: 'Approval', value: approvalWords(e.approval) }]),
      ...(e.agent ? [{ label: 'AI agent', value: e.agent }] : []),
      ...(e.ended ? [{ label: 'Work ended', value: time(e.ended) }] : []),
      ...(e.imported ? [{ label: 'Imported', value: time(e.imported) }] : []),
      // A fix's proof, as the old page's proof page said it (G41 M2).
      ...(e.proof ? proofFields(e.proof) : []),
      { label: 'Line', value: e.id, code: true },
    ],
  }),
  actions: [
    {
      id: 'export',
      title: 'Export',
      icon: DownloadIcon,
      action: 'audit.export',
      run: async (selection, kit) => {
        const file = await kit.post<ExportFile>('/v1/audit/entries/export', { selection });
        // The server names the format: a mock file says "mock" in its name too.
        kit.save(`${file.format}-${file.exportedAt.slice(0, 10)}.json`, file);
        return `Exported ${file.entries.length.toLocaleString('en-SG')} lines.`;
      },
    },
    {
      // AWS's own record of what this line did (CloudTrail, read by the bridge). It reads only.
      id: 'trail',
      title: 'AWS’s record',
      icon: SourcesIcon,
      action: 'audit.trail',
      one: true,
      run: async (selection, kit) => {
        if (!('ids' in selection)) throw new Error('Pick one line.');
        const t = await kit.get<Trail>(`/v1/audit/entries/${encodeURIComponent(selection.ids[0])}/trail`);
        const writes = t.writes.map(
          (w) => `${w.name} (${w.service})${w.failed ? ` failed: ${w.failed}` : ''}`,
        );
        return [`AWS’s record: ${t.note}`, ...writes.slice(0, 5)].join(' · ');
      },
    },
  ],
  empty: { title: 'No line yet', text: 'A line shows here when the first one is written to the log.' },
};

export const auditPages: PageModule = { id: 'audit', pages: [audit] };
