// Starts the console server: `node index.ts`. It listens on this Mac only.
import { serve } from '@hono/node-server';
import { readConfig } from './config.ts';
import { authFor } from './kernel/auth.ts';
import { requireRuntime } from './kernel/db.ts';
import { createApp } from './kernel/http.ts';
import { MODULES } from './modules/index.ts';

// New files (the database and its sidecar files, from slice 2b) are private from the first byte.
process.umask(0o077);
try {
  requireRuntime();
  const config = readConfig();
  const { app } = createApp({
    mode: config.mode,
    auth: authFor(config.auth),
    modules: MODULES,
    hosts: config.hosts,
    origins: config.origins,
  });
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: config.port }, () =>
    console.log(`Console server ready on 127.0.0.1:${config.port} (${config.mode})`),
  );
  // A port that is in use is known only after the start: the same words, and the same exit.
  server.on('error', stop);
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
} catch (error) {
  stop(error);
}

function stop(error: unknown): never {
  console.error(`STOP: ${error instanceof Error ? error.message : error} The console server did not start.`);
  process.exit(1);
}
