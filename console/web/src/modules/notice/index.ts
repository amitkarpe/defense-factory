// The Notice page (docs/foundation/M2.md, slice 4): notices read and matched to the sample servers, as the old
// page does on sample data. The list is the sample notices; "Read a notice" reads a pasted one. Nothing runs.
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListPage, PageModule } from '../../kernel/module.ts';
import { NoticeIcon } from '../../kernel/ui/index.ts';
import { noticeFields, ReadNotice } from './ReadNotice.tsx';

const notices: ListPage<NoticeRow> = {
  kind: 'list',
  Tools: ReadNotice,
  path: '/notice',
  title: 'Notice',
  icon: NoticeIcon,
  source: '/v1/notice/samples',
  noun: ['notice', 'notices'],
  id: (n) => n.id,
  columns: [
    {
      id: 'name',
      title: 'Notice',
      width: 'fill',
      value: (n) => n.id,
      kind: 'code',
      opens: true,
      sort: 'name',
    },
    {
      id: 'state',
      title: 'State',
      width: 'medium',
      value: (n) => n.stateText,
      kind: 'badge',
      tone: (n) => (n.state === 'person' ? 'warn' : n.state === 'fixes' ? 'info' : 'plain'),
    },
    { id: 'items', title: 'Rows', width: 'narrow', value: (n) => String(n.items) },
    { id: 'fixes', title: 'Fixes', width: 'narrow', value: (n) => String(n.fixes.length) },
    { id: 'servers', title: 'Servers', width: 'narrow', value: (n) => String(n.servers), sort: 'servers' },
  ],
  defaultSort: { sort: 'order', order: 'asc' },
  filters: [{ id: 'state', title: 'State' }],
  search: 'Search by file name',
  detail: (n) => ({ title: n.id, about: n.stateText, fields: noticeFields(n) }),
  actions: [],
  empty: {
    title: 'The AI reader is on the old page',
    text: 'In the lab the AI reader stays on the old page until M3, when the console has its own sign-in.',
  },
};

export const noticePages: PageModule = { id: 'notice', pages: [notices] };
