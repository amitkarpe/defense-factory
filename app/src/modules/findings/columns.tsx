// The columns of the findings grid. Add a column: one entry here (and a sort name on the server if it sorts).
import type { Column } from '@/kernel/grid/VirtualGrid.tsx';
import { cap, day } from '@/kernel/format.ts';
import { DueText, SeverityBadge, StatusBadge, type FindingRow } from './parts.tsx';

export const findingColumns = (now: string): Column<FindingRow>[] => [
  { id: 'severity', header: 'Severity', width: '6.25rem', sort: 'severity', cell: r => <SeverityBadge severity={r.severity} /> },
  { id: 'title', header: 'Finding', width: 'minmax(15rem, 2.4fr)', sort: 'title', cell: r => <span className="font-medium" title={`${r.title} · ${r.id}`}>{r.title}</span> },
  { id: 'resource', header: 'Resource', width: 'minmax(11rem, 1.4fr)', sort: 'resource', cell: r => <span className="font-mono text-[0.8rem]" title={r.resource}>{r.resource}</span> },
  { id: 'type', header: 'Type', width: '4.25rem', sort: 'type', cell: r => r.type },
  { id: 'account', header: 'Account', width: 'minmax(7.5rem, 0.9fr)', sort: 'account', cell: r => r.account },
  { id: 'module', header: 'Module', width: '6.25rem', sort: 'module', cell: r => cap(r.module) },
  { id: 'status', header: 'Status', width: '6.5rem', sort: 'status', cell: r => <StatusBadge status={r.status} short /> },
  { id: 'due', header: 'Due', width: '7rem', sort: 'due', cell: r => <DueText row={r} now={now} /> },
  { id: 'first_seen', header: 'First seen', width: '5.25rem', sort: 'first_seen', cell: r => <span className="text-muted-foreground">{day(r.first_seen).replace(/ \d{4}$/, '')}</span> },
];
/** Columns a person may hide. The finding itself always stays. */
export const HIDEABLE = ['severity', 'resource', 'type', 'account', 'module', 'status', 'due', 'first_seen'];
