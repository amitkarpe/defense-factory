// The console page (docs/foundation/M1.md). This Mac only: it binds to loopback, and it has no proxy at all,
// so nothing of it can reach the old bridge. The page calls the console server on its own port.
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { readConfig } from '../server/config.ts';

// The same rules as the server: the lab's row in lab/labs.json, or DF_CONSOLE_PORT and DF_CONSOLE_SERVER_PORT.
const { pagePort, port: serverPort } = readConfig({ ...process.env, DF_CONSOLE_MODE: undefined });
const file = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
// DF_CONSOLE_DEMO=1 builds the page with the test module (12,000 generated lines) in place of the real
// modules, for the browser tests and a preview. The normal build has no test code in it.
const demo = process.env.DF_CONSOLE_DEMO === '1';
const modules = demo ? './src/test/modules.ts' : './src/modules/index.ts';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@modules': file(modules) } },
  define: { __DF_CONSOLE_SERVER_PORT__: JSON.stringify(serverPort) },
  // Two folders, so a demonstration build never takes the place of the real one.
  build: { outDir: demo ? 'dist/demo' : 'dist/app', emptyOutDir: true },
  // The development server may read the page, the contract and the shared core (a page module uses its types
  // and small functions), and nothing else of the repository. Vite also serves what an allowed file imports, and
  // only test files and the two config files import from outside, so those are refused (with Vite's own default list).
  server: {
    host: '127.0.0.1',
    port: pagePort,
    strictPort: true,
    fs: {
      allow: ['.', '../contract', '../../app/src/core'],
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/*.test.ts',
        '*.config.ts',
      ],
    },
  },
  preview: { host: '127.0.0.1', port: pagePort, strictPort: true },
});
