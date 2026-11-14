// Removes the database folder of this run (and the pilot folder), when the run made it itself.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default function teardown(): void {
  const dir = process.env.DF_CONSOLE_E2E_TEMP;
  if (dir && dir.startsWith(join(tmpdir(), 'df-console-e2e-'))) rmSync(dir, { recursive: true, force: true });
  const pilot = process.env.DF_PILOT_DIR;
  if (pilot && pilot.startsWith(join(tmpdir(), 'df-console-e2e-pilot-')))
    rmSync(pilot, { recursive: true, force: true });
}
