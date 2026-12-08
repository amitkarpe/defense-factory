// The Notice page (docs/foundation/M2.md, slice 4): notices read and matched to the sample servers, as the old
// page does on sample data. The list is the sample notices; "Read a notice" reads a pasted one. Nothing runs.
// LIVE (M3 slice 4): "Read a notice" asks the bridge, read-only. Sources: how fresh the fixed versions are.
import { explainNotice, viewerOf } from '../../../../contract/explain.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import { noticeVerdict, VERDICT_WORDS } from '../../../../contract/review.ts';
import type { ListPage, PageModule, ViewPage } from '../../kernel/module.ts';
import { NoticeIcon, SourcesIcon } from '../../kernel/ui/index.ts';
import { ReadNotice } from './ReadNotice.tsx';
import { NoticeReviewPanel } from './ReviewPanel.tsx';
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
    {
      id: 'review',
      title: 'Review',
      width: 'medium',
      value: (n) => VERDICT_WORDS[noticeVerdict(n)],
      kind: 'badge',
      tone: (n) => (noticeVerdict(n) === 'needs-review' ? 'warn' : 'plain'),
    },
    { id: 'items', title: 'Rows', width: 'narrow', value: (n) => String(n.items) },
    { id: 'fixes', title: 'Fixes', width: 'narrow', value: (n) => String(n.fixes.length) },
    { id: 'servers', title: 'Servers', width: 'narrow', value: (n) => String(n.servers), sort: 'servers' },
  ],
  defaultSort: { sort: 'order', order: 'asc' },
  filters: [
    { id: 'state', title: 'State' },
    { id: 'review', title: 'Review' },
  ],
  Extra: NoticeReviewPanel,
  search: 'Search by file name',
  detail: (n, viewer) => ({
    title: n.id,
    about: n.stateText,
    // The reading says every fact of this row once, so the detail adds no list of the same facts again (Issue #506,
    // item 4). The one line the reading does not carry is who read the notice with the AI.
    ...(n.agent ? { fields: [{ label: 'AI reader', value: n.agent }] } : {}),
    panel: explainNotice(n, viewerOf(viewer.may('operations.fix-run'), viewer.mode === 'LIVE')).parts,
  }),
  actions: [],
  empty: {
    title: 'No sample notices here',
    text: 'LIVE: use "Read a notice": the bridge reads it and matches it to the lab’s servers, and this list shows what was read. Pilot mode: use "Read a notice" with a notice you bring. Nothing runs.',
  },
};

// The reply for the sender of one notice (Goal 42, M1 slice 1.1): it names the notice in its address.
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

export const noticePages: PageModule = { id: 'notice', pages: [notices, reply, sources] };
