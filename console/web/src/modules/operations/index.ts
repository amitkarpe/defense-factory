// The Operations pages (docs/foundation/M4.md): the old Operations cards as read pages, under "Operations".
import type {
  Containers,
  Costs,
  Functions,
  Images,
  Patching,
  Rules,
} from '../../../../contract/operations.ts';
import type { PageModule } from '../../kernel/module.ts';
import {
  ContainerIcon,
  CostIcon,
  FunctionIcon,
  ImageIcon,
  PatchIcon,
  RulesIcon,
} from '../../kernel/ui/index.ts';
import { cardView } from './Card.tsx';
import { containersFacts } from './containers.ts';
import { costsFacts } from './costs.ts';
import { functionsFacts } from './functions.ts';
import { imagesFacts } from './images.ts';
import { patchingFacts } from './patching.ts';
import { rulesFacts } from './rules.ts';

export const operationsPages: PageModule = {
  id: 'operations',
  pages: [
    {
      kind: 'view',
      path: '/patching',
      title: 'Patching',
      icon: PatchIcon,
      group: 'operations',
      View: cardView<Patching>('patching', 'Patching', (a) => patchingFacts(a)),
    },
    {
      kind: 'view',
      path: '/images',
      title: 'Images',
      icon: ImageIcon,
      group: 'operations',
      View: cardView<Images>('images', 'Images', (a) => imagesFacts(a)),
    },
    {
      kind: 'view',
      path: '/rules',
      title: 'Rules',
      icon: RulesIcon,
      group: 'operations',
      View: cardView<Rules>('rules', 'Rules', (a) => rulesFacts(a)),
    },
    {
      kind: 'view',
      path: '/containers',
      title: 'Containers',
      icon: ContainerIcon,
      group: 'operations',
      View: cardView<Containers>('containers', 'Containers', (a) => containersFacts(a)),
    },
    {
      kind: 'view',
      path: '/functions',
      title: 'Functions',
      icon: FunctionIcon,
      group: 'operations',
      View: cardView<Functions>('functions', 'Functions', (a) => functionsFacts(a)),
    },
    {
      kind: 'view',
      path: '/costs',
      title: 'Costs',
      icon: CostIcon,
      group: 'operations',
      View: cardView<Costs>('costs', 'Costs', (a) => costsFacts(a)),
    },
  ],
};
