import type { Resource } from '../../../../contract/estate.ts';
import type { ListPage, PageModule, ViewPage } from '../../kernel/module.ts';
import { ListIcon } from '../../kernel/ui/index.ts';
import { EstateTools } from './Tools.tsx';
import { AccountsView } from './Accounts.tsx';
const estate: ListPage<Resource> = {
  kind: 'list',
  path: '/estate',
  title: 'Estate',
  icon: ListIcon,
  source: '/v1/estate/resources',
  noun: ['resource', 'resources'],
  id: (r) => r.id,
  Tools: EstateTools,
  columns: [
    { id: 'name', title: 'Name', width: 'fill', value: (r) => r.name, sort: 'name', opens: true },
    { id: 'account', title: 'Account', width: 'medium', value: (r) => r.account, sort: 'account' },
    { id: 'type', title: 'Type', width: 'narrow', value: (r) => r.type, sort: 'type' },
    {
      id: 'finding',
      title: 'Finding',
      width: 'medium',
      value: (r) => r.finding,
      sort: 'finding',
      kind: 'badge',
      tone: (r) => (r.finding === 'Compliant' ? 'ok' : 'warn'),
    },
  ],
  defaultSort: { sort: 'name', order: 'asc' },
  filters: [
    { id: 'account', title: 'Account' },
    { id: 'type', title: 'Type' },
    { id: 'finding', title: 'Finding' },
  ],
  search: 'Search resource names',
  detail: (r) => ({
    title: r.name,
    about: 'MOCK resource from the Goal 39 seed',
    fields: [
      { label: 'Account', value: r.account },
      { label: 'Type', value: r.type },
      { label: 'Finding', value: r.finding },
      { label: 'Mode', value: r.mode },
    ],
  }),
  actions: [],
  empty: { title: 'No resource matches', text: 'Try another filter or search.' },
};
const accounts: ViewPage = {
  kind: 'view',
  group: 'main',
  path: '/accounts',
  title: 'Accounts',
  icon: ListIcon,
  View: AccountsView,
};
export const estatePages: PageModule = { id: 'estate', pages: [estate, accounts] };
