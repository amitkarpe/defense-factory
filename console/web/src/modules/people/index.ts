// The People page (docs/foundation/M2.md, slice 2): who may act, by name and role. The server reads the list;
// this page only reads. A row of the file that was left out shows, with what was wrong.
import type { PersonRow } from '../../../../contract/people.ts';
import type { ListPage, PageModule } from '../../kernel/module.ts';
import { roleWords } from '../../../../contract/people.ts';
import { PeopleIcon } from '../../kernel/ui/index.ts';

const people: ListPage<PersonRow> = {
  kind: 'list',
  path: '/people',
  title: 'People',
  icon: PeopleIcon,
  source: '/v1/people/items',
  noun: ['row', 'rows'],
  id: (p) => p.id,
  columns: [
    { id: 'name', title: 'Name', width: 'fill', value: (p) => p.name, opens: true, sort: 'name' },
    {
      id: 'role',
      title: 'Role',
      width: 'medium',
      value: (p) => roleWords(p.role),
      kind: 'badge',
      tone: (p) => (p.kind === 'problem' ? 'warn' : 'plain'),
      sort: 'role',
    },
    { id: 'problem', title: 'Problem', width: 'wide', value: (p) => p.problem },
  ],
  defaultSort: { sort: 'order', order: 'asc' },
  filters: [{ id: 'role', title: 'Role' }],
  search: 'Search by name',
  detail: (p) => ({
    title: p.name,
    about: p.problem || undefined,
    fields: [{ label: 'Role', value: roleWords(p.role) }],
  }),
  actions: [],
  empty: {
    title: 'No people list',
    text: 'Without the list the console works as before: one unnamed person on this Mac, and one approval for every fix.',
  },
};

export const peoplePages: PageModule = { id: 'people', pages: [people] };
