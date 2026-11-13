// The console server with the two test modules, the real modules and the mock providers, as a real process, for
// the tests that kill it and for the browser tests.
// DF_DEMO_CALLS names the file where each `apply` of the mock provider is counted.
import { runServer } from '../main.ts';
import { demoModule, mockProvider } from './demo.ts';
import { MOCK_PROVIDER, MODULES } from '../modules/index.ts';
import { linesModule } from './lines.ts';

runServer({
  modules: [demoModule().module, linesModule, ...MODULES],
  provider: { ...mockProvider(process.env.DF_DEMO_CALLS).provider, ...MOCK_PROVIDER },
});
