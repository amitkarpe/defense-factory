// Starts the console server: `node console/server/index.ts`. It listens on this Mac only.
// M1 has no provider: nothing here can change anything outside this Mac.
import { runServer } from './main.ts';
import { MODULES } from './modules/index.ts';

runServer({ modules: MODULES });
