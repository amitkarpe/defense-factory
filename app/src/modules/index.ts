// The module list. Add a feature = add its folder and one line here.
import type { AppModule } from '@/kernel/module.ts';
import overview from './overview/index.tsx';
import findings from './findings/index.tsx';
import requests from './requests/index.tsx';
import compliance from './compliance/index.ts';
import patching from './patching/index.ts';
import cost from './cost/index.ts';
import monitoring from './monitoring/index.ts';

export const MODULES: AppModule[] = [overview, findings, requests, compliance, patching, cost, monitoring];
