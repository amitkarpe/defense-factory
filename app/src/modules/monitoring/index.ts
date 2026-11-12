// Feature module: Monitoring. In this prototype it adds a menu entry and a command. Its own pages go in this folder later.
import { Activity } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';

const to = '/findings?module=monitoring&status=open,requested&sort=due&order=asc';
export default {
  id: 'monitoring',
  nav: [{ label: 'Monitoring', to, icon: Activity, section: 'features' }],
  commands: [{ id: 'go-monitoring', label: 'Go to Monitoring findings', group: 'Go to', icon: Activity, run: ({ navigate }) => navigate(to) }],
} satisfies AppModule;
