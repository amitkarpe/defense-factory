// Feature module: Patching. In this prototype it adds a menu entry and a command. Its own pages go in this folder later.
import { Wrench } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';

const to = '/findings?module=patching&status=open,requested&sort=due&order=asc';
export default {
  id: 'patching',
  nav: [{ label: 'Patching', to, icon: Wrench, section: 'features' }],
  commands: [{ id: 'go-patching', label: 'Go to Patching findings', group: 'Go to', icon: Wrench, run: ({ navigate }) => navigate(to) }],
} satisfies AppModule;
