// The Notice page (docs/foundation/M2.md, slice 4): notices read and matched to the sample servers, as the old
// page does on sample data. The list is the sample notices; "Read a notice" reads a pasted one. Nothing runs.
// LIVE (M3 slice 4): "Read a notice" asks the bridge, read-only. Sources: how fresh the fixed versions are.
import { explainNotice } from '../../../../contract/explain.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListPage, PageModule, ViewPage } from '../../kernel/module.ts';
import { NoticeIcon, SourcesIcon } from '../../kernel/ui/index.ts';
import { ExplainView } from './Explain.tsx';
import { noticeFields, ReadNotice } from './ReadNotice.tsx';
import { ReplyView } from './Reply.tsx';
import { SourcesView } from './Sources.tsx';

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
  detail: (n) => ({ title: n.id, about: n.stateText, fields: noticeFields(n), panel: explainNotice(n) }),
  actions: [],
  empty: {
    title: 'No sample notices here',
    text: 'LIVE: sign in, then use "Read a notice": the bridge reads it and matches it to the lab’s servers. Pilot mode: use "Read a notice" with a notice you bring. Nothing runs.',
  },
};

// The reply for the sender of one notice (Goal 42, M1 slice 1.1): it names the notice in its address.
// A reading of one named notice. Hidden: the list works with it closed. Open it from a row, or by its address.
const explain: ViewPage = {
  kind: 'view',
  path: '/notice/explain',
  title: 'Explain',
  icon: NoticeIcon,
  hidden: true,
  View: ExplainView,
};

const reply: ViewPage = {
  kind: 'view',
  path: '/notice/reply',
  title: 'Reply',
  icon: NoticeIcon,
  View: ReplyView,
};

const sources: ViewPage = {
  kind: 'view',
  path: '/sources',
  title: 'Sources',
  icon: SourcesIcon,
  View: SourcesView,
};

export const noticePages: PageModule = { id: 'notice', pages: [notices, explain, reply, sources] };
