// The module list of the demonstration build (DF_CONSOLE_DEMO=1): the test module, and nothing else.
import type { PageModule } from '../kernel/module.ts';
import { linesPages } from './lines.ts';

export const MODULES: readonly PageModule[] = [linesPages];
