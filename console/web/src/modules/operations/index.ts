// The Operations pages (docs/foundation/M4.md): the old Operations cards as read pages, under "Operations".
import type { PageModule } from '../../kernel/module.ts';
import { PatchIcon } from '../../kernel/ui/index.ts';
import { PatchingView } from './Patching.tsx';

export const operationsPages: PageModule = {
  id: 'operations',
  pages: [
    {
      kind: 'view',
      path: '/patching',
      title: 'Patching',
      icon: PatchIcon,
      group: 'operations',
      View: PatchingView,
    },
  ],
};
