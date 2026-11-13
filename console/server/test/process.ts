// Helpers for the tests that start a real program: a free port, a child process, and a wait for its ready line.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../../contract/source.ts';

/** A port that is free now, on this Mac only. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

/** A port number for a page that no test starts. It is only a name in an Origin, and it is not the port beside it. */
export const pagePortFor = (port: number): number => (port > 60000 ? port - 7 : port + 7);

/** The home folder of every program that a test starts: a temporary one. Nothing is written to the real home. */
const HOME = mkdtempSync(join(tmpdir(), 'df-console-home-'));
process.on('exit', () => rmSync(HOME, { recursive: true, force: true }));

export interface Program {
  child: ChildProcess;
  /** Everything the program printed, on both streams. */
  output: () => string;
  /** Resolves with the exit code. */
  done: Promise<number | null>;
  stop: () => Promise<number | null>;
}

/**
 * Starts `node <file>` from the repository root. The environment is only what the test gives, plus PATH and
 * a temporary HOME: nothing from the shell that runs the tests reaches the program, and it writes nothing to the real home.
 */
export function start(file: string, env: Record<string, string>, args: string[] = []): Program {
  const child = spawn(process.execPath, [file, ...args], {
    cwd: ROOT,
    env: { PATH: process.env.PATH ?? '', HOME, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let text = '';
  child.stdout?.on('data', (chunk) => (text += String(chunk)));
  child.stderr?.on('data', (chunk) => (text += String(chunk)));
  const done = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
  const stop = (): Promise<number | null> => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    return done;
  };
  return { child, output: () => text, done, stop };
}

/** Waits until the program has printed the words, or fails with what it did print. */
export async function printed(program: Program, words: RegExp, ms = 15_000): Promise<RegExpMatchArray> {
  const until = Date.now() + ms;
  for (;;) {
    const found = program.output().match(words);
    if (found) return found;
    if (program.child.exitCode !== null)
      throw new Error(`The program stopped. It printed:\n${program.output()}`);
    if (Date.now() > until)
      throw new Error(`No "${words.source}" in ${ms} ms. It printed:\n${program.output()}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** The exit code, or 'still running' after the wait. A program that must stop at start is never waited for without an end. */
export async function exitWithin(program: Program, ms = 10_000): Promise<number | null | 'still running'> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'still running'>(
    (resolve) => (timer = setTimeout(() => resolve('still running'), ms)),
  );
  try {
    return await Promise.race([program.done, late]);
  } finally {
    clearTimeout(timer);
  }
}
