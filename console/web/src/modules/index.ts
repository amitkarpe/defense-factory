// One line for each page module.
import type { PageModule } from '../kernel/module.ts';
import { estatePages } from './estate/index.ts';
import { auditPages } from './audit/index.ts';
import { automationPages } from './automation/index.ts';
import { noticePages } from './notice/index.ts';
import { operationsPages } from './operations/index.ts';
import { overviewPages } from './overview/index.tsx';
import { peoplePages } from './people/index.ts';
import { startPages } from './start/index.tsx';
import { todayPages } from './today/index.tsx';
import { profilePages } from './profile/index.tsx';
import { watchPages } from './watch/index.tsx';
import { withSavedViews } from './views/api.ts';

export const MODULES: readonly PageModule[] = [
  overviewPages,
  startPages,
  todayPages,
  withSavedViews(auditPages),
  automationPages,
  noticePages,
  operationsPages,
  peoplePages,
  profilePages,
  estatePages,
  watchPages,
];
