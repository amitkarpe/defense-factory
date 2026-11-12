import { ListChecks } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';
import { FindingsPage } from './FindingsPage.tsx';
import { FindingDetailPage } from './FindingDetailPage.tsx';

/** Where "Findings" opens: the first built-in view. */
export const ALL_OPEN = '/findings?status=open,requested&sort=due&order=asc&view=all-open';

export default {
  id: 'findings',
  nav: [{ label: 'Findings', to: ALL_OPEN, icon: ListChecks, section: 'main', testid: 'nav-findings' }],
  routes: [{ path: '/findings', element: <FindingsPage /> }, { path: '/findings/:id', element: <FindingDetailPage /> }],
  resources: ['findings', 'views'],
  commands: [{ id: 'go-findings', label: 'Go to Findings', group: 'Go to', icon: ListChecks, run: ({ navigate }) => navigate(ALL_OPEN) }],
} satisfies AppModule;
