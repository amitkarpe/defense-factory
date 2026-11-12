// Feature module: Cost. In this prototype it adds a menu entry and a command. Its own pages go in this folder later.
import { Coins } from 'lucide-react';
import type { AppModule } from '@/kernel/module.ts';

const to = '/findings?module=cost&status=open,requested&sort=due&order=asc';
export default {
  id: 'cost',
  nav: [{ label: 'Cost', to, icon: Coins, section: 'features' }],
  commands: [{ id: 'go-cost', label: 'Go to Cost findings', group: 'Go to', icon: Coins, run: ({ navigate }) => navigate(to) }],
} satisfies AppModule;
