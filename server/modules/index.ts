// Every server module, in start order. Add a module: one import, one entry.
import estate from './estate/module.ts';
import requests from './requests/module.ts';
import views from './views/module.ts';
import type { ServerModule } from '../kernel/module.ts';

export const MODULES: ServerModule[] = [estate, requests, views];
