import { ClipboardCheck } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';
import { RequestsPage } from './RequestsPage.tsx';

export default {
  id: 'requests',
  nav: [{ label: 'Requests', to: '/requests', icon: ClipboardCheck, section: 'main', testid: 'nav-requests' }],
  routes: [{ path: '/requests', element: <RequestsPage /> }],
  resources: ['requests'],
  commands: [{ id: 'go-requests', label: 'Go to Requests', group: 'Go to', icon: ClipboardCheck, run: ({ navigate }) => navigate('/requests') }],
} satisfies AppModule;
