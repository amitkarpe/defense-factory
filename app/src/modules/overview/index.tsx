import { LayoutDashboard } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';
import { OverviewPage } from './OverviewPage.tsx';

export default {
  id: 'overview',
  nav: [{ label: 'Overview', to: '/', icon: LayoutDashboard, section: 'main', testid: 'nav-overview' }],
  routes: [{ path: '/', element: <OverviewPage /> }],
  commands: [{ id: 'go-overview', label: 'Go to Overview', group: 'Go to', icon: LayoutDashboard, run: ({ navigate }) => navigate('/') }],
} satisfies AppModule;
