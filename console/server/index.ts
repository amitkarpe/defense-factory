// Starts the console server: `node console/server/index.ts`. It listens on this Mac only.
// MOCK has the modules' mock providers; they change nothing outside this Mac. LIVE gets none: its only provider is
// the kernel's own, which posts the contract's closed list of bridge routes (docs/foundation/M5.md).
import { runServer } from './main.ts';
import { MOCK_PROVIDER, MODULES } from './modules/index.ts';

runServer({ modules: MODULES, provider: MOCK_PROVIDER });
