// Starts a console server from its parts. index.ts gives the real modules; a test gives a test module.
// The order is fixed: runtime check, configuration, the folder and the lock, the mode of the file, migrations,
// recovery, and only then the listener.
import { serve } from '@hono/node-server';
import { readConfig } from './config.ts';
import { authFor } from './kernel/auth.ts';
import { bridgePort } from './kernel/bridge.ts';
import { openStore, requireRuntime } from './kernel/db.ts';
import { createApp } from './kernel/http.ts';
import { migrate, stepsFor } from './kernel/migrate.ts';
import type { Provider, ServerModule } from './kernel/module.ts';

function stop(error: unknown): never {
  console.error(`STOP: ${error instanceof Error ? error.message : error} The console server did not start.`);
  process.exit(1);
}

export function runServer(options: { modules: ServerModule[]; provider?: Provider }): void {
  // New files (the database and its sidecar files) are private from the first byte.
  process.umask(0o077);
  try {
    requireRuntime();
    const config = readConfig();
    const store = openStore({ dir: config.dir, mode: config.mode });
    const applied = migrate(store, stepsFor(options.modules));
    const { app, journal, follow } = createApp({
      mode: config.mode,
      auth: authFor(config.auth),
      bridge:
        config.auth.mode === 'LIVE'
          ? bridgePort({ bridgeUrl: config.auth.bridgeUrl, targets: config.targets })
          : undefined,
      modules: options.modules,
      hosts: config.hosts,
      origins: config.origins,
      store,
      label: config.label,
      // A change outside this Mac: a mock provider in MOCK only. A LIVE server gets none (M1).
      provider: config.mode === 'MOCK' ? options.provider : undefined,
    });
    // Only the holder of the lock gets here, so this runs once.
    const unknown = journal.recover();
    if (applied) console.log(`Database: ${applied} new step${applied === 1 ? '' : 's'} applied.`);
    if (unknown)
      console.log(`Recovery: ${unknown} request${unknown === 1 ? ' has' : 's have'} an unknown result now.`);
    // LIVE: the first follow before the listener, then one every 5 seconds (M3 slice 3).
    follow();
    if (config.mode === 'LIVE') setInterval(follow, 5000).unref();
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: config.port }, () =>
      console.log(`Console server ready on 127.0.0.1:${config.port} (${config.mode})`),
    );
    // Node closes an idle connection after 5 s. A client that reuses it after a slow answer (the audit search takes 4 s on a slow Linux box) gets ECONNRESET.
    if ('keepAliveTimeout' in server) server.keepAliveTimeout = 65_000;
    // A port that is in use is known only after the start: the same words, and the same exit.
    server.on('error', stop);
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      process.on(signal, () =>
        server.close(() => {
          store.close();
          process.exit(0);
        }),
      );
    }
  } catch (error) {
    stop(error);
  }
}
