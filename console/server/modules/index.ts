// One line for each module.
import { watchModule } from './watch/index.ts';
import type { ServerModule } from '../kernel/module.ts';
import { auditModule } from './audit/index.ts';
import { automationModule } from './automation/index.ts';
import { MOCK_PROVIDER as AUTOMATION_MOCK } from './automation/index.ts';
import { overviewModule } from './overview/index.ts';
import { noticeModule } from './notice/index.ts';
import { OPERATIONS_MOCK, operationsModule } from './operations/index.ts';
import { peopleModule } from './people/index.ts';
import { profileModule } from './profile/index.ts';
import { MOCK_PROVIDER as DEFERRALS_MOCK, deferralsModule } from './deferrals/index.ts';
import { MOCK_PROVIDER as OWNERS_MOCK, ownersModule } from './owners/index.ts';
import { MOCK_PROVIDER as ANSWERS_MOCK, answersModule } from './answers/index.ts';
import { estateModule } from './estate/index.ts';
import { viewsModule } from './views/index.ts';

export const MODULES: ServerModule[] = [
  auditModule(),
  automationModule(),
  noticeModule(),
  operationsModule(),
  overviewModule(),
  peopleModule(),
  profileModule(),
  viewsModule,
  estateModule,
  deferralsModule,
  ownersModule,
  answersModule,
  watchModule,
];

/** MOCK: the modules' providers. Each changes nothing outside this process. */
export const MOCK_PROVIDER = {
  ...AUTOMATION_MOCK,
  ...OPERATIONS_MOCK,
  ...DEFERRALS_MOCK,
  ...OWNERS_MOCK,
  ...ANSWERS_MOCK,
};
