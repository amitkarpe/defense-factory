// The module list of the demonstration build (DF_CONSOLE_DEMO=1): the test module first, then the real ones.
import type { PageModule } from '../kernel/module.ts';
import { MODULES as REAL } from '../modules/index.ts';
import { linesPages } from './lines.ts';

export const MODULES: readonly PageModule[] = [linesPages, ...REAL];
