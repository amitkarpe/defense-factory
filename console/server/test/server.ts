// The console server with the two test modules and the mock provider, as a real process, for the tests that kill it.
// DF_DEMO_CALLS names the file where each `apply` of the mock provider is counted.
import { runServer } from '../main.ts';
import { demoModule, mockProvider } from './demo.ts';
import { linesModule } from './lines.ts';

runServer({
  modules: [demoModule().module, linesModule],
  provider: mockProvider(process.env.DF_DEMO_CALLS).provider,
});
