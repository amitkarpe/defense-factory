// The page half of the test module "lines" (console/server/test/lines.ts): 12,000 generated lines, and a
// second list that is empty. The browser tests and a preview use it. The normal build does not have it.
import type { ListPage, PageModule } from '../kernel/module.ts';
import { DownloadIcon, EmptyIcon, ListIcon, time, type Tone } from '../kernel/ui/index.ts';

interface Line {
  id: string;
  at: string;
  kind: string;
  who: string;
  place: string;
  text: string;
  rev: number;
}
const TONES: Record<string, Tone> = { scan: 'info', patch: 'warn', approve: 'ok' };

const lines: ListPage<Line> = {
  kind: 'list',
  path: '/lines',
  title: 'Lines',
  icon: ListIcon,
  source: '/v1/lines/entries',
  noun: ['line', 'lines'],
  id: (line) => line.id,
  columns: [
    { id: 'at', title: 'Time', width: 'medium', value: (l) => l.at, kind: 'time', sort: 'at', first: 'desc' },
    { id: 'id', title: 'Line', width: 'medium', value: (l) => l.id, kind: 'code', opens: true },
    {
      id: 'kind',
      title: 'Kind',
      width: 'narrow',
      value: (l) => l.kind,
      kind: 'badge',
      tone: (l) => (Object.hasOwn(TONES, l.kind) ? TONES[l.kind] : 'plain'),
      sort: 'kind',
    },
    { id: 'who', title: 'Who', width: 'medium', value: (l) => l.who, sort: 'who' },
    { id: 'place', title: 'Server', width: 'narrow', value: (l) => l.place, kind: 'code', sort: 'place' },
    { id: 'text', title: 'What', width: 'fill', value: (l) => l.text },
  ],
  defaultSort: { sort: 'at', order: 'desc' },
  filters: [
    { id: 'kind', title: 'Kind' },
    { id: 'who', title: 'Who' },
  ],
  search: 'Search lines',
  detail: (l) => ({
    title: l.text,
    about: l.id,
    fields: [
      { label: 'Time', value: time(l.at) },
      { label: 'Kind', value: l.kind },
      { label: 'Who', value: l.who },
      { label: 'Server', value: l.place, code: true },
      { label: 'Changes', value: String(l.rev - 1) },
    ],
  }),
  actions: [
    {
      id: 'export',
      title: 'Export',
      icon: DownloadIcon,
      action: 'lines.export',
      run: async (selection, kit) => {
        const file = await kit.post<{ lines: unknown[] }>('/v1/lines/entries/export', { selection });
        kit.save('defense-factory-lines-mock.json', file);
        return `Exported ${file.lines.length.toLocaleString('en-SG')} lines.`;
      },
    },
  ],
  empty: { title: 'No lines yet', text: 'This list is empty.' },
};

/** The same list on a source that has no line at all (G12). */
const none: ListPage<Line> = {
  ...lines,
  path: '/none',
  title: 'Empty list',
  icon: EmptyIcon,
  source: '/v1/lines/none',
  empty: { title: 'No lines yet', text: 'A line shows here when the first one is written.' },
};

export const linesPages: PageModule = { id: 'lines', pages: [lines, none] };
