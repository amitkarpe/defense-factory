// Safety rule (docs/TESTING.md): File exposure: the development server keeps the rest of the repository out.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// The development server serves the page, the contract and the shared core, and nothing else of the repository:
// also not after a request for an allowed file that imports from outside (Vite serves what an allowed file imports).
import assert from 'node:assert/strict';
import { createServer as listen } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const web = fileURLToPath(new URL('..', import.meta.url));
const repo = fileURLToPath(new URL('../../..', import.meta.url));
const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const probe = listen().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

test('the development server keeps the rest of the repository out, also through an import', async () => {
  const port = await freePort();
  const server = await createServer({
    root: web,
    configFile: `${web}vite.config.ts`,
    logLevel: 'silent',
    server: { port, hmr: false },
  });
  await server.listen();
  try {
    const status = async (path: string): Promise<number> =>
      (await fetch(`http://127.0.0.1:${port}/@fs${repo}${path}`)).status;
    assert.equal(await status('bridge/aws.ts'), 403);
    // The page's own needs.
    assert.equal(await status('app/src/core/ledger.ts'), 200);
    assert.equal(await status('console/contract/values.ts'), 200);
    // A core test file imports the bridge. It is refused, so its imports are never served.
    assert.equal(await status('app/src/core/validation129.test.ts'), 403);
    assert.equal(await status('app/src/core/validation.test.ts'), 403);
    // The config files import the console server's config: they are refused too.
    assert.equal(await status('console/web/vite.config.ts'), 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/vite.config.ts`)).status, 403);
    assert.equal(await status('console/web/playwright.config.ts'), 403);
    for (const path of [
      'bridge/aws.ts',
      'app/src/backend.ts',
      'console/server/test/p3.ts',
      'console/server/config.ts',
      'lab/labs.json',
    ]) {
      assert.equal(await status(path), 403, path);
    }
  } finally {
    await server.close();
  }
});
