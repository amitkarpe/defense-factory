// One line for each module.
import type { ServerModule } from '../kernel/module.ts';
import { auditModule } from './audit/index.ts';
import { viewsModule } from './views/index.ts';

export const MODULES: ServerModule[] = [auditModule(), viewsModule];
