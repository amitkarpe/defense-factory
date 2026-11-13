// One line for each page module.
import type { PageModule } from '../kernel/module.ts';
import { auditPages } from './audit/index.ts';
import { automationPages } from './automation/index.ts';
import { withSavedViews } from './views/api.ts';

export const MODULES: readonly PageModule[] = [withSavedViews(auditPages), automationPages];
