// Feature module: Compliance. In this prototype it adds a menu entry and a command. Its own pages go in this folder later.
import { ShieldCheck } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';

const to = '/findings?module=compliance&status=open,requested&sort=due&order=asc';
export default {
  id: 'compliance',
  nav: [{ label: 'Compliance', to, icon: ShieldCheck, section: 'features' }],
  commands: [{ id: 'go-compliance', label: 'Go to Compliance findings', group: 'Go to', icon: ShieldCheck, run: ({ navigate }) => navigate(to) }],
} satisfies AppModule;
