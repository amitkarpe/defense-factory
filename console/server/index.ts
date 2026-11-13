// Starts the console server: `node console/server/index.ts`. It listens on this Mac only.
// MOCK has one mock provider (M3: promote a fix type), and it changes nothing outside this Mac. LIVE gets none.
import { runServer } from './main.ts';
import { MOCK_PROVIDER, MODULES } from './modules/index.ts';

runServer({ modules: MODULES, provider: MOCK_PROVIDER });
