// The Today page (Goal N, #577): the Executor's daily queue as a wizard. Its own route; the steps are in Today.tsx.
import type { PageModule } from '../../kernel/module.ts';
import { DueIcon } from '../../kernel/ui/index.ts';
import { TodayView } from './Today.tsx';

export const todayPages: PageModule = {
  id: 'today',
  pages: [{ kind: 'view', group: 'main', path: '/today', title: 'Today', icon: DueIcon, View: TodayView }],
};
