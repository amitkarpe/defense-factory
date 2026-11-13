// One line for each module.
import type { ServerModule } from '../kernel/module.ts';
import { auditModule } from './audit/index.ts';
import { automationModule } from './automation/index.ts';
export { MOCK_PROVIDER } from './automation/index.ts';
import { overviewModule } from './overview/index.ts';
import { noticeModule } from './notice/index.ts';
import { operationsModule } from './operations/index.ts';
import { peopleModule } from './people/index.ts';
import { estateModule } from './estate/index.ts';
import { viewsModule } from './views/index.ts';

export const MODULES: ServerModule[] = [
  auditModule(),
  automationModule(),
  noticeModule(),
  operationsModule(),
  overviewModule(),
  peopleModule(),
  viewsModule,
  estateModule,
];
